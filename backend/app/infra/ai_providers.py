"""The AI services the assistant can talk to, and the one way it talks to them.

Gemini, Groq, OpenAI and a local Ollama all accept the same kind of request, so they differ only in address,
model and key. AI_PROVIDER lists them in order of preference, for example "gemini,groq". The next one is used
when the one before it is busy, used up or unreachable.
"""
import time
from dataclasses import dataclass, field

import httpx
import structlog

from app.core.config import Settings, get_settings

logger = structlog.get_logger(__name__)

# Google does not allow its free version for visitors from the EEA, Switzerland and the UK.
GEMINI_PAID_ONLY_COUNTRIES = frozenset(
    "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO CH GB".split()
)
_DEFAULT_PAUSE_SECONDS = 60
_MAX_PAUSE_SECONDS = 3600
# Providers that said "too many requests": name -> when to try again. Saves a pointless call per question.
_paused_until: dict[str, float] = {}


class ProviderError(Exception):
    """This provider could not answer. Its text is for the logs only."""


@dataclass(frozen=True, slots=True)
class Provider:
    name: str
    label: str
    base_url: str
    model: str
    api_key: str = ""
    extra: dict = field(default_factory=dict)
    token_limit_field: str = "max_tokens"

    @property
    def headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.api_key}"} if self.api_key else {}


def provider_names(settings: Settings) -> list[str]:
    names = [name.strip().lower() for name in (settings.ai_provider or "").split(",")]
    return list(dict.fromkeys(name for name in names if name))


def _build(name: str, settings: Settings) -> Provider | None:
    if name == "gemini":
        return Provider(
            name, "Google Gemini", "https://generativelanguage.googleapis.com/v1beta/openai",
            settings.ai_gemini_model, settings.ai_gemini_api_key, {"reasoning_effort": "low"},
        )
    if name == "groq":
        return Provider(
            name, "Groq", "https://api.groq.com/openai/v1", settings.ai_groq_model, settings.ai_groq_api_key,
            {"reasoning_effort": "low", "include_reasoning": False}, "max_completion_tokens",
        )
    if name == "openai":
        return Provider(
            name, "OpenAI", settings.ai_openai_base_url, settings.ai_openai_model, settings.ai_openai_api_key,
            token_limit_field="max_completion_tokens",
        )
    if name == "local":
        return Provider(name, "Local AI", settings.ai_local_base_url, settings.ai_local_model)
    return None


def is_ready(provider: Provider) -> bool:
    return bool(provider.model and provider.base_url and (provider.api_key or provider.name == "local"))


def _gemini_allowed(settings: Settings, country: str | None) -> bool:
    if settings.ai_gemini_paid or not settings.ai_country_header:
        return True
    # With a country header set up, a visitor whose country is unknown is treated as restricted.
    code = (country or "").strip().upper()
    return len(code) == 2 and code.isalpha() and code != "XX" and code not in GEMINI_PAID_ONLY_COUNTRIES


def listed_providers(settings: Settings | None = None) -> list[Provider]:
    settings = settings or get_settings()
    return [p for name in provider_names(settings) if (p := _build(name, settings)) is not None]


def available_providers(*, country: str | None = None, settings: Settings | None = None) -> list[Provider]:
    """Providers that are set up and may serve this visitor, in order of preference."""
    settings = settings or get_settings()
    return [
        provider
        for provider in listed_providers(settings)
        if is_ready(provider) and (provider.name != "gemini" or _gemini_allowed(settings, country))
    ]


def is_paused(provider: Provider) -> bool:
    return _paused_until.get(provider.name, 0) > time.monotonic()


def _pause(provider: Provider, response: httpx.Response) -> None:
    try:
        seconds = float(response.headers.get("retry-after", ""))
    except ValueError:
        seconds = _DEFAULT_PAUSE_SECONDS
    _paused_until[provider.name] = time.monotonic() + min(max(seconds, 1), _MAX_PAUSE_SECONDS)


def http_client(timeout: float) -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=timeout)


async def complete(
    provider: Provider,
    messages: list[dict],
    *,
    tools: list[dict] | None = None,
    max_tokens: int,
    timeout: float,
) -> dict:
    """One request. Returns the model's message exactly as it came: Gemini wants its own fields back unchanged."""
    payload = {"model": provider.model, "messages": messages, provider.token_limit_field: max_tokens, **provider.extra}
    if tools:
        payload["tools"] = tools
        payload["tool_choice"] = "auto"
    try:
        async with http_client(timeout) as client:
            response = await client.post(
                f"{provider.base_url.rstrip('/')}/chat/completions", headers=provider.headers, json=payload
            )
        if response.status_code == 429:
            _pause(provider, response)
        if response.status_code >= 400:
            # The reply body can repeat the business's figures, so only the status is kept.
            raise ProviderError(f"{provider.name} answered with status {response.status_code}")
        message = response.json()["choices"][0]["message"]
    except httpx.HTTPError as exc:
        raise ProviderError(f"{provider.name} could not be reached: {type(exc).__name__}") from exc
    except (ValueError, KeyError, IndexError, TypeError) as exc:
        raise ProviderError(f"{provider.name} sent an unreadable answer") from exc
    if not isinstance(message, dict):
        raise ProviderError(f"{provider.name} sent an unreadable answer")
    return message


def check_live(provider: Provider, timeout: float) -> None:
    """Costs no question: it only asks for the list of models."""
    with httpx.Client(timeout=timeout) as client:
        client.get(f"{provider.base_url.rstrip('/')}/models", headers=provider.headers).raise_for_status()

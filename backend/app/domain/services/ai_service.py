import asyncio

import httpx
import structlog
from pydantic import TypeAdapter, ValidationError

from app.core.config import get_settings
from app.domain.schemas.ai import AISummaryOut, AISummaryResponse
from app.domain.services.ai_grounding_validator import AISemanticGroundingValidator
from app.infra.ai_client import generate_summary, generate_summary_stub

logger = structlog.get_logger(__name__)


class AIService:
    def __init__(self):
        self._summary_adapter = TypeAdapter(AISummaryResponse)
        self._grounding_validator = AISemanticGroundingValidator()

    async def summary(self, metrics: dict) -> AISummaryOut:
        try:
            # It waits for the network, which would otherwise hold up every other request.
            raw = await asyncio.to_thread(generate_summary, metrics)
            valid = self._summary_adapter.validate_python(raw.model_dump())
            violations = self._grounding_validator.validate(valid, metrics)
            if violations:
                logger.warning("ai_summary_grounding_validation_failed", violations=violations[:10])
                raise ValueError("AI summary grounding validation failed")
            # Without an AI service the "summary" is ready-made sentences, and the reader should know that.
            written_by_ai = get_settings().ai_provider.strip().lower() not in {"", "stub"}
            return AISummaryOut(summary_json=valid, fallback_used=not written_by_ai)
        except (ValidationError, AttributeError, TypeError, ValueError, httpx.HTTPError) as exc:
            logger.warning("ai_summary_fallback_used", reason=str(exc)[:300])
            fallback = generate_summary_stub(metrics)
            return AISummaryOut(summary_json=fallback, fallback_used=True)

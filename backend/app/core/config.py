from functools import lru_cache

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = Field(default="AI COO", alias="APP_NAME")
    # Anything other than development/test is treated as a real deployment and must be configured safely.
    env: str = Field(default="production", alias="ENV")
    secret_key: str = Field(..., alias="SECRET_KEY")
    jwt_algorithm: str = Field(default="HS256", alias="JWT_ALGORITHM")
    access_token_expire_minutes: int = Field(default=15, alias="ACCESS_TOKEN_EXPIRE_MINUTES")
    refresh_token_expire_days: int = Field(default=14, alias="REFRESH_TOKEN_EXPIRE_DAYS")
    database_url: str = Field(alias="DATABASE_URL")
    redis_url: str = Field(alias="REDIS_URL")
    cors_origins: str = Field(default="http://localhost:3000", alias="CORS_ORIGINS")
    rate_limit_per_minute: int = Field(default=20, alias="RATE_LIMIT_PER_MINUTE")
    idempotency_ttl_hours: int = Field(default=72, alias="IDEMPOTENCY_TTL_HOURS")
    auth_lockout_threshold: int = Field(default=6, alias="AUTH_LOCKOUT_THRESHOLD")
    auth_lockout_window_minutes: int = Field(default=15, alias="AUTH_LOCKOUT_WINDOW_MINUTES")
    auth_lockout_duration_minutes: int = Field(default=30, alias="AUTH_LOCKOUT_DURATION_MINUTES")
    pii_encryption_keys: str = Field(default="", alias="PII_ENCRYPTION_KEYS")
    pii_encryption_active_key_id: str = Field(default="primary", alias="PII_ENCRYPTION_ACTIVE_KEY_ID")
    deletion_grace_period_days: int = Field(default=14, alias="DELETION_GRACE_PERIOD_DAYS")
    csv_max_bytes: int = Field(default=5 * 1024 * 1024, alias="CSV_MAX_BYTES")
    analytics_summary_cache_ttl_seconds: int = Field(default=5, alias="ANALYTICS_SUMMARY_CACHE_TTL_SECONDS")
    alerts_cache_ttl_seconds: int = Field(default=5, alias="ALERTS_CACHE_TTL_SECONDS")
    transactions_cache_ttl_seconds: int = Field(default=5, alias="TRANSACTIONS_CACHE_TTL_SECONDS")
    db_pool_size: int = Field(default=5, alias="DB_POOL_SIZE")
    db_max_overflow: int = Field(default=0, alias="DB_MAX_OVERFLOW")
    db_pool_timeout_seconds: int = Field(default=30, alias="DB_POOL_TIMEOUT_SECONDS")
    db_pool_recycle_seconds: int = Field(default=1800, alias="DB_POOL_RECYCLE_SECONDS")
    api_db_pool_size: int | None = Field(default=None, alias="API_DB_POOL_SIZE")
    api_db_max_overflow: int | None = Field(default=None, alias="API_DB_MAX_OVERFLOW")
    api_db_pool_timeout_seconds: int | None = Field(default=None, alias="API_DB_POOL_TIMEOUT_SECONDS")
    api_db_pool_recycle_seconds: int | None = Field(default=None, alias="API_DB_POOL_RECYCLE_SECONDS")
    worker_db_pool_size: int | None = Field(default=None, alias="WORKER_DB_POOL_SIZE")
    worker_db_max_overflow: int | None = Field(default=None, alias="WORKER_DB_MAX_OVERFLOW")
    worker_db_pool_timeout_seconds: int | None = Field(default=None, alias="WORKER_DB_POOL_TIMEOUT_SECONDS")
    worker_db_pool_recycle_seconds: int | None = Field(default=None, alias="WORKER_DB_POOL_RECYCLE_SECONDS")

    minio_endpoint: str = Field(default="minio:9000", alias="MINIO_ENDPOINT")
    minio_public_base_url: str = Field(default="", alias="MINIO_PUBLIC_BASE_URL")
    minio_access_key: str = Field(default="minioadmin", alias="MINIO_ACCESS_KEY")
    minio_secret_key: str = Field(default="minioadmin", alias="MINIO_SECRET_KEY")
    minio_bucket: str = Field(default="reports", alias="MINIO_BUCKET")
    minio_secure: bool = Field(default=False, alias="MINIO_SECURE")

    smtp_host: str = Field(default="localhost", alias="SMTP_HOST")
    smtp_port: int = Field(default=1025, alias="SMTP_PORT")
    smtp_user: str = Field(default="", alias="SMTP_USER")
    smtp_password: str = Field(default="", alias="SMTP_PASSWORD")
    smtp_starttls: bool = Field(default=False, alias="SMTP_STARTTLS")
    smtp_ssl: bool = Field(default=False, alias="SMTP_SSL")
    email_provider: str = Field(default="smtp", alias="EMAIL_PROVIDER")
    email_dry_run: bool = Field(default=True, alias="EMAIL_DRY_RUN")
    email_from_name: str = Field(default="AI-COO", alias="EMAIL_FROM_NAME")
    email_from_address: str = Field(default="", alias="EMAIL_FROM_ADDRESS")
    email_reply_to: str = Field(default="", alias="EMAIL_REPLY_TO")
    resend_api_key: str = Field(default="", alias="RESEND_API_KEY")
    frontend_url: str = Field(default="http://localhost:3000", alias="FRONTEND_URL")
    auth_confirmation_token_ttl_minutes: int = Field(default=30, alias="AUTH_CONFIRMATION_TOKEN_TTL_MINUTES")
    auth_confirmation_code_ttl_minutes: int = Field(default=15, alias="AUTH_CONFIRMATION_CODE_TTL_MINUTES")
    auth_confirmation_max_attempts: int = Field(default=5, alias="AUTH_CONFIRMATION_MAX_ATTEMPTS")

    # Providers in order of preference, for example "gemini,groq". "stub" means no AI: plain answers from the data.
    ai_provider: str = Field(default="stub", alias="AI_PROVIDER")
    ai_gemini_api_key: str = Field(default="", alias="AI_GEMINI_API_KEY")
    ai_gemini_model: str = Field(default="gemini-3.5-flash-lite", alias="AI_GEMINI_MODEL")
    ai_gemini_paid: bool = Field(default=False, alias="AI_GEMINI_PAID")
    ai_groq_api_key: str = Field(default="", alias="AI_GROQ_API_KEY")
    ai_groq_model: str = Field(default="openai/gpt-oss-120b", alias="AI_GROQ_MODEL")
    ai_local_base_url: str = Field(default="http://localhost:11434/v1", alias="AI_LOCAL_BASE_URL")
    ai_local_model: str = Field(default="qwen3.5:4b", alias="AI_LOCAL_MODEL")
    # Header in which the host passes the visitor's country, such as CF-IPCountry.
    ai_country_header: str = Field(default="", alias="AI_COUNTRY_HEADER")
    ai_daily_questions_per_user: int = Field(default=20, ge=0, alias="AI_DAILY_QUESTIONS_PER_USER")
    ai_daily_questions_total: int = Field(default=150, ge=0, alias="AI_DAILY_QUESTIONS_TOTAL")
    # People who may pause or start the background jobs that serve every business, by email, separated by commas.
    server_admin_emails: str = Field(default="", alias="SERVER_ADMIN_EMAILS")
    # One-click demo: each visitor gets a private copy of a made-up business that is deleted when its time is up.
    demo_enabled: bool = Field(default=False, alias="DEMO_ENABLED")
    demo_hours: int = Field(default=24, ge=1, alias="DEMO_HOURS")
    demo_max_active: int = Field(default=100, ge=1, alias="DEMO_MAX_ACTIVE")
    demo_starts_per_visitor: int = Field(default=10, ge=1, alias="DEMO_STARTS_PER_VISITOR")
    ai_openai_api_key: str = Field(default="", alias="AI_OPENAI_API_KEY")
    ai_openai_model: str = Field(default="gpt-4o-mini", alias="AI_OPENAI_MODEL")
    ai_openai_base_url: str = Field(default="https://api.openai.com/v1", alias="AI_OPENAI_BASE_URL")
    ai_ollama_server_url: str = Field(default="http://localhost:5000/ai", alias="AI_OLLAMA_SERVER_URL")
    ai_ollama_server_api_key: str = Field(default="", alias="AI_OLLAMA_SERVER_API_KEY")
    ai_ollama_server_model: str = Field(default="", alias="AI_OLLAMA_SERVER_MODEL")
    ai_timeout_seconds: int = Field(default=20, alias="AI_TIMEOUT_SECONDS")

    auth_cookie_mode: bool = Field(default=False, alias="AUTH_COOKIE_MODE")
    enforce_https: bool = Field(default=False, alias="ENFORCE_HTTPS")
    auth_cookie_secure: bool = Field(default=False, alias="COOKIE_SECURE")
    auth_cookie_samesite: str = Field(default="lax", alias="COOKIE_SAMESITE")
    access_cookie_name: str = Field(default="ai_coo_access_token", alias="ACCESS_COOKIE_NAME")
    refresh_cookie_name: str = Field(default="ai_coo_refresh_token", alias="REFRESH_COOKIE_NAME")
    csrf_cookie_name: str = Field(default="ai_coo_csrf_token", alias="CSRF_COOKIE_NAME")
    csrf_header_name: str = Field(default="X-CSRF-Token", alias="CSRF_HEADER_NAME")
    expose_invite_token_in_response: bool = Field(default=False, alias="EXPOSE_INVITE_TOKEN_IN_RESPONSE")
    mfa_totp_issuer: str = Field(default="AI COO", alias="MFA_TOTP_ISSUER")
    runtime_slo_window_seconds: int = Field(default=300, alias="RUNTIME_SLO_WINDOW_SECONDS")
    runtime_slo_p95_ms: float = Field(default=2000.0, alias="RUNTIME_SLO_P95_MS")
    runtime_slo_error_rate_pct: float = Field(default=1.0, alias="RUNTIME_SLO_ERROR_RATE_PCT")
    runtime_slo_top_n: int = Field(default=20, alias="RUNTIME_SLO_TOP_N")
    runtime_queue_lag_threshold_seconds: int = Field(default=180, alias="RUNTIME_QUEUE_LAG_THRESHOLD_SECONDS")
    sentry_dsn: str = Field(default="", alias="SENTRY_DSN")
    sentry_traces_sample_rate: float = Field(default=0.0, alias="SENTRY_TRACES_SAMPLE_RATE")
    stripe_secret_key: str = Field(default="", alias="STRIPE_SECRET_KEY")
    stripe_publishable_key: str = Field(default="", alias="STRIPE_PUBLISHABLE_KEY")
    stripe_webhook_secret: str = Field(default="", alias="STRIPE_WEBHOOK_SECRET")
    bank_provider: str = Field(default="stub", alias="BANK_PROVIDER")
    plaid_client_id: str = Field(default="", alias="PLAID_CLIENT_ID")
    plaid_secret: str = Field(default="", alias="PLAID_SECRET")
    plaid_env: str = Field(default="sandbox", alias="PLAID_ENV")
    plaid_products: str = Field(default="transactions", alias="PLAID_PRODUCTS")
    plaid_country_codes: str = Field(default="US", alias="PLAID_COUNTRY_CODES")
    plaid_webhook_url: str = Field(default="", alias="PLAID_WEBHOOK_URL")

    @model_validator(mode="after")
    def _validate_email_provider(self):
        provider = (self.email_provider or "smtp").strip().lower()
        if provider not in {"smtp", "resend"}:
            raise ValueError("EMAIL_PROVIDER must be one of: smtp, resend")
        if provider == "resend" and not self.email_dry_run:
            if not (self.resend_api_key or "").strip():
                raise ValueError("RESEND_API_KEY is required when EMAIL_PROVIDER=resend and EMAIL_DRY_RUN=false")
            if not (self.email_from_address or "").strip():
                raise ValueError("EMAIL_FROM_ADDRESS is required when EMAIL_PROVIDER=resend and EMAIL_DRY_RUN=false")
        return self

    @property
    def emails_off(self) -> bool:
        """A copy for development that sends no real emails, so it may show the sign-up code on the page."""
        return self.env == "development" and self.email_dry_run

    @property
    def is_local(self) -> bool:
        return self.env.strip().lower() in {"development", "test"}

    @model_validator(mode="after")
    def _refuse_unsafe_deployment(self):
        if self.is_local:
            return self
        problems: list[str] = []
        if len(self.secret_key) < 32 or "change-me" in self.secret_key.lower():
            problems.append("SECRET_KEY must be a random value of at least 32 characters")
        if "minioadmin" in {self.minio_access_key, self.minio_secret_key}:
            problems.append("MINIO_ACCESS_KEY and MINIO_SECRET_KEY must not use the default login")
        if not self.pii_encryption_keys.strip():
            problems.append("PII_ENCRYPTION_KEYS is required")
        if self.auth_cookie_mode and not self.auth_cookie_secure:
            problems.append("COOKIE_SECURE must be true when AUTH_COOKIE_MODE is true")
        if self.expose_invite_token_in_response:
            problems.append("EXPOSE_INVITE_TOKEN_IN_RESPONSE must be false")
        if self.stripe_secret_key and not self.stripe_webhook_secret:
            problems.append("STRIPE_WEBHOOK_SECRET is required when STRIPE_SECRET_KEY is set")
        if problems:
            raise ValueError(
                f"Unsafe settings for ENV={self.env} (use ENV=development on your own computer): "
                + "; ".join(problems)
            )
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()

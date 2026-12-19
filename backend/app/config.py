"""Configuration loader for DEAL-MATE backend."""

from __future__ import annotations

import os
from pathlib import Path
from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
ENV_PATH = BACKEND_DIR / ".env"

if ENV_PATH.exists():
    load_dotenv(ENV_PATH, override=True)
else:
    load_dotenv()


def _clean_key(value: str | None) -> str | None:
    if not value:
        return None
    stripped = value.strip()
    if not stripped or stripped.startswith("your_") or "placeholder" in stripped.lower():
        return None
    return stripped


def load_groq_keys() -> list[str]:
    """Collect up to 3 configured Groq API keys in priority order."""
    keys: list[str] = []
    for env_name in ("GROQ_API_KEY_1", "GROQ_API_KEY_2", "GROQ_API_KEY_3"):
        val = _clean_key(os.getenv(env_name))
        if val and val not in keys:
            keys.append(val)

    csv_keys = os.getenv("GROQ_API_KEYS", "")
    for item in csv_keys.split(","):
        val = _clean_key(item)
        if val and val not in keys:
            keys.append(val)

    single = _clean_key(os.getenv("GROQ_API_KEY"))
    if single and single not in keys:
        keys.append(single)

    return keys[:3]


class Settings:
    """Application settings loaded from environment variables."""

    def __init__(self) -> None:
        self.groq_primary_model: str = os.getenv("GROQ_PRIMARY_MODEL", "openai/gpt-oss-120b")
        self.groq_fallback_model: str = os.getenv("GROQ_FALLBACK_MODEL", "openai/gpt-oss-20b")
        self.resend_api_key: str | None = _clean_key(os.getenv("RESEND_API_KEY"))
        self.resend_from_email: str = os.getenv("RESEND_FROM_EMAIL", "DEAL-MATE <onboarding@resend.dev>").strip()
        self.host: str = os.getenv("HOST", "127.0.0.1")
        self.port: int = int(os.getenv("PORT", "8000"))
        raw_origins = os.getenv(
            "CORS_ORIGINS",
            "http://localhost:5500,http://127.0.0.1:5500,http://localhost:8000,http://127.0.0.1:8000",
        )
        self.cors_origins: list[str] = [o.strip() for o in raw_origins.split(",") if o.strip()]

    @property
    def groq_keys(self) -> list[str]:
        return load_groq_keys()


settings = Settings()

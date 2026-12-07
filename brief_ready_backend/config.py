from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

ENV_PATH = Path(__file__).resolve().parent / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ENV_PATH, extra="ignore")

    gemini_api_key: str = ""
    llm_model: str = "gemini-2.5-flash"
    llm_timeout: float = 45.0
    max_request_chars: int = 8000
    rate_limit_per_minute: int = 10
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:5500,http://localhost:5500,null"
    max_questions: int = 8


@lru_cache
def get_settings() -> Settings:
    return Settings()
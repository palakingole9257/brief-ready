import asyncio
from typing import Protocol

from google import genai
from google.genai import errors, types

from .config import Settings
from .prompts import SYSTEM, user_message
from .schemas import LLMResult


class LLMError(Exception):
    def __init__(self, msg: str, timeout: bool = False):
        super().__init__(msg)
        self.timeout = timeout


class LLMClient(Protocol):
    async def extract(self, text: str, feedback: str | None = None) -> LLMResult: ...


class GeminiClient:
    """Structured Outputs = guaranteed JSON shaped like LLMResult's schema."""

    def __init__(self, s: Settings):
        self.model = s.llm_model
        self.timeout = s.llm_timeout
        self.client = genai.Client(api_key=s.gemini_api_key)

    async def extract(self, text: str, feedback: str | None = None) -> LLMResult:
        try:
            resp = await asyncio.wait_for(
                self.client.aio.models.generate_content(
                    model=self.model,
                    contents=user_message(text, feedback),
                    config=types.GenerateContentConfig(
                        system_instruction=SYSTEM,
                        response_mime_type="application/json",
                        response_schema=LLMResult,
                        max_output_tokens=4000,
                    ),
                ),
                timeout=self.timeout,
            )
        except asyncio.TimeoutError as e:
            raise LLMError("LLM timed out", timeout=True) from e
        except errors.APIError as e:
            raise LLMError(f"LLM error: {e.code} {e.message}") from e
        except Exception as e:
            raise LLMError(f"LLM error: {type(e).__name__}") from e

        if not resp.text:
            raise LLMError("LLM returned no structured output")

        return LLMResult.model_validate_json(resp.text)


# Alias kept so existing imports in main.py/pipeline.py work without edits
AnthropicClient = GeminiClient
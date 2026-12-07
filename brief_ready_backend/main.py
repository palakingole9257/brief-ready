import logging
import time
from collections import defaultdict, deque
from functools import lru_cache

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware

from . import pipeline
from .config import Settings, get_settings
from .llm import AnthropicClient, LLMClient, LLMError
from .schemas import AnalyzeRequest, AnalyzeResponse, RenderRequest, RenderResponse

logging.basicConfig(level=logging.INFO)  # never log request text; only ids and counts
app = FastAPI(title="BriefReady API", version="1.0")

_s = get_settings()
app.add_middleware(
    CORSMiddleware, allow_origins=[o.strip() for o in _s.cors_origins.split(",") if o.strip()],
    allow_methods=["POST", "GET"], allow_headers=["Content-Type"],
)

_hits: dict[str, deque] = defaultdict(deque)


def rate_limit(request: Request, s: Settings = Depends(get_settings)) -> None:
    fwd = request.headers.get("x-forwarded-for")  # Render sits behind a proxy
    ip = fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else "unknown")
    now, q = time.monotonic(), _hits[ip]
    while q and now - q[0] > 60:
        q.popleft()
    if len(q) >= s.rate_limit_per_minute:
        raise HTTPException(429, "Too many requests. Please wait a minute.")
    q.append(now)


@lru_cache
def get_llm() -> LLMClient:
    return AnthropicClient(get_settings())


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.post("/api/analyze", response_model=AnalyzeResponse, dependencies=[Depends(rate_limit)])
async def analyze(body: AnalyzeRequest, s: Settings = Depends(get_settings), llm: LLMClient = Depends(get_llm)):
    if len(body.text) > s.max_request_chars:
        raise HTTPException(413, f"Request too long (max {s.max_request_chars} characters).")
    try:
        return await pipeline.analyze(body.text, llm, s.max_questions)
    except LLMError as e:
        raise HTTPException(504 if e.timeout else 502, "The AI service is unavailable. Please try again.") from e


@app.post("/api/render", response_model=RenderResponse, dependencies=[Depends(rate_limit)])
def render(body: RenderRequest, s: Settings = Depends(get_settings)):
    """Rebuild brief, checklist and questions from edited items. No LLM call."""
    return pipeline.render(body.items, s.max_questions)

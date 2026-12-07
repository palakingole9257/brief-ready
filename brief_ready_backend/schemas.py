"""All data contracts. The frontend should mirror these (OpenAPI is auto-generated at /docs)."""
from typing import Literal

from pydantic import BaseModel, Field, field_validator

Category = Literal[
    "deliverable", "feature", "content", "design", "technical", "audience",
    "deadline", "budget", "responsibility", "constraint", "definition_of_done", "other",
]
Status = Literal["confirmed", "unclear", "missing"]
Impact = Literal["high", "medium", "low"]


# ---------- What the LLM must return (kept small on purpose) ----------
class LLMItem(BaseModel):
    category: Category
    title: str = Field(min_length=3, max_length=140)
    status: Status
    quote: str | None = Field(default=None, max_length=400)  # verbatim; null for "missing"
    explanation: str = Field(max_length=300)
    impact: Impact = "medium"
    question: str | None = Field(default=None, max_length=300)  # for unclear/missing only


class LLMResult(BaseModel):
    items: list[LLMItem] = Field(max_length=40)


# ---------- What the API returns ----------
class Evidence(BaseModel):
    quote: str          # text exactly as it appears in the original request
    start: int          # character offsets into original_text (for highlighting)
    end: int
    match: Literal["exact", "normalized", "fuzzy"]


class Item(BaseModel):
    id: str
    category: Category
    title: str
    status: Status
    impact: Impact = "medium"
    explanation: str = ""
    question: str | None = None
    evidence: Evidence | None = None
    verified: bool = True            # False = quote could not be found in the request
    source: Literal["llm", "rule", "user"] = "llm"
    answer: str | None = None        # client's answer; makes the item confirmed on /render


class Question(BaseModel):
    id: str
    item_id: str
    text: str
    impact: Impact
    priority: int                    # 1 = ask first


class ChecklistEntry(BaseModel):
    text: str
    item_id: str
    state: Literal["ready", "to_be_confirmed"]


class BriefSection(BaseModel):
    key: str
    label: str
    lines: list[str]                 # confirmed details only
    to_be_confirmed: list[str]       # unresolved fields


class VagueSpan(BaseModel):
    term: str
    start: int
    end: int
    dimension: str


class AnalyzeRequest(BaseModel):
    text: str

    @field_validator("text")
    @classmethod
    def _strip(cls, v: str) -> str:
        v = v.strip()
        if len(v) < 20:
            raise ValueError("Request is too short to analyse (min 20 characters).")
        return v


class RenderRequest(BaseModel):
    items: list[Item] = Field(max_length=60)


class RenderResponse(BaseModel):
    questions: list[Question]
    checklist: list[ChecklistEntry]
    brief_sections: list[BriefSection]
    brief_markdown: str


class AnalyzeResponse(RenderResponse):
    request_id: str
    original_text: str
    items: list[Item]
    vague_terms: list[VagueSpan]
    warnings: list[str]

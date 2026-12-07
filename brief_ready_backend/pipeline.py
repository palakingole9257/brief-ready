import logging
import uuid

from pydantic import ValidationError

from .brief import build_checklist, build_questions, build_sections, to_markdown
from .evidence import locate
from .llm import LLMClient
from .schemas import (AnalyzeResponse, Item, LLMResult, RenderResponse)
from .vague import find_vague, rule_item

log = logging.getLogger("briefready")


def _verify(res: LLMResult, text: str) -> tuple[list[Item], list[str]]:
    items, bad = [], []
    for li in res.items:
        ev = None
        if li.status != "missing":
            ev = locate(li.quote, text)
        status, verified, expl = li.status, True, li.explanation
        if li.status != "missing" and ev is None:
            bad.append(li.quote or "(no quote)")
            verified = False
            if status == "confirmed":
                status = "unclear"  # never show unverified claims as confirmed
            expl = "Quote could not be matched to the request. " + expl
        items.append(Item(id="", category=li.category, title=li.title, status=status, impact=li.impact,
                          explanation=expl, question=li.question, evidence=ev, verified=verified))
    return items, bad


async def _extract_verified(text: str, llm: LLMClient) -> tuple[list[Item], list[str]]:
    warnings: list[str] = []
    try:
        res = await llm.extract(text)
    except ValidationError as e:  # schema violation -> one retry with feedback
        res = await llm.extract(text, feedback=f"Output failed schema validation: {str(e)[:500]}")
    items, bad = _verify(res, text)
    if bad:  # one retry, only when evidence failed
        fb = "These quotes do not appear verbatim in the request. Copy exact text or use status missing/unclear:\n" + \
             "\n".join(f"- {q}" for q in bad[:10])
        try:
            res2 = await llm.extract(text, feedback=fb)
            items2, bad2 = _verify(res2, text)
            if len(bad2) < len(bad):
                items, bad = items2, bad2
        except ValidationError:
            pass
    if bad:
        warnings.append(f"{len(bad)} item(s) had quotes that could not be verified and are marked unverified.")
    return items, warnings


def _overlaps(a, b) -> bool:
    return a.start < b.end and a.end > b.start


def _finalise(items: list[Item]) -> list[Item]:
    for n, it in enumerate(items, 1):
        it.id = f"r{n}"
    return items


async def analyze(text: str, llm: LLMClient, max_questions: int) -> AnalyzeResponse:
    items, warnings = await _extract_verified(text, llm)

    spans = find_vague(text)
    for sp in spans:  # add rule-based flags the LLM did not cover
        covered = any(i.status == "unclear" and i.evidence and _overlaps(i.evidence, sp) for i in items)
        if not covered:
            items.append(rule_item(sp))
    _finalise(items)

    sections = build_sections(items)
    rid = uuid.uuid4().hex[:12]
    log.info("analyzed request_id=%s chars=%d items=%d warnings=%d", rid, len(text), len(items), len(warnings))
    return AnalyzeResponse(
        request_id=rid, original_text=text, items=items, vague_terms=spans, warnings=warnings,
        questions=build_questions(items, max_questions), checklist=build_checklist(items),
        brief_sections=sections, brief_markdown=to_markdown(sections),
    )


def render(items: list[Item], max_questions: int) -> RenderResponse:
    """No LLM. Called when the user edits statuses or pastes client answers; instant and free."""
    sections = build_sections(items)
    return RenderResponse(
        questions=build_questions(items, max_questions), checklist=build_checklist(items),
        brief_sections=sections, brief_markdown=to_markdown(sections),
    )

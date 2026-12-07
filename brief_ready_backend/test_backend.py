import asyncio

from app import pipeline
from app.evidence import locate
from app.schemas import LLMItem, LLMResult, Item
from app.vague import find_vague

TEXT = "Build me a modern website quickly. It needs a contact form."


def test_locate_exact_normalized_and_missing():
    assert locate("modern website", TEXT).match == "exact"
    ev = locate("BUILD  me a\nmodern website", "Build me a modern website")
    assert ev and ev.match == "normalized" and ev.quote == "Build me a modern website"
    assert locate("five pages", TEXT) is None


def test_vague_terms():
    assert {s.term.lower() for s in find_vague(TEXT)} == {"modern", "quickly"}


class FakeLLM:
    def __init__(self):
        self.calls = 0

    async def extract(self, text, feedback=None):
        self.calls += 1
        return LLMResult(items=[
            LLMItem(category="deliverable", title="Website", status="confirmed", quote="Build me a modern website", explanation="stated"),
            LLMItem(category="feature", title="Contact form", status="confirmed", quote="a contact form", explanation="stated"),
            LLMItem(category="deliverable", title="Five pages", status="confirmed", quote="five pages", explanation="invented"),
            LLMItem(category="deadline", title="Deadline", status="missing", impact="high", explanation="none given", question="What is the deadline?"),
        ])


def test_pipeline_end_to_end():
    llm = FakeLLM()
    r = asyncio.run(pipeline.analyze(TEXT, llm, 8))
    assert llm.calls == 2                                    # one retry for bad evidence
    five = next(i for i in r.items if i.title == "Five pages")
    assert five.status == "unclear" and not five.verified    # downgraded, never "confirmed"
    assert any(i.source == "rule" and "quickly" in i.title for i in r.items)
    assert "Five pages" not in r.brief_markdown.split("To be confirmed")[0]
    assert "To be confirmed: Deadline" in r.brief_markdown
    assert r.questions[0].impact == "high"


def test_render_with_client_answer():
    r = asyncio.run(pipeline.analyze(TEXT, FakeLLM(), 8))
    dl = next(i for i in r.items if i.category == "deadline")
    dl.answer = "15 January"
    out = pipeline.render(r.items, 8)
    assert "15 January (client answer)" in out.brief_markdown
    assert all(q.item_id != dl.id for q in out.questions)

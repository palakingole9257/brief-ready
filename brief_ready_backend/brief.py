"""Deterministic brief / checklist / question builder. No LLM here, so the brief can only
contain confirmed, verified information; everything else becomes 'To be confirmed'."""
from .schemas import BriefSection, ChecklistEntry, Item, Question

TBC = "To be confirmed"

SECTIONS = [
    ("deliverable", "Deliverables"), ("feature", "Features"), ("content", "Content"),
    ("design", "Design direction"), ("technical", "Technical requirements"),
    ("audience", "Audience"), ("deadline", "Timeline"), ("budget", "Budget"),
    ("responsibility", "Responsibilities"), ("constraint", "Constraints"),
    ("definition_of_done", "Definition of done"), ("other", "Other details"),
]
_IMPACT = {"high": 0, "medium": 1, "low": 2}
_CAT_RANK = {k: i for i, k in enumerate(
    ["deliverable", "deadline", "feature", "budget", "content", "responsibility", "definition_of_done"])}


def is_resolved(it: Item) -> bool:
    if it.answer and it.answer.strip():
        return True
    return it.status == "confirmed" and it.verified


def _effective(it: Item) -> Item:
    """A client answer turns an item into a confirmed one (source=user)."""
    if it.answer and it.answer.strip():
        return it.model_copy(update={"status": "confirmed", "source": "user", "verified": True})
    return it


def _line(it: Item) -> str:
    if it.source == "user":
        return f"{it.title}: {it.answer.strip()} (client answer)"  # type: ignore[union-attr]
    q = f' (request: "{it.evidence.quote}")' if it.evidence else ""
    return f"{it.title}{q}"


def build_sections(items: list[Item]) -> list[BriefSection]:
    items = [_effective(i) for i in items]
    out = []
    for key, label in SECTIONS:
        cat = [i for i in items if i.category == key]
        lines = [_line(i) for i in cat if i.status == "confirmed" and i.verified]
        tbc = [i.title for i in cat if not (i.status == "confirmed" and i.verified)]
        if key == "other" and not cat:
            continue
        out.append(BriefSection(key=key, label=label, lines=lines, to_be_confirmed=tbc))
    return out


def to_markdown(sections: list[BriefSection]) -> str:
    md = ["# Project Brief", ""]
    for s in sections:
        md.append(f"## {s.label}")
        md += [f"- {l}" for l in s.lines]
        md += [f"- {TBC}: {t}" for t in s.to_be_confirmed]
        if not s.lines and not s.to_be_confirmed:
            md.append(f"- {TBC}")
        md.append("")
    return "\n".join(md).strip() + "\n"


def build_checklist(items: list[Item]) -> list[ChecklistEntry]:
    items = [_effective(i) for i in items]
    out = []
    for i in items:
        if i.category not in ("deliverable", "feature", "content", "definition_of_done"):
            continue
        if i.status == "confirmed" and i.verified:
            out.append(ChecklistEntry(text=i.answer.strip() if i.source == "user" and i.answer else i.title,
                                      item_id=i.id, state="ready"))
        else:
            out.append(ChecklistEntry(text=f"{TBC}: {i.title}", item_id=i.id, state="to_be_confirmed"))
    return out


def build_questions(items: list[Item], limit: int) -> list[Question]:
    open_items = [i for i in items if not is_resolved(i)]
    open_items.sort(key=lambda i: (_IMPACT[i.impact], _CAT_RANK.get(i.category, 99)))
    qs = []
    for n, i in enumerate(open_items[:limit], 1):
        text = i.question or (
            f"Could you clarify: {i.title}?" if i.status == "unclear" else f"Can you tell us about: {i.title}?")
        qs.append(Question(id=f"q{n}", item_id=i.id, text=text, impact=i.impact, priority=n))
    return qs

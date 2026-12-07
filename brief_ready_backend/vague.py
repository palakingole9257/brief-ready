"""Deterministic vague-term detector. Runs alongside the LLM so common words are never missed."""
import re

from .schemas import Item, VagueSpan, Evidence

# dimension -> (category, impact, explanation, question template)
DIMENSIONS = {
    "design": ("design", "medium", "Subjective style word; different people picture different things.",
               'What does "{t}" mean here? Can you share 2-3 example sites or a brand guide?'),
    "time": ("deadline", "high", "No concrete date or timeframe.",
             'What exact date or timeframe do you mean by "{t}"?'),
    "scope": ("deliverable", "high", "Quantity or boundary of the work is not defined.",
              'Can you give a specific number or list for "{t}"?'),
    "quality": ("definition_of_done", "medium", "Quality standard is not measurable.",
                'How will we judge that it is "{t}" when it is finished?'),
    "budget": ("budget", "high", "No concrete budget figure.",
               'What budget range do you have in mind for "{t}"?'),
}

LEXICON: dict[str, str] = {
    **{t: "design" for t in ["modern", "clean", "simple", "minimal", "minimalist", "sleek", "nice",
                              "beautiful", "professional", "user-friendly", "intuitive", "fancy",
                              "attractive", "stylish", "elegant", "cool"]},
    **{t: "time" for t in ["asap", "quickly", "soon", "urgent", "urgently", "fast", "eventually",
                            "right away", "as soon as possible", "shortly", "in no time"]},
    **{t: "scope" for t in ["a few", "some", "several", "many", "etc", "and so on", "basic",
                             "small", "big", "large", "a couple", "various"]},
    **{t: "quality" for t in ["good", "high-quality", "robust", "scalable", "seamless", "powerful",
                               "smooth", "reliable", "efficient", "responsive"]},
    **{t: "budget" for t in ["cheap", "affordable", "low-cost", "reasonable price", "budget-friendly"]},
}

_PATTERN = re.compile(
    r"(?<![\w-])(" + "|".join(sorted(map(re.escape, LEXICON), key=len, reverse=True)) + r")(?![\w-])",
    re.IGNORECASE,
)


def find_vague(text: str) -> list[VagueSpan]:
    return [
        VagueSpan(term=m.group(1), start=m.start(1), end=m.end(1), dimension=LEXICON[m.group(1).lower()])
        for m in _PATTERN.finditer(text)
    ]


def rule_item(span: VagueSpan) -> Item:
    cat, impact, why, q = DIMENSIONS[span.dimension]
    return Item(
        id="", category=cat, title=f'Vague term: "{span.term}"', status="unclear", impact=impact,
        explanation=why, question=q.format(t=span.term),
        evidence=Evidence(quote=span.term, start=span.start, end=span.end, match="exact"),
        source="rule",
    )

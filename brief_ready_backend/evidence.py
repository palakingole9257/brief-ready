"""Evidence verification: every quote must be traceable to the original request."""
from difflib import SequenceMatcher

from .schemas import Evidence

_QUOTES = str.maketrans({"\u2018": "'", "\u2019": "'", "\u201c": '"', "\u201d": '"', "\u2013": "-", "\u2014": "-"})


def _norm(s: str) -> tuple[str, list[int]]:
    """Lowercase, collapse whitespace, straighten quotes; keep a map back to original offsets."""
    out: list[str] = []
    idx: list[int] = []
    prev_space = False
    for i, ch in enumerate(s):
        ch = ch.translate(_QUOTES)
        if ch.isspace():
            if prev_space or not out:
                continue
            ch, prev_space = " ", True
        else:
            prev_space = False
        for c in ch.lower():
            out.append(c)
            idx.append(i)
    return "".join(out), idx


def _ev(text: str, start: int, end: int, match: str) -> Evidence:
    return Evidence(quote=text[start:end], start=start, end=end, match=match)  # type: ignore[arg-type]


def locate(quote: str | None, text: str) -> Evidence | None:
    """Return evidence snapped to the ORIGINAL wording, or None if the quote isn't in the request."""
    if not quote or len(quote.strip()) < 3:
        return None
    q = quote.strip()
    i = text.find(q)
    if i >= 0:
        return _ev(text, i, i + len(q), "exact")
    nt, tmap = _norm(text)
    nq, _ = _norm(q)
    nq = nq.strip(" .,;:!?\"'")
    if len(nq) < 3:
        return None
    j = nt.find(nq)
    if j >= 0:
        return _ev(text, tmap[j], tmap[j + len(nq) - 1] + 1, "normalized")
    m = SequenceMatcher(None, nt, nq, autojunk=False).find_longest_match(0, len(nt), 0, len(nq))
    if m.size >= max(8, int(0.85 * len(nq))):
        return _ev(text, tmap[m.a], tmap[m.a + m.size - 1] + 1, "fuzzy")
    return None

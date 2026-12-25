"""The reviewed listings that ship with EngiMCP."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from .listing import Category, Listing

SERVERS = Path(__file__).parent / "servers"
ENGINEERING = {Category.CIVIL, Category.MECHANICAL, Category.ELECTRICAL, Category.ELECTRONICS,
               Category.ROBOTICS, Category.EMBEDDED, Category.AEROSPACE, Category.CHEMICAL,
               Category.ENVIRONMENTAL, Category.INDUSTRIAL, Category.CAD, Category.SIMULATION}
_ORDER = {"official": 0, "verified": 1, "unverified": 2}


@lru_cache(maxsize=1)
def load() -> tuple[Listing, ...]:
    found = []
    for file in sorted(SERVERS.glob("*.json")):
        listing = Listing.model_validate_json(file.read_text("utf-8"))
        if listing.id != file.stem:
            raise ValueError(f"{file.name}: the id must match the file name")
        found.append(listing)
    return tuple(sorted(found, key=lambda s: (
        _ORDER[s.trust], not ENGINEERING & set(s.categories), s.name.lower())))


def _score(listing: Listing, word: str) -> int:
    """How well one word fits. A name counts for more than a mention."""
    if word in listing.name.lower() or word in listing.id:
        return 8
    if any(word in str(x).lower() for x in (*listing.categories, *listing.tags)):
        return 5
    if any(word in t.lower() for t in listing.tools):
        return 4
    if word in listing.publisher.name.lower():
        return 3
    return 1 if word in listing.description.lower() else 0


def search(query: str = "", category: str | None = None) -> list[Listing]:
    """Every word must match somewhere. The best match comes first."""
    words = query.lower().split()[:10]
    scored = []
    for position, listing in enumerate(load()):
        if category and category not in listing.categories:
            continue
        scores = [_score(listing, w) for w in words]
        if all(scores):
            scored.append((-sum(scores), position, listing))
    return [listing for _, _, listing in sorted(scored, key=lambda s: s[:2])]

"""Live LeetCode stats merged into the local problem catalog.

Uses LeetCode's public but undocumented problem list endpoint. It can change or
block requests without notice, so results are cached and failures fall back to
the last good copy, then to the local catalog alone.

    python -m backend.seed.live_problems
"""
from __future__ import annotations

import json
import os
import time
import urllib.request
from pathlib import Path
from typing import NamedTuple

from backend.seed.problem_catalog import ProblemEntry, all_problems

API_URL = "https://leetcode.com/api/problems/all/"
CACHE_FILE = Path(__file__).with_name(".leetcode_cache.json")
TTL_SECONDS = 6 * 60 * 60
LEVELS = {1: "Easy", 2: "Medium", 3: "Hard"}


class LiveProblem(NamedTuple):
    entry: ProblemEntry
    live_difficulty: str | None = None
    acceptance: float | None = None  # percent
    paid_only: bool | None = None


class Snapshot(NamedTuple):
    problems: list[LiveProblem]
    source: str  # "live", "cache", "stale-cache" or "offline"
    fetched_at: float | None


def _download() -> dict:
    request = urllib.request.Request(API_URL, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(request, timeout=10) as response:
        return json.load(response)


def _parse(payload: dict) -> dict[str, dict]:
    stats = {}
    for item in payload["stat_status_pairs"]:
        stat = item["stat"]
        submitted = stat["total_submitted"]
        stats[stat["question__title_slug"]] = {
            "difficulty": LEVELS[item["difficulty"]["level"]],
            "acceptance": round(100 * stat["total_acs"] / submitted, 1) if submitted else None,
            "paid_only": item["paid_only"],
        }
    if not stats:
        raise ValueError("empty problem list")
    return stats


def _read_cache() -> dict | None:
    try:
        cache = json.loads(CACHE_FILE.read_text(encoding="utf-8"))
        return cache if {"fetched_at", "stats"} <= cache.keys() else None
    except (OSError, ValueError, AttributeError):
        return None


def load_stats(*, force: bool = False, fetch=_download) -> tuple[dict, str, float | None]:
    cache = _read_cache()
    if cache and not force and time.time() - cache["fetched_at"] < TTL_SECONDS:
        return cache["stats"], "cache", cache["fetched_at"]
    try:
        stats = _parse(fetch())
    except Exception as error:  # network, blocking or a changed response shape
        print(f"warning: live fetch failed: {error!r}")
        if cache:
            return cache["stats"], "stale-cache", cache["fetched_at"]
        return {}, "offline", None
    now = time.time()
    try:
        temporary = CACHE_FILE.with_suffix(".tmp")
        temporary.write_text(json.dumps({"fetched_at": now, "stats": stats}), encoding="utf-8")
        os.replace(temporary, CACHE_FILE)
    except OSError as error:
        print(f"warning: could not save cache: {error!r}")
    return stats, "live", now


def snapshot(**options) -> Snapshot:
    stats, source, fetched_at = load_stats(**options)
    problems = []
    for entry in all_problems():
        live = stats.get(entry.leetcode_slug)
        if live:
            problems.append(LiveProblem(entry, live["difficulty"], live["acceptance"], live["paid_only"]))
        else:
            problems.append(LiveProblem(entry))
    return Snapshot(problems, source, fetched_at)


def report(snap: Snapshot) -> dict:
    """What the live data says needs attention in the local catalog."""
    known = [p for p in snap.problems if p.live_difficulty]
    return {
        "source": snap.source,
        "matched": len(known),
        "unmatched": [p.entry.slug for p in snap.problems if not p.live_difficulty],
        "difficulty_mismatches": [
            (p.entry.slug, p.entry.difficulty, p.live_difficulty)
            for p in known if p.entry.difficulty != p.live_difficulty
        ],
        "premium": [p.entry.slug for p in known if p.paid_only],
    }


if __name__ == "__main__":
    print(json.dumps(report(snapshot()), indent=2))

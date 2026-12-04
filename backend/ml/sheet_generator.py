from __future__ import annotations

from collections import defaultdict, deque

DEFAULT_MASTERY = 0.35
DEFAULT_MINUTES = 30
MAX_PROBLEMS_PER_DAY = 4
MASTERED = 0.7
DIFFICULTY_RANK = {"Easy": 1, "Medium": 2, "Hard": 3}
GOAL_TOPICS = {"competitive_programming": {"graphs", "dynamic-programming", "math"}}


def topological_topics(topics: list[dict]) -> list[dict]:
    """Stable topological sort. Edges that would close a cycle are ignored."""
    by_slug = {topic["slug"]: topic for topic in topics}
    seen: set[str] = set()
    ordered: list[dict] = []

    def visit(slug: str) -> None:
        if slug in seen:
            return
        seen.add(slug)
        for prerequisite in by_slug[slug].get("prerequisites", []):
            if prerequisite in by_slug:
                visit(prerequisite)
        ordered.append(by_slug[slug])

    for topic in sorted(topics, key=lambda item: item.get("order_index", 0)):
        visit(topic["slug"])
    return ordered


def generate_day_plan(
    topics: list[dict],
    problems: list[dict],
    goal: str,
    timeline_days: int,
    daily_minutes: int,
    mastery: dict[str, float],
) -> list[dict]:
    """Create a day-by-day plan without scheduling a problem twice.

    - A topic unlocks once each prerequisite was started on an earlier day,
      is already mastered, or has no problems.
    - Focus rotates among unlocked topics: goal topics first, then least
      recently studied, then weakest.
    - Spare time is filled from other unlocked topics.
    - A problem longer than the daily budget is scheduled alone; the reported
      minutes then exceed the budget.
    """
    if daily_minutes <= 0:
        raise ValueError("daily_minutes must be positive")

    ordered = topological_topics(topics)
    position = {topic["slug"]: index for index, topic in enumerate(ordered)}
    # Only count prerequisites that come earlier, which breaks cycles.
    requires = {
        t["slug"]: [p for p in t.get("prerequisites", []) if p in position and position[p] < position[t["slug"]]]
        for t in ordered
    }

    grouped: dict[str, list[dict]] = defaultdict(list)
    seen_ids: set[str] = set()
    for problem in sorted(
        problems,
        key=lambda p: (DIFFICULTY_RANK.get(p.get("difficulty", "Easy"), 1), p.get("title", ""), str(p["id"])),
    ):
        if str(problem["id"]) not in seen_ids:
            seen_ids.add(str(problem["id"]))
            grouped[problem["topic"]].append(problem)
    queues = {slug: deque(grouped[slug]) for slug in position}

    started = {slug for slug in position if not queues[slug] or float(mastery.get(slug, DEFAULT_MASTERY)) >= MASTERED}
    last_focus: dict[str, int] = {}
    boosted = GOAL_TOPICS.get(goal, set())

    def priority(slug: str) -> tuple:
        return (
            slug not in boosted,
            last_focus.get(slug, 0),
            float(mastery.get(slug, DEFAULT_MASTERY)),
            position[slug],
        )

    plan: list[dict] = []
    for day in range(1, timeline_days + 1):
        remaining = [slug for slug in position if queues[slug]]
        if not remaining:
            break
        unlocked = sorted((s for s in remaining if all(p in started for p in requires[s])), key=priority)
        # Goal topics take priority but alternate with the rest, so others are not starved.
        if day % 3 == 0:
            others = [s for s in unlocked if s not in boosted]
            unlocked = others + [s for s in unlocked if s in boosted]
        focus = unlocked[0]

        selected: list[str] = []
        minutes = 0
        touched: set[str] = set()
        for slug in unlocked:
            queue = queues[slug]
            while queue and len(selected) < MAX_PROBLEMS_PER_DAY:
                cost = queue[0].get("estimated_minutes", DEFAULT_MINUTES)
                if selected and minutes + cost > daily_minutes:
                    break
                selected.append(str(queue.popleft()["id"]))
                minutes += cost
                touched.add(slug)

        started |= touched  # takes effect from the next day
        last_focus[focus] = day
        plan.append(
            {
                "day_number": day,
                "focus_topic": next(t["name"] for t in ordered if t["slug"] == focus),
                "estimated_minutes": minutes,
                "problem_ids": selected,
            }
        )
    return plan

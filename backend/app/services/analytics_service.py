from collections import Counter, defaultdict
from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from backend.app.models.problem import Problem
from backend.app.models.progress import UserProblemProgress
from backend.app.models.user_profile import UserProfile

DIFFICULTIES = ("Easy", "Medium", "Hard")
ACTIVITY_DAYS = 14
RECENT_LIMIT = 8


def _topic_mastery(progress: list[UserProblemProgress]) -> list[dict[str, Any]]:
    """Score per topic, averaged over the problems the user has a record for."""
    scores: defaultdict[str, list[float]] = defaultdict(list)
    solved: Counter[str] = Counter()
    for item in progress:
        topic = item.problem.topic if item.problem else None
        name = topic.name if topic else "Uncategorized"
        score = 0.0
        if item.status == "solved":
            solved[name] += 1
            # Only a missing score counts as full marks. A real 0 stays 0.
            score = 1.0 if item.last_score is None else item.last_score
        scores[name].append(score)
    return [
        {"topic": name, "mastery": round(sum(values) / len(values), 3), "solved": solved[name]}
        for name, values in sorted(scores.items())
    ]


def _solved_over_time(solved: list[UserProblemProgress]) -> list[dict[str, Any]]:
    activity = Counter(item.solved_at.date() for item in solved if item.solved_at)
    today = datetime.now(UTC).date()
    days = (today - timedelta(days=offset) for offset in reversed(range(ACTIVITY_DAYS)))
    return [{"date": day.isoformat(), "solved": activity[day]} for day in days]


def _live_streak(profile: UserProfile | None) -> int:
    """The stored streak, or 0 if neither today nor yesterday had activity."""
    if profile is None:
        return 0
    today = date.today()  # Same clock as the code that records the streak.
    alive = {today.isoformat(), (today - timedelta(days=1)).isoformat()}
    return profile.current_streak if profile.last_activity_date in alive else 0


def _badges(solved_count: int, longest_streak: int) -> list[dict[str, Any]]:
    rules = (
        (solved_count >= 1, "First Spark", "Solved your first problem"),
        (solved_count >= 10, "Double Digits", "Solved ten problems"),
        (longest_streak >= 7, "Seven-Day Signal", "Maintained a seven-day streak"),
    )
    return [
        {"name": name, "description": description, "unlocked": True}
        for earned, name, description in rules
        if earned
    ]


def build_analytics(database: Session, user_id: UUID) -> dict[str, Any]:
    progress = list(
        database.scalars(
            select(UserProblemProgress)
            .where(UserProblemProgress.user_id == user_id)
            .options(joinedload(UserProblemProgress.problem).joinedload(Problem.topic))
            .order_by(UserProblemProgress.updated_at.desc(), UserProblemProgress.id)
        )
    )
    profile = database.scalar(select(UserProfile).where(UserProfile.user_id == user_id))
    total = database.scalar(select(func.count(Problem.id)).where(Problem.is_active.is_(True)))

    statuses = Counter(item.status for item in progress)
    solved = [item for item in progress if item.status == "solved"]
    difficulty = Counter(item.problem.difficulty for item in solved if item.problem)
    longest_streak = profile.longest_streak if profile else 0

    return {
        "total_problems": total or 0,
        "solved_problems": len(solved),
        "in_progress_problems": statuses["in_progress"],
        "revisit_problems": statuses["revisit"],
        "xp": profile.xp if profile else 0,
        "level": profile.level if profile else 1,
        "current_streak": _live_streak(profile),
        "longest_streak": longest_streak,
        "solved_over_time": _solved_over_time(solved),
        "mastery_by_topic": _topic_mastery(progress),
        "difficulty_distribution": [
            {"difficulty": level, "count": difficulty[level]} for level in DIFFICULTIES
        ],
        "recent_activity": [
            {
                "title": item.problem.title,
                "status": item.status,
                "updated_at": item.updated_at.isoformat(),
            }
            for item in [row for row in progress if row.problem][:RECENT_LIMIT]
        ],
        "badges": _badges(len(solved), longest_streak),
    }

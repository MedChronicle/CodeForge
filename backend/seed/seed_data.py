"""Seed the local database with an editable learning catalog."""

from __future__ import annotations

import argparse

from sqlalchemy import select

from backend.app.core.config import get_settings
from backend.app.core.database import SessionLocal, init_db
from backend.app.core.security import hash_password
from backend.app.models import Problem, Resource, Topic, User, UserProfile
from backend.seed.catalog_engine import Catalog
from backend.seed.problem_catalog import PROBLEM_CATALOG
from backend.seed.resource_catalog import RESOURCE_CATALOG
from backend.seed.topic_catalog import NOTE_SECTIONS, TOPIC_CATALOG, notes_for_topic


LANGUAGES = ("python", "cpp", "java", "javascript", "go", "csharp", "kotlin")


def starter_templates(title: str) -> dict[str, str]:
    return {
        "python": f"# {title}\ndef solve(input_data):\n    # Parse the input according to the linked problem statement.\n    return None\n",
        "cpp": f"// {title}\n#include <bits/stdc++.h>\nusing namespace std;\n\nclass Solution {{\npublic:\n    void solve() {{\n        // Implement the invariant from your approach.\n    }}\n}};\n",
        "java": f"// {title}\nimport java.util.*;\n\nclass Solution {{\n    public void solve() {{\n        // Implement the invariant from your approach.\n    }}\n}}\n",
        "javascript": f"// {title}\nfunction solve(input) {{\n  // Parse input and maintain a clear invariant.\n  return null;\n}}\n",
        "go": f"// {title}\npackage main\n\nfunc solve(input []int) int {{\n\t// Implement the invariant from your approach.\n\treturn 0\n}}\n",
        "csharp": f"// {title}\nusing System;\n\npublic class Solution\n{{\n    public void Solve()\n    {{\n        // Implement the invariant from your approach.\n    }}\n}}\n",
        "kotlin": f"// {title}\nclass Solution {{\n    fun solve(input: IntArray): Int {{\n        // Implement the invariant from your approach.\n        return 0\n    }}\n}}\n",
    }


def approach_explanations(title: str, topic: str) -> dict[str, str]:
    base = (
        f"For {title}, first restate the input and output in your own words. "
        f"Use the {topic.replace('-', ' ')} invariant, test an empty and smallest input, "
        "then account for duplicate values and boundary indices. Record the time and space complexity before coding."
    )
    return {language: base for language in LANGUAGES}


def validate_catalogs() -> None:
    """Fail before touching the database if the catalogs are inconsistent."""
    Catalog.from_dicts(TOPIC_CATALOG, NOTE_SECTIONS)
    known = {data["slug"] for data in TOPIC_CATALOG}
    unknown = (set(PROBLEM_CATALOG) | set(RESOURCE_CATALOG)) - known
    if unknown:
        raise ValueError(f"unknown topic slugs: {sorted(unknown)}")
    slugs = [entry[2] for entries in PROBLEM_CATALOG.values() for entry in entries]
    duplicates = sorted({slug for slug in slugs if slugs.count(slug) > 1})
    if duplicates:
        raise ValueError(f"duplicate problem slugs: {duplicates}")


def popularity(difficulty: str, company_count: int) -> float:
    bonus = {"Medium": 0.08, "Hard": 0.12}.get(difficulty, 0)
    return round(min(0.98, 0.48 + company_count * 0.06 + bonus), 2)


def seed(*, dry_run: bool = False, promote_admin: bool = False) -> dict[str, int]:
    """Upsert the catalogs in one transaction.

    dry_run rolls back all row changes (init_db still runs).
    promote_admin allows an existing non-admin account to be made admin.
    """
    validate_catalogs()
    init_db()
    database = SessionLocal()
    try:
        topics_by_slug: dict[str, Topic] = {}
        for data in TOPIC_CATALOG:
            topic = database.scalar(select(Topic).where(Topic.slug == data["slug"]))
            if topic is None:
                topic = Topic(slug=data["slug"], name=data["name"])
                database.add(topic)
            topic.name = data["name"]
            topic.order_index = data["order_index"]
            topic.color = data["color"]
            topic.prerequisites = data["prerequisites"]
            topic.description = data["description"]
            topic.notes_markdown = notes_for_topic(data["slug"], data["name"])
            topic.is_active = True
            database.flush()
            topics_by_slug[topic.slug] = topic

        problem_count = 0
        for topic_slug, entries in PROBLEM_CATALOG.items():
            topic = topics_by_slug[topic_slug]
            for title, difficulty, slug, tags, companies, minutes in entries:
                problem = database.scalar(select(Problem).where(Problem.slug == slug))
                if problem is None:
                    problem = Problem(slug=slug, topic_id=topic.id, title=title, difficulty=difficulty)
                    database.add(problem)
                problem.topic_id = topic.id
                problem.title = title
                problem.difficulty = difficulty
                problem.tags = tags
                problem.companies = companies
                problem.external_url = f"https://leetcode.com/problems/{slug}/"
                problem.estimated_minutes = minutes
                problem.prerequisites = topic.prerequisites
                problem.starter_templates = starter_templates(title)
                problem.approach_explanations = approach_explanations(title, topic_slug)
                problem.popularity_score = popularity(difficulty, len(companies))
                problem.is_active = True
                problem_count += 1

        resource_count = 0
        for topic_slug, resources in RESOURCE_CATALOG.items():
            topic = topics_by_slug[topic_slug]
            for title, channel, url in resources:
                resource = database.scalar(
                    select(Resource).where(Resource.topic_id == topic.id, Resource.title == title)
                )
                if resource is None:
                    resource = Resource(topic_id=topic.id, title=title, channel=channel, url=url)
                    database.add(resource)
                resource.channel = channel
                resource.url = url
                resource.kind = "video" if "youtube" in url else "guide"
                resource.description = f"A curated {resource.kind} resource for {topic.name}. AlgoForge does not claim endorsement."
                resource_count += 1

        settings = get_settings()
        admin = database.scalar(select(User).where(User.email == settings.admin_email.lower()))
        if admin is None:
            admin = User(
                email=settings.admin_email.lower(),
                password_hash=hash_password(settings.admin_password),
                display_name="AlgoForge Admin",
                is_admin=True,
            )
            database.add(admin)
            database.flush()
            database.add(UserProfile(user_id=admin.id, onboarding_complete=True, goal="placements"))
        elif not admin.is_admin:
            if not promote_admin:
                raise RuntimeError(
                    "An account with the admin email exists but is not an admin. "
                    "Check who owns it, then rerun with --promote-admin."
                )
            admin.is_admin = True
        if dry_run:
            database.flush()
        counts = {"topics": len(topics_by_slug), "problems": problem_count, "resources": resource_count}
        database.rollback() if dry_run else database.commit()
        return counts
    except Exception:
        database.rollback()
        raise
    finally:
        database.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="run without saving rows")
    parser.add_argument("--promote-admin", action="store_true", help="make an existing account admin")
    print(seed(**vars(parser.parse_args())))

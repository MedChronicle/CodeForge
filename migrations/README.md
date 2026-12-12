# AlgoForge database migrations

Schema changes are managed with [Alembic](https://alembic.sqlalchemy.org/).
The database URL comes from `DATABASE_URL` through `backend/app/core/config.py`,
so migrations always target the same database as the API.

Run every command from the repository root (where `alembic.ini` lives).

## Everyday commands

| Task | Command |
|---|---|
| Apply all pending migrations | `alembic upgrade head` |
| Create a migration from model changes | `alembic revision --autogenerate -m "add streak column"` |
| Undo the latest migration | `alembic downgrade -1` |
| Show the current version | `alembic current` |
| Show the history | `alembic history --verbose` |
| Check that models and database match | `alembic check` |
| Print the SQL instead of running it | `alembic upgrade head --sql` |

## Making a change

1. Edit the model in `backend/app/models/`.
2. Run `alembic revision --autogenerate -m "short description"`.
3. **Read the new file in `versions/`.** Autogenerate cannot detect renamed
   columns (it drops and re-adds them, losing data), and it may miss some changes.
4. Run `alembic upgrade head`, then `alembic downgrade -1` and `upgrade head`
   again to prove both directions work.
5. Commit the migration together with the model change.

Never edit a migration that has already been applied elsewhere. Add a new one.

## First-time setup

**New database:** run `alembic upgrade head`.

**First migration ever (no files in `versions/` yet):** run
`alembic revision --autogenerate -m "initial schema"` against an *empty*
database, check the file, and commit it.

**Existing development database created by `create_all()`:** tables already
exist, so do not run the initial migration. Mark the database as up to date:

    alembic stamp head

## Deployment

- Run `alembic upgrade head` **before** starting the API (a release step, or an
  entrypoint script), not from inside several API workers at once.
- Disable `init_db()` in production, so `create_all()` cannot create tables
  that migrations do not know about.
- Take a backup before migrations that drop or change columns.
- Prefer backward-compatible steps (add a column, deploy, then remove the old
  one in a later release) so old and new API versions can both run during a deploy.

## SQLite notes

SQLite cannot change most columns in place, so `env.py` turns on batch mode
for it: Alembic copies the table, changes it and swaps it. Give constraints
names (SQLAlchemy `MetaData(naming_convention=...)`) if batch migrations
complain about unnamed constraints.

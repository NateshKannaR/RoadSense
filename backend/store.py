import os
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import JSON, String, create_engine, inspect, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column

SERVERLESS = os.getenv("ROADPATCH_SERVERLESS") == "1"
database_url = os.getenv("ROADPATCH_DATABASE_URL")
if database_url:
    url = make_url(database_url)
    if url.drivername not in {"postgres", "postgresql", "postgresql+psycopg"}:
        raise ValueError("ROADPATCH_DATABASE_URL must be a PostgreSQL URL.")
    engine = create_engine(url.set(drivername="postgresql+psycopg"), pool_pre_ping=True)
elif SERVERLESS:
    engine = None
else:
    db_path = os.getenv(
        "ROADPATCH_DB", str(Path(__file__).resolve().parents[1] / "roadpatch.sqlite")
    )
    engine = create_engine(f"sqlite:///{db_path}", connect_args={"timeout": 20})

PERSISTENT = engine is not None


class Base(DeclarativeBase):
    pass


class Entry(Base):
    __tablename__ = "entries"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    category: Mapped[str] = mapped_column(String, index=True)
    data: Mapped[dict] = mapped_column(JSON)
    updated_at: Mapped[str | None] = mapped_column(String, nullable=True)


class SchemaMigration(Base):
    __tablename__ = "schema_migrations"
    version: Mapped[str] = mapped_column(String, primary_key=True)
    applied_at: Mapped[str] = mapped_column(String)


def run_migrations(target_engine):
    """Apply idempotent schema migrations for SQLite and PostgreSQL."""
    with target_engine.begin() as conn:
        Base.metadata.create_all(conn)
        existing_cols = {col["name"] for col in inspect(conn).get_columns("entries")}
        if "updated_at" not in existing_cols:
            conn.execute(text("ALTER TABLE entries ADD COLUMN updated_at VARCHAR"))
        applied = conn.execute(
            select(SchemaMigration.version).where(
                SchemaMigration.version == "0001_entries_updated_at"
            )
        ).first()
        if not applied:
            conn.execute(
                text(
                    "INSERT INTO schema_migrations (version, applied_at) VALUES (:v, :t)"
                ),
                {
                    "v": "0001_entries_updated_at",
                    "t": datetime.now(timezone.utc).isoformat(),
                },
            )


if database_url:
    with engine.begin() as connection:
        connection.execute(text("SELECT pg_advisory_xact_lock(1813057117)"))
    run_migrations(engine)
elif PERSISTENT:
    run_migrations(engine)


def put(identifier, category, data):
    if not PERSISTENT:
        return
    with Session(engine) as session:
        session.merge(
            Entry(
                id=identifier,
                category=category,
                data=data,
                updated_at=datetime.now(timezone.utc).isoformat(),
            )
        )
        session.commit()


def get(identifier, category):
    if not PERSISTENT:
        return None
    with Session(engine) as session:
        entry = session.get(Entry, identifier)
        return entry.data if entry and entry.category == category else None


def all_in(category):
    if not PERSISTENT:
        return []
    with Session(engine) as session:
        return [
            row.data
            for row in session.scalars(select(Entry).where(Entry.category == category))
        ]

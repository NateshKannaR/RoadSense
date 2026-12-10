import os
from pathlib import Path

from sqlalchemy import JSON, String, create_engine, select
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column

db_path = os.getenv(
    "ROADPATCH_DB", str(Path(__file__).resolve().parents[1] / "roadpatch.sqlite")
)
engine = create_engine(f"sqlite:///{db_path}", connect_args={"timeout": 20})


class Base(DeclarativeBase):
    pass


class Entry(Base):
    __tablename__ = "entries"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    category: Mapped[str] = mapped_column(String, index=True)
    data: Mapped[dict] = mapped_column(JSON)


Base.metadata.create_all(engine)


def put(identifier, category, data):
    with Session(engine) as session:
        session.merge(Entry(id=identifier, category=category, data=data))
        session.commit()


def get(identifier, category):
    with Session(engine) as session:
        entry = session.get(Entry, identifier)
        return entry.data if entry and entry.category == category else None


def all_in(category):
    with Session(engine) as session:
        return [
            row.data
            for row in session.scalars(select(Entry).where(Entry.category == category))
        ]

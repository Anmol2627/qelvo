import os
import time
import uuid
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from sqlalchemy import JSON, ForeignKey, UniqueConstraint, create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

load_dotenv()
load_dotenv(".env.supabase")
Path(".data").mkdir(exist_ok=True)
URL = os.getenv("DATABASE_URL") or "sqlite:///.data/qelvo.db"
HOSTED = os.getenv("HOSTED") == "true"
if HOSTED and not os.getenv("PUBLIC_ORIGIN") and os.getenv("RENDER_EXTERNAL_URL"):
    os.environ["PUBLIC_ORIGIN"] = os.environ["RENDER_EXTERNAL_URL"].rstrip("/")
AUTH = os.getenv("SUPABASE_URL", "").rstrip("/")
PUBLIC = os.getenv("SUPABASE_PUBLISHABLE_KEY", "")
if (
    bool(AUTH) != bool(PUBLIC)
    or HOSTED
    and (
        not AUTH
        or not URL.startswith("postgresql")
        or not os.getenv("PUBLIC_ORIGIN", "").startswith("https://")
    )
):
    raise RuntimeError("Incomplete hosted configuration")

engine = create_engine(
    URL,
    connect_args={"options": "-c search_path=qelvo"}
    if URL.startswith("postgres")
    else {},
    pool_pre_ping=True,
    echo=False,
    hide_parameters=True,
)
Session = sessionmaker(engine, expire_on_commit=False)
if URL.startswith("sqlite"):

    @event.listens_for(engine, "connect")
    def prepare(conn: Any, _: Any) -> None:
        conn.execute("PRAGMA foreign_keys=ON")
        conn.execute("PRAGMA busy_timeout=10000")
        conn.execute("PRAGMA journal_mode=WAL")


def uid() -> str:
    return uuid.uuid4().hex


class Base(DeclarativeBase):
    id: Mapped[str] = mapped_column(primary_key=True, default=uid)
    created: Mapped[float] = mapped_column(default=time.time)


class User(Base):
    __tablename__ = "profiles"
    email: Mapped[str] = mapped_column(unique=True)
    password: Mapped[str | None]


class Login(Base):
    __tablename__ = "sessions"
    user: Mapped[str] = mapped_column(ForeignKey("profiles.id", ondelete="CASCADE"))
    expires: Mapped[float]


class Space(Base):
    __tablename__ = "workspaces"
    owner: Mapped[str] = mapped_column(ForeignKey("profiles.id", ondelete="CASCADE"))
    name: Mapped[str]


class Member(Base):
    __tablename__ = "members"
    __table_args__ = (UniqueConstraint("space", "user"),)
    space: Mapped[str] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    user: Mapped[str] = mapped_column(ForeignKey("profiles.id", ondelete="CASCADE"))
    role: Mapped[str]


class Project(Base):
    __tablename__ = "projects"
    space: Mapped[str] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str]


class Entry(Base):
    """Project resources share the same scoped lookup and deletion path."""

    __tablename__ = "entries"
    project: Mapped[str] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[str] = mapped_column(index=True)
    name: Mapped[str]
    data: Mapped[dict] = mapped_column(JSON)
    raw: Mapped[bytes | None]
    state: Mapped[str] = mapped_column(default="ready")
    error: Mapped[str | None]
    fingerprint: Mapped[str | None] = mapped_column(index=True)


class Conversation(Base):
    __tablename__ = "conversations"
    project: Mapped[str] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), index=True
    )
    owner: Mapped[str] = mapped_column(
        ForeignKey("profiles.id", ondelete="CASCADE"), index=True
    )
    pipeline: Mapped[str] = mapped_column(
        ForeignKey("entries.id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str]
    updated: Mapped[float] = mapped_column(default=time.time)
    revision: Mapped[int] = mapped_column(default=1)
    turns: Mapped[list[dict]] = mapped_column(JSON)


class Job(Base):
    __tablename__ = "jobs"
    entry: Mapped[str] = mapped_column(
        ForeignKey("entries.id", ondelete="CASCADE"), unique=True
    )
    lease: Mapped[float] = mapped_column(index=True, default=0.0)
    attempts: Mapped[int] = mapped_column(default=0)
    ticket: Mapped[str] = mapped_column(default="")


class Deployment(Base):
    __tablename__ = "deployments"
    pipeline: Mapped[str] = mapped_column(
        ForeignKey("entries.id", ondelete="CASCADE"), index=True
    )
    key_hash: Mapped[str | None]
    quota: Mapped[int]
    used: Mapped[int] = mapped_column(default=0)
    active: Mapped[bool] = mapped_column(default=True)


class Usage(Base):
    __tablename__ = "usage_records"
    deployment: Mapped[str] = mapped_column(
        ForeignKey("deployments.id", ondelete="CASCADE"), index=True
    )
    pipeline: Mapped[str]
    ms: Mapped[float]
    tokens: Mapped[int]
    ok: Mapped[bool]


def migrate() -> None:
    with engine.begin() as conn:
        if engine.dialect.name == "postgresql":
            conn.execute(text("SELECT pg_advisory_xact_lock(812422)"))
            conn.execute(text("CREATE SCHEMA IF NOT EXISTS qelvo"))
            conn.execute(text("REVOKE ALL ON SCHEMA qelvo FROM PUBLIC"))
        Base.metadata.create_all(conn)
        if engine.dialect.name == "postgresql":
            for table in Base.metadata.sorted_tables:
                conn.execute(
                    text(f'ALTER TABLE "{table.name}" ENABLE ROW LEVEL SECURITY')
                )
                conn.execute(text(f'REVOKE ALL ON TABLE "{table.name}" FROM PUBLIC'))


if __name__ == "__main__":
    migrate()

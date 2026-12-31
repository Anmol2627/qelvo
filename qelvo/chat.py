"""Private, version-pinned conversations. Commit only completed turns."""

import json
import re
import time
from collections.abc import Iterator
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, StrictBool
from sqlalchemy import select, update
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session as DB
from sqlalchemy.orm import defer

from . import providers
from .auth import access, identity, project, session
from .db import Conversation, Entry, Project, Session, User
from .engine import Config, terms
from .insights import overview
from .service import load_index, resource

router = APIRouter(prefix="/api/projects/{pid}/chats")


class Ask(BaseModel):
    pipeline: str
    thread: str = ""
    revision: int = Field(0, ge=0)
    question: str = Field("", max_length=800)
    summary: str = Field("", max_length=64)
    provider: Literal["Extractive", "Gemini", "Groq", "OpenRouter"] = "Extractive"
    model: str = Field("", max_length=160)
    consent: StrictBool = False
    context: StrictBool = True


class Rating(BaseModel):
    revision: int
    turn: int = Field(ge=0)
    feedback: Literal["helpful", "incorrect", "unsupported", ""]


def owned(db: DB, p: Project, user: User, cid: str) -> Conversation:
    chat = db.scalar(
        select(Conversation).where(
            Conversation.project == p.id,
            Conversation.owner == user.id,
            Conversation.id == cid,
        )
    )
    if chat is None:
        raise HTTPException(404, "Chat unavailable")
    return chat


def describe(chat: Conversation) -> dict:
    return dict(
        id=chat.id,
        title=chat.title,
        pipeline=chat.pipeline,
        revision=chat.revision,
        updated=chat.updated,
    )


@router.get("")
def history(
    p: Project = Depends(project),
    user: User = Depends(identity),
    db: DB = Depends(session),
) -> list[dict]:
    rows = db.scalars(
        select(Conversation)
        .options(defer(Conversation.turns))
        .where(Conversation.project == p.id, Conversation.owner == user.id)
        .order_by(Conversation.updated.desc())
    )
    return [describe(c) for c in rows]


@router.get("/{cid}")
def detail(
    cid: str,
    p: Project = Depends(project),
    user: User = Depends(identity),
    db: DB = Depends(session),
) -> dict:
    chat = owned(db, p, user, cid)
    return dict(**describe(chat), turns=chat.turns)


@router.delete("/{cid}")
def remove(
    cid: str,
    p: Project = Depends(project),
    user: User = Depends(identity),
    db: DB = Depends(session),
) -> bool:
    db.delete(owned(db, p, user, cid))
    db.commit()
    return True


def change(db: DB, chat: Conversation, revision: int, turns: list[dict]) -> None:
    changed = db.scalar(
        update(Conversation)
        .where(Conversation.id == chat.id, Conversation.revision == revision)
        .values(turns=turns, updated=time.time(), revision=revision + 1)
        .returning(Conversation.id)
    )
    if not changed:
        raise HTTPException(409, "This chat changed. Reopen it before continuing.")


@router.post("/{cid}/feedback")
def rate(
    cid: str,
    body: Rating,
    p: Project = Depends(project),
    user: User = Depends(identity),
    db: DB = Depends(session),
) -> dict:
    chat = owned(db, p, user, cid)
    if body.turn >= len(chat.turns):
        raise HTTPException(404, "Answer unavailable")
    turns = chat.turns.copy()
    turns[body.turn] = {**turns[body.turn], "feedback": body.feedback}
    change(db, chat, body.revision, turns)
    db.commit()
    return describe(chat)


def highlights(db: DB, pipe: Entry, cfg: Config, scope: str) -> list[dict]:
    hits = []
    for eid in pipe.data["documents"]:
        if scope not in ("*", eid):
            continue
        doc = resource(db, pipe.project, eid, "document")
        if cfg.source and cfg.source != doc.name:
            continue
        profile = doc.data.get("overview") or overview(doc.data["sections"])
        for row in profile["excerpts"][: (2 if scope == "*" else 6)]:
            hits.append(
                dict(
                    document=eid,
                    name=doc.name,
                    page=row["page"],
                    heading=row["heading"],
                    text=row["text"],
                )
            )
    if not hits:
        raise HTTPException(422, "Choose a file included in this pipeline.")
    return hits


def contextualize(q: str, turns: list[dict]) -> str:
    if not turns or not re.search(
        r"(?i)\b(it|its|those|these|their|they|that|this|them)\b|^(and|what about|how about)\b|^(why|when|how long|how much)\s*[?!.]*$",
        q,
    ):
        return q
    prev = turns[-1]
    if prev.get("summary") or prev.get("feedback") in {"incorrect", "unsupported"}:
        return q
    # Carry the common subject, leaving alternatives such as standard/express to the new query.
    topic = (prev.get("search") or prev["question"]).rstrip("?.! ")
    tokens = topic.split()
    shared = terms(topic) & terms(prev["answer"])
    subject = [w for w in tokens if terms(w) & shared]
    if re.match(r"(?i)^(and|what about|how about)\b", q) and subject:
        topic = subject[-1]
    return (q.rstrip("?.! ") + " " + topic)[:800]


def line(**event: object) -> str:
    return json.dumps(event) + "\n"


@router.post("/ask")
def ask(
    body: Ask,
    p: Project = Depends(project),
    user: User = Depends(identity),
    db: DB = Depends(session),
) -> StreamingResponse:
    pipe = resource(db, p.id, body.pipeline, "pipeline")
    if pipe.state != "ready":
        raise HTTPException(409, "Wait for indexing to finish.")
    chat = owned(db, p, user, body.thread) if body.thread else None
    if chat and (chat.pipeline != pipe.id or chat.revision != body.revision):
        raise HTTPException(409, "Reopen the current chat or start a new one.")
    turns = chat.turns if chat else []
    if len(turns) >= 40:
        raise HTTPException(409, "This chat has 40 answers. Start a new chat.")
    cfg = Config(**pipe.data["config"])
    remote = body.provider != "Extractive"
    key = ""
    if remote:
        if not body.consent:
            raise HTTPException(
                422, "Confirm sending the selected context to the provider."
            )
        key = providers.project_key(db, p.id, body.provider, body.model)
        cfg = cfg.model_copy(update=dict(provider=body.provider, llm=body.model))
    question = body.question.strip()
    history = []
    if body.summary:
        sources = highlights(db, pipe, cfg, body.summary)
        question = (
            "Summarize "
            + ("the collection" if body.summary == "*" else sources[0]["name"])
            + " from these excerpts."
        )
        search = ""
        answer = "\n\n".join(f"{s['text']} [{i}]" for i, s in enumerate(sources, 1))
    else:
        if not question:
            raise HTTPException(422, "Enter a question.")
        search = contextualize(question, turns) if body.context else question
        if body.context:
            history = [
                dict(question=t["question"], answer=t["answer"][:800])
                for t in turns[-3:]
                if t["feedback"] not in ("incorrect", "unsupported")
            ]
        result = load_index(resource(db, p.id, pipe.data["index"], "index")).query(
            search, cfg
        )
        sources = [
            {k: s[k] for k in ("name", "document", "page", "heading", "text")}
            for s in result["sources"]
        ]
        answer = result["answer"]
    pid, owner = p.id, user.id
    db.rollback()

    def events() -> Iterator[str]:
        final = answer
        try:
            if remote and sources:
                final = ""
                for token in providers.stream_answer(
                    key, cfg, question, [s["text"] for s in sources], history
                ):
                    final += token
                    if len(final) > 32000:
                        raise HTTPException(502, "Answer exceeded the chat limit.")
                    yield line(delta=token)
                if not final.strip():
                    raise HTTPException(502, "Provider returned an empty answer.")
            turn = dict(
                question=question,
                answer=final,
                sources=sources,
                feedback="",
                summary=body.summary,
                search=search,
                provider=body.provider,
                model=body.model if remote else "",
            )
            # Recheck access after the external stream. Never recreate a deleted thread.
            with Session() as write:
                project_row = write.get(Project, pid)
                actor = write.get(User, owner)
                if not project_row or not actor:
                    raise HTTPException(404, "Project unavailable")
                access(write, actor, project_row.space, write=True)
                resource(write, pid, body.pipeline, "pipeline")
                if body.thread:
                    saved = owned(write, project_row, actor, body.thread)
                    change(write, saved, body.revision, [*turns, turn])
                else:
                    saved = Conversation(
                        project=pid,
                        owner=owner,
                        pipeline=body.pipeline,
                        title=question[:80],
                        turns=[turn],
                    )
                    write.add(saved)
                write.commit()
                yield line(chat=describe(saved), turn=turn)
        except HTTPException as exc:
            yield line(error=exc.detail)
        except SQLAlchemyError:
            yield line(
                error="Unable to save this answer. Reopen the chat and try again."
            )

    return StreamingResponse(
        events(), media_type="application/x-ndjson", headers={"X-Accel-Buffering": "no"}
    )

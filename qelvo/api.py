import hashlib
import os
import time
import uuid
from collections import defaultdict, deque
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import (
    APIRouter,
    Depends,
    FastAPI,
    HTTPException,
    Request,
    Response,
    UploadFile,
)
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, StrictBool
from sqlalchemy import delete, select
from sqlalchemy.orm import Session as DB

from . import auth, demo, lab, providers, publish
from .auth import Name, project, session
from .db import AUTH, PUBLIC, Entry, Job, Project, migrate
from .engine import Index, split
from .parse import EXTENSIONS
from .service import Config, corpus, entries, execute, load_index, resource, save


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    migrate()
    yield


app = FastAPI(title="Qelvo API", lifespan=lifespan)
app.include_router(auth.router)
routes = APIRouter(prefix="/api/projects/{pid}")
limit = int(os.getenv("UPLOAD_MB", "5")) * 1024**2
rates: dict[tuple, deque] = defaultdict(deque)


@app.middleware("http")
async def guard(request: Request, call_next: Callable) -> Response:
    origin = request.headers.get("origin")
    if (
        request.method != "GET"
        and origin
        and origin
        not in {
            os.getenv("PUBLIC_ORIGIN", "http://localhost:8000"),
            str(request.base_url).rstrip("/"),
        }
    ):
        return JSONResponse({"detail": "Unexpected origin"}, 403)
    if request.method in ("POST", "PUT", "PATCH"):
        if (
            "content-length" not in request.headers
            or int(request.headers["content-length"]) > limit + 8192
        ):
            return JSONResponse({"detail": "Request exceeds size limit"}, 413)
        path = request.url.path
        group = path if path in ("/api/session", "/api/demo") else "write"
        rate = rates[(request.client.host if request.client else "", group)]
        now = time.monotonic()
        while rate and rate[0] < now - 60:
            rate.popleft()
        if len(rate) >= (15 if group != "write" else 100):
            return JSONResponse(
                {"detail": "Rate limit reached. Retry in a minute."}, 429
            )
        rate.append(now)
    response = await call_next(request)
    response.headers.update(
        {
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "DENY",
            "Referrer-Policy": "no-referrer",
            "X-Request-ID": uuid.uuid4().hex,
            "Cache-Control": "no-store",
        }
    )
    return response


@app.exception_handler(RequestValidationError)
async def invalid(request: Request, error: RequestValidationError) -> JSONResponse:
    e = error.errors()[0]
    return JSONResponse({"detail": f"{e['loc'][-1]}: {e['msg']}"}, 422)


@app.get("/api/settings")
def settings() -> dict:
    return dict(
        url=AUTH,
        key=PUBLIC,
        google=os.getenv("GOOGLE_OAUTH") == "true",
        config=Config().model_dump(),
        upload=limit,
    )


def summary(e: Entry, detail: bool = False) -> dict:
    data = e.data.copy()
    if e.kind == "document" and e.state == "ready" and "overview" not in data:
        from .insights import overview

        data["overview"] = overview(data["sections"])
    if e.kind == "provider":
        data.pop("secret", None)
    if e.kind == "pipeline":
        data["config"] = Config(**data["config"]).model_dump()
    if e.kind == "document" and not detail:
        data.pop("sections", None)
    if e.kind == "run" and not detail:
        data.pop("dataset", None)
        data["trials"] = [
            {k: v for k, v in t.items() if k != "rows"} for t in data["trials"]
        ]
    return dict(
        id=e.id,
        name=e.name,
        kind=e.kind,
        created=e.created,
        state=e.state,
        error=e.error,
        data=data,
    )


@routes.get("")
def listing(p: Project = Depends(project), db: DB = Depends(session)) -> list[dict]:
    return [
        summary(e)
        for e in db.scalars(
            select(Entry)
            .where(Entry.project == p.id, Entry.kind.not_in(["index", "audit"]))
            .order_by(Entry.created.desc())
        )
    ]


@routes.get("/items/{eid}")
def detail(eid: str, p: Project = Depends(project), db: DB = Depends(session)) -> dict:
    return summary(resource(db, p.id, eid), True)


@routes.post("/upload")
def upload(
    file: UploadFile, p: Project = Depends(project), db: DB = Depends(session)
) -> str:
    raw = file.file.read(limit + 1)
    name = Path(file.filename or "").name
    if (
        not raw
        or len(raw) > limit
        or len(name) > 120
        or Path(name).suffix.lower()[1:] not in EXTENSIONS
    ):
        raise HTTPException(
            422, "Upload a supported, nonempty document within the size limit"
        )
    existing = entries(db, p.id, "document")
    key = hashlib.sha256(raw).hexdigest()
    if any(e.fingerprint == key for e in existing):
        raise HTTPException(409, "This file is already in your project")
    if len(existing) >= 20:
        raise HTTPException(409, "Project limit reached (20 document versions)")
    version = 1 + max([e.data["version"] for e in existing if e.name == name] or [0])
    item = save(
        db,
        p.id,
        "document",
        name,
        dict(version=version, bytes=len(raw)),
        raw,
        True,
        key,
    )
    db.commit()
    return item.id


@routes.post("/validate")
def validate_config(body: Config, p: Project = Depends(project)) -> Config:
    return body


class Pipeline(Name):
    config: Config
    documents: list[str] | None = Field(None, min_length=1, max_length=20)


@routes.post("/preview/{eid}")
def preview(
    eid: str, body: Config, p: Project = Depends(project), db: DB = Depends(session)
) -> dict:
    """Bound the work even for semantic splitting. Never write or call a provider."""
    doc = resource(db, p.id, eid, "document")
    if doc.state != "ready":
        raise HTTPException(409, "Document not ready")
    parts = doc.data["sections"]
    sample = []
    remaining = 6000
    for section in parts[:64]:
        sample.append(dict(section, text=section["text"][:remaining]))
        remaining -= len(sample[-1]["text"])
        if not remaining:
            break
    try:
        chunks = split(sample, body)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    return dict(
        chunks=chunks,
        truncated=len(parts) > len(sample)
        or len(sample[-1]["text"]) < len(parts[len(sample) - 1]["text"]),
    )


def selected_documents(ids: list[str], cfg: Config, p: Project, db: DB) -> list[Entry]:
    if len(set(ids)) != len(ids):
        raise HTTPException(422, "Choose each version once")
    names: set[str] = set()
    docs = []
    for eid in ids:
        doc = resource(db, p.id, eid, "document")
        if doc.name in names:
            raise HTTPException(422, "Choose only one version per file")
        names.add(doc.name)
        if doc.state != "ready":
            raise HTTPException(409, "Document not ready")
        docs.append(doc)
    if cfg.source and cfg.source not in names:
        raise HTTPException(422, "The source filter must match a selected document")
    return docs


class DraftQuery(BaseModel):
    consent: StrictBool = False
    documents: list[str] = Field(min_length=1, max_length=20)
    config: Config
    query: str = Field(min_length=1, max_length=800, pattern=r"\S")


@routes.post("/try")
def try_pipeline(
    body: DraftQuery, p: Project = Depends(project), db: DB = Depends(session)
) -> dict:
    """Preview the draft in memory. External generation requires an explicit request."""
    cfg = body.config
    docs = selected_documents(body.documents, cfg, p, db)
    if cfg.provider != "Extractive" and not body.consent:
        raise HTTPException(
            422,
            "Confirm sending the question and retrieved text to the selected provider.",
        )
    if sum(d.data["profile"]["tokens"] for d in docs) > 12000:
        raise HTTPException(
            422,
            "Live preview handles up to 12,000 tokens. Select fewer files or save and index the full pipeline.",
        )
    sections = [dict(s, document=d.id) for d in docs for s in d.data["sections"]]
    start = time.perf_counter()
    try:
        index = Index.build(sections, cfg)
        elapsed = (time.perf_counter() - start) * 1000
        result = index.query(body.query, cfg)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    if cfg.provider != "Extractive" and result["sources"]:
        providers.generate(db, p.id, cfg, result)
    return dict(index_ms=elapsed, chunk_count=len(index.chunks), **result)


@routes.post("/pipelines")
def pipeline(
    body: Pipeline, p: Project = Depends(project), db: DB = Depends(session)
) -> str:
    ids = body.documents or corpus(db, p.id)
    selected_documents(ids, body.config, p, db)
    version = 1 + max(
        [
            e.data["version"]
            for e in entries(db, p.id, "pipeline")
            if e.name == body.name
        ]
        or [0]
    )
    item = save(
        db,
        p.id,
        "pipeline",
        body.name,
        dict(version=version, config=body.config.model_dump(), documents=ids),
        queue=True,
    )
    db.commit()
    return item.id


class Query(BaseModel):
    query: str = Field(min_length=1, max_length=800, pattern=r"\S")
    include_sources: bool = True


@routes.post("/query/{eid}")
def ask(
    eid: str, body: Query, p: Project = Depends(project), db: DB = Depends(session)
) -> dict:
    return execute(db, resource(db, p.id, eid, "pipeline"), body.query)


def saved_index(db: DB, p: Project, eid: str) -> Entry:
    pipeline = resource(db, p.id, eid, "pipeline")
    if pipeline.state != "ready":
        raise HTTPException(409, "Wait for indexing")
    return resource(db, p.id, pipeline.data["index"], "index")


@routes.get("/vectors/{eid}/{position}")
def vector_pair(
    eid: str,
    position: int,
    compare: int | None = None,
    p: Project = Depends(project),
    db: DB = Depends(session),
) -> dict:
    """Only return the requested pair of embeddings from this saved version."""
    import numpy as np

    index = load_index(saved_index(db, p, eid))
    vectors = index.vectors
    if any(i is not None and not 0 <= i < len(vectors) for i in (position, compare)):
        raise HTTPException(404, "Chunk not found")
    first = vectors[position]
    result = dict(model=index.model, first=first.tolist())
    if len(vectors) == 1:
        return result
    # Index embeddings are normalized. Exclude the selected row from nearest-neighbor search.
    if compare is None:
        similarities = vectors @ first
        similarities[position] = -np.inf
        compare = int(similarities.argmax())
    other = vectors[compare]
    return dict(
        **result,
        compare=compare,
        second=other.tolist(),
        cosine=float(np.clip(first @ other, -1, 1)),
        distance=float(np.linalg.norm(first - other)),
    )


@routes.get("/inspect/{eid}")
def inspect(eid: str, p: Project = Depends(project), db: DB = Depends(session)) -> dict:
    import numpy as np

    item = saved_index(db, p, eid)
    index = load_index(item)
    if len(index.chunks) > 1:
        centered = index.vectors - index.vectors.mean(axis=0)
        _, singular, basis = np.linalg.svd(centered, full_matrices=False)
        projected = centered @ basis[:2].T
        projected /= max(float(np.abs(projected).max()), 1e-8)
        variance = float(
            np.sum(singular[:2] ** 2) / max(float(np.sum(singular**2)), 1e-12)
        )
    points = projected.tolist() if len(index.chunks) > 1 else [[0, 0]]
    lengths = np.linalg.norm(index.vectors, axis=1)
    return dict(
        points=points,
        variance=variance if len(index.chunks) > 1 else 0,
        dimensions=index.vectors.shape[1],
        vector_bytes=index.vectors.nbytes,
        norm_range=[float(lengths.min()), float(lengths.max())],
        **item.data,
    )


@routes.post("/retry/{eid}")
def retry(eid: str, p: Project = Depends(project), db: DB = Depends(session)) -> bool:
    item = resource(db, p.id, eid)
    if item.state not in ("failed", "cancelled"):
        raise HTTPException(409, "Only failed or cancelled jobs may be retried")
    item.state = "queued"
    item.error = None
    db.add(Job(entry=eid))
    db.commit()
    return True


@routes.post("/cancel/{eid}")
def cancel(eid: str, p: Project = Depends(project), db: DB = Depends(session)) -> bool:
    item = resource(db, p.id, eid, "run")
    if item.state not in ("queued", "running"):
        raise HTTPException(409, "Job is no longer active")
    db.execute(delete(Job).where(Job.entry == eid))
    item.state = "cancelled"
    db.commit()
    return True


@routes.delete("/items/{eid}")
def remove(
    eid: str,
    p: Project = Depends(project),
    db: DB = Depends(session),
    user: auth.User = Depends(auth.identity),
) -> bool:
    item = resource(db, p.id, eid)
    if item.kind in ("index", "audit"):
        raise HTTPException(403, "Managed resource")
    if item.kind in ("provider", "pipeline", "document"):
        auth.access(db, user, p.space, owner=True)
        save(db, p.id, "audit", "Removed " + item.kind, dict(user=user.id, id=eid))
    if item.kind == "document":
        for other in db.scalars(select(Entry).where(Entry.project == p.id)):
            if eid in other.data.get("documents", []):
                db.delete(other)
    db.delete(item)
    db.commit()
    return True


app.include_router(providers.router)
app.include_router(lab.router)
app.include_router(demo.router)
app.include_router(publish.router)
app.include_router(routes)
web = Path("apps/web/dist")
if web.exists():
    app.mount("/", StaticFiles(directory=web, html=True))

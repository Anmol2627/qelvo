import itertools
import math
import re
import time
from collections import Counter
from functools import lru_cache
from typing import Literal, Self

import numpy as np
import onnxruntime as ort
from pydantic import BaseModel, ConfigDict, Field, model_validator
from tokenizers import Tokenizer

from models import MODELS, ROOT

from .vectors import Backend, Metric, VectorSearch, searcher


class IndexTooLarge(ValueError):
    """The selected chunking strategy exceeded the local index budget."""


class Config(BaseModel):
    model_config = ConfigDict(
        extra="forbid", str_strip_whitespace=True, allow_inf_nan=False
    )
    schema_version: Literal[1] = 1
    chunk: Literal[
        "fixed", "sentence", "recursive", "structure", "semantic", "parent-child"
    ] = "recursive"
    size: int = Field(128, ge=16, le=240)
    overlap: int = Field(16, ge=0)
    semantic: float = Field(0.5, ge=-1, le=1)
    model: Literal["MiniLM", "BGE"] = "MiniLM"
    backend: Backend = "numpy"
    metric: Metric = "cosine"
    retrieval: Literal["dense", "BM25", "hybrid", "RRF", "MMR"] = "hybrid"
    k: int = Field(3, ge=1, le=20)
    candidates: int = Field(20, ge=1, le=100)
    alpha: float = Field(0.55, ge=0, le=1)
    threshold: float = Field(0, ge=-1, le=1)
    budget: int = Field(1200, ge=16, le=6000)
    source: str = Field("", max_length=120)
    rerank: bool = False
    cross_depth: int = Field(0, ge=0, le=20)
    mode: Literal["standard", "advanced", "adaptive", "corrective", "agentic"] = (
        "standard"
    )
    transform: Literal["none", "rewrite", "multi", "decompose", "expand"] = "none"
    provider: Literal["Extractive", "Gemini", "Groq", "OpenRouter"] = "Extractive"
    llm: str = Field("", max_length=160)
    temperature: float = Field(0, ge=0, le=2)
    output: int = Field(300, ge=32, le=1500)
    prompt: str = Field("Answer briefly.", max_length=1200)

    @model_validator(mode="after")
    def valid(self) -> Self:
        if self.overlap > self.size // 2 or self.k > self.candidates:
            raise ValueError(
                "Overlap must be at most half the chunk size and K cannot exceed candidates"
            )
        if self.provider != "Extractive" and not self.llm:
            raise ValueError("Select a connected model")
        return self


@lru_cache(2)
def tokenizer(model: str) -> Tokenizer:
    enc = Tokenizer.from_file(str(ROOT / MODELS[model][1] / "tokenizer.json"))
    enc.no_padding()
    enc.no_truncation()
    return enc


@lru_cache(1)
def network(model: str) -> ort.InferenceSession:
    opt = ort.SessionOptions()
    opt.intra_op_num_threads = 2
    return ort.InferenceSession(
        str(ROOT / MODELS[model][1] / "model_quantized.onnx"),
        opt,
        providers=["CPUExecutionProvider"],
    )


def embed(texts: list[str], model: str, query: bool = False) -> np.ndarray:
    net = network(model)
    enc = tokenizer(model)
    prefix = (
        "Represent this sentence for searching relevant passages: "
        if model == "BGE" and query
        else ""
    )
    result = []
    for start in range(0, len(texts), 16):
        batch = [enc.encode(prefix + t).ids for t in texts[start : start + 16]]
        limit = 256 if model == "MiniLM" else 512
        width = min(limit, max(map(len, batch)))
        ids = np.zeros((len(batch), width), dtype=np.int64)
        for i, row in enumerate(batch):
            ids[i, : min(len(row), width)] = row[:width]
            if len(row) > width:
                ids[i, -1] = row[-1]
        mask = (ids != 0).astype(np.int64)
        inputs = {
            "input_ids": ids,
            "attention_mask": mask,
            "token_type_ids": np.zeros_like(ids),
        }
        hidden = net.run(None, {v.name: inputs[v.name] for v in net.get_inputs()})[0]
        pooled = (
            hidden[:, 0]
            if model == "BGE"
            else (hidden * mask[:, :, None]).sum(1) / mask.sum(1)[:, None]
        )
        result.append(
            pooled / np.maximum(np.linalg.norm(pooled, axis=1, keepdims=True), 1e-9)
        )
    vectors = np.vstack(result).astype("float32")
    if vectors.shape != (len(texts), 384) or not np.isfinite(vectors).all():
        raise ValueError("Incompatible embedding output")
    return vectors


def split(sections: list[dict], cfg: Config) -> list[dict]:
    chunks: list[dict] = []
    for section in sections:
        section = {key: value for key, value in section.items() if key != "metadata"}
        text = section["text"]
        offsets = tokenizer(cfg.model).encode(text, add_special_tokens=False).offsets
        bounds = [m.end() for m in re.finditer(r"(?<=[.!?])\s+|\n+", text)]
        if cfg.chunk == "semantic" and bounds:
            edges = [0, *bounds, len(text)]
            if len(edges) > 500:
                raise ValueError(
                    "Semantic splitting limited to 500 sentences per section"
                )
            vec = embed([text[a:b] for a, b in itertools.pairwise(edges)], cfg.model)
            bounds = [
                p for i, p in enumerate(bounds) if vec[i] @ vec[i + 1] < cfg.semantic
            ]
        i = 0
        while i < len(offsets):
            j = min(i + cfg.size, len(offsets))
            if cfg.chunk not in ("fixed", "parent-child") and j < len(offsets):
                lo = offsets[i + cfg.size // 2][0]
                hi = offsets[j][0]
                cuts = [b for b in bounds if lo < b <= hi]
                if cfg.chunk in ("recursive", "structure"):
                    paragraphs = [p for p in cuts if text[p - 1] == "\n"]
                    cuts = paragraphs or ([] if cfg.chunk == "structure" else cuts)
                if cuts:
                    while j > i + cfg.overlap + 1 and offsets[j - 1][0] >= cuts[-1]:
                        j -= 1
            start, end = offsets[i][0], offsets[j - 1][1]
            part = dict(
                section,
                text=text[start:end],
                tokens=j - i,
                start=start,
                end=end,
                overlap_end=offsets[min(i + cfg.overlap, j) - 1][1] - start
                if i and cfg.overlap
                else 0,
            )
            if cfg.chunk == "parent-child":
                part["parent"] = text[
                    offsets[max(0, i - cfg.size)][0] : offsets[
                        min(len(offsets), j + cfg.size) - 1
                    ][1]
                ]
            chunks.append(part)
            if len(chunks) > 1500:
                raise IndexTooLarge(
                    "Index exceeds 1,500 chunks. Increase chunk size or reduce corpus."
                )
            if j == len(offsets):
                break
            i = j - cfg.overlap
    return chunks


def words(s: str) -> list[str]:
    return re.findall(r"\w+", s.casefold())


def terms(s: str) -> set[str]:
    return set(words(s)) - {
        "what",
        "how",
        "which",
        "does",
        "who",
        "when",
        "can",
        "where",
        "in",
        "a",
        "is",
        "are",
        "do",
        "of",
        "the",
        "to",
        "for",
        "it",
        "and",
        "or",
        "an",
        "was",
        "i",
        "my",
    }


def rank(values: np.ndarray) -> np.ndarray:
    return np.argsort(np.argsort(-values, kind="stable"), kind="stable") + 1


class Index:
    def __init__(self, chunks: list[dict], vectors: np.ndarray, model: str):
        if vectors.shape != (len(chunks), 384):
            raise ValueError("Index mismatch")
        self.chunks, self.vectors, self.model = chunks, vectors, model
        self.searches: dict[tuple[Backend, Metric], VectorSearch] = {}
        self.counts = [Counter(words(c["text"])) for c in chunks]
        self.df = Counter(w for row in self.counts for w in row)
        self.lengths = np.array([row.total() for row in self.counts])

    @classmethod
    def build(cls, sections: list[dict], cfg: Config) -> Self:
        chunks = split(sections, cfg)
        if not chunks:
            raise ValueError("No indexable content")
        return cls(chunks, embed([c["text"] for c in chunks], cfg.model), cfg.model)

    def bm25(self, q: str) -> np.ndarray:
        scores = np.zeros(len(self.chunks))
        for word in terms(q):
            freq = np.array([row[word] for row in self.counts])
            idf = math.log((len(scores) + 1) / (self.df[word] + 0.5))
            scores += (
                idf
                * freq
                * 2.5
                / (
                    freq
                    + 1.5 * (0.25 + 0.75 * self.lengths / max(1, self.lengths.mean()))
                )
            )
        return scores

    def query(self, q: str, cfg: Config) -> dict:
        if cfg.model != self.model:
            raise ValueError("Wrong embedding index")
        t = time.perf_counter()
        strategy = cfg.retrieval
        if cfg.mode == "adaptive":
            strategy = "BM25" if re.search(r"\d|[_-]", q) else "hybrid"
        queries = [q]
        clean = " ".join(sorted(terms(q)))
        if cfg.transform == "rewrite" and clean:
            queries = [clean]
        if cfg.transform == "multi" or cfg.mode == "advanced":
            queries.append(clean)
        if cfg.transform == "decompose" or cfg.mode == "agentic":
            queries += re.split(r"\band\b|[?;]", q, flags=re.IGNORECASE)
        queries = list(dict.fromkeys(x.strip() for x in queries if x.strip()))[:4]
        scores = np.full(len(self.chunks), -np.inf)
        passes: list[dict] = []
        key = (cfg.backend, cfg.metric)
        if key not in self.searches:
            self.searches[key] = searcher(self.vectors, *key)
        for query in queries:
            vector = embed([query], cfg.model, True)[0]
            dense = self.searches[key].scores(vector)
            sparse = self.bm25(query)
            best = int(dense.argmax())
            if (
                cfg.mode == "corrective"
                and len(queries) == 1
                and (
                    self.vectors[best] @ vector < 0.5
                    or not terms(q) & set(self.counts[best])
                )
            ):
                queries.append(clean or q)
                strategy = "hybrid"
            if cfg.mode == "agentic" and len(queries) == 1:
                keywords = [
                    w for w in self.counts[best] if len(w) > 4 and w not in terms(q)
                ]
                if keywords:
                    queries.append(q + " " + " ".join(keywords[:2]))
            values = {
                "dense": dense,
                "MMR": dense,
                "BM25": sparse,
                "hybrid": cfg.alpha * dense
                + (1 - cfg.alpha) * sparse / max(1e-6, float(sparse.max())),
                "RRF": 1 / (60 + rank(dense)) + (sparse > 0) / (60 + rank(sparse)),
            }[strategy]
            if cfg.transform == "expand" and not passes:
                # Local pseudo-relevance feedback, constrained by the chosen source.
                leaders = [
                    int(i)
                    for i in np.argsort(-values)
                    if values[i] > cfg.threshold
                    and (not cfg.source or self.chunks[i]["name"] == cfg.source)
                ][:3]
                weights: Counter[str] = Counter()
                excluded = terms(q)
                for position, idx in enumerate(leaders, 1):
                    for term in terms(self.chunks[idx]["text"]) - excluded:
                        if 4 <= len(term) <= 30 and term.isalpha():
                            weights[term] += (
                                self.counts[idx][term]
                                * (len(self.chunks) + 1)
                                // (position * self.df[term])
                            )
                additions = sorted(weights, key=lambda term: (-weights[term], term))[:3]
                if additions:
                    queries.append(q + " " + " ".join(additions))
            passes.append(
                {"query": query, "strategy": strategy, "best": float(values.max())}
            )
            scores = np.maximum(scores, values)
        order = [
            int(i)
            for i in np.argsort(-scores)
            if scores[i] > cfg.threshold
            and (not cfg.source or self.chunks[i]["name"] == cfg.source)
        ][: cfg.candidates]
        before = order.copy()
        tr = time.perf_counter()
        if strategy == "MMR":
            selected = order[:1]
            while len(selected) < len(order):
                selected.append(
                    max(
                        (i for i in order if i not in selected),
                        key=lambda i: (
                            cfg.alpha * scores[i]
                            - (1 - cfg.alpha)
                            * max(self.vectors[selected] @ self.vectors[i])
                        ),
                    )
                )
            order = selected
        if cfg.rerank or cfg.mode == "advanced":
            order.sort(
                key=lambda i: (
                    len(terms(q) & set(self.counts[i])) / max(1, len(terms(q)))
                    + scores[i] / max(1, float(scores.max()))
                ),
                reverse=True,
            )
        cross: dict[int, float] = {}
        if cfg.cross_depth and order:
            from .rerank import cross_scores

            head = order[: cfg.cross_depth]
            cross = dict(
                zip(
                    head,
                    cross_scores(q, [self.chunks[i]["text"] for i in head]),
                    strict=True,
                )
            )
            order[: cfg.cross_depth] = sorted(head, key=cross.__getitem__, reverse=True)
        reranked = time.perf_counter()
        sources: list[dict] = []
        used = 0
        trace = []
        for pos, i in enumerate(order):
            c = self.chunks[i]
            context = c.get("parent", c["text"])
            cost = len(
                tokenizer(cfg.model).encode(context, add_special_tokens=False).ids
            )
            keep = used + cost <= cfg.budget and len(sources) < cfg.k
            trace.append(
                {
                    "index": i,
                    "initial": before.index(i) + 1,
                    "cross_score": cross.get(i),
                    "rank": pos + 1,
                    "score": float(scores[i]),
                    "selected": keep,
                    "name": c["name"],
                    "page": c["page"],
                }
            )
            if keep:
                used += cost
                sources.append(dict(c, index=i, text=context, score=float(scores[i])))
        candidates = [
            (len(terms(q) & terms(s)), source_id, s.strip())
            for source_id, c in enumerate(sources, 1)
            for s in re.split(r"(?<=[.!?])\s+|\n+", c["text"])
            if s.strip() and not s.strip().startswith("#")
        ]
        match = max(candidates, key=lambda item: item[0], default=(0, 0, ""))
        answer = f"{match[2]} [{match[1]}]" if match[0] else "Insufficient evidence."
        return {
            "query": q,
            "answer": answer,
            "sources": sources,
            "passes": passes,
            "trace": trace,
            "context_tokens": used,
            "retrieval_ms": (tr - t) * 1000,
            "rerank_ms": (reranked - tr) * 1000,
            "latency_ms": (time.perf_counter() - t) * 1000,
            "cost": None,
            "model": cfg.model,
            "backend": cfg.backend,
            "metric": cfg.metric,
            "revision": MODELS[cfg.model][1],
        }

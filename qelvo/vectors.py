"""Exact local search over the same normalized, project-scoped vector snapshot."""

from typing import Literal, Protocol

import numpy as np

Metric = Literal["cosine", "euclidean", "manhattan"]
Backend = Literal["numpy", "faiss"]


class VectorSearch(Protocol):
    def scores(self, query: np.ndarray) -> np.ndarray:
        """Return higher-is-better scores in original chunk order."""
        ...


class ArraySearch:
    def __init__(self, vectors: np.ndarray, metric: Metric):
        self.vectors, self.metric = vectors, metric

    def scores(self, query: np.ndarray) -> np.ndarray:
        if self.metric == "cosine":
            return self.vectors @ query
        norm = 2 if self.metric == "euclidean" else 1
        return 1 / (1 + np.linalg.norm(self.vectors - query, ord=norm, axis=1))


class FaissSearch:
    def __init__(self, vectors: np.ndarray, metric: Metric):
        import faiss

        self.metric = metric
        kind = {
            "cosine": faiss.METRIC_INNER_PRODUCT,
            "euclidean": faiss.METRIC_L2,
            "manhattan": faiss.METRIC_L1,
        }
        self.index = faiss.IndexFlat(vectors.shape[1], kind[metric])
        self.index.add(np.ascontiguousarray(vectors, dtype=np.float32))

    def scores(self, query: np.ndarray) -> np.ndarray:
        distances, ids = self.index.search(query.reshape(1, -1), self.index.ntotal)
        values = np.empty(self.index.ntotal, dtype=np.float32)
        values[ids[0]] = distances[0]
        if self.metric == "cosine":
            return values
        if self.metric == "euclidean":
            values = np.sqrt(np.maximum(0, values))
        return 1 / (1 + values)


def searcher(vectors: np.ndarray, backend: Backend, metric: Metric) -> VectorSearch:
    if backend == "faiss":
        return FaissSearch(vectors, metric)
    return ArraySearch(vectors, metric)

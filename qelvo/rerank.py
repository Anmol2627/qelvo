"""MS MARCO relevance logits from a dedicated, lazy CPU session."""

from functools import lru_cache

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

from models import MODELS, ROOT


@lru_cache(1)
def pair_model() -> tuple[ort.InferenceSession, Tokenizer]:
    path = ROOT / MODELS["CrossEncoder"][1]
    enc = Tokenizer.from_file(str(path / "tokenizer.json"))
    enc.enable_truncation(max_length=384)
    enc.enable_padding()
    opt = ort.SessionOptions()
    opt.intra_op_num_threads = 2
    return ort.InferenceSession(
        str(path / "model_quantized.onnx"), opt, providers=["CPUExecutionProvider"]
    ), enc


def cross_scores(query: str, passages: list[str]) -> list[float]:
    net, enc = pair_model()
    result = []
    for start in range(0, len(passages), 4):
        batch = enc.encode_batch([(query, p) for p in passages[start : start + 4]])
        inputs = dict(
            input_ids=np.asarray([e.ids for e in batch], dtype=np.int64),
            attention_mask=np.asarray(
                [e.attention_mask for e in batch], dtype=np.int64
            ),
            token_type_ids=np.asarray([e.type_ids for e in batch], dtype=np.int64),
        )
        result.extend(net.run(None, inputs)[0].reshape(-1).tolist())
    return result

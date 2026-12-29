import numpy as np
import pytest

from qelvo.engine import Config, embed, split
from qelvo.parse import extract


@pytest.mark.parametrize("model", ["MiniLM", "BGE"])
def test_bounds(model):
    text = " ".join(["alpha beta gamma."] * 100)
    cfg = Config(model=model, chunk="fixed", size=40, overlap=10)
    chunks = split(extract("sample.txt", text.encode()), cfg)
    assert chunks[-1]["end"] == len(text)
    assert chunks[1]["start"] < chunks[0]["end"]
    assert all(c["text"] and c["tokens"] <= 40 for c in chunks)
    short = split(extract("a.txt", b"hello world"), cfg)
    assert short[0]["tokens"] == 2 and short[0]["text"] == "hello world"
    v = embed(["apple", "pear"], model)
    assert v.shape == (2, 384)
    assert np.allclose(np.linalg.norm(v, axis=1), 1)


def test_reject():
    with pytest.raises(ValueError):
        Config(size=16, overlap=16)
    for file in ("empty.md", "bad.pdf", "bad.json"):
        with pytest.raises(ValueError):
            extract(file, b" ")

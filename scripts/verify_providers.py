"""One explicit local smoke check per configured non-billed account."""

import os
import sys

from dotenv import load_dotenv
from fastapi import HTTPException

from qelvo.engine import Config
from qelvo.providers import call, complete


def verify(name: str, candidates: list[str]) -> bool:
    key = os.getenv(name.upper() + "_API_KEY", "").strip()
    if not key:
        print(name, "not configured")
        return False
    try:
        models = {row["id"].removeprefix("models/") for row in call(name, key)["data"]}
        model = next((model for model in candidates if model in models), None)
        if model is None:
            print(
                name,
                "No matching chat model",
                sorted(m for m in models if "flash" in m or "llama" in m)[:10],
            )
            return False
        cfg = Config.model_validate(dict(provider=name, llm=model, output=600))
        result = dict(
            query="How many days is the return window? Include a numeric answer and a [1] citation.",
            sources=[
                dict(text="Unused products can be returned within 30 days of delivery.")
            ],
            latency_ms=0.0,
        )
        complete(key, cfg, result)
        answer = str(result["answer"])
        success = "30" in answer and "[1]" in answer
        print(
            name, model, "grounded citation", success, "ms", round(result["latency_ms"])
        )
        return success
    except HTTPException as exc:
        print(name, exc.status_code, exc.detail)
        return False


if __name__ == "__main__":
    load_dotenv()
    if os.getenv("VERIFY_FREE_ONLY", "").lower() != "true":
        sys.exit("Skipping generation. Free-only verification not enabled.")
    results = [
        verify(
            "Gemini",
            [
                "gemini-2.5-flash-lite",
                "gemini-3.1-flash-lite",
                "gemini-2.5-flash",
                "gemini-3-flash-preview",
            ],
        ),
        verify(
            "Groq",
            ["llama-3.1-8b-instant", "llama-3.3-70b-versatile", "openai/gpt-oss-20b"],
        ),
    ]
    sys.exit(0 if all(results) else 1)

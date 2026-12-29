from functools import lru_cache

from fastapi import APIRouter
from pydantic import BaseModel, Field

from .engine import Config, Index
from .parse import extract

router = APIRouter()
SAMPLE = {
    "returns.md": "Customers can return unused products within 30 days of delivery for a full refund. Refunds reach the original payment method within five business days after inspection.",
    "shipping.md": "Standard shipping takes three to five business days. Express delivery takes one business day. All orders over $75 qualify for free standard shipping.",
    "warranty.md": "The hardware warranty covers manufacturing defects for two years from the date of purchase. Accidental damage is excluded.",
    "accounts.md": "To reset a password, select Forgot password on the sign-in page. A reset link expires after 20 minutes.",
    "subscriptions.md": "Annual subscriptions renew automatically. Cancel renewal in billing settings at least 24 hours before the renewal date.",
    "support.md": "Contact customer support by opening a ticket in the Help Center. Support hours are Monday through Friday, 9 AM to 6 PM UTC.",
}


@lru_cache(2)
def sample(model: str) -> Index:
    return Index.build(
        [
            dict(extract(name, text.encode())[0], document=name)
            for name, text in SAMPLE.items()
        ],
        Config.model_validate({"model": model}),
    )


class Demo(BaseModel):
    query: str = Field(min_length=1, max_length=300)
    config: Config = Config()


@router.post("/api/demo")
def demo(body: Demo) -> dict:
    return sample(body.config.model).query(
        body.query,
        Config.model_validate(
            {
                "model": body.config.model,
                "retrieval": body.config.retrieval,
                "k": min(5, body.config.k),
            }
        ),
    )

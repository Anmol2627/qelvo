import os
import sys

from fastapi.testclient import TestClient
from server import app

response = TestClient(app).post(
    "/query",
    json={"query": sys.argv[1]},
    headers={"Authorization": "Bearer " + os.environ["SERVING_KEY"]},
)
response.raise_for_status()
print(response.json()["answer"])

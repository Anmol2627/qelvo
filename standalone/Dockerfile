FROM python:3.12-slim
WORKDIR /app
RUN pip install --no-cache-dir uv
COPY pyproject.toml uv.lock models.py pipeline.json server.py ./
COPY qelvo qelvo
RUN uv sync --frozen --no-dev && python models.py
CMD [".venv/bin/uvicorn","server:app","--host","0.0.0.0"]

FROM node:22-bookworm-slim AS web
WORKDIR /src
COPY package*.json tsconfig.json ./
RUN npm ci
COPY apps/web apps/web
RUN npm run build

FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.13.6 /uv /usr/local/bin/uv
WORKDIR /app
ENV PYTHONUNBUFFERED=1 OPENBLAS_NUM_THREADS=1 MODEL_DIR=/app/models
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr libgomp1 && rm -rf /var/lib/apt/lists/*
COPY pyproject.toml uv.lock models.py ./
RUN uv sync --frozen --no-dev && python models.py && useradd -m qelvo && mkdir .data && chown qelvo .data
COPY standalone standalone
COPY qelvo qelvo
COPY --from=web /src/apps/web/dist apps/web/dist
USER qelvo
EXPOSE 8000
CMD [".venv/bin/uvicorn","qelvo.api:app","--host","0.0.0.0","--port","8000"]

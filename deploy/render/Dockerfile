# TekshirAI image for Render (runtime: docker). Build context = REPO ROOT
# (render.yaml: dockerfilePath ./deploy/render/Dockerfile, dockerContext .).
#
# Unlike deploy/docker/Dockerfile (VPS kit, which gets prebuilt dists from deploy.sh),
# Render builds straight from the git checkout, so both SPAs are built here in a Node
# stage. The 3D lesson GLBs are gitignored in frontend/public but tracked in
# frontend/dist/lesson-models, so they are copied from the checkout into the final image.

# ---------- Stage 1: build the two React SPAs ----------
# Node 22: admin_panel uses Vite 8 (needs Node 20.19+ / 22.12+).
FROM node:22-slim AS web
WORKDIR /src

# Lockfile-first layers so `npm ci` is cached until package*.json changes.
COPY frontend/package.json frontend/package-lock.json ./frontend/
COPY admin_panel/package.json admin_panel/package-lock.json ./admin_panel/
RUN cd frontend && npm ci --no-audit --no-fund \
 && cd ../admin_panel && npm ci --no-audit --no-fund

COPY frontend ./frontend
COPY admin_panel ./admin_panel
# The checkout's committed dists are stale build output; rebuild from source.
# (.dockerignore keeps node_modules and the GLBs out of this context.)
RUN rm -rf frontend/dist admin_panel/dist \
 && cd frontend && npm run build \
 && cd ../admin_panel && npm run build \
 && test -f /src/frontend/dist/index.html && test -f /src/admin_panel/dist/index.html

# ---------- Stage 2: Python runtime ----------
# Python 3.11 on purpose: requirements.txt pins numpy 1.26.3, pydantic-core 2.14 and
# asyncpg 0.29, which have no wheels for 3.13+.
FROM python:3.11-slim

ENV PYTHONUTF8=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PORT=10000

WORKDIR /app

COPY requirements.txt ./
RUN pip install -r requirements.txt

COPY backend ./backend
COPY scripts ./scripts
COPY --from=web /src/frontend/dist ./frontend/dist
COPY --from=web /src/admin_panel/dist ./admin_panel/dist
# 3D lesson models (tracked in git under frontend/dist/lesson-models, ~112 MB).
COPY frontend/dist/lesson-models ./frontend/dist/lesson-models

RUN useradd --no-create-home --uid 10001 --home-dir /app --shell /usr/sbin/nologin app \
 && mkdir -p /app/uploads && chown app:app /app/uploads \
 && python -m compileall -q backend

USER app
EXPOSE 10000

# EXACTLY ONE worker: the Telegram bot polls inside the app lifespan.
# Render sets PORT (default 10000) and terminates TLS at its proxy; it sends
# X-Forwarded-* headers and the container is only reachable through that proxy.
CMD ["sh", "-c", "exec uvicorn backend.main:app --host 0.0.0.0 --port ${PORT:-10000} --workers 1 --proxy-headers --forwarded-allow-ips '*'"]

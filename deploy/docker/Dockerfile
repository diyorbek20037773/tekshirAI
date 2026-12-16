# TekshirAI app image: FastAPI + Telegram bot (polling in the lifespan) + prebuilt
# frontend/dist and admin_panel/dist. Build context = a release dir made by
# deploy/docker/deploy.sh app (requirements.txt, backend/, scripts/, the two dists).
#
# Python 3.11 on purpose: requirements.txt pins numpy 1.26.3, pydantic-core 2.14 and
# asyncpg 0.29, which have no wheels for 3.13+ (Railway also ran 3.11).
FROM python:3.11-slim

ENV PYTHONUTF8=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

# Dependencies first: this layer is reused by every deploy that doesn't touch requirements.txt.
COPY requirements.txt ./
RUN pip install -r requirements.txt

COPY backend ./backend
COPY scripts ./scripts
COPY admin_panel/dist ./admin_panel/dist
COPY frontend/dist ./frontend/dist

# Non-root runtime user. uploads/ is a named volume (seeded from this dir, so it keeps
# the owner); frontend/dist/lesson-models is a read-only bind mount of the GLBs.
RUN useradd --no-create-home --uid 10001 --home-dir /app --shell /usr/sbin/nologin app \
 && mkdir -p /app/uploads /app/frontend/dist/lesson-models \
 && chown app:app /app/uploads \
 && python -m compileall -q backend

USER app
EXPOSE 8000

# EXACTLY ONE worker: the Telegram bot polls inside the app lifespan.
# --proxy-headers: Caddy sets X-Forwarded-Proto/For; the port is only reachable from
# the host / Caddy network, so trusting them is safe here.
CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--proxy-headers", "--forwarded-allow-ips", "*"]

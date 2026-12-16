# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

**TekshirAI** — a Uzbek-language homework-checking platform for Uzbekistan's 1-11 grade schools. Students photograph notebooks; Google Gemini grades them problem-by-problem; teachers/parents/directors see dashboards. A Telegram bot and three React SPAs share one FastAPI backend. All user-facing strings are in Uzbek — preserve that when writing new UI text.

## Common commands

Backend (run from repo root):

```bash
uvicorn backend.main:app --reload --port 8000    # dev server (starts TG bot polling in lifespan)
python scripts/init_db.py                        # create DB tables (usually unnecessary — see below)
python scripts/seed_data.py                      # insert demo data
python scripts/test_pipeline.py                  # smoke-test the Gemini OCR+check pipeline
docker-compose up -d                             # bring up Postgres + backend + frontend dev servers
```

Main frontend (`frontend/`, React 18 + Vite 5 + Tailwind 3, **plain JSX, no TS**):

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173, proxies /api → localhost:8000
npm run build      # → frontend/dist/ (served by backend in prod)
```

Admin panel (`admin_panel/`, React 19 + **TypeScript** + Vite 8 + Tailwind 4):

```bash
cd admin_panel
npm install
npm run dev
npm run build      # → admin_panel/dist/ (served by backend at /admin)
npm run lint       # eslint — only this subproject has lint configured
```

`build.sh` builds both frontends (used by Railway).

There is no active test suite — `tests/` is an empty package. Do not claim test coverage.

## Architecture

### One backend, three frontends, one bot — served together

`backend/main.py` is the single entrypoint. Its `lifespan` does three things at startup:

1. Runs `Base.metadata.create_all` and then a hardcoded list of idempotent `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` statements (lines ~63-81). **This is the primary migration mechanism** — the `alembic/` directory exists but has no versions. When you add columns to existing models, also add an `ALTER TABLE` line here, or old DBs won't pick them up.
2. Runs `seed_lessons()` (idempotent — updates subjects, inserts topics/parts only if missing).
3. Starts the Telegram bot in polling mode (if `TELEGRAM_BOT_TOKEN` is set). The bot shares the same process and event loop as the API.

In production, the same FastAPI app also serves `frontend/dist/` at `/` and `admin_panel/dist/` at `/admin` via catch-all routes at the bottom of `main.py`. When editing those routes, keep the `/api/*` and `/admin/*` precedence order intact — the catch-all must not swallow API paths.

### Roles

Five roles: `student`, `teacher`, `parent`, `director`, `admin`. The constraint is enforced by a DB CHECK constraint rebuilt in the `lifespan` migrations. A single `telegram_id` can map to multiple rows with different roles (parent + student is common — the frontend has a `parent_student` combined flow). `RoleGuard` in `frontend/src/App.jsx` gates routes by `localStorage.userRole`. There's no JWT for the webapp in most flows — role + `userId` in localStorage is the "session".

### Gemini integration — round-robin key pool

`backend/services/key_manager.py` implements a rotating pool over `GEMINI_API_KEYS` (comma-separated in `.env`). Each key tracks daily count (250/key), 60s rate-limit cooldown on 429, and permanent invalid flag on `API_KEY_INVALID`. `gemini_service.py` calls `get_current_key()` per request and `mark_rate_limited` / `mark_invalid` on errors. **Don't hardcode a single key** — always go through `KeyManager`.

### 3D lessons module (`frontend/src/pages/lessons/` + `components/lesson3d/`)

Derived from a separate MediaPipe+Three.js anatomy app; the source folder (`AIcenna-code-main/`) has been deleted and is gitignored. Current state:

- **Route prefix is `/teacher/lessons`** (not `/student/lessons`, despite the original plan) — lessons are a teacher-facing feature right now.
- `LessonViewer.jsx` composes `ModelScene` (three.js/drei), `CameraFeed` + `useHandTracking` (MediaPipe Hands), `HandOverlay`, `PartDetailView`, `ModelSwitcher`, `GuideOverlay`. The camera element is always mounted so `videoRef.current` exists before `useHandTracking` runs — if you conditionally render it, hand tracking silently never starts.
- Data flows via `lessonsData.js` which calls `/api/lessons/...` and **falls back to a hardcoded static catalog** on any network error. Any new subject/topic must be added to both `backend/services/lesson_seed.py` (Python) and `frontend/src/pages/lessons/lessonsData.js` (JS) to keep fallback parity.
- GLB files live in `frontend/public/lesson-models/` and are `.gitignore`d (too large). They must be present locally for the viewer to work; redeploys depend on whatever's in `frontend/dist/`.

### API surface

Routers are composed in `backend/api/router.py`. Each concern has its own file (`auth.py`, `check.py`, `chat.py`, `submissions.py`, `assignments.py`, `classrooms.py`, `dashboard.py`, `analysis.py`, `users.py`, `lessons.py`, `director.py`, `admin.py`, `admin_upload.py`, `geo.py`). When adding a new router, register it in `router.py` — there's no auto-discovery.

### Deployment (Railway)

Single-service deploy: `Procfile` starts `uvicorn backend.main:app`. `build.sh` (invoked by Nixpacks) builds both frontends before boot. `railway.toml` pins the command. The backend reads `DATABASE_URL` and rewrites `postgresql://` → `postgresql+asyncpg://` in `config.py:model_post_init` (Railway hands out the sync form).

## Conventions and gotchas

- **Uzbek in user-facing text, English in code/comments.** Log messages and docstrings are a mix — match the surrounding file.
- **Windows dev environment.** The user runs this on Windows with bash. Use forward slashes in paths, `/dev/null` not `NUL`.
- **No lint on main frontend or backend.** Only `admin_panel/` has ESLint. Don't invent lint commands for the others.
- **Large binary files** (`*.mp4`, `*.MOV`, `*.db`, `uploads/`, `frontend/public/lesson-models/`) are gitignored intentionally. Don't `git add -A` — always add files by name.
- **Migrations go in `backend/main.py` lifespan**, not Alembic, until that story changes.
- **Seed scripts are idempotent** and run on every startup — keep them that way (check-before-insert pattern in `lesson_seed.py`).

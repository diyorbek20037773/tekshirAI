"""FastAPI app — TekshirAI backend + frontend serve + Telegram bot."""

import logging
import asyncio
import hashlib
import hmac
from pathlib import Path
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, Response

from backend.config import settings
from backend.api.router import api_router

logging.basicConfig(
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
    level=logging.INFO,
)
logger = logging.getLogger(__name__)
# httpx logs every request URL at INFO, and Telegram Bot API URLs contain the bot token.
logging.getLogger("httpx").setLevel(logging.WARNING)

# Frontend va Admin build papkalari
FRONTEND_DIR = Path(__file__).parent.parent / "frontend" / "dist"
ADMIN_DIR = Path(__file__).parent.parent / "admin_panel" / "dist"

# Bot instance (global). Set only once polling has really started, so /api/health is honest.
bot_app = None
_bot_task: asyncio.Task | None = None


def _redact(text: str) -> str:
    token = settings.TELEGRAM_BOT_TOKEN
    return text.replace(token, "<token>") if token else text


async def _stop_bot(app_) -> None:
    """Stop/shutdown a bot Application whatever state it reached."""
    try:
        if app_.updater and app_.updater.running:
            await app_.updater.stop()
        if app_.running:
            await app_.stop()
        await app_.shutdown()
    except Exception as e:
        logger.warning(f"Bot to'xtatishda xato: {type(e).__name__}: {_redact(str(e))}")


WEBHOOK_PATH = "/api/telegram/webhook"


def _webhook_secret() -> str:
    """Secret Telegram echoes in X-Telegram-Bot-Api-Secret-Token; derived, so no extra env var."""
    return hashlib.sha256(f"tg-webhook:{settings.SECRET_KEY}".encode()).hexdigest()


async def _run_bot_with_retry() -> None:
    """Start bot polling in the background. Network errors at boot (e.g. the container's
    network not ready yet) are retried with backoff instead of leaving the bot dead."""
    global bot_app
    from telegram.error import InvalidToken
    from backend.bot.bot import create_bot

    delay, attempt = 5, 0
    while True:
        attempt += 1
        app_ = create_bot()
        try:
            await app_.initialize()
            await app_.start()
            if settings.bot_webhook_mode:
                # Webhook (BOT_MODE=webhook, e.g. Render Free): Telegram POSTs updates to
                # /api/telegram/webhook, and an incoming update wakes a spun-down service.
                # Pending updates are kept: the update that woke us must not be dropped.
                # The webhook is never deleted on shutdown, so a sleeping service stays reachable.
                await app_.bot.set_webhook(
                    url=f"{settings.webhook_base_url}{WEBHOOK_PATH}",
                    secret_token=_webhook_secret(),
                    drop_pending_updates=False,
                )
            else:
                await app_.updater.start_polling(drop_pending_updates=True)
            bot_app = app_
            logger.info(f"Telegram bot ishga tushdi ({'webhook' if settings.bot_webhook_mode else 'polling'} mode)")
            return
        except asyncio.CancelledError:
            await _stop_bot(app_)
            raise
        except InvalidToken:
            logger.error("Bot ishga tushmadi: TELEGRAM_BOT_TOKEN noto'g'ri yoki bekor qilingan")
            await _stop_bot(app_)
            return
        except Exception as e:
            logger.error(
                f"Bot ishga tushirishda xato (urinish {attempt}): {type(e).__name__}: "
                f"{_redact(str(e))} — {delay}s dan keyin qayta uriniladi"
            )
            await _stop_bot(app_)
            await asyncio.sleep(delay)
            delay = min(delay * 2, 60)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Startup: bot ishga tushirish. Shutdown: bot to'xtatish."""
    global bot_app, _bot_task

    logger.info("TekshirAI backend ishga tushmoqda...")
    logger.info(f"Environment: {settings.APP_ENV}")

    # Xavfsizlik: SECRET_KEY default qolsa JWT'lar soxtalashtiriladi.
    if settings.SECRET_KEY == "change-this-secret-key":
        if settings.APP_ENV in ("production", "prod"):
            raise RuntimeError(
                "SECRET_KEY o'rnatilmagan! Productionda SECRET_KEY env majburiy — "
                "Railway'da SECRET_KEY o'zgaruvchisini o'rnating."
            )
        logger.critical(
            "XAVFSIZLIK: SECRET_KEY default qiymatda! Productionda Railway env'ga "
            "SECRET_KEY o'rnating (aks holda JWT'lar soxtalashtiriladi)."
        )
    logger.info(f"Frontend dir: {FRONTEND_DIR} (exists: {FRONTEND_DIR.exists()})")
    logger.info(f"Admin dir: {ADMIN_DIR} (exists: {ADMIN_DIR.exists()})")

    # DB URL masklangan log (debug uchun)
    db_url = settings.DATABASE_URL
    if "@" in db_url:
        masked = db_url.split("@")[0][:30] + "...@" + db_url.split("@")[1]
    else:
        masked = db_url[:40] + "..."
    logger.info(f"DATABASE_URL: {masked}")

    # DB jadvallarni yaratish / yangilash (retry bilan)
    for attempt in range(3):
        try:
            from sqlalchemy import text
            from backend.database import engine, Base
            import backend.models.user
            import backend.models.submission
            import backend.models.classroom
            import backend.models.conversation
            import backend.models.rating
            import backend.models.assignment
            import backend.models.lesson
            import backend.models.webauthn
            import backend.models.lab
            import backend.models.quiz
            async with engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
                # Yangi ustunlar qo'shish (create_all mavjud jadvalga ustun qo'shmaydi)
                migrations = [
                    "ALTER TABLE users ADD COLUMN IF NOT EXISTS pending_parent_id UUID REFERENCES users(id)",
                    "ALTER TABLE users ADD COLUMN IF NOT EXISTS gender VARCHAR(10)",
                    "ALTER TABLE users ADD COLUMN IF NOT EXISTS viloyat VARCHAR(100)",
                    "ALTER TABLE users ADD COLUMN IF NOT EXISTS tuman VARCHAR(100)",
                    "ALTER TABLE users ADD COLUMN IF NOT EXISTS maktab VARCHAR(200)",
                    "ALTER TABLE users ADD COLUMN IF NOT EXISTS is_approved BOOLEAN DEFAULT true",
                    "ALTER TABLE users ADD COLUMN IF NOT EXISTS class_letter VARCHAR(5)",
                    "ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_number VARCHAR(20)",
                    # Brauzer login uchun parol hash (Telegram userlarda NULL)
                    "ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash VARCHAR(255)",
                    # Brauzer akkauntlar username'i noyob bo'lsin (Telegram userlarga tegmaydi)
                    "CREATE UNIQUE INDEX IF NOT EXISTS ux_users_browser_username ON users (LOWER(username)) WHERE password_hash IS NOT NULL",
                    # Bitta telegram_id dan bir nechta rol (ota-ona + farzand)
                    "DROP INDEX IF EXISTS ix_users_telegram_id",
                    "CREATE INDEX IF NOT EXISTS ix_users_telegram_id ON users (telegram_id)",
                    # Yangi rollar: director, admin
                    "ALTER TABLE users DROP CONSTRAINT IF EXISTS check_user_role",
                    "ALTER TABLE users ADD CONSTRAINT check_user_role CHECK (role IN ('student', 'teacher', 'parent', 'director', 'admin'))",
                    # Submission ↔ Assignment bog'lanishi (o'qituvchi topshiriq natijalarini ko'rishi uchun)
                    "ALTER TABLE submissions ADD COLUMN IF NOT EXISTS assignment_id UUID REFERENCES assignments(id) ON DELETE SET NULL",
                    "CREATE INDEX IF NOT EXISTS ix_submissions_assignment_id ON submissions (assignment_id)",
                    # Virtual laboratoriya topshiriqlari
                    "ALTER TABLE assignments ADD COLUMN IF NOT EXISTS lab_experiment VARCHAR(64)",
                    # Telegram ID > 2^31 (ko'pchilik akkauntlar) ratings'da 500 berardi
                    "ALTER TABLE ratings ALTER COLUMN telegram_id TYPE BIGINT",
                    # Performance indexes (load test: ~1-5 -> ~70 req/s at 13k students)
                    "CREATE INDEX IF NOT EXISTS ix_submissions_student_created ON submissions (student_id, created_at DESC)",
                    "CREATE INDEX IF NOT EXISTS ix_submissions_classroom_id ON submissions (classroom_id)",
                    "CREATE INDEX IF NOT EXISTS ix_submissions_created_at ON submissions (created_at)",
                    "CREATE INDEX IF NOT EXISTS ix_users_maktab_role ON users (maktab, role)",
                    "CREATE INDEX IF NOT EXISTS ix_users_parent_id ON users (parent_id)",
                    "CREATE INDEX IF NOT EXISTS ix_classroom_students_student ON classroom_students (student_id)",
                    "CREATE INDEX IF NOT EXISTS ix_conversations_submission ON conversations (submission_id)",
                    "CREATE INDEX IF NOT EXISTS ix_conversations_student ON conversations (student_id)",
                    "CREATE INDEX IF NOT EXISTS ix_assignments_teacher_created ON assignments (teacher_id, created_at DESC)",
                    "CREATE INDEX IF NOT EXISTS ix_assignments_classroom ON assignments (classroom_id)",
                ]
                for sql in migrations:
                    # Savepoint per statement: in Postgres one failed statement
                    # aborts the whole transaction, silently skipping the rest.
                    try:
                        async with conn.begin_nested():
                            await conn.execute(text(sql))
                    except Exception as e:
                        logger.warning(f"Migration skipped ({sql[:60]}...): {e.__class__.__name__}")
            logger.info("DB jadvallar tekshirildi / yaratildi")
            # Lessons seed (idempotent)
            try:
                from backend.database import async_session
                from backend.services.lesson_seed import seed_lessons
                async with async_session() as session:
                    await seed_lessons(session)
                logger.info("Lessons seed tekshirildi")
            except Exception as e:
                logger.warning(f"Lessons seed xato: {e}")
            break
        except Exception as e:
            logger.error(f"DB yaratishda xato (urinish {attempt + 1}/3): {e}")
            if attempt < 2:
                await asyncio.sleep(2)

    # Telegram bot ishga tushirish (fonda, qayta urinish bilan)
    if settings.TELEGRAM_BOT_TOKEN and settings.bot_webhook_mode and not settings.webhook_base_url.startswith("https://"):
        logger.error("BOT_MODE=webhook, lekin WEBHOOK_BASE_URL / RENDER_EXTERNAL_URL https emas yoki bo'sh — bot ishga tushmaydi")
    elif settings.TELEGRAM_BOT_TOKEN:
        _bot_task = asyncio.create_task(_run_bot_with_retry())
    else:
        logger.warning("TELEGRAM_BOT_TOKEN yo'q, bot ishga tushmaydi")

    yield

    # Bot to'xtatish
    if _bot_task and not _bot_task.done():
        _bot_task.cancel()
        try:
            await _bot_task
        except asyncio.CancelledError:
            pass
    if bot_app:
        await _stop_bot(bot_app)
        bot_app = None
        logger.info("Telegram bot to'xtatildi")

    logger.info("TekshirAI backend to'xtatilmoqda...")


app = FastAPI(
    title="TekshirAI API",
    description="O'zbekiston maktab o'quvchilari uchun AI asosida uyga vazifalarni tekshirish",
    version="1.0.0",
    lifespan=lifespan,
    # Hide the interactive API docs / schema in production
    docs_url=None if settings.APP_ENV in ("production", "prod") else "/docs",
    redoc_url=None if settings.APP_ENV in ("production", "prod") else "/redoc",
    openapi_url=None if settings.APP_ENV in ("production", "prod") else "/openapi.json",
)

# CORS
app.add_middleware(
    CORSMiddleware,
    # "*" kept: the SPA, admin panel and Telegram Mini App are same-origin in prod and
    # Railway's CORS_ORIGINS value is unknown. Credentials off: no flow uses cookies, and
    # "*" + credentials made Starlette reflect any Origin with credentials allowed.
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# API routerlar
app.include_router(api_router)


@app.get("/api/health")
async def health():
    return {"status": "ok", "bot_running": bot_app is not None}


@app.post(WEBHOOK_PATH, include_in_schema=False)
async def telegram_webhook(request: Request):
    """Telegram updates in BOT_MODE=webhook. Queued, not awaited: grading takes 15-30s and
    Telegram re-sends an update whose request times out (duplicate checks)."""
    if not settings.bot_webhook_mode:
        return Response(status_code=404)
    sent = request.headers.get("X-Telegram-Bot-Api-Secret-Token", "")
    if not hmac.compare_digest(sent.encode(), _webhook_secret().encode()):
        return Response(status_code=403)
    if bot_app is None:
        return Response(status_code=503)  # still starting: Telegram retries later
    from telegram import Update
    try:
        update = Update.de_json(await request.json(), bot_app.bot)
    except Exception:
        return Response(status_code=400)
    await bot_app.update_queue.put(update)
    return Response(status_code=200)


def _safe_static_path(base: Path, rel: str) -> Path | None:
    """Resolve rel inside base; return None for missing files or anything escaping base (../, absolute paths)."""
    try:
        root = base.resolve()
        candidate = (root / rel.lstrip("/\\")).resolve()
    except (OSError, ValueError):
        return None
    if not candidate.is_relative_to(root) or not candidate.is_file():
        return None
    return candidate


# Admin panel static fayllar
if ADMIN_DIR.exists() and (ADMIN_DIR / "assets").exists():
    app.mount("/admin/assets", StaticFiles(directory=ADMIN_DIR / "assets"), name="admin-assets")

# Frontend static fayllar (agar build qilingan bo'lsa)
if FRONTEND_DIR.exists() and (FRONTEND_DIR / "assets").exists():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIR / "assets"), name="assets")

    @app.api_route("/admin/{full_path:path}", methods=["GET", "HEAD"])
    async def serve_admin(request: Request, full_path: str = ""):
        """Admin panel SPA serve"""
        if not ADMIN_DIR.exists():
            return {"detail": "Admin panel build qilinmagan"}
        file_path = _safe_static_path(ADMIN_DIR, full_path)
        if file_path:
            return FileResponse(file_path)
        return FileResponse(ADMIN_DIR / "index.html")

    @app.api_route("/{full_path:path}", methods=["GET", "HEAD"])
    async def serve_frontend(request: Request, full_path: str):
        if full_path.startswith("api/"):
            return {"detail": "Not found"}

        # Admin panel — alohida serve
        if full_path == "admin" or full_path.startswith("admin/"):
            if not ADMIN_DIR.exists():
                return {"detail": "Admin panel build qilinmagan"}
            admin_path = full_path[6:]  # "admin/" dan keyin
            if admin_path.startswith("/"):
                admin_path = admin_path[1:]
            file_path = _safe_static_path(ADMIN_DIR, admin_path) if admin_path else None
            if file_path:
                return FileResponse(file_path)
            return FileResponse(ADMIN_DIR / "index.html")

        file_path = _safe_static_path(FRONTEND_DIR, full_path)
        if file_path:
            return FileResponse(file_path)

        return FileResponse(FRONTEND_DIR / "index.html")
else:
    @app.api_route("/", methods=["GET", "HEAD"])
    async def root():
        return {
            "name": "TekshirAI API",
            "version": "1.0.0",
            "status": "running",
            "message": "Frontend hali build qilinmagan. /api/health — API ishlayapti.",
        }

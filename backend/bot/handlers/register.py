"""Ro'yxatdan o'tish — ConversationHandler: ROL -> ISM -> SINF -> FAN."""

import logging
from datetime import date
from telegram import Update
from telegram.ext import (
    ContextTypes,
    ConversationHandler,
    CommandHandler,
    MessageHandler,
    filters,
)

from sqlalchemy import select

from backend.database import async_session
from backend.models.user import User, UserGameProfile
from backend.bot.messages import (
    REGISTRATION_NAME,
    REGISTRATION_GRADE,
    REGISTRATION_SUBJECT,
    REGISTRATION_SUCCESS,
    REGISTRATION_TEACHER_SUCCESS,
    REGISTRATION_PARENT_SUCCESS,
)
from backend.bot.keyboards import (
    role_keyboard,
    grade_keyboard,
    subject_keyboard,
    main_menu_keyboard,
)

logger = logging.getLogger(__name__)

# Conversation states
ROLE, NAME, GRADE, SUBJECT = range(4)


async def role_chosen(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Rol tanlanganda."""
    text = update.message.text

    if "O'quvchi" in text and "Ota-ona" not in text:
        context.user_data["role"] = "student"
    elif "O'qituvchi" in text:
        context.user_data["role"] = "teacher"
    elif "Ota-ona" in text:
        context.user_data["role"] = "parent"
    elif "Direktor" in text:
        context.user_data["role"] = "director"
    else:
        await update.message.reply_text(
            "Iltimos, quyidagi tugmalardan birini tanlang:",
            reply_markup=role_keyboard(),
        )
        return ROLE

    await update.message.reply_text(REGISTRATION_NAME)
    return NAME


async def name_entered(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Ism kiritilganda."""
    name = update.message.text.strip()
    if len(name) < 2 or len(name) > 100:
        await update.message.reply_text("Iltimos, to'g'ri ism kiriting (2-100 belgi):")
        return NAME

    context.user_data["name"] = name
    role = context.user_data["role"]

    if role == "student":
        await update.message.reply_text(
            REGISTRATION_GRADE,
            reply_markup=grade_keyboard(),
        )
        return GRADE
    elif role in ("teacher", "director"):
        await update.message.reply_text(
            REGISTRATION_SUBJECT,
            reply_markup=subject_keyboard(),
        )
        return SUBJECT
    else:
        # Ota-ona — fan tanlash
        await update.message.reply_text(
            REGISTRATION_SUBJECT,
            reply_markup=subject_keyboard(),
        )
        return SUBJECT


async def grade_chosen(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Sinf tanlanganda."""
    text = update.message.text.strip()
    try:
        grade = int(text)
        if not 1 <= grade <= 11:
            raise ValueError
    except ValueError:
        await update.message.reply_text(
            "Iltimos, 1 dan 11 gacha sinf raqamini tanlang:",
            reply_markup=grade_keyboard(),
        )
        return GRADE

    context.user_data["grade"] = grade
    await update.message.reply_text(
        REGISTRATION_SUBJECT,
        reply_markup=subject_keyboard(),
    )
    return SUBJECT


async def subject_chosen(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Fan tanlanganda — ro'yxatdan o'tishni yakunlash."""
    text = update.message.text.strip()

    subject_map = {
        "Matematika": "Matematika",
        "Fizika": "Fizika",
        "Kimyo": "Kimyo",
        "Biologiya": "Biologiya",
        "Informatika": "Informatika",
    }

    subject = None
    for key, value in subject_map.items():
        if key in text:
            subject = value
            break

    if not subject:
        subject = text

    context.user_data["subject"] = subject
    return await _save_user(update, context)


async def _save_user(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Foydalanuvchini bazaga saqlash."""
    data = context.user_data
    tg_user = update.effective_user
    if not data.get("role") or not data.get("name"):
        # State was lost (e.g. bot restarted mid-registration)
        await update.message.reply_text("Ro'yxatdan o'tish uzilib qoldi. Qayta boshlash: /start")
        context.user_data.clear()
        return ConversationHandler.END

    async with async_session() as session:
        # Don't create a duplicate row for the same telegram_id + role
        rows = (await session.execute(
            select(User).where(User.telegram_id == tg_user.id)
        )).scalars().all()
        user = next((u for u in rows if u.role == data["role"]), None)

        if user:
            user.full_name = data["name"]
            if data.get("grade") is not None:
                user.grade = data.get("grade")
            if data.get("subject"):
                user.subject = data.get("subject")
            if data.get("phone_number"):
                user.phone_number = data.get("phone_number")
            if tg_user.username:
                user.username = tg_user.username
        else:
            user = User(
                telegram_id=tg_user.id,
                username=tg_user.username,
                full_name=data["name"],
                role=data["role"],
                grade=data.get("grade"),
                subject=data.get("subject"),
                phone_number=data.get("phone_number"),
                daily_reset_date=date.today(),
            )
            session.add(user)
            await session.flush()

            if data["role"] == "student":
                session.add(UserGameProfile(user_id=user.id))

        await session.commit()

    role = data["role"]
    if role == "student":
        msg = REGISTRATION_SUCCESS.format(
            name=data["name"],
            grade=data.get("grade", "?"),
            subject=data.get("subject", "Matematika"),
        )
    elif role == "teacher":
        msg = REGISTRATION_TEACHER_SUCCESS.format(
            name=data["name"],
            subject=data.get("subject", "?"),
        )
    elif role == "director":
        msg = (
            f"✅ Maktab direktori sifatida ro'yxatdan o'tdingiz!\n\n"
            f"👤 Ism: {data['name']}\n"
            f"📐 Mutaxassislik: {data.get('subject', '?')}\n\n"
            f"Mini app orqali maktab statistikasini ko'ring."
        )
    else:
        msg = REGISTRATION_PARENT_SUCCESS.format(name=data["name"])

    # Plain text: the user's name may contain Markdown/HTML characters
    await update.message.reply_text(
        msg,
        reply_markup=main_menu_keyboard(),
    )

    context.user_data.clear()
    return ConversationHandler.END


async def cancel(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Ro'yxatdan o'tishni bekor qilish."""
    await update.message.reply_text("Bekor qilindi. Qayta boshlash: /start")
    context.user_data.clear()
    return ConversationHandler.END


def get_registration_handler() -> ConversationHandler:
    """Registration ConversationHandler yaratish."""
    return ConversationHandler(
        entry_points=[
            MessageHandler(
                filters.Regex(r"(O'quvchi|O'qituvchi|Ota-ona|Direktor)"),
                role_chosen,
            ),
        ],
        states={
            ROLE: [
                MessageHandler(
                    filters.Regex(r"(O'quvchi|O'qituvchi|Ota-ona|Direktor)"),
                    role_chosen,
                ),
            ],
            NAME: [
                MessageHandler(filters.TEXT & ~filters.COMMAND, name_entered),
            ],
            GRADE: [
                MessageHandler(filters.TEXT & ~filters.COMMAND, grade_chosen),
            ],
            SUBJECT: [
                MessageHandler(filters.TEXT & ~filters.COMMAND, subject_chosen),
            ],
        },
        fallbacks=[CommandHandler("cancel", cancel)],
    )

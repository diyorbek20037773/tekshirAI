"""O'quvchi 'Tushuntir' tugmasini bosganda — batafsil tushuntirish (yangi xabar sifatida)."""

import logging
from telegram import Update, CallbackQuery
from telegram.constants import ChatAction
from telegram.ext import ContextTypes
from sqlalchemy import select

from backend.database import async_session
from backend.models.submission import Submission
from backend.services.gemini_service import GeminiService
from backend.bot.utils import esc, send_html, find_problem, parse_uuid, problem_label, ai_failure_messages

logger = logging.getLogger(__name__)

gemini = GeminiService()


async def handle_explain_callback(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Inline tugma bosilganda — masalani batafsil tushuntirish.

    The original result message and its keyboard stay untouched; the
    explanation is sent as a new message (split into chunks if long).
    """
    query: CallbackQuery = update.callback_query

    # callback_data: "explain_{submission_id}_{problem_token}"
    parts = (query.data or "").split("_", 2)
    submission_uuid = parse_uuid(parts[1]) if len(parts) == 3 else None
    token = parts[2] if len(parts) == 3 else ""
    if submission_uuid is None or not token:
        await query.answer("Tugma eskirgan. Rasmni qayta yuboring.", show_alert=True)
        return

    await query.answer("⏳ Tushuntirish tayyorlanmoqda...")
    message = query.message

    # Submission dan masala ma'lumotlarini olish
    async with async_session() as session:
        result = await session.execute(
            select(Submission).where(Submission.id == submission_uuid)
        )
        submission = result.scalar_one_or_none()
        ai_result = submission.ai_result if submission else None

    if not ai_result:
        await message.reply_text("❌ Bu tekshiruv ma'lumotlari topilmadi. Rasmni qayta yuboring.")
        return

    problem_data = find_problem(ai_result.get("problems"), token)
    if not problem_data:
        await message.reply_text("❌ Masala topilmadi. Rasmni qayta yuboring.")
        return

    try:
        await context.bot.send_chat_action(chat_id=message.chat_id, action=ChatAction.TYPING)
    except Exception:
        pass

    try:
        explanation = await gemini.explain_further(problem_data=problem_data, student_question="")
    except Exception as e:
        logger.error(f"Tushuntirish xatosi: {e}", exc_info=True)
        explanation = ""

    if not explanation or explanation in ai_failure_messages():
        await message.reply_text(
            "❌ " + (explanation or "Tushuntirish tayyorlab bo'lmadi.")
            + "\nBirozdan so'ng tugmani qayta bosing."
        )
        return

    number = esc(problem_label(problem_data, token))
    text = f"📖 <b>{number}-masala tushuntirishi:</b>\n\n{esc(explanation)}"
    await send_html(text, send=message.reply_text)

"""
AI SUHBAT handler — o'quvchi masala haqida AI bilan dialog yuritadi.
O'quvchi tushunguncha davom etadi.
"""

import logging
from telegram import Update, CallbackQuery
from telegram.constants import ChatAction
from telegram.ext import ContextTypes
from sqlalchemy import select

from backend.database import async_session
from backend.models.submission import Submission
from backend.models.conversation import Conversation
from backend.services.gemini_service import GeminiService
from backend.services.gamification import gamification_service
from backend.bot.messages import CHAT_START, CHAT_LIMIT_REACHED, CHAT_RESOLVED, CHAT_NOT_ACTIVE
from backend.bot.keyboards import chat_problem_keyboard, chat_options_keyboard
from backend.bot.utils import (
    esc, send_html, get_user_by_tg, find_problem, parse_uuid, problem_label,
    ai_failure_messages,
)
from backend.config import settings

logger = logging.getLogger(__name__)

gemini = GeminiService()

SESSION_LOST = "Suhbat sessiyasi topilmadi. Natijadagi «AI bilan suhbatlashish» tugmasini qayta bosing."


def _conversation_problem(problems, problem_number: int):
    """Find the problem a conversation is about (by number, else by 1-based index)."""
    problems = [p for p in (problems or []) if isinstance(p, dict)]
    found = find_problem(problems, str(problem_number))
    if found:
        return found
    if 1 <= problem_number <= len(problems):
        return problems[problem_number - 1]
    return None


async def handle_chat_start(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """'AI bilan suhbatlashish' tugmasi bosilganda — masala tanlash."""
    query: CallbackQuery = update.callback_query
    await query.answer()

    # callback_data: "chat_start_{submission_id}"
    parts = (query.data or "").split("_", 2)
    submission_uuid = parse_uuid(parts[2]) if len(parts) == 3 else None
    if submission_uuid is None:
        await query.message.reply_text("❌ Tugma eskirgan. Rasmni qayta yuboring.")
        return

    async with async_session() as session:
        result = await session.execute(
            select(Submission).where(Submission.id == submission_uuid)
        )
        submission = result.scalar_one_or_none()
        ai_result = submission.ai_result if submission else None

    if not ai_result:
        # Natija xabariga tegmaymiz — yangi xabar yuboramiz
        await query.message.reply_text("❌ Bu tekshiruv ma'lumotlari topilmadi. Rasmni qayta yuboring.")
        return

    keyboard = chat_problem_keyboard(ai_result, str(submission_uuid))
    if not keyboard.inline_keyboard:
        await query.message.reply_text("✅ Bu tekshiruvda xato masala yo'q. Yangi vazifa yuboring! 📸")
        return

    await query.message.reply_text(
        "Qaysi masala haqida suhbatlashmoqchisiz?",
        reply_markup=keyboard,
    )


async def handle_chat_problem_selected(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Suhbat uchun masala tanlanganda."""
    query: CallbackQuery = update.callback_query
    await query.answer()

    # callback_data: "chat_problem_{submission_id}_{problem_token}"
    parts = (query.data or "").split("_", 3)
    submission_uuid = parse_uuid(parts[2]) if len(parts) == 4 else None
    token = parts[3] if len(parts) == 4 else ""
    if submission_uuid is None or not token:
        await query.message.reply_text("❌ Tugma eskirgan. Rasmni qayta yuboring.")
        return

    user_tg_id = update.effective_user.id

    async with async_session() as session:
        user = await get_user_by_tg(session, user_tg_id, roles=("student",))
        if not user:
            await query.message.reply_text("❌ Avval ro'yxatdan o'ting: /start")
            return

        sub_result = await session.execute(
            select(Submission).where(Submission.id == submission_uuid)
        )
        submission = sub_result.scalar_one_or_none()
        problems = (submission.ai_result or {}).get("problems") if submission else None
        problems = [p for p in (problems or []) if isinstance(p, dict)]
        problem = find_problem(problems, token)
        if not problem:
            await query.message.reply_text("❌ Masala topilmadi. Rasmni qayta yuboring.")
            return

        number = problem.get("number")
        if isinstance(number, int) or str(number).strip().isdigit():
            problem_number = int(str(number).strip())
        else:
            problem_number = problems.index(problem) + 1

        # Yangi conversation yaratish
        conversation = Conversation(
            submission_id=submission_uuid,
            student_id=user.id,
            problem_number=problem_number,
            messages=[],
        )
        session.add(conversation)
        await session.commit()

        # Context ga saqlash
        context.user_data["active_conversation_id"] = str(conversation.id)
        context.user_data["active_submission_id"] = str(submission_uuid)
        context.user_data["active_problem_number"] = problem_number

    await send_html(
        CHAT_START.format(problem_number=esc(problem_label(problem, token))),
        send=query.message.reply_text,
        first=query.edit_message_text,
        reply_markup=chat_options_keyboard(),
    )


async def _answer_in_conversation(update: Update, context, student_message: str, reply_to):
    """Shared flow for typed questions and quick buttons.

    reply_to — the Message to reply under. Returns nothing; all user feedback is sent here.
    """
    conversation_id = context.user_data.get("active_conversation_id")
    conv_uuid = parse_uuid(conversation_id)
    if conv_uuid is None:
        context.user_data.pop("active_conversation_id", None)
        await reply_to.reply_text(SESSION_LOST)
        return

    user_tg_id = update.effective_user.id

    async with async_session() as session:
        user = await get_user_by_tg(session, user_tg_id, roles=("student",))
        if not user:
            await reply_to.reply_text("❌ Avval ro'yxatdan o'ting: /start")
            return

        conversation = await session.get(Conversation, conv_uuid)
        if not conversation:
            context.user_data.pop("active_conversation_id", None)
            await reply_to.reply_text(SESSION_LOST)
            return

        # Limit tekshirish
        chat_limit = settings.PREMIUM_CHAT_LIMIT if user.is_premium else settings.FREE_CHAT_LIMIT
        if (conversation.message_count or 0) >= chat_limit:
            await reply_to.reply_text(CHAT_LIMIT_REACHED.format(limit=chat_limit))
            context.user_data.pop("active_conversation_id", None)
            return

        submission = await session.get(Submission, conversation.submission_id)
        problem_data = None
        if submission and submission.ai_result:
            problem_data = _conversation_problem(
                submission.ai_result.get("problems"), conversation.problem_number
            )
        if not problem_data:
            context.user_data.pop("active_conversation_id", None)
            await reply_to.reply_text("❌ Masala ma'lumotlari topilmadi. Rasmni qayta yuboring.")
            return

        processing_msg = await reply_to.reply_text("⏳ Javob tayyorlanmoqda...")
        try:
            await context.bot.send_chat_action(chat_id=reply_to.chat_id, action=ChatAction.TYPING)
        except Exception:
            pass

        ai_response = await gemini.chat_about_problem(
            problem_data=problem_data,
            conversation_history=conversation.messages or [],
            student_message=student_message,
            grade=user.grade or 7,
            subject=user.subject or "matematika",
        )
        if not ai_response or ai_response in ai_failure_messages():
            # AI failed: don't store the error in history or count it against the limit
            await send_html(
                "❌ " + esc(ai_response or "Javob olishda xatolik yuz berdi. Iltimos, qayta urinib ko'ring."),
                send=reply_to.reply_text,
                first=processing_msg.edit_text,
                reply_markup=chat_options_keyboard(),
            )
            return

        # Suhbatni yangilash — yangi list beramiz, aks holda SQLAlchemy JSON o'zgarishini sezmaydi
        conversation.messages = list(conversation.messages or []) + [
            {"role": "student", "text": student_message},
            {"role": "ai", "text": ai_response},
        ]
        conversation.message_count = (conversation.message_count or 0) + 1

        # XP berish
        await gamification_service.process_chat(session, user)
        await session.commit()

    await send_html(
        esc(ai_response),
        send=reply_to.reply_text,
        first=processing_msg.edit_text,
        reply_markup=chat_options_keyboard(),
    )


async def handle_chat_message(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """O'quvchi suhbatda xabar yuborganida. Returns True if the message was handled."""
    if not context.user_data.get("active_conversation_id"):
        return False  # Bu handler uchun emas

    message = update.message.text if update.message else None
    if not message:
        return False

    # "tushundim" so'zi (buyruq /tushundim alohida CommandHandler orqali keladi)
    if message.strip().lower() in ["/tushundim", "tushundim", "tushundim!"]:
        return await _resolve_conversation(update, context)

    await _answer_in_conversation(update, context, message, update.message)
    return True


async def handle_chat_quick_button(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Tezkor tugmalar: Nega?, Boshqa usul, O'xshash masala, Hayotiy misol."""
    query: CallbackQuery = update.callback_query
    await query.answer()

    quick_messages = {
        "chat_quick_nega": "Nega bunday bo'ladi? Batafsil tushuntir.",
        "chat_quick_boshqa": "Boshqa usulda yechib ko'rsat.",
        "chat_quick_oxshash": "Shunga o'xshash yangi masala ber.",
        "chat_quick_hayotiy": "Hayotiy misol bilan tushuntir.",
    }

    message = quick_messages.get(query.data)
    if not message:
        return

    # Oldingi javobga tegmaymiz — yangi javob alohida xabar bo'lib keladi
    await _answer_in_conversation(update, context, message, query.message)


async def handle_chat_resolved(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """O'quvchi 'Tushundim!' tugmasini bosganda."""
    query: CallbackQuery = update.callback_query
    await query.answer()

    await _mark_resolved(context)
    # Javob matni qoladi, faqat tugmalar olib tashlanadi; tabrik yangi xabarda
    try:
        await query.edit_message_reply_markup(reply_markup=None)
    except Exception:
        pass
    await query.message.reply_text(CHAT_RESOLVED)


async def tushundim_command(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """/tushundim buyrug'i — faol suhbatni yakunlash."""
    if not context.user_data.get("active_conversation_id"):
        await update.message.reply_text(CHAT_NOT_ACTIVE)
        return
    await _resolve_conversation(update, context)


async def _mark_resolved(context) -> None:
    """Pop the active conversation from user_data and mark it resolved in the DB."""
    conv_uuid = parse_uuid(context.user_data.pop("active_conversation_id", None))
    context.user_data.pop("active_submission_id", None)
    context.user_data.pop("active_problem_number", None)
    if conv_uuid is None:
        return
    try:
        async with async_session() as session:
            conversation = await session.get(Conversation, conv_uuid)
            if conversation:
                conversation.resolved = True
                await session.commit()
    except Exception as e:
        logger.error(f"Suhbatni yakunlashda xato: {e}")


async def _resolve_conversation(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Suhbatni yakunlash (matn yoki /tushundim orqali)."""
    await _mark_resolved(context)
    await update.message.reply_text(CHAT_RESOLVED)
    return True

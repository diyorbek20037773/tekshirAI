"""
ASOSIY HANDLER — o'quvchi rasm yuborganida ishlaydi.
Pipeline: Rasm -> Preprocessing -> Gemini -> Natija -> Gamification -> Notification
"""

import asyncio
import time
import logging
from datetime import date

from telegram import Update
from telegram.constants import ChatAction
from telegram.ext import ContextTypes

from backend.database import async_session
from backend.models.user import User
from backend.models.submission import Submission
from backend.services.gemini_service import GeminiService
from backend.services.image_processor import ImageProcessor
from backend.services.gamification import gamification_service
from backend.services.notification import notification_service
from backend.bot.messages import (
    SUBMIT_PROCESSING,
    SUBMIT_PROCESSING_MIDWAY,
    SUBMIT_OCR_FAIL,
    SUBMIT_DAILY_LIMIT,
    SUBMIT_PIPELINE_ERROR,
    LOW_CONFIDENCE_NOTE,
    XP_EARNED_MESSAGE,
    LEVEL_UP_MESSAGE,
    NEW_BADGE_MESSAGE,
    STREAK_MESSAGE,
    ERROR_NOT_REGISTERED,
    ERROR_NOT_IMAGE,
    ERROR_IMAGE_TOO_LARGE,
)
from backend.bot.keyboards import explain_keyboard
from backend.bot.utils import esc, send_html, get_user_by_tg, problem_label
from backend.config import settings

logger = logging.getLogger(__name__)

gemini = GeminiService()
image_processor = ImageProcessor()


async def _progress_indicator(context, chat_id: int, processing_msg):
    """Keep the 'typing…' status alive while grading; edit the status text once midway."""
    elapsed = 0
    edited = False
    try:
        while True:
            try:
                await context.bot.send_chat_action(chat_id=chat_id, action=ChatAction.TYPING)
            except Exception:
                pass
            await asyncio.sleep(4)
            elapsed += 4
            if not edited and elapsed >= 8:
                edited = True
                try:
                    await processing_msg.edit_text(SUBMIT_PROCESSING_MIDWAY)
                except Exception:
                    pass
    except asyncio.CancelledError:
        pass


async def _stop(task):
    """Cancel the progress task and wait until it has really stopped."""
    if not task.done():
        task.cancel()
    await asyncio.gather(task, return_exceptions=True)


def _get_image_source(message):
    """Return (telegram file object, file_size, fallback mime) for a photo or an image document."""
    if message.photo:
        photo = message.photo[-1]  # eng katta razmer
        return photo, photo.file_size, "image/jpeg"
    doc = message.document
    if doc and (doc.mime_type or "").startswith("image/"):
        return doc, doc.file_size, doc.mime_type
    return None, None, None


async def handle_photo(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """O'quvchi rasm (yoki rasm-fayl) yuborganida — butun pipeline ishlaydi."""
    message = update.message
    if message is None:
        return

    user_tg_id = update.effective_user.id

    source, file_size, fallback_mime = _get_image_source(message)
    if source is None:
        await message.reply_text(ERROR_NOT_IMAGE)
        return

    # 1. Foydalanuvchini tekshirish
    async with async_session() as session:
        user = await get_user_by_tg(session, user_tg_id, roles=("student",))

        if not user:
            await message.reply_text(ERROR_NOT_REGISTERED)
            return

        # Kunlik limitni reset qilish (yangi kun)
        if user.daily_reset_date != date.today():
            user.daily_submissions_count = 0
            user.daily_reset_date = date.today()
            await session.commit()

        # 2. Kunlik limit tekshirish
        daily_limit = settings.PREMIUM_DAILY_LIMIT if user.is_premium else settings.FREE_DAILY_LIMIT
        if (user.daily_submissions_count or 0) >= daily_limit:
            await message.reply_text(SUBMIT_DAILY_LIMIT.format(limit=daily_limit))
            return

        user_id = user.id
        subject = user.subject or "matematika"
        grade = user.grade

    # 3. "Tekshirilmoqda..." xabari
    processing_msg = await message.reply_text(SUBMIT_PROCESSING)
    start_time = time.time()
    progress_task = asyncio.create_task(
        _progress_indicator(context, message.chat_id, processing_msg)
    )

    try:
        # 4. Rasmni yuklab olish
        if file_size and file_size > settings.MAX_IMAGE_SIZE_MB * 1024 * 1024:
            await _stop(progress_task)
            await processing_msg.edit_text(ERROR_IMAGE_TOO_LARGE)
            return

        file = await context.bot.get_file(source.file_id)
        image_bytes = bytes(await file.download_as_bytearray())

        # 5. Image Preprocessing — yengil (web bilan bir xil), event loop'ni bloklamasin
        try:
            processed_image = await asyncio.to_thread(image_processor.process_light, image_bytes)
            mime_type = "image/jpeg"
        except Exception:
            processed_image = image_bytes
            mime_type = fallback_mime
            logger.warning("Preprocessing xato, original rasm ishlatilmoqda")

        # 6. GEMINI — OCR + Tekshiruv + Tushuntirish (BITTA CHAQIRUV).
        # No DB session is held open during the (15-30s) AI call.
        ai_result = await gemini.check_homework(
            image_bytes=processed_image,
            subject=subject,
            grade=grade or 7,
            topic="",
            mime_type=mime_type
        )
        await _stop(progress_task)

        # 7. OCR xatosi tekshirish
        if ai_result.get("ocr_error"):
            if ai_result.get("not_homework") and ai_result.get("ocr_error_message"):
                await processing_msg.edit_text("❌ " + ai_result["ocr_error_message"])
            else:
                await processing_msg.edit_text(SUBMIT_OCR_FAIL)
            return

        if ai_result.get("error"):
            await processing_msg.edit_text(
                "❌ " + (ai_result.get("error_message") or "Xatolik yuz berdi. Qayta urinib ko'ring.")
            )
            return

        async with async_session() as session:
            user = await session.get(User, user_id)

            # 8. DB ga saqlash
            processing_time = int((time.time() - start_time) * 1000)
            score_pct = _num(ai_result.get("score_percentage"))
            total_problems = int(_num(ai_result.get("total_problems")))
            correct_count = int(_num(ai_result.get("correct_count")))
            incorrect_count = int(_num(ai_result.get("incorrect_count")))

            submission = Submission(
                student_id=user.id,
                image_url=source.file_id,
                ocr_raw_text=ai_result.get("ocr_text", ""),
                subject=subject,
                grade=user.grade,
                ai_result=ai_result,
                score=score_pct,
                total_problems=total_problems,
                correct_count=correct_count,
                incorrect_count=incorrect_count,
                status="completed",
                processing_duration_ms=processing_time,
            )
            session.add(submission)
            user.daily_submissions_count = (user.daily_submissions_count or 0) + 1
            await session.flush()

            submission_id = str(submission.id)

            # 9. Gamification yangilash
            game_result = await gamification_service.process_submission(
                session=session,
                user=user,
                score_percentage=score_pct,
                correct_count=correct_count,
                total_problems=total_problems,
            )
            await session.commit()

        # 10. Natijani foydalanuvchiga yuborish (HTML, kerak bo'lsa bir nechta xabar)
        result_text = _format_result(ai_result, processing_time)
        result_text += _format_gamification(game_result)

        keyboard = explain_keyboard(ai_result, submission_id)

        await send_html(
            result_text,
            send=message.reply_text,
            first=processing_msg.edit_text,
            reply_markup=keyboard,
        )

        # 11. Ota-onaga notification (xatosi o'quvchiga ta'sir qilmasin)
        if user.parent_id:
            try:
                async with async_session() as session:
                    await notification_service.notify_parent(
                        session=session,
                        parent_id=str(user.parent_id),
                        child_name=user.full_name,
                        ai_result=ai_result,
                        subject=subject,
                    )
            except Exception as e:
                logger.error(f"Ota-ona xabarnomasi xatosi: {e}")

        logger.info(
            f"Tekshiruv yakunlandi: {processing_time}ms, "
            f"ball: {score_pct}%, masalalar: {total_problems}"
        )

    except Exception as e:
        logger.error(f"Pipeline xatosi: {str(e)}", exc_info=True)
        try:
            await processing_msg.edit_text(SUBMIT_PIPELINE_ERROR)
        except Exception:
            await message.reply_text(SUBMIT_PIPELINE_ERROR)
    finally:
        await _stop(progress_task)


def _num(value, default=0):
    """Coerce an AI-provided number (int/float/str/None) to float without crashing."""
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _fmt_num(value) -> str:
    """1.0 -> '1', 87.5 -> '87.5'."""
    value = _num(value)
    return str(int(value)) if value == int(value) else f"{value:g}"


def _problem_score(p: dict):
    """Per-problem score as float, or None if missing."""
    if p.get("score") is None:
        return None
    return _num(p.get("score"), None)


def _format_result(ai_result: dict, processing_ms: int) -> str:
    """AI natijasini Telegram HTML xabariga o'girish. Barcha AI matni escape qilinadi."""
    total = _fmt_num(ai_result.get("total_problems"))
    correct = _fmt_num(ai_result.get("correct_count"))
    incorrect = _fmt_num(ai_result.get("incorrect_count"))
    score_val = _num(ai_result.get("score_percentage"))
    score = _fmt_num(score_val)
    partial = ai_result.get("partial_count")

    # Emoji tanlash
    if score_val >= 90:
        emoji, status = "🏆", "Ajoyib!"
    elif score_val >= 70:
        emoji, status = "👍", "Yaxshi!"
    elif score_val >= 50:
        emoji, status = "💪", "O'rtacha, mashq qiling"
    else:
        emoji, status = "📚", "Ko'proq mashq kerak"

    lines = [
        f"{emoji} <b>Natija: {status}</b>",
        "",
        f"✅ To'g'ri: {correct}/{total}",
    ]
    if partial is not None and _num(partial) > 0:
        lines.append(f"🟡 Qisman to'g'ri: {_fmt_num(partial)}/{total} (har biri ½ ball)")
    lines += [
        f"❌ Xato: {incorrect}/{total}",
        f"📊 Ball: {score}%",
        f"⏱ Vaqt: {processing_ms / 1000:.1f} sek",
        "",
    ]

    low_confidence = str(ai_result.get("reading_confidence") or "").lower() == "low"

    # Har bir masala
    for p in ai_result.get("problems") or []:
        if not isinstance(p, dict):
            continue
        num = esc(problem_label(p))
        p_score = _problem_score(p)
        if p.get("is_correct") and (p_score is None or p_score >= 1):
            lines.append(f"✅ <b>{num}-masala:</b> To'g'ri!")
        elif p_score is not None and 0 < p_score < 1:
            lines.append(f"🟡 <b>{num}-masala:</b> Qisman to'g'ri (½ ball)")
        else:
            lines.append(f"❌ <b>{num}-masala:</b> Xato")
        if not p.get("is_correct") or (p_score is not None and p_score < 1):
            if p.get("error_explanation"):
                lines.append(f"   💡 <i>{esc(p['error_explanation'])}</i>")
            if p.get("correct_answer"):
                lines.append(f"   ✏️ To'g'ri javob: <code>{esc(p['correct_answer'])}</code>")
        if str(p.get("reading_confidence") or "").lower() == "low":
            low_confidence = True
        lines.append("")

    rec = ai_result.get("recommendation", "")
    if rec:
        lines.append(f"📌 <b>Tavsiya:</b> {esc(rec)}")
        lines.append("")

    if low_confidence:
        lines.append(LOW_CONFIDENCE_NOTE)
        lines.append("")

    lines.append("💡 <i>Tushunmagan masala bormi? Quyidagi tugmani bosing</i>")

    # AI text can contain newlines; keep every tag on one line so splitting is safe.
    return "\n".join(_one_line_tags(line) for line in lines)


def _one_line_tags(line: str) -> str:
    """If an escaped AI field brought newlines inside a tag pair, flatten them to spaces."""
    if "\n" in line and "<" in line:
        return " ".join(part.strip() for part in line.split("\n"))
    return line


def _format_gamification(game_result: dict) -> str:
    """Gamification natijasini formatlash (HTML)."""
    level_up = ""
    if game_result.get("new_level"):
        from backend.services.gamification import LEVELS
        level_info = next(
            (l for l in LEVELS if l["level"] == game_result.get("old_level", 0) + 1),
            LEVELS[0]
        )
        level_up = LEVEL_UP_MESSAGE.format(
            level_emoji=level_info["emoji"],
            level_name=esc(level_info["name"]),
        )

    badges_text = ""
    for badge in game_result.get("new_badges", []):
        badges_text += NEW_BADGE_MESSAGE.format(
            emoji=badge.get("emoji", "🏅"),
            name=esc(badge.get("name", "")),
        )

    streak_info = STREAK_MESSAGE.format(streak=game_result.get("streak", 0))

    return XP_EARNED_MESSAGE.format(
        xp=game_result.get("xp_earned", 0),
        level_up=level_up,
        new_badges=badges_text,
        streak_info=streak_info,
    )

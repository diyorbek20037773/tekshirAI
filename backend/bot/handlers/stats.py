"""/stats buyrug'i — shaxsiy statistika + gamification + kasb yo'nalishi."""

import logging
from telegram import Update
from telegram.ext import ContextTypes

from backend.database import async_session
from backend.services.analytics import analytics_service
from backend.services.gamification import gamification_service
from backend.services.career_service import build_career_prediction
from backend.bot.messages import STATS_MESSAGE, GAMIFICATION_STATS, CAREER_PREDICTION_MESSAGE, CAREER_NOT_READY_MESSAGE
from backend.bot.utils import esc, send_html, get_user_by_tg
from backend.config import settings


logger = logging.getLogger(__name__)


async def stats_command(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Foydalanuvchi /stats bosganda — statistika ko'rsatish."""
    user_tg_id = update.effective_user.id

    message = update.effective_message

    async with async_session() as session:
        user = await get_user_by_tg(session, user_tg_id, roles=("student",), fallback=False)

        if not user:
            other = await get_user_by_tg(session, user_tg_id, roles=())
            if other:
                await message.reply_text(
                    "📊 Statistika o'quvchilar uchun. Natijalarni ko'rish uchun /start bosib, ilovani oching."
                )
            else:
                await message.reply_text("Avval ro'yxatdan o'ting: /start")
            return

        # Statistika
        student_stats = await analytics_service.get_student_stats(session, str(user.id))

        daily_limit = settings.PREMIUM_DAILY_LIMIT if user.is_premium else settings.FREE_DAILY_LIMIT
        weak_list = [str(t) for t in student_stats.get("weak_topics") or [] if t]
        strong_list = [str(t) for t in student_stats.get("strong_topics") or [] if t]
        weak = esc(", ".join(weak_list)) if weak_list else "Hali aniqlanmadi"
        strong = esc(", ".join(strong_list)) if strong_list else "Hali aniqlanmadi"

        stats_text = STATS_MESSAGE.format(
            total=student_stats["total_submissions"],
            avg_score=student_stats["avg_score"],
            strong_topics=strong,
            weak_topics=weak,
            today_count=user.daily_submissions_count,
            daily_limit=daily_limit,
        )

        # Gamification
        game_stats = await gamification_service.get_profile_stats(session, user)

        badges_list = ""
        for badge in game_stats["badges"]:
            badges_list += f"  {badge.get('emoji', '🏅')} {esc(badge.get('name', ''))}\n"
        if not badges_list:
            badges_list = "  Hali nishon yo'q"

        game_text = GAMIFICATION_STATS.format(
            level_emoji=game_stats["level_emoji"],
            level_name=esc(game_stats["level_name"]),
            level=game_stats["level"],
            xp=game_stats["xp"],
            streak=game_stats["streak_days"],
            badges_count=len(game_stats["badges"]),
            badges_list=badges_list,
        )

        # XP progress
        if game_stats["xp_to_next"] > 0:
            game_text += f"\n⏭ Keyingi daraja uchun: {game_stats['xp_to_next']} XP kerak"

    full_text = stats_text + "\n\n" + game_text
    await send_html(full_text, send=message.reply_text)

    # === KASB YO'NALISHI === (homework + quizzes, shared with the API: career_service)
    try:
        async with async_session() as session:
            user = await get_user_by_tg(session, user_tg_id, roles=("student",), fallback=False)
            prediction = await build_career_prediction(session, user) if user else {"ready": False}

        if not prediction.get("ready"):
            if not prediction.get("error"):
                current = prediction.get("total_submissions", 0) + prediction.get("total_quizzes", 0)
                await message.reply_text(CAREER_NOT_READY_MESSAGE.format(current=current))
            return
        if not prediction.get("career_directions"):
            return

        # Formatlab chiqarish
        career_list = ""
        for c in prediction["career_directions"][:3]:
            if not isinstance(c, dict):
                continue
            name = " ".join(str(c.get("career_name", "")).split())
            reason = " ".join(str(c.get("reason", "")).split())
            career_list += f"{esc(c.get('career_emoji', '📌'))} <b>{esc(name)}</b> — {esc(c.get('match_score', '?'))}%\n"
            if reason:
                career_list += f"   <i>{esc(reason)}</i>\n"
            career_list += "\n"

        career_text = CAREER_PREDICTION_MESSAGE.format(
            career_list=career_list.strip(),
            summary=esc(prediction.get("overall_summary", "")),
            improvement=esc(prediction.get("improvement_plan", "")),
            motivation=esc(prediction.get("motivation", "")),
        )
        await send_html(career_text, send=message.reply_text)

    except Exception as e:
        logger.error(f"Career prediction in stats error: {e}")

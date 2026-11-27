"""/stats buyrug'i — shaxsiy statistika + gamification + kasb yo'nalishi."""

import logging
from collections import defaultdict
from telegram import Update
from telegram.ext import ContextTypes
from sqlalchemy import select, and_, desc

from backend.database import async_session
from backend.models.submission import Submission
from backend.services.analytics import analytics_service
from backend.services.gamification import gamification_service
from backend.services.gemini_service import GeminiService
from backend.bot.messages import STATS_MESSAGE, GAMIFICATION_STATS, CAREER_PREDICTION_MESSAGE, CAREER_NOT_READY_MESSAGE
from backend.bot.utils import esc, send_html, get_user_by_tg
from backend.config import settings

gemini_service = GeminiService()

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

    # === KASB YO'NALISHI ===
    try:
        # Submissionlarni olish (yangi session — oldingisi yopilgan)
        async with async_session() as session:
            subs_result = await session.execute(
                select(Submission)
                .where(and_(Submission.student_id == user.id, Submission.status == "completed"))
                .order_by(desc(Submission.created_at))
                .limit(100)
            )
            submissions = subs_result.scalars().all()

        if len(submissions) < 5:
            await message.reply_text(CAREER_NOT_READY_MESSAGE.format(current=len(submissions)))
            return

        # Fan bo'yicha o'rtacha ball
        subject_scores = defaultdict(list)
        all_weak, all_strong = [], []
        for sub in submissions:
            subj = sub.subject or "matematika"
            if sub.score is not None:
                subject_scores[subj].append(sub.score)
            ai = sub.ai_result
            if ai:
                all_weak.extend(str(t) for t in (ai.get("weak_topics") or []) if t)
                for p in ai.get("problems") or []:
                    if not isinstance(p, dict):
                        continue
                    try:
                        good = float(p.get("score") or 0) >= 1
                    except (TypeError, ValueError):
                        good = False
                    if good:
                        all_strong.append(str(p.get("problem_text") or "")[:50])

        subjects_avg = {s: round(sum(sc) / len(sc), 1) for s, sc in subject_scores.items()}

        if len(subjects_avg) < 2:
            await message.reply_text(CAREER_NOT_READY_MESSAGE.format(current=len(submissions)))
            return

        weak_counts = defaultdict(int)
        for t in all_weak:
            weak_counts[t] += 1
        top_weak = [t for t, _ in sorted(weak_counts.items(), key=lambda x: -x[1])[:5]]

        strong_counts = defaultdict(int)
        for t in all_strong:
            strong_counts[t] += 1
        top_strong = [t for t, _ in sorted(strong_counts.items(), key=lambda x: -x[1])[:5]]

        prediction = await gemini_service.predict_career({
            "grade": user.grade or 7,
            "total_submissions": len(submissions),
            "subjects": subjects_avg,
            "weak_topics": top_weak,
            "strong_topics": top_strong,
        })

        if prediction.get("error") or not prediction.get("career_directions"):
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

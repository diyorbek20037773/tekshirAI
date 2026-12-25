"""Career agent — data collection (homework + quizzes), prediction and proactive parent alerts.

Shared by:
- GET  /api/analysis/career-prediction/{telegram_id}   (parent dashboard card)
- POST /api/analysis/career-alert/{child_telegram_id}  (manual "Telegram'ga yuborish")
- /stats in the bot
- quiz completion (auto alert, rate-limited)
"""

import asyncio
import functools
import logging
import uuid
from collections import defaultdict
from datetime import datetime, timedelta
from typing import Dict, Optional

from sqlalchemy import select, desc, and_
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import defer

from backend.database import async_session
from backend.models.user import User
from backend.models.submission import Submission
from backend.models.quiz import QuizAttempt, CareerAlert
from backend.services.gemini_service import GeminiService
from backend.services.notification import notification_service

logger = logging.getLogger(__name__)

MIN_DATA_POINTS = 5          # homework checks + finished quizzes
MIN_SUBJECTS = 2
AUTO_ALERT_INTERVAL = timedelta(days=7)
MANUAL_ALERT_INTERVAL = timedelta(minutes=10)

_gemini = GeminiService()
_alert_locks: Dict[uuid.UUID, asyncio.Lock] = defaultdict(asyncio.Lock)
_background_tasks: set = set()

ALERT_MESSAGES = {
    "sent": "Xabar ota-onaning Telegram'iga yuborildi ✅",
    "no_student": "O'quvchi topilmadi.",
    "no_parent": "Farzandga ota-ona hali bog'lanmagan.",
    "parent_no_telegram": "Ota-ona Telegram orqali kirmagan, shuning uchun xabar yuborib bo'lmaydi. "
                          "Telegram botda /start bosib, hisobni bog'lang.",
    "rate_limited": "Xabar yaqinda yuborilgan. Keyinroq qayta urinib ko'ring.",
    "bot_unavailable": "Telegram bot hozir ishlamayapti. Birozdan so'ng qayta urinib ko'ring.",
    "not_enough_data": "Tahlil uchun ma'lumot hali yetarli emas.",
    "ai_failed": "AI tahlilini hozir olib bo'lmadi. Birozdan so'ng qayta urinib ko'ring.",
    "failed": "Xabarni yuborib bo'lmadi. Ota-ona botni ishga tushirganini tekshiring (/start).",
}


def _subject_key(subject: Optional[str]) -> str:
    return " ".join(str(subject or "matematika").strip().lower().split()) or "matematika"


async def collect_career_data(db: AsyncSession, user: User) -> Dict:
    """Merge homework submissions and quiz attempts into one picture of the student."""
    subs = (await db.execute(
        select(Submission)
        .options(defer(Submission.image_url))
        .where(and_(Submission.student_id == user.id, Submission.status == "completed"))
        .order_by(desc(Submission.created_at))
        .limit(100)
    )).scalars().all()
    quizzes = (await db.execute(
        select(QuizAttempt)
        .where(QuizAttempt.student_id == user.id, QuizAttempt.status.in_(("finished", "retried")))
        .order_by(desc(QuizAttempt.created_at))
        .limit(100)
    )).scalars().all()

    subject_scores = defaultdict(list)
    activity = defaultdict(lambda: {"homework": 0, "quiz": 0})
    timeline = []  # (created_at, score)
    all_weak, all_strong = [], []

    for sub in subs:
        subj = _subject_key(sub.subject)
        activity[subj]["homework"] += 1
        if sub.score is not None:
            subject_scores[subj].append(float(sub.score))
            timeline.append((sub.created_at or datetime.min, float(sub.score)))
        ai = sub.ai_result
        if isinstance(ai, dict):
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

    retry_before, retry_after = [], []
    for qz in quizzes:
        subj = _subject_key(qz.subject)
        activity[subj]["quiz"] += 1
        if qz.score is not None:
            subject_scores[subj].append(float(qz.score))
            timeline.append((qz.created_at or datetime.min, float(qz.score)))
        label = qz.topic or subj.capitalize()
        if qz.score is not None and qz.score >= 80:
            all_strong.append(label)
        elif qz.score is not None and qz.score < 60:
            all_weak.append(label)
        if qz.retry_total:
            retry_before.append(float(qz.score or 0))
            # after = main-round correct + mistakes fixed in the retry, over the same total
            fixed = (qz.correct_count or 0) + (qz.retry_correct or 0)
            retry_after.append(round(100.0 * fixed / max(qz.total or 1, 1), 1))

    subjects_avg = {s: round(sum(v) / len(v), 1) for s, v in subject_scores.items() if v}

    def _top(items):
        counts = defaultdict(int)
        for t in items:
            if t:
                counts[t] += 1
        return [t for t, _ in sorted(counts.items(), key=lambda x: -x[1])[:5]]

    timeline.sort(key=lambda x: x[0])
    trend = None
    if len(timeline) >= 4:
        half = len(timeline) // 2
        first = [s for _, s in timeline[:half]]
        last = [s for _, s in timeline[half:]]
        trend = round(sum(last) / len(last) - sum(first) / len(first), 1)

    retry_gain = None
    if retry_before:
        retry_gain = {
            "before": round(sum(retry_before) / len(retry_before), 1),
            "after": round(sum(retry_after) / len(retry_after), 1),
            "count": len(retry_before),
        }

    all_scores = [s for _, s in timeline]
    quiz_scores = [float(q.score) for q in quizzes if q.score is not None]
    return {
        "submissions": len(subs),
        "quizzes": len(quizzes),
        "data_points": len(subs) + len(quizzes),
        "subjects_avg": subjects_avg,
        "activity": {k: dict(v) for k, v in sorted(activity.items(), key=lambda kv: -(kv[1]["homework"] + kv[1]["quiz"]))},
        "weak_topics": _top(all_weak),
        "strong_topics": _top(all_strong),
        "avg_score": round(sum(all_scores) / len(all_scores), 1) if all_scores else None,
        "quiz_avg": round(sum(quiz_scores) / len(quiz_scores), 1) if quiz_scores else None,
        "trend": trend,
        "retry_gain": retry_gain,
    }


# subject -> careers for the rule-based fallback (name, emoji, reason)
_CAREER_MAP = {
    "biologiya": [("Shifokor", "🩺", "Tirik organizmlar va odam tanasiga qiziqishi kuchli"),
                  ("Biotexnolog", "🧬", "Biologiya bo'yicha faol mashq qiladi")],
    "kimyo": [("Farmatsevt", "💊", "Moddalar va reaksiyalarni yaxshi o'zlashtiryapti"),
              ("Kimyo muhandisi", "⚗️", "Kimyo bo'yicha natijalari yaxshi")],
    "tarix": [("Huquqshunos", "⚖️", "Tarixiy faktlar va voqealarni yaxshi eslab qoladi"),
              ("Tarixchi", "📜", "Tarixga qiziqishi yuqori")],
    "geografiya": [("Ekolog", "🌍", "Tabiat va Yer haqidagi bilimlari kuchli"),
                   ("Turizm menejeri", "🧭", "Geografiya bo'yicha faol mashq qiladi")],
    "ingliz tili": [("Tarjimon", "🗣️", "Ingliz tilini faol o'rganmoqda"),
                    ("Xalqaro munosabatlar mutaxassisi", "🌐", "Til va madaniyatlarga qiziqishi bor")],
    "matematika": [("Dasturchi", "💻", "Mantiqiy fikrlashi rivojlangan"),
                   ("Muhandis", "🛠️", "Matematikadan natijalari yaxshi")],
    "algebra": [("Dasturchi", "💻", "Algebra bo'yicha natijalari yaxshi")],
    "geometriya": [("Arxitektor", "🏛️", "Fazoviy tasavvuri yaxshi")],
    "fizika": [("Muhandis", "🛠️", "Fizik qonuniyatlarni yaxshi tushunadi")],
    "informatika": [("Dasturchi", "💻", "Informatikaga qiziqishi bor")],
    "ona tili": [("Jurnalist", "📰", "Til va matn bilan ishlash qobiliyati bor")],
    "adabiyot": [("Jurnalist", "📰", "Adabiyotga qiziqishi bor")],
}


def fallback_prediction(data: Dict) -> Dict:
    """Rule-based career directions from the strongest and most practised subjects."""
    subjects = data.get("subjects_avg") or {}
    activity = data.get("activity") or {}

    def weight(s):  # score plus a bonus for practice (interest)
        cnt = activity.get(s, {})
        return subjects.get(s, 0) + 5 * min(cnt.get("homework", 0) + cnt.get("quiz", 0), 6)

    ranked = sorted(subjects, key=weight, reverse=True)
    careers, seen = [], set()
    for s in ranked:
        for name, emoji, reason in _CAREER_MAP.get(s, []):
            if name in seen:
                continue
            seen.add(name)
            careers.append({
                "career_name": name, "career_emoji": emoji,
                "match_score": int(max(40, min(95, round(weight(s) * 0.85)))),
                "reason": reason, "key_subjects": [s.capitalize()],
                "advice": f"{s.capitalize()} fanidan mashqni davom ettiring.",
            })
            if len(careers) >= 4:
                break
        if len(careers) >= 4:
            break
    best = ranked[:2]
    strengths = [f"{s.capitalize()} ({subjects[s]}%)" for s in best]
    return {
        "career_directions": careers,
        "strengths": strengths,
        "overall_summary": (f"Eng kuchli fanlari: {', '.join(s.capitalize() for s in best)}. "
                            "Shu yo'nalishlarda mashq qilishni davom ettirish tavsiya etiladi."),
        "improvement_plan": "Zaif mavzular bo'yicha har hafta 2-3 ta viktorina o'ynab, xatolar ustida ishlash foydali.",
        "motivation": "Har bir xato — yangi bilim sari qadam!",
        "parent_message": (f"Farzandingiz {', '.join(s.capitalize() for s in best)} fanlarida yaxshi natija ko'rsatmoqda. "
                           "Uning qiziqishini qo'llab-quvvatlang."),
    }


def _growth_lines(data: Dict) -> list:
    lines = []
    if data.get("avg_score") is not None:
        lines.append(f"Umumiy o'rtacha natija: {data['avg_score']}%")
    if data.get("trend") is not None:
        sign = "+" if data["trend"] >= 0 else ""
        lines.append(f"Dastlabki natijalarga nisbatan o'zgarish: {sign}{data['trend']} ball")
    rg = data.get("retry_gain")
    if rg:
        lines.append(f"Xatolar ustida ishlash ({rg['count']} ta viktorina): {rg['before']}% → {rg['after']}%")
    return lines


async def build_career_prediction(db: AsyncSession, user: User) -> Dict:
    """Return the career-prediction payload (ready False with a message, error True, or full result)."""
    data = await collect_career_data(db, user)
    n = data["data_points"]
    if n < MIN_DATA_POINTS:
        return {
            "ready": False,
            "message": (f"Kasb yo'nalishini aniqlash uchun kamida {MIN_DATA_POINTS} ta natija kerak "
                        f"(uy vazifasi tekshiruvi yoki viktorina). Hozircha {n} ta bor."),
            "submissions_needed": MIN_DATA_POINTS - n,
            "total_submissions": data["submissions"],
            "total_quizzes": data["quizzes"],
            "career_directions": [],
        }
    if len(data["subjects_avg"]) < MIN_SUBJECTS:
        return {
            "ready": False,
            "message": f"Kasb yo'nalishini aniqlash uchun kamida {MIN_SUBJECTS} ta fandan natija kerak.",
            "current_subjects": list(data["subjects_avg"].keys()),
            "total_submissions": data["submissions"],
            "total_quizzes": data["quizzes"],
            "career_directions": [],
        }

    prediction = await _gemini.predict_career({
        "grade": user.grade or 7,
        "total_submissions": data["submissions"],
        "total_quizzes": data["quizzes"],
        "subjects": data["subjects_avg"],
        "activity": data["activity"],
        "growth_lines": _growth_lines(data),
        "weak_topics": data["weak_topics"],
        "strong_topics": data["strong_topics"],
    })
    source = "ai"
    if prediction.get("error") or not prediction.get("career_directions"):
        # Gemini down/slow: rule-based fallback so the card and the parent alert still work
        logger.warning(f"[career] AI javobi yo'q ({prediction.get('error_message')}) — zaxira tahlil")
        prediction = fallback_prediction(data)
        source = "fallback"

    return {
        "ready": True,
        "student_name": user.full_name,
        "grade": user.grade,
        "subjects_analyzed": data["subjects_avg"],
        "total_submissions": data["submissions"],
        "total_quizzes": data["quizzes"],
        "activity": data["activity"],
        "avg_score": data["avg_score"],
        "trend": data["trend"],
        "retry_gain": data["retry_gain"],
        "source": source,
        **prediction,
    }


def format_parent_alert(child: User, result: Dict) -> str:
    """Telegram HTML message for the parent. Every dynamic value is escaped."""
    from backend.bot.utils import esc  # lazy: keeps telegram out of import time

    name = esc(child.full_name or "Farzandingiz")
    lines = [f"🧭 <b>{name} — kasbga yo'naltirish tahlili</b>", "", "<b>Farzandingiz so'nggi paytda:</b>"]
    quizzes, subs = result.get("total_quizzes", 0), result.get("total_submissions", 0)
    lines.append(f"• {quizzes} ta viktorina o'ynadi, {subs} ta uy vazifasini tekshirtirdi")
    activity = result.get("activity") or {}
    top = list(activity.items())[:3]
    if top:
        parts = [f"{esc(s.capitalize())} ({c.get('homework', 0) + c.get('quiz', 0)})" for s, c in top]
        lines.append(f"• Eng ko'p shug'ullangan fanlari: {', '.join(parts)}")
    if result.get("avg_score") is not None:
        lines.append(f"• O'rtacha natija: {esc(result['avg_score'])}%")
    rg = result.get("retry_gain")
    if rg:
        lines.append(f"• Xatolar ustida ishlab, natijasini {esc(rg['before'])}% dan {esc(rg['after'])}% ga yetkazdi")
    if result.get("trend") is not None and result["trend"] > 0:
        lines.append(f"• Natijalari o'smoqda: +{esc(result['trend'])} ball")

    strengths = result.get("strengths") or []
    if not strengths:
        best = sorted((result.get("subjects_analyzed") or {}).items(), key=lambda kv: -kv[1])[:2]
        strengths = [f"{s.capitalize()} ({v}%)" for s, v in best]
    if strengths:
        lines += ["", f"💪 <b>Kuchli tomonlari:</b> {esc(', '.join(map(str, strengths[:4])))}"]

    careers = [c for c in result.get("career_directions") or [] if isinstance(c, dict)][:3]
    if careers:
        lines += ["", "🎯 <b>Mos kasblar:</b>"]
        for c in careers:
            title = " ".join(str(c.get("career_name", "")).split())
            lines.append(f"{esc(c.get('career_emoji') or '📌')} <b>{esc(title)}</b> — {esc(c.get('match_score', '?'))}%")
            reason = " ".join(str(c.get("reason", "")).split())
            if reason:
                lines.append(f"   <i>{esc(reason)}</i>")

    msg = (result.get("parent_message") or result.get("overall_summary") or "").strip()
    if msg:
        lines += ["", f"💬 {esc(' '.join(msg.split()))}"]
    lines += ["", "<i>Bu tavsiya, yakuniy xulosa emas.</i>"]
    return "\n".join(lines)


async def send_career_alert(student_id: uuid.UUID, trigger: str = "auto") -> Dict:
    """Send the career alert to the child's linked parent. Never raises.

    Returns {"status": "sent" | "skipped" | "failed", "reason": <key>, "message": <Uzbek>}.
    Rate limit: one sent alert per AUTO_ALERT_INTERVAL for auto triggers,
    MANUAL_ALERT_INTERVAL for the parent's manual button.
    """
    def _res(status, reason, **extra):
        out = {"status": status, "reason": reason, "message": ALERT_MESSAGES.get(reason, "")}
        out.update(extra)
        if status != "sent":
            logger.info(f"[career_alert] {trigger} {student_id}: {status} ({reason})")
        return out

    async with _alert_locks[student_id]:
        try:
            async with async_session() as db:
                child = (await db.execute(select(User).where(User.id == student_id))).scalars().first()
                if not child:
                    return _res("skipped", "no_student")
                if not child.parent_id:
                    return _res("skipped", "no_parent")
                parent = (await db.execute(select(User).where(User.id == child.parent_id))).scalars().first()
                # Browser accounts have synthetic negative telegram_id — no chat to send to
                if not parent or not parent.telegram_id or parent.telegram_id <= 0:
                    return _res("skipped", "parent_no_telegram")

                interval = MANUAL_ALERT_INTERVAL if trigger == "manual" else AUTO_ALERT_INTERVAL
                since = datetime.utcnow() - interval
                last = (await db.execute(
                    select(CareerAlert)
                    .where(CareerAlert.student_id == child.id, CareerAlert.status == "sent",
                           CareerAlert.created_at >= since)
                    .order_by(desc(CareerAlert.created_at)).limit(1)
                )).scalars().first()
                if last:
                    retry_at = last.created_at + interval
                    return _res("skipped", "rate_limited", retry_after_s=max(0, int((retry_at - datetime.utcnow()).total_seconds())))

                bot = notification_service.bot
                if not bot:
                    logger.warning("[career_alert] Telegram bot yo'q (token bo'sh yoki ishga tushmagan) — xabar yuborilmadi")
                    return _res("skipped", "bot_unavailable")

                result = await build_career_prediction(db, child)
                if result.get("error"):
                    return _res("skipped", "ai_failed")
                if not result.get("ready"):
                    return _res("skipped", "not_enough_data", detail=result.get("message"))

                from backend.bot.utils import send_html
                text = format_parent_alert(child, result)
                status = "sent"
                try:
                    await send_html(text, send=functools.partial(bot.send_message, parent.telegram_id))
                    logger.info(f"[career_alert] ota-onaga yuborildi (student {child.id}, {trigger})")
                except Exception as e:  # noqa: BLE001
                    status = "failed"
                    logger.error(f"[career_alert] yuborishda xato: {type(e).__name__}: {e}")
                db.add(CareerAlert(
                    student_id=child.id, parent_id=parent.id, trigger=trigger, status=status,
                    details={"careers": [c.get("career_name") for c in result.get("career_directions", [])][:5]},
                ))
                await db.commit()
                return _res(status, "sent" if status == "sent" else "failed")
        except Exception as e:  # noqa: BLE001 — alerts must never break the caller
            logger.error(f"[career_alert] kutilmagan xato: {type(e).__name__}: {e}")
            return _res("failed", "failed")


def schedule_career_alert(student_id: uuid.UUID) -> None:
    """Fire-and-forget auto alert after a quiz (keeps a reference so the task isn't GC'd)."""
    try:
        task = asyncio.create_task(send_career_alert(student_id, trigger="auto"))
    except RuntimeError:
        return
    _background_tasks.add(task)
    task.add_done_callback(_background_tasks.discard)

"""Xatodan xotiraga API — quiz agent, mnemonic agent, retry round.

Flow: POST /start -> POST /{id}/submit -> POST /{id}/mnemonics -> POST /{id}/retry.
Finishing the main round schedules the (rate-limited) career alert to the parent.
"""

import logging
from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select, desc
from sqlalchemy.ext.asyncio import AsyncSession

from backend.database import get_db
from backend.models.user import User
from backend.models.quiz import QuizAttempt
from backend.services.quiz_bank import QUIZ_SUBJECTS
from backend.services import quiz_service as qs
from backend.services.career_service import schedule_career_alert

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/quiz", tags=["quiz"])


class StartRequest(BaseModel):
    telegram_id: int
    subject: str = Field(max_length=50)
    topic: str | None = Field(default=None, max_length=120)


class AnswerIn(BaseModel):
    id: str = Field(max_length=10)
    chosen_index: int | None = None      # null = time ran out
    time_ms: int = Field(default=0, ge=0, le=600_000)


class AnswersRequest(BaseModel):
    telegram_id: int
    answers: list[AnswerIn] = Field(default_factory=list, max_length=30)


class OwnerRequest(BaseModel):
    telegram_id: int


async def _student(db: AsyncSession, telegram_id: int) -> User:
    res = await db.execute(
        select(User).where(User.telegram_id == telegram_id, User.role == "student").order_by(User.created_at.desc())
    )
    user = res.scalars().first()
    if not user:
        raise HTTPException(status_code=404, detail="O'quvchi topilmadi. Avval ro'yxatdan o'ting.")
    return user


async def _attempt(db: AsyncSession, attempt_id: UUID, telegram_id: int) -> QuizAttempt:
    student = await _student(db, telegram_id)
    attempt = await db.get(QuizAttempt, attempt_id)
    if not attempt or attempt.student_id != student.id:
        raise HTTPException(status_code=404, detail="Viktorina topilmadi. Yangi o'yin boshlang.")
    return attempt


def _summary(a: QuizAttempt) -> dict:
    return {
        "id": str(a.id),
        "subject": a.subject,
        "subject_label": QUIZ_SUBJECTS.get(a.subject, {}).get("label", a.subject),
        "topic": a.topic,
        "status": a.status,
        "total": a.total,
        "correct": a.correct_count,
        "score": a.score,
        "points": a.points,
        "best_streak": a.best_streak,
        "mistakes": len(a.mistakes or []) if a.mistakes is not None else None,
        "retry_correct": a.retry_correct,
        "retry_total": a.retry_total,
        "created_at": a.created_at.isoformat() if a.created_at else None,
    }


@router.get("/subjects")
async def list_subjects():
    """Reading subjects available for the quiz, with suggested topics."""
    return [
        {"key": k, "label": v["label"], "emoji": v["emoji"], "topics": v["topics"]}
        for k, v in QUIZ_SUBJECTS.items()
    ]


@router.post("/start")
async def start_quiz(data: StartRequest, db: AsyncSession = Depends(get_db)):
    """Quiz agent: generate a grade-appropriate quiz (Gemini, validated) or use the fallback bank."""
    subject = qs.normalize_subject(data.subject)
    if not subject:
        raise HTTPException(status_code=400, detail="Bu fan uchun viktorina hali yo'q.")
    student = await _student(db, data.telegram_id)
    grade = student.grade or 7

    questions, source = await qs.generate_quiz(subject, grade, data.topic)
    topic = (data.topic or "").strip()[:120] or None
    attempt = QuizAttempt(
        student_id=student.id, subject=subject, topic=topic, grade=grade, source=source,
        questions=questions, total=len(questions), status="started",
    )
    db.add(attempt)
    await db.commit()  # commit now: the client may submit before the dependency teardown runs
    return {
        "attempt_id": str(attempt.id),
        "subject": subject,
        "subject_label": QUIZ_SUBJECTS[subject]["label"],
        "topic": topic,
        "grade": grade,
        "source": source,
        "time_limit_s": qs.TIME_LIMIT_S,
        "questions": [qs.public_question(q) for q in questions],
    }


@router.post("/{attempt_id}/submit")
async def submit_quiz(attempt_id: UUID, data: AnswersRequest, db: AsyncSession = Depends(get_db)):
    """Grade the main round (server-side) and store it. Re-submitting returns the stored result."""
    attempt = await _attempt(db, attempt_id, data.telegram_id)
    questions = attempt.questions or []
    if attempt.status == "started":
        graded = qs.grade_round(questions, [a.model_dump() for a in data.answers])
        attempt.answers = graded["results"]
        attempt.correct_count = graded["correct"]
        attempt.score = graded["score"]
        attempt.points = graded["points"]
        attempt.best_streak = graded["best_streak"]
        attempt.mistakes = qs.mistakes_from(questions, graded)
        attempt.status = "finished"
        attempt.finished_at = datetime.utcnow()
        await db.commit()
        # Career agent: proactive parent alert (rate-limited inside, never raises)
        schedule_career_alert(attempt.student_id)
    results = attempt.answers or []
    return {
        "attempt_id": str(attempt.id),
        "total": attempt.total,
        "correct": attempt.correct_count,
        "score": attempt.score,
        "points": attempt.points,
        "best_streak": attempt.best_streak,
        "results": results,
        "mistakes": [
            {k: m.get(k) for k in ("id", "question", "wrong_answer", "correct_answer")}
            for m in (attempt.mistakes or [])
        ],
    }


@router.post("/{attempt_id}/mnemonics")
async def quiz_mnemonics(attempt_id: UUID, data: OwnerRequest, db: AsyncSession = Depends(get_db)):
    """Mnemonic agent: a vivid mnemonic + short explanation per mistake, plus reworded retry questions.

    Cached on the attempt, so calling it again is instant and returns the same cards.
    """
    attempt = await _attempt(db, attempt_id, data.telegram_id)
    if attempt.status == "started":
        raise HTTPException(status_code=409, detail="Avval viktorinani yakunlang.")
    mistakes = attempt.mistakes or []
    if not mistakes:
        return {"source": None, "items": [], "retry_questions": []}

    if attempt.retry_questions is None or not all("mnemonic" in m for m in mistakes):
        cards, retry, source = await qs.build_mnemonics(attempt.subject, attempt.grade or 7, attempt.questions or [], mistakes)
        attempt.mistakes = cards
        attempt.retry_questions = retry
        attempt.mnemonic_source = source
        await db.commit()

    return {
        "source": attempt.mnemonic_source,
        "items": attempt.mistakes,
        "retry_questions": [qs.public_question(q) for q in attempt.retry_questions or []],
    }


@router.post("/{attempt_id}/retry")
async def retry_quiz(attempt_id: UUID, data: AnswersRequest, db: AsyncSession = Depends(get_db)):
    """Grade the retry round and return the before/after summary."""
    attempt = await _attempt(db, attempt_id, data.telegram_id)
    if not attempt.retry_questions:
        raise HTTPException(status_code=409, detail="Qayta sinash uchun savollar hali tayyor emas.")
    if attempt.status != "retried":
        graded = qs.grade_round(attempt.retry_questions, [a.model_dump() for a in data.answers])
        attempt.retry_answers = graded["results"]
        attempt.retry_correct = graded["correct"]
        attempt.retry_total = graded["total"]
        attempt.status = "retried"
        attempt.retried_at = datetime.utcnow()
        await db.commit()

    total = attempt.total or 0
    before = attempt.correct_count or 0
    after = before + (attempt.retry_correct or 0)
    return {
        "attempt_id": str(attempt.id),
        "retry_correct": attempt.retry_correct,
        "retry_total": attempt.retry_total,
        "results": attempt.retry_answers or [],
        "before": {"correct": before, "total": total, "score": round(before * 100 / total, 1) if total else 0},
        "after": {"correct": after, "total": total, "score": round(after * 100 / total, 1) if total else 0},
    }


@router.get("/history")
async def quiz_history(telegram_id: int = Query(...), limit: int = Query(10, ge=1, le=50), db: AsyncSession = Depends(get_db)):
    """Recent quiz attempts of a student (newest first)."""
    student = await _student(db, telegram_id)
    res = await db.execute(
        select(QuizAttempt)
        .where(QuizAttempt.student_id == student.id, QuizAttempt.status != "started")
        .order_by(desc(QuizAttempt.created_at)).limit(limit)
    )
    return [_summary(a) for a in res.scalars().all()]

"""AI Chat API — o'quvchi masala haqida AI bilan suhbatlashadi."""

import logging
from uuid import UUID
from pydantic import BaseModel
from typing import List, Optional
from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.database import get_db
from backend.models.user import User
from backend.models.submission import Submission
from backend.services.gemini_service import GeminiService

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/chat", tags=["chat"])

gemini = GeminiService()

MAX_MESSAGE_CHARS = 1000
MAX_HISTORY_TURNS = 20


class ChatMessage(BaseModel):
    role: str  # "student" yoki "ai"
    text: str


class ChatRequest(BaseModel):
    telegram_id: int
    submission_id: Optional[str] = None
    problem_number: Optional[int] = None
    message: str
    history: List[ChatMessage] = []
    topic: Optional[str] = None  # Umumiy mavzu haqida savol


@router.post("/message")
async def chat_message(req: ChatRequest, db: AsyncSession = Depends(get_db)):
    """O'quvchi AI bilan suhbatlashadi — masala yoki mavzu haqida."""

    # User olish
    result = await db.execute(select(User).where(User.telegram_id == req.telegram_id).limit(1))
    user = result.scalars().first()
    grade = (user.grade if user else None) or 7
    message = (req.message or "").strip()[:MAX_MESSAGE_CHARS]
    if not message:
        return JSONResponse(
            status_code=400,
            content={"reply": "Savolingizni yozing.", "suggestions": []},
        )

    # Masala ma'lumotlarini olish (agar submission_id berilgan bo'lsa)
    problem_data = {}
    submission = None
    if req.submission_id:
        try:
            sub_uuid = UUID(str(req.submission_id))
        except (ValueError, TypeError):
            sub_uuid = None
        if sub_uuid is not None:
            sub_result = await db.execute(
                select(Submission).where(Submission.id == sub_uuid)
            )
            submission = sub_result.scalar_one_or_none()
        if submission and isinstance(submission.ai_result, dict) and req.problem_number is not None:
            for p in submission.ai_result.get("problems", []):
                if isinstance(p, dict) and str(p.get("number")) == str(req.problem_number):
                    problem_data = p
                    break

    # Fan: submission fani -> user fani -> matematika (avval "None fani" chiqardi)
    subject = (
        (submission.subject if submission else None)
        or (user.subject if user else None)
        or "matematika"
    )

    # Conversation history
    history = [
        {"role": m.role, "text": (m.text or "")[:MAX_MESSAGE_CHARS * 2]}
        for m in req.history[-MAX_HISTORY_TURNS:]
    ]

    try:
        if problem_data:
            # Masala haqida suhbat
            reply = await gemini.chat_about_problem(
                problem_data=problem_data,
                conversation_history=history,
                student_message=message,
                grade=grade,
                subject=subject,
            )
        else:
            # Umumiy mavzu haqida suhbat (masalasiz)
            reply = await gemini.chat_about_topic(
                topic=(req.topic or message)[:MAX_MESSAGE_CHARS],
                conversation_history=history,
                student_message=message,
                grade=grade,
                subject=subject,
            )

        # Tezkor tugmalar taklifi
        suggestions = _get_suggestions(message, problem_data)

        return {
            "reply": reply,
            "suggestions": suggestions,
        }

    except Exception as e:
        logger.error(f"Chat xatosi: {e}", exc_info=True)
        return JSONResponse(
            status_code=500,
            content={"reply": "Javob olishda xatolik. Qayta urinib ko'ring.", "suggestions": []}
        )


def _get_suggestions(message: str, problem_data: dict) -> list:
    """Keyingi savol uchun tezkor tugmalar."""
    base = [
        "Boshqa usulda tushuntir",
        "Hayotiy misol ber",
        "Shunga o'xshash masala ber",
    ]
    if problem_data:
        base.insert(0, "Nega bunday?")
    return base[:4]

"""Xatodan xotiraga — quiz attempts (quiz agent + mnemonic agent) and career alert log."""

import uuid
from datetime import datetime
from sqlalchemy import String, Integer, Float, DateTime, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.dialects.postgresql import UUID, JSONB

from backend.database import Base


class QuizAttempt(Base):
    """One quiz game: main round, mistakes with mnemonics, and the retry round."""
    __tablename__ = "quiz_attempts"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    student_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    subject: Mapped[str] = mapped_column(String(50), nullable=False)        # lowercase key, e.g. "biologiya"
    topic: Mapped[str | None] = mapped_column(String(200))
    grade: Mapped[int | None] = mapped_column(Integer)
    source: Mapped[str] = mapped_column(String(20), default="ai")            # ai | fallback | mixed

    # Questions with correct answers (server-side copy, used for grading)
    questions: Mapped[list | None] = mapped_column(JSONB)
    # Main round
    answers: Mapped[list | None] = mapped_column(JSONB)                      # [{id, chosen_index, time_ms, is_correct, points}]
    total: Mapped[int] = mapped_column(Integer, default=0)
    correct_count: Mapped[int | None] = mapped_column(Integer)
    score: Mapped[float | None] = mapped_column(Float)                       # 0-100 percentage
    points: Mapped[int | None] = mapped_column(Integer)
    best_streak: Mapped[int | None] = mapped_column(Integer)
    # Mistakes enriched by the mnemonic agent: [{id, question, wrong_answer, correct_answer, mnemonic, explanation}]
    mistakes: Mapped[list | None] = mapped_column(JSONB)
    mnemonic_source: Mapped[str | None] = mapped_column(String(20))          # ai | fallback | mixed
    # Retry round (reworded variants of missed facts)
    retry_questions: Mapped[list | None] = mapped_column(JSONB)
    retry_answers: Mapped[list | None] = mapped_column(JSONB)
    retry_correct: Mapped[int | None] = mapped_column(Integer)
    retry_total: Mapped[int | None] = mapped_column(Integer)

    status: Mapped[str] = mapped_column(String(20), default="started")      # started | finished | retried
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, index=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime)
    retried_at: Mapped[datetime | None] = mapped_column(DateTime)


class CareerAlert(Base):
    """Proactive career alerts sent to parents (used for rate limiting)."""
    __tablename__ = "career_alerts"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    student_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    parent_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"))
    trigger: Mapped[str] = mapped_column(String(20), default="auto")         # auto | manual
    status: Mapped[str] = mapped_column(String(20), default="sent")          # sent | failed
    details: Mapped[dict | None] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, index=True)

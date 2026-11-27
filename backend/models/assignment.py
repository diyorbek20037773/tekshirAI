"""Assignment modeli — o'qituvchi topshiriqlari"""

import uuid
from datetime import datetime
from sqlalchemy import String, Integer, Text, DateTime, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.dialects.postgresql import UUID

from backend.database import Base


class Assignment(Base):
    __tablename__ = "assignments"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    teacher_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    classroom_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("classrooms.id"), nullable=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    subject: Mapped[str] = mapped_column(String(100), nullable=False)
    grade: Mapped[int] = mapped_column(Integer, nullable=False)
    image_url: Mapped[str | None] = mapped_column(Text)
    due_date: Mapped[datetime | None] = mapped_column(DateTime)
    # Virtual laboratoriya topshirig'i bo'lsa — tajriba slug'i (masalan "cu-hydroxide")
    lab_experiment: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    # Relationships
    teacher = relationship("User", lazy="selectin")
    classroom = relationship("Classroom", lazy="selectin")
    # lazy="select": har bir topshiriq bilan barcha javoblar (base64 rasmlar bilan) yuklanmasin.
    # Hech bir kod assignment.submissions atributini o'qimaydi; kerak bo'lsa selectinload() bilan oling.
    submissions = relationship("Submission", back_populates="assignment", lazy="select")

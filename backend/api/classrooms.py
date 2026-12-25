"""Sinflar API — CRUD, statistika, o'quvchilar."""

import uuid
from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, func, and_
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import noload

from backend.database import get_db
from backend.api.auth import get_current_user
from backend.models.user import User
from backend.models.classroom import Classroom, ClassroomStudent
from backend.models.submission import Submission
from backend.schemas.classroom import ClassroomCreate, ClassroomResponse, ClassroomWithStats
from backend.schemas.user import UserResponse

router = APIRouter(prefix="/api/classrooms", tags=["classrooms"])


@router.get("/", response_model=List[ClassroomWithStats])
async def list_classrooms(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """O'qituvchining barcha sinflari."""
    result = await db.execute(
        select(Classroom)
        # The response uses only scalar columns: skip the selectin eager chain
        # (teacher, and every ClassroomStudent -> User -> game profile).
        .options(noload(Classroom.teacher), noload(Classroom.students))
        .where(Classroom.teacher_id == current_user.id)
    )
    classrooms = result.scalars().all()
    classroom_ids = [c.id for c in classrooms]

    # Two GROUP BY queries for all classrooms instead of two queries per classroom (N+1)
    student_counts: dict = {}
    avg_scores: dict = {}
    if classroom_ids:
        count_rows = await db.execute(
            select(ClassroomStudent.classroom_id, func.count())
            .where(ClassroomStudent.classroom_id.in_(classroom_ids))
            .group_by(ClassroomStudent.classroom_id)
        )
        student_counts = {cid: cnt for cid, cnt in count_rows.all()}
        avg_rows = await db.execute(
            select(Submission.classroom_id, func.avg(Submission.score))
            .where(Submission.classroom_id.in_(classroom_ids), Submission.status == "completed")
            .group_by(Submission.classroom_id)
        )
        avg_scores = {cid: avg for cid, avg in avg_rows.all()}

    response = []
    for c in classrooms:
        student_count = student_counts.get(c.id, 0) or 0
        avg_score = avg_scores.get(c.id)

        response.append(ClassroomWithStats(
            id=c.id,
            teacher_id=c.teacher_id,
            name=c.name,
            subject=c.subject,
            invite_code=c.invite_code,
            created_at=c.created_at,
            student_count=student_count,
            avg_score=round(avg_score, 1) if avg_score else None,
        ))

    return response


@router.post("/", response_model=ClassroomResponse)
async def create_classroom(
    data: ClassroomCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Yangi sinf yaratish."""
    classroom = Classroom(
        teacher_id=current_user.id,
        name=data.name,
        subject=data.subject,
    )
    db.add(classroom)
    await db.flush()
    return classroom


@router.get("/{classroom_id}")
async def get_classroom(
    classroom_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Bitta sinf ma'lumotlari."""
    result = await db.execute(
        select(Classroom).where(
            and_(Classroom.id == classroom_id, Classroom.teacher_id == current_user.id)
        )
    )
    classroom = result.scalar_one_or_none()
    if not classroom:
        raise HTTPException(status_code=404, detail="Sinf topilmadi")

    # O'quvchilar
    students_result = await db.execute(
        select(User).join(ClassroomStudent, ClassroomStudent.student_id == User.id)
        .where(ClassroomStudent.classroom_id == classroom_id)
    )
    students = students_result.scalars().all()

    return {
        "classroom": ClassroomResponse.model_validate(classroom),
        "students": [UserResponse.model_validate(s) for s in students],
    }


@router.get("/{classroom_id}/stats")
async def get_classroom_stats(
    classroom_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Sinf statistikasi — o'quvchilar reytingi, mavzu analitikasi."""
    # O'quvchilar va ularning o'rtacha ballari
    result = await db.execute(
        select(
            User.id, User.full_name,
            func.avg(Submission.score).label("avg_score"),
            func.count(Submission.id).label("total_submissions"),
        )
        .join(ClassroomStudent, ClassroomStudent.student_id == User.id)
        .outerjoin(Submission, and_(
            Submission.student_id == User.id,
            Submission.status == "completed"
        ))
        .where(ClassroomStudent.classroom_id == classroom_id)
        .group_by(User.id, User.full_name)
        .order_by(func.avg(Submission.score).desc().nulls_last())
    )
    rows = result.all()

    students_stats = [
        {
            "id": str(row[0]),
            "name": row[1],
            "avg_score": round(row[2], 1) if row[2] else 0,
            "total_submissions": row[3],
        }
        for row in rows
    ]

    return {"students": students_stats}

"""Virtual laboratoriya API — tajriba natijalarini saqlash va o'qituvchiga ko'rsatish."""

from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select, desc
from sqlalchemy.ext.asyncio import AsyncSession

from backend.database import get_db
from backend.models.user import User
from backend.models.assignment import Assignment
from backend.models.lab import LabAttempt

router = APIRouter(prefix="/api/lab", tags=["lab"])

# Frontend'dagi tajribalar ro'yxati bilan bir xil bo'lishi shart (frontend/src/lab/engine/experiments.js)
LAB_EXPERIMENTS = {
    "cu-hydroxide": {"subject": "kimyo", "title": "Mis(II) gidroksid olish"},
    "phenolphthalein": {"subject": "kimyo", "title": "Ishqorni indikator bilan aniqlash"},
    "neutralization": {"subject": "kimyo", "title": "Neytrallanish reaksiyasi"},
    "zinc-hcl": {"subject": "kimyo", "title": "Rux va xlorid kislota"},
    "ohm-law": {"subject": "fizika", "title": "Om qonuni"},
    "pendulum": {"subject": "fizika", "title": "Matematik mayatnik"},
}


class AttemptCreate(BaseModel):
    telegram_id: int
    experiment_slug: str
    assignment_id: str | None = None
    score: int = Field(ge=1, le=5)
    mistakes: int = Field(default=0, ge=0, le=999)
    duration_sec: int = Field(default=0, ge=0, le=24 * 3600)
    completed: bool = True
    details: dict | None = None
    client_id: str | None = Field(default=None, max_length=64)
    finished_at: str | None = None  # oflayn bajarilgan bo'lsa — asl vaqt


def _attempt_to_dict(a: LabAttempt) -> dict:
    return {
        "id": str(a.id),
        "experiment_slug": a.experiment_slug,
        "experiment_title": LAB_EXPERIMENTS.get(a.experiment_slug, {}).get("title", a.experiment_slug),
        "assignment_id": str(a.assignment_id) if a.assignment_id else None,
        "score": a.score,
        "mistakes": a.mistakes,
        "duration_sec": a.duration_sec,
        "completed": a.completed,
        "details": a.details,
        "created_at": a.created_at.isoformat() if a.created_at else None,
    }


async def _get_user(db: AsyncSession, telegram_id: int, role: str) -> User | None:
    res = await db.execute(select(User).where(User.telegram_id == telegram_id, User.role == role))
    return res.scalars().first()


@router.get("/experiments")
async def list_experiments():
    """Laboratoriya tajribalari (o'qituvchi vazifa yaratishda tanlaydi)."""
    return [{"slug": k, **v} for k, v in LAB_EXPERIMENTS.items()]


@router.post("/attempts")
async def create_attempt(data: AttemptCreate, db: AsyncSession = Depends(get_db)):
    """O'quvchi tajribani yakunladi — natija saqlanadi (oflayn navbatdan ham keladi)."""
    if data.experiment_slug not in LAB_EXPERIMENTS:
        raise HTTPException(status_code=400, detail="Noma'lum tajriba")

    student = await _get_user(db, data.telegram_id, "student")
    if not student:
        raise HTTPException(status_code=404, detail="O'quvchi topilmadi")

    # Idempotentlik: oflayn navbat bir xil urinishni qayta yuborsa — eskisini qaytaramiz
    if data.client_id:
        existing = await db.execute(select(LabAttempt).where(LabAttempt.client_id == data.client_id))
        found = existing.scalars().first()
        if found:
            return {"status": "exists", **_attempt_to_dict(found)}

    assignment_id = None
    if data.assignment_id:
        try:
            aid = UUID(data.assignment_id)
        except (ValueError, TypeError):
            raise HTTPException(status_code=400, detail="Noto'g'ri topshiriq identifikatori")
        a_res = await db.execute(select(Assignment).where(Assignment.id == aid))
        if a_res.scalar_one_or_none():
            assignment_id = aid  # o'chirilgan topshiriq bo'lsa — urinish erkin rejim sifatida saqlanadi

    # Oflayn bajarilgan urinish — asl tugash vaqti (UTC, naive — boshqa jadvallar kabi)
    created_at = datetime.utcnow()
    if data.finished_at:
        try:
            parsed = datetime.fromisoformat(data.finished_at.replace("Z", "+00:00"))
            if parsed.tzinfo is not None:
                parsed = parsed.astimezone(timezone.utc).replace(tzinfo=None)
            if parsed <= created_at:
                created_at = parsed
        except ValueError:
            pass

    attempt = LabAttempt(
        student_id=student.id,
        assignment_id=assignment_id,
        experiment_slug=data.experiment_slug,
        score=data.score,
        mistakes=data.mistakes,
        duration_sec=data.duration_sec,
        completed=data.completed,
        details=data.details,
        client_id=data.client_id,
        created_at=created_at,
    )
    db.add(attempt)
    await db.flush()
    return {"status": "created", **_attempt_to_dict(attempt)}


@router.get("/attempts/student")
async def student_attempts(telegram_id: int = Query(...), db: AsyncSession = Depends(get_db)):
    """O'quvchining o'z urinishlari (vazifa holati va tarix uchun)."""
    student = await _get_user(db, telegram_id, "student")
    if not student:
        raise HTTPException(status_code=404, detail="O'quvchi topilmadi")
    res = await db.execute(
        select(LabAttempt).where(LabAttempt.student_id == student.id).order_by(desc(LabAttempt.created_at)).limit(100)
    )
    return [_attempt_to_dict(a) for a in res.scalars().all()]


@router.get("/assignment/{assignment_id}/results")
async def assignment_results(assignment_id: str, telegram_id: int = Query(...), db: AsyncSession = Depends(get_db)):
    """O'qituvchi: shu lab-topshiriqni bajargan o'quvchilar (eng yaxshi va oxirgi natija)."""
    try:
        aid = UUID(assignment_id)
    except (ValueError, TypeError):
        raise HTTPException(status_code=400, detail="Noto'g'ri topshiriq identifikatori")

    a_res = await db.execute(select(Assignment).where(Assignment.id == aid))
    assignment = a_res.scalar_one_or_none()
    if not assignment:
        raise HTTPException(status_code=404, detail="Topshiriq topilmadi")

    teacher = await _get_user(db, telegram_id, "teacher")
    if not teacher or assignment.teacher_id != teacher.id:
        raise HTTPException(status_code=403, detail="Bu topshiriq sizga tegishli emas")

    res = await db.execute(
        select(LabAttempt).where(LabAttempt.assignment_id == aid).order_by(desc(LabAttempt.created_at))
    )
    attempts = res.scalars().all()
    if not attempts:
        return []

    by_student: dict = {}
    for a in attempts:
        by_student.setdefault(a.student_id, []).append(a)

    u_res = await db.execute(select(User).where(User.id.in_(list(by_student.keys()))))
    users = {u.id: u for u in u_res.scalars().all()}

    out = []
    for sid, items in by_student.items():
        user = users.get(sid)
        if not user:
            continue
        latest = items[0]
        best = max(items, key=lambda x: (x.score, -x.mistakes, -x.duration_sec))
        out.append({
            "student_id": str(sid),
            "student_name": user.full_name,
            "grade": user.grade,
            "class_letter": user.class_letter,
            "attempts": len(items),
            "best": _attempt_to_dict(best),
            "latest": _attempt_to_dict(latest),
        })
    out.sort(key=lambda x: x["latest"]["created_at"] or "", reverse=True)
    return out

"""Demo kirish — hakaton/taqdimot uchun bir bosishda kirish (parol, ism, maktab so'ralmaydi).

POST /api/demo/login {role, telegram_id?, name?}
  • Telegram ichida (telegram_id berilgan) — shu Telegram foydalanuvchisiga demo akkaunt ochiladi
    (ism Telegram'dan), har kim o'z akkauntida ishlaydi.
  • Brauzerda — har bir rol uchun umumiy demo akkaunt (o'quvchi, o'qituvchi, ota-ona, direktor).
Barcha demo akkauntlar bitta demo maktab/sinfda: o'qituvchi topshiriqlari o'quvchiga ko'rinadi,
ota-ona o'quvchiga bog'langan, direktor tasdiqlangan.
DEMO_MODE=0 qilib o'chiriladi.
"""

import asyncio

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from backend.config import settings
from backend.database import get_db
from backend.models.user import User
from backend.models.assignment import Assignment

router = APIRouter(prefix="/api/demo", tags=["demo"])

DEMO_SCHOOL = {
    "viloyat": "Surxondaryo viloyati",
    "tuman": "Termiz shahri",
    "maktab": "1-sonli umumta'lim maktabi (demo)",
}
DEMO_GRADE, DEMO_LETTER = 8, "A"

# Brauzer uchun umumiy demo akkauntlar: barqaror sintetik telegram_id (haqiqiy ID'lar musbat)
SHARED = {
    "student": {"telegram_id": -900001, "full_name": "Demo O'quvchi", "username": "demo_oquvchi", "gender": "male"},
    "teacher": {"telegram_id": -900002, "full_name": "Demo O'qituvchi", "username": "demo_oqituvchi", "gender": "female", "subject": "Kimyo"},
    "parent": {"telegram_id": -900003, "full_name": "Demo Ota-ona", "username": "demo_otaona", "gender": "male"},
    "director": {"telegram_id": -900004, "full_name": "Demo Direktor", "username": "demo_direktor", "gender": "male"},
}
# Concurrent first-time demo logins used to create duplicate shared accounts: each request
# saw no row (the other's insert was not committed yet) and inserted its own. The lock is
# held until COMMIT. asyncio.Lock serializes requests of this worker before they take a DB
# connection; the transaction-scoped advisory lock also covers several workers/processes.
_demo_lock = asyncio.Lock()
_DEMO_ADVISORY_KEY = 0x7E5A1D  # arbitrary app-wide constant for pg_advisory_xact_lock

ROLE_NAMES = {"student": "O'quvchi", "teacher": "O'qituvchi", "parent": "Ota-ona", "director": "Direktor"}


class DemoLogin(BaseModel):
    role: str
    telegram_id: int | None = None
    name: str | None = Field(default=None, max_length=120)


def _role_dict(u: User) -> dict:
    return {
        "role": u.role, "id": str(u.id), "full_name": u.full_name, "username": u.username,
        "grade": u.grade, "class_letter": u.class_letter, "gender": u.gender, "subject": u.subject,
        "viloyat": u.viloyat, "tuman": u.tuman, "maktab": u.maktab, "telegram_id": u.telegram_id,
    }


async def _get_or_create(db: AsyncSession, role: str, telegram_id: int, defaults: dict) -> User:
    res = await db.execute(select(User).where(User.telegram_id == telegram_id, User.role == role))
    user = res.scalars().first()
    if user:
        # eski demo akkauntda maktab bo'sh qolgan bo'lsa — to'ldiramiz
        for k, v in DEMO_SCHOOL.items():
            if not getattr(user, k):
                setattr(user, k, v)
        user.is_approved = True
        return user
    user = User(
        telegram_id=telegram_id,
        role=role,
        full_name=defaults["full_name"],
        username=defaults.get("username"),
        gender=defaults.get("gender"),
        subject=defaults.get("subject") if role == "teacher" else None,
        grade=DEMO_GRADE if role in ("student", "teacher") else None,
        class_letter=DEMO_LETTER if role in ("student", "teacher") else None,
        is_approved=True,
        **DEMO_SCHOOL,
    )
    db.add(user)
    await db.flush()
    return user


async def _ensure_demo_world(db: AsyncSession) -> dict:
    """Umumiy demo oila/sinf: o'qituvchi + o'quvchi + ota-ona + direktor va 2 ta lab-topshiriq."""
    users = {r: await _get_or_create(db, r, d["telegram_id"], d) for r, d in SHARED.items()}
    student, parent, teacher = users["student"], users["parent"], users["teacher"]
    if student.parent_id != parent.id:
        student.parent_id = parent.id
    res = await db.execute(select(Assignment).where(Assignment.teacher_id == teacher.id).limit(1))
    if not res.scalars().first():
        db.add(Assignment(teacher_id=teacher.id, title="Mis(II) gidroksid olish", subject="Kimyo", grade=DEMO_GRADE,
                          description="Virtual laboratoriyada tajribani bajaring.", lab_experiment="cu-hydroxide"))
        db.add(Assignment(teacher_id=teacher.id, title="Om qonuni", subject="Fizika", grade=DEMO_GRADE,
                          description="Uchta rezistor bilan o'lchab, jadvalni to'ldiring.", lab_experiment="ohm-law"))
    await db.flush()
    return users


@router.post("/login")
async def demo_login(data: DemoLogin, db: AsyncSession = Depends(get_db)):
    if not settings.DEMO_MODE:
        raise HTTPException(status_code=403, detail="Demo rejimi o'chirilgan")
    if data.role not in SHARED:
        raise HTTPException(status_code=400, detail="Noto'g'ri rol")

    async with _demo_lock:
        await db.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": _DEMO_ADVISORY_KEY})
        result = await _demo_login_locked(data, db)
        await db.commit()  # make the accounts visible before the next request takes the lock
    return result


async def _demo_login_locked(data: DemoLogin, db: AsyncSession) -> dict:
    shared = await _ensure_demo_world(db)

    if data.telegram_id and data.telegram_id > 0:
        # Telegram foydalanuvchisi — o'z demo akkaunti (ismi Telegram'dan)
        name = (data.name or "").strip() or f"Demo {ROLE_NAMES[data.role]}"
        user = await _get_or_create(db, data.role, data.telegram_id, {**SHARED[data.role], "full_name": name, "username": None})
        if data.role == "student" and not user.parent_id:
            user.parent_id = shared["parent"].id  # demo ota-ona panelida ham ko'rinsin
        if data.role == "parent":
            # Telegram ota-onaga o'z demo farzandi (paneli bo'sh qolmasin); ID — manfiy, haqiqiy ID bilan to'qnashmaydi
            child = await _get_or_create(db, "student", -int(data.telegram_id), {"full_name": "Demo farzand", "gender": "male"})
            if child.parent_id != user.id:
                child.parent_id = user.id
        await db.flush()
    else:
        user = shared[data.role]

    return {"status": "ok", "user": _role_dict(user)}

"""Mini App foydalanuvchilar — ro'yxatdan o'tish, profil, ota-ona bog'lash."""

import uuid
from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException, Query as Q
from pydantic import BaseModel
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import defer

from backend.database import get_db
from backend.models.user import User, UserGameProfile
from backend.models.submission import Submission

router = APIRouter(prefix="/api/users", tags=["users"])


# === Schemas ===

class UserRegister(BaseModel):
    telegram_id: int
    username: str | None = None
    full_name: str
    role: str  # student, teacher, parent, director
    gender: str | None = None  # male, female
    grade: int | None = None
    class_letter: str | None = None  # A, B, C, D, F
    subject: str | None = None
    viloyat: str | None = None
    tuman: str | None = None
    maktab: str | None = None
    phone_number: str | None = None
    teacher_class: str | None = None


class UserResponse(BaseModel):
    id: str
    telegram_id: int
    username: str | None
    full_name: str
    role: str
    gender: str | None = None
    grade: int | None
    class_letter: str | None = None
    subject: str | None
    viloyat: str | None = None
    tuman: str | None = None
    maktab: str | None = None
    is_premium: bool
    xp: int = 0
    level: int = 1
    streak_days: int = 0
    badges: list = []
    is_approved: bool = True
    parent_id: str | None = None
    pending_parent_username: str | None = None

    class Config:
        from_attributes = True


class LinkRequest(BaseModel):
    parent_telegram_id: int
    child_username: str | None = None
    # Optional: exact student id from /search-students (unambiguous, works without a username)
    child_id: uuid.UUID | None = None


class ConfirmLink(BaseModel):
    child_telegram_id: int
    confirm: bool


class UserSearch(BaseModel):
    username: str
    full_name: str
    grade: int | None
    role: str


# === Helpers ===

async def find_user_by_telegram_id(telegram_id: int, db: AsyncSession, role: str = None) -> User | None:
    query = select(User).where(User.telegram_id == telegram_id)
    if role:
        query = query.where(User.role == role)
    result = await db.execute(query.order_by(User.created_at.desc()))
    return result.scalars().first()


def _clean_username(raw: str | None) -> str:
    return (raw or "").replace("@", "").strip().lower()


async def find_student_by_username(cleaned: str, db: AsyncSession) -> User | None:
    """Exact, case-insensitive username lookup among students.

    Uses equality (not ILIKE), so '%' and '_' in the input are literal characters
    rather than wildcards ('_' is valid in Telegram usernames). Several rows may
    share a username (Telegram + browser accounts, or one person with several
    student rows): rows of the same person resolve to the newest one, different
    people raise a clear 409 instead of crashing on scalar_one_or_none().
    """
    result = await db.execute(
        select(User)
        .where(func.lower(User.username) == cleaned, User.role == "student")
        .order_by(User.created_at.desc())
    )
    matches = result.scalars().all()
    if not matches:
        return None
    if len({u.telegram_id for u in matches}) > 1:
        raise HTTPException(
            status_code=409,
            detail="Bu username bilan bir nechta o'quvchi topildi. Iltimos, ism va sinf bo'yicha qidiring.",
        )
    return matches[0]


def user_to_response(user: User) -> dict:
    gp = user.game_profile
    return {
        "id": str(user.id),
        "telegram_id": user.telegram_id,
        "username": user.username,
        "full_name": user.full_name,
        "role": user.role,
        "gender": user.gender,
        "grade": user.grade,
        "class_letter": user.class_letter,
        "subject": user.subject,
        "viloyat": user.viloyat,
        "tuman": user.tuman,
        "maktab": user.maktab,
        "is_approved": user.is_approved if hasattr(user, 'is_approved') else True,
        "is_premium": user.is_premium,
        "xp": gp.xp if gp else 0,
        "level": gp.level if gp else 1,
        "streak_days": gp.streak_days if gp else 0,
        "badges": gp.badges if gp else [],
        "parent_id": str(user.parent_id) if user.parent_id else None,
        "pending_parent_username": None,
    }


# === Endpoints ===

@router.post("/register", response_model=UserResponse)
async def register_user(data: UserRegister, db: AsyncSession = Depends(get_db)):
    """Mini App dan ro'yxatdan o'tish. Agar mavjud bo'lsa — profilni yangilaydi."""

    if data.role not in ("student", "teacher", "parent", "director"):
        raise HTTPException(status_code=400, detail="Noto'g'ri rol")

    # Boshqa rolli userlardan telefonni meros olib o'tish
    other_users_result = await db.execute(
        select(User).where(User.telegram_id == data.telegram_id)
    )
    other_users = other_users_result.scalars().all()
    inherited_phone = None
    placeholder_to_delete = None
    for u in other_users:
        if u.phone_number and not inherited_phone:
            inherited_phone = u.phone_number
        # Placeholder record (bot tomonidan yaratilgan): faqat phone bor,
        # is_approved=False, grade/maktab/full_name='Foydalanuvchi'
        # Director ham is_approved=False bo'lishi mumkin — full_name bilan ajratish
        is_placeholder = (
            u.role == "student"
            and not u.is_approved
            and u.grade is None
            and u.maktab is None
            and u.subject is None
            and u.viloyat is None
            and (u.full_name == "Foydalanuvchi" or not u.full_name)
        )
        if is_placeholder:
            placeholder_to_delete = u

    # Placeholder record ni o'chirish (faqat boshqa rol bo'lsa)
    if placeholder_to_delete:
        await db.delete(placeholder_to_delete)
        await db.flush()

    existing = await find_user_by_telegram_id(data.telegram_id, db, role=data.role)
    if existing:
        existing.full_name = data.full_name
        if data.username:
            existing.username = data.username
        if data.gender:
            existing.gender = data.gender
        if data.grade is not None:
            existing.grade = data.grade
        if data.class_letter:
            existing.class_letter = data.class_letter
        if data.subject:
            existing.subject = data.subject
        if data.viloyat:
            existing.viloyat = data.viloyat
        if data.tuman:
            existing.tuman = data.tuman
        if data.maktab:
            existing.maktab = data.maktab
        if data.phone_number:
            existing.phone_number = data.phone_number
        elif inherited_phone and not existing.phone_number:
            existing.phone_number = inherited_phone
        existing.updated_at = datetime.utcnow()
        await db.flush()
        return user_to_response(existing)

    # Yangi user yaratish
    user = User(
        telegram_id=data.telegram_id,
        username=data.username,
        full_name=data.full_name,
        role=data.role,
        gender=data.gender,
        grade=data.grade,
        class_letter=data.class_letter,
        subject=data.subject,
        viloyat=data.viloyat,
        tuman=data.tuman,
        maktab=data.maktab,
        phone_number=data.phone_number or inherited_phone,
        is_approved=data.role != "director",  # Direktor admin tasdiqlashi kerak
        daily_reset_date=date.today(),
    )
    db.add(user)
    await db.flush()

    # Student uchun game profile
    if data.role == "student":
        game_profile = UserGameProfile(
            user_id=user.id,
            xp=0,
            level=1,
            streak_days=0,
            badges=[],
            total_correct=0,
            total_submissions=0,
        )
        db.add(game_profile)
        await db.flush()

    # Reload with relationships
    result = await db.execute(select(User).where(User.id == user.id))
    user = result.scalar_one()

    return user_to_response(user)


@router.get("/roles")
async def get_user_roles(telegram_id: int, db: AsyncSession = Depends(get_db)):
    """Telegram ID bo'yicha barcha rollarni qaytarish (auto-login uchun)."""
    result = await db.execute(
        select(User).where(User.telegram_id == telegram_id).order_by(User.created_at)
    )
    users = result.scalars().all()

    return {
        "roles": [
            {
                "role": u.role,
                "id": str(u.id),
                "full_name": u.full_name,
                "grade": u.grade,
                "class_letter": u.class_letter,
                "gender": u.gender,
                "subject": u.subject,
                "viloyat": u.viloyat,
                "tuman": u.tuman,
                "maktab": u.maktab,
            }
            for u in users
        ]
    }


@router.get("/me")
async def get_me(
    telegram_id: int | None = None,
    user_id: str | None = None,
    role: str | None = None,
    db: AsyncSession = Depends(get_db),
):
    """Profil olish. user_id ustun — bitta telegram_id ostida bir nechta hisob bo'lganda kerak."""
    user = None
    if user_id:
        from uuid import UUID
        try:
            uid = UUID(user_id)
        except ValueError:
            raise HTTPException(status_code=400, detail="Noto'g'ri user_id")
        result = await db.execute(select(User).where(User.id == uid))
        user = result.scalar_one_or_none()
    elif telegram_id is not None:
        user = await find_user_by_telegram_id(telegram_id, db, role=role)
    else:
        raise HTTPException(status_code=400, detail="user_id yoki telegram_id kerak")
    if not user:
        raise HTTPException(status_code=404, detail="Foydalanuvchi topilmadi")
    return user_to_response(user)


@router.get("/search")
async def search_user(username: str, db: AsyncSession = Depends(get_db)):
    """Username bo'yicha foydalanuvchi qidirish (ota-ona uchun)."""
    cleaned = _clean_username(username)
    if not cleaned:
        raise HTTPException(status_code=400, detail="Username kiriting")

    user = await find_student_by_username(cleaned, db)
    if not user:
        raise HTTPException(status_code=404, detail="O'quvchi topilmadi")

    return {
        "id": str(user.id),
        "username": user.username,
        "full_name": user.full_name,
        "grade": user.grade,
        "role": user.role,
    }


@router.get("/search-students")
async def search_students(
    name: str = "",
    grade: int = 0,
    maktab: str = "",
    db: AsyncSession = Depends(get_db),
):
    """Ism, sinf, maktab bo'yicha o'quvchilarni qidirish (ota-ona uchun).

    Qidiruv juda moslashuvchan:
    - Ism bo'yicha — har bir so'zni alohida qidiradi (OR)
    - Sinf — aniq moslik
    - Maktab — ilike %filter% (ixtiyoriy, bo'sh bo'lsa hamma maktablarni qaytaradi)
    """
    from sqlalchemy import or_

    query = select(User).where(User.role == "student")

    if name.strip():
        # Ism bo'yicha — har bir so'zni alohida qidirish (kirill/lotin, tartib muhim emas)
        words = [w.strip() for w in name.strip().split() if len(w.strip()) >= 2]
        if words:
            conditions = [User.full_name.ilike(f"%{w}%") for w in words]
            # Kamida bitta so'z mos kelsa
            query = query.where(or_(*conditions))
    if grade > 0:
        query = query.where(User.grade == grade)
    if maktab.strip():
        # Maktab filtri yumshoq — raqam bo'lsa faqat raqamni qidirish
        mk = maktab.strip()
        # Raqam ajratib olish: "17-maktab" → "17"
        import re
        num_match = re.search(r'\d+', mk)
        if num_match:
            query = query.where(User.maktab.ilike(f"%{num_match.group()}%"))
        else:
            query = query.where(User.maktab.ilike(f"%{mk}%"))

    result = await db.execute(query.order_by(User.full_name).limit(30))
    students = result.scalars().all()

    return [
        {
            "id": str(s.id),
            "username": s.username,
            "full_name": s.full_name,
            "grade": s.grade,
            "class_letter": s.class_letter,
            "maktab": s.maktab,
        }
        for s in students
    ]


@router.post("/link-parent")
async def link_parent(data: LinkRequest, db: AsyncSession = Depends(get_db)):
    """Ota-ona farzandga bog'lanish so'rovi yuboradi."""
    parent = await find_user_by_telegram_id(data.parent_telegram_id, db, role="parent")
    if not parent:
        raise HTTPException(status_code=400, detail="Ota-ona topilmadi")

    child = None
    if data.child_id:
        result = await db.execute(
            select(User).where(User.id == data.child_id, User.role == "student")
        )
        child = result.scalar_one_or_none()
    else:
        cleaned = _clean_username(data.child_username)
        if not cleaned:
            raise HTTPException(status_code=400, detail="O'quvchi username yoki ID kerak")
        child = await find_student_by_username(cleaned, db)
    if not child:
        raise HTTPException(status_code=404, detail="O'quvchi topilmadi")

    if child.parent_id:
        raise HTTPException(status_code=400, detail="Bu o'quvchi allaqachon bog'langan")

    # Agar ota-ona va farzand bitta telegram_id bo'lsa — avtomatik tasdiqlash
    if child.telegram_id == parent.telegram_id:
        child.parent_id = parent.id
        await db.flush()
        return {
            "status": "confirmed",
            "message": f"{child.full_name} avtomatik bog'landi",
            "child_name": child.full_name,
            "child_grade": child.grade,
        }

    child.pending_parent_id = parent.id
    await db.flush()

    return {
        "status": "pending",
        "message": f"{child.full_name} ga tasdiqlash so'rovi yuborildi",
        "child_name": child.full_name,
        "child_grade": child.grade,
    }


@router.get("/pending-parent")
async def get_pending_parent(telegram_id: int, db: AsyncSession = Depends(get_db)):
    """O'quvchi uchun — kutilayotgan ota-ona so'rovini ko'rish."""
    user = await find_user_by_telegram_id(telegram_id, db, role="student")
    if not user:
        raise HTTPException(status_code=404, detail="Foydalanuvchi topilmadi")

    if not user.pending_parent_id:
        return {"has_pending": False}

    result = await db.execute(select(User).where(User.id == user.pending_parent_id))
    parent = result.scalar_one_or_none()

    if not parent:
        return {"has_pending": False}

    return {
        "has_pending": True,
        "parent_name": parent.full_name,
        "parent_username": parent.username,
    }


@router.post("/confirm-parent")
async def confirm_parent(data: ConfirmLink, db: AsyncSession = Depends(get_db)):
    """O'quvchi ota-onani tasdiqlaydi yoki rad etadi."""
    child = await find_user_by_telegram_id(data.child_telegram_id, db, role="student")
    if not child:
        raise HTTPException(status_code=404, detail="Foydalanuvchi topilmadi")

    if not child.pending_parent_id:
        raise HTTPException(status_code=400, detail="Kutilayotgan so'rov yo'q")

    if data.confirm:
        child.parent_id = child.pending_parent_id
        child.pending_parent_id = None
        await db.flush()
        return {"status": "confirmed", "message": "Ota-ona muvaffaqiyatli bog'landi"}
    else:
        child.pending_parent_id = None
        await db.flush()
        return {"status": "rejected", "message": "So'rov rad etildi"}


# === O'qituvchi uchun ===

@router.get("/students")
async def get_all_students(
    maktab: str = None,
    grade: int = None,
    subject: str = None,
    db: AsyncSession = Depends(get_db),
):
    """O'quvchilar ro'yxati. maktab, sinf, fan parametrlari bilan filtr."""
    # One GROUP BY subquery for all students instead of one query per student
    sub_stats = (
        select(
            Submission.student_id,
            func.count(Submission.id).label("count"),
            func.avg(Submission.score).label("avg_score"),
        )
        .where(Submission.status == "completed")
        .group_by(Submission.student_id)
        .subquery()
    )
    query = (
        select(
            User.id, User.telegram_id, User.username, User.full_name, User.gender,
            User.grade, User.class_letter, User.subject, User.viloyat, User.tuman,
            User.maktab, User.created_at,
            sub_stats.c.count, sub_stats.c.avg_score,
        )
        .outerjoin(sub_stats, sub_stats.c.student_id == User.id)
        .where(User.role == "student")
    )
    if maktab:
        query = query.where(User.maktab == maktab)
    if grade:
        query = query.where(User.grade == grade)
    if subject:
        query = query.where(func.lower(User.subject) == subject.strip().lower())
    result = await db.execute(query.order_by(User.created_at.desc()))
    rows = result.all()

    student_list = []
    for s in rows:
        student_list.append({
            "id": str(s.id),
            "telegram_id": s.telegram_id,
            "username": s.username,
            "full_name": s.full_name,
            "gender": s.gender,
            "grade": s.grade,
            "class_letter": s.class_letter,
            "subject": s.subject,
            "viloyat": s.viloyat,
            "tuman": s.tuman,
            "maktab": s.maktab,
            "submission_count": s.count or 0,
            "avg_score": round(s.avg_score or 0, 1),
            "created_at": s.created_at.isoformat() if s.created_at else None,
        })

    return {"students": student_list, "total": len(student_list)}


@router.get("/student/{telegram_id}/submissions")
async def get_student_submissions(
    telegram_id: int,
    user_id: str | None = None,
    include_images: bool = True,
    db: AsyncSession = Depends(get_db),
):
    """O'quvchining barcha submissionlari. user_id berilsa — u ustun (bitta telegram_id ostida bir nechta hisob bo'lganda).

    include_images=false leaves the base64 image_url out (up to 50 images per
    call); has_image tells whether one exists, and
    GET /api/users/submission/{id}/image returns it on demand. The default stays
    true because TeacherStudent.jsx still renders sub.image_url from this list.
    """
    user = None
    if user_id:
        from uuid import UUID
        try:
            uid = UUID(user_id)
        except ValueError:
            raise HTTPException(status_code=400, detail="Noto'g'ri user_id")
        result = await db.execute(select(User).where(User.id == uid))
        user = result.scalar_one_or_none()
    if not user:
        # role="student" majburiy — agar bir telegram_id ostida parent+student bor bo'lsa,
        # doim student recordini olamiz (teacher yoki parent emas)
        user = await find_user_by_telegram_id(telegram_id, db, role="student")
    if not user:
        raise HTTPException(status_code=404, detail="O'quvchi topilmadi")

    has_image_expr = func.coalesce(func.length(Submission.image_url), 0) > 0
    sub_query = (
        select(Submission, has_image_expr.label("has_image"))
        .where(Submission.student_id == user.id, Submission.status == "completed")
        .order_by(Submission.created_at.desc())
        .limit(50)
    )
    if not include_images:
        sub_query = sub_query.options(defer(Submission.image_url))
    result = await db.execute(sub_query)
    rows = result.all()

    return {
        "student": {
            "full_name": user.full_name,
            "username": user.username,
            "grade": user.grade,
            "class_letter": user.class_letter,
            "subject": user.subject,
            "gender": user.gender,
        },
        "submissions": [
            {
                "id": str(sub.id),
                **({"image_url": sub.image_url} if include_images else {}),
                "has_image": bool(has_image),
                "subject": sub.subject,
                "grade": sub.grade,
                "score": sub.score,
                "total_problems": sub.total_problems,
                "correct_count": sub.correct_count,
                "incorrect_count": sub.incorrect_count,
                "ai_result": sub.ai_result,
                "created_at": sub.created_at.isoformat() if sub.created_at else None,
            }
            for sub, has_image in rows
        ],
    }


@router.get("/submission/{submission_id}/image")
async def get_submission_image(submission_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    """Bitta tekshiruv rasmi (ro'yxatlar rasmsiz keladi — rasm shu yerdan olinadi)."""
    result = await db.execute(
        select(Submission.image_url).where(Submission.id == submission_id)
    )
    row = result.first()
    if row is None:
        raise HTTPException(status_code=404, detail="Tekshiruv topilmadi")
    return {"id": str(submission_id), "image_url": row[0] or None}


# === Ota-ona uchun ===

@router.get("/child-data")
async def get_child_data(
    parent_telegram_id: int,
    child_id: uuid.UUID | None = None,
    db: AsyncSession = Depends(get_db),
):
    """Ota-ona uchun — farzand ma'lumotlari + submissionlari.

    A parent may have several linked children (scalar_one_or_none() used to
    raise with 2+). `child`/`stats`/`submissions` describe the selected child
    (child_id if given, else the first linked one); `children` lists them all.
    """
    parent = await find_user_by_telegram_id(parent_telegram_id, db, role="parent")
    if not parent:
        raise HTTPException(status_code=404, detail="Ota-ona topilmadi")

    result = await db.execute(
        select(User)
        .where(User.parent_id == parent.id, User.role == "student")
        .order_by(User.created_at)
    )
    children = result.scalars().all()
    if not children:
        return {"linked": False, "message": "Farzand hali bog'lanmagan", "children": []}

    child = next((c for c in children if child_id and c.id == child_id), children[0])

    sub_result = await db.execute(
        select(Submission)
        .options(defer(Submission.image_url))
        .where(Submission.student_id == child.id, Submission.status == "completed")
        .order_by(Submission.created_at.desc())
        .limit(20)
    )
    submissions = sub_result.scalars().all()

    avg_score = sum(s.score or 0 for s in submissions) / len(submissions) if submissions else 0
    weak_topics = set()
    for sub in submissions:
        if sub.ai_result and sub.ai_result.get("weak_topics"):
            weak_topics.update(sub.ai_result["weak_topics"])

    return {
        "linked": True,
        "selected_child_id": str(child.id),
        "children": [
            {
                "id": str(c.id),
                "full_name": c.full_name,
                "username": c.username,
                "grade": c.grade,
                "class_letter": c.class_letter,
                "gender": c.gender,
                "telegram_id": c.telegram_id,
            }
            for c in children
        ],
        "child": {
            "id": str(child.id),
            "full_name": child.full_name,
            "username": child.username,
            "grade": child.grade,
            "class_letter": child.class_letter,
            "subject": child.subject,
            "gender": child.gender,
            "telegram_id": child.telegram_id,
        },
        "stats": {
            "total_submissions": len(submissions),
            "avg_score": round(avg_score, 1),
            "weak_topics": list(weak_topics)[:5],
        },
        "submissions": [
            {
                "id": str(s.id),
                "subject": s.subject,
                "score": s.score,
                "total_problems": s.total_problems,
                "correct_count": s.correct_count,
                "created_at": s.created_at.isoformat() if s.created_at else None,
            }
            for s in submissions
        ],
    }

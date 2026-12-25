"""Statistika va analitika servisi."""

import logging
from typing import Dict, List, Optional
from datetime import date, datetime, time, timedelta
from sqlalchemy import select, func, desc, and_
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import defer

from backend.models.user import User
from backend.models.submission import Submission
from backend.models.classroom import Classroom, ClassroomStudent

logger = logging.getLogger(__name__)


def today_range() -> tuple[datetime, datetime]:
    """[today 00:00, tomorrow 00:00) — same rows as date(created_at) == today, but index-friendly."""
    start = datetime.combine(date.today(), time.min)
    return start, start + timedelta(days=1)


def subject_eq(column, subject: str):
    """Case-insensitive subject match.

    Students' submissions store the subject lowercase ("matematika") while the
    teacher dashboard sends display case ("Matematika"); plain == returned 0.
    """
    return func.lower(column) == subject.strip().lower()


class AnalyticsService:
    """Dashboard va statistika uchun analitika."""

    async def get_dashboard_overview(self, session: AsyncSession, teacher_id: str) -> Dict:
        """O'qituvchi dashboard uchun umumiy statistika."""
        day_start, day_end = today_range()

        # O'qituvchining sinflari
        classrooms_result = await session.execute(
            select(Classroom).where(Classroom.teacher_id == teacher_id)
        )
        classrooms = classrooms_result.scalars().all()
        classroom_ids = [c.id for c in classrooms]

        if not classroom_ids:
            return {
                "total_students": 0,
                "total_classrooms": 0,
                "today_submissions": 0,
                "avg_score": 0,
                "recent_submissions": [],
            }

        # Jami o'quvchilar soni
        students_count = await session.execute(
            select(func.count()).select_from(ClassroomStudent)
            .where(ClassroomStudent.classroom_id.in_(classroom_ids))
        )
        total_students = students_count.scalar() or 0

        # Bugungi tekshiruvlar
        today_subs = await session.execute(
            select(func.count()).select_from(Submission)
            .where(
                and_(
                    Submission.classroom_id.in_(classroom_ids),
                    Submission.created_at >= day_start,
                    Submission.created_at < day_end,
                    Submission.status == "completed"
                )
            )
        )
        today_submissions = today_subs.scalar() or 0

        # O'rtacha ball
        avg_result = await session.execute(
            select(func.avg(Submission.score)).where(
                and_(
                    Submission.classroom_id.in_(classroom_ids),
                    Submission.status == "completed"
                )
            )
        )
        avg_score = round(avg_result.scalar() or 0, 1)

        return {
            "total_students": total_students,
            "total_classrooms": len(classrooms),
            "today_submissions": today_submissions,
            "avg_score": avg_score,
        }

    async def get_recent_submissions(
        self,
        session: AsyncSession,
        teacher_id: str,
        limit: int = 20
    ) -> List[Dict]:
        """Oxirgi submissionlar."""
        classrooms_result = await session.execute(
            select(Classroom.id).where(Classroom.teacher_id == teacher_id)
        )
        classroom_ids = [row[0] for row in classrooms_result.all()]

        if not classroom_ids:
            return []

        result = await session.execute(
            select(Submission, User)
            .options(defer(Submission.image_url))  # list payload never includes the image
            .join(User, Submission.student_id == User.id)
            .where(
                and_(
                    Submission.classroom_id.in_(classroom_ids),
                    Submission.status == "completed"
                )
            )
            .order_by(desc(Submission.created_at))
            .limit(limit)
        )
        rows = result.all()

        return [
            {
                "id": str(sub.id),
                "student_name": user.full_name,
                "subject": sub.subject,
                "score": sub.score,
                "total_problems": sub.total_problems,
                "correct_count": sub.correct_count,
                "created_at": sub.created_at.isoformat(),
            }
            for sub, user in rows
        ]

    async def get_student_stats(self, session: AsyncSession, student_id: str) -> Dict:
        """O'quvchining shaxsiy statistikasi."""
        # Jami submissionlar
        total_result = await session.execute(
            select(func.count()).select_from(Submission)
            .where(
                and_(
                    Submission.student_id == student_id,
                    Submission.status == "completed"
                )
            )
        )
        total = total_result.scalar() or 0

        # O'rtacha ball
        avg_result = await session.execute(
            select(func.avg(Submission.score))
            .where(
                and_(
                    Submission.student_id == student_id,
                    Submission.status == "completed"
                )
            )
        )
        avg_score = round(avg_result.scalar() or 0, 1)

        # Zaif mavzular (oxirgi 10 ta submissiondan)
        recent = await session.execute(
            select(Submission.ai_result)
            .where(
                and_(
                    Submission.student_id == student_id,
                    Submission.status == "completed"
                )
            )
            .order_by(desc(Submission.created_at))
            .limit(10)
        )
        weak_topics = set()
        strong_topics = set()
        for (ai_result,) in recent.all():
            if ai_result:
                for topic in ai_result.get("weak_topics", []):
                    weak_topics.add(topic)

        return {
            "total_submissions": total,
            "avg_score": avg_score,
            "weak_topics": list(weak_topics)[:5],
            "strong_topics": list(strong_topics)[:5],
        }

    async def get_topic_errors(self, session: AsyncSession, teacher_id: str) -> List[Dict]:
        """Mavzu bo'yicha xatolar statistikasi (chart uchun)."""
        classrooms_result = await session.execute(
            select(Classroom.id).where(Classroom.teacher_id == teacher_id)
        )
        classroom_ids = [row[0] for row in classrooms_result.all()]

        if not classroom_ids:
            return []

        result = await session.execute(
            # Only the weak_topics array (ai_result->'weak_topics'), not the whole ~3 KB AI JSON
            select(Submission.ai_result["weak_topics"])
            .where(
                and_(
                    Submission.classroom_id.in_(classroom_ids),
                    Submission.status == "completed"
                )
            )
            .order_by(desc(Submission.created_at))
            .limit(100)
        )

        topic_errors = {}
        for (weak_topics,) in result.all():
            for topic in weak_topics or []:
                topic_errors[topic] = topic_errors.get(topic, 0) + 1

        return [
            {"topic": topic, "count": count}
            for topic, count in sorted(topic_errors.items(), key=lambda x: -x[1])[:10]
        ]


    async def get_global_recent(self, session: AsyncSession, limit: int = 20,
                               maktab: str = None, grade: int = None, subject: str = None) -> List[Dict]:
        """Oxirgi tekshiruvlar (maktab/sinf/fan filtri bilan)."""
        query = (
            select(Submission, User)
            .options(defer(Submission.image_url))  # list payload never includes the image
            .join(User, Submission.student_id == User.id)
            .where(Submission.status == "completed")
        )
        if maktab:
            query = query.where(User.maktab == maktab)
        if grade:
            query = query.where(User.grade == grade)
        if subject:
            query = query.where(subject_eq(Submission.subject, subject))

        result = await session.execute(query.order_by(desc(Submission.created_at)).limit(limit))
        rows = result.all()
        return [
            {
                "id": str(sub.id),
                "student_name": user.full_name,
                "student_gender": user.gender,
                "subject": sub.subject,
                "score": sub.score,
                "total_problems": sub.total_problems,
                "correct_count": sub.correct_count,
                "created_at": sub.created_at.isoformat(),
            }
            for sub, user in rows
        ]

    async def get_global_topic_errors(self, session: AsyncSession,
                                      maktab: str = None, grade: int = None, subject: str = None) -> List[Dict]:
        """Mavzu xatolari (maktab/sinf/fan filtri bilan)."""
        query = (
            # Only the weak_topics array (ai_result->'weak_topics'), not the whole ~3 KB AI JSON
            select(Submission.ai_result["weak_topics"])
            .join(User, Submission.student_id == User.id)
            .where(Submission.status == "completed")
        )
        if maktab:
            query = query.where(User.maktab == maktab)
        if grade:
            query = query.where(User.grade == grade)
        if subject:
            query = query.where(subject_eq(Submission.subject, subject))

        result = await session.execute(query.order_by(desc(Submission.created_at)).limit(100))
        topic_errors = {}
        for (weak_topics,) in result.all():
            for topic in weak_topics or []:
                topic_errors[topic] = topic_errors.get(topic, 0) + 1
        return [
            {"topic": topic, "count": count}
            for topic, count in sorted(topic_errors.items(), key=lambda x: -x[1])[:10]
        ]

    async def get_global_stats(self, session: AsyncSession,
                               maktab: str = None, grade: int = None, subject: str = None) -> Dict:
        """Statistika (maktab/sinf/fan filtri bilan)."""
        day_start, day_end = today_range()

        # Jami o'quvchilar — agar subject berilgan bo'lsa, faqat shu fandan submission qilganlar
        if subject:
            student_q = select(func.count(func.distinct(Submission.student_id))).select_from(Submission).join(
                User, Submission.student_id == User.id
            ).where(
                User.role == "student",
                subject_eq(Submission.subject, subject),
            )
            if maktab:
                student_q = student_q.where(User.maktab == maktab)
            if grade:
                student_q = student_q.where(User.grade == grade)
        else:
            student_q = select(func.count()).select_from(User).where(User.role == "student")
            if maktab:
                student_q = student_q.where(User.maktab == maktab)
            if grade:
                student_q = student_q.where(User.grade == grade)
        total_students = await session.execute(student_q)

        sub_q = select(func.count()).select_from(Submission).join(User, Submission.student_id == User.id).where(
            and_(Submission.created_at >= day_start, Submission.created_at < day_end,
                 Submission.status == "completed")
        )
        if maktab:
            sub_q = sub_q.where(User.maktab == maktab)
        if grade:
            sub_q = sub_q.where(User.grade == grade)
        if subject:
            sub_q = sub_q.where(subject_eq(Submission.subject, subject))
        today_subs = await session.execute(sub_q)

        avg_q = select(func.avg(Submission.score)).join(User, Submission.student_id == User.id).where(Submission.status == "completed")
        if maktab:
            avg_q = avg_q.where(User.maktab == maktab)
        if grade:
            avg_q = avg_q.where(User.grade == grade)
        if subject:
            avg_q = avg_q.where(subject_eq(Submission.subject, subject))
        avg_result = await session.execute(avg_q)

        total_q = select(func.count()).select_from(Submission).join(User, Submission.student_id == User.id).where(Submission.status == "completed")
        if maktab:
            total_q = total_q.where(User.maktab == maktab)
        if grade:
            total_q = total_q.where(User.grade == grade)
        if subject:
            total_q = total_q.where(subject_eq(Submission.subject, subject))
        total_subs = await session.execute(total_q)

        return {
            "total_students": total_students.scalar() or 0,
            "today_submissions": today_subs.scalar() or 0,
            "total_submissions": total_subs.scalar() or 0,
            "avg_score": round(avg_result.scalar() or 0, 1),
        }


analytics_service = AnalyticsService()

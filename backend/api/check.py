"""Rasm tekshirish API — Mini App dan rasm keladi, Gemini AI tekshiradi, DB ga saqlanadi."""

import time
import base64
import asyncio
import logging
from uuid import UUID

from fastapi import APIRouter, UploadFile, File, Form, Depends
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.database import get_db, async_session
from backend.models.user import User
from backend.models.submission import Submission
from backend.models.assignment import Assignment
from backend.services.gemini_service import GeminiService
from backend.services.image_processor import ImageProcessor
from backend.services.gamification import gamification_service
from backend.services.notification import notification_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/check", tags=["check"])

gemini = GeminiService()
image_processor = ImageProcessor()

MAX_IMAGE_BYTES = 10 * 1024 * 1024
MSG_TOO_LARGE = "Rasm juda katta (max 10MB). Kichikroq rasm yuboring."
MSG_EMPTY_IMAGE = "Rasm yuborilmadi. Iltimos, qayta suratga oling."
MSG_FAILED = "Tekshirishda xatolik yuz berdi. Iltimos, qayta urinib ko'ring."


async def _read_upload_limited(image: UploadFile, limit: int):
    """Read the upload, refusing early if it is larger than `limit`. Returns bytes or None if too big."""
    size = getattr(image, "size", None)  # set by Starlette for multipart uploads
    if size is not None and size > limit:
        return None
    chunks = []
    total = 0
    while True:
        chunk = await image.read(1024 * 1024)
        if not chunk:
            break
        total += len(chunk)
        if total > limit:
            return None
        chunks.append(chunk)
    return b"".join(chunks)


@router.post("/homework")
async def check_homework(
    image: UploadFile = File(...),
    subject: str = Form(default="matematika"),
    grade: int = Form(default=7),
    telegram_id: int = Form(default=0),
    assignment_id: str = Form(default=""),
    db: AsyncSession = Depends(get_db),
):
    start_time = time.time()

    try:
        image_bytes = await _read_upload_limited(image, MAX_IMAGE_BYTES)
        if image_bytes is None:
            return JSONResponse(
                status_code=400,
                content={"success": False, "error": True, "message": MSG_TOO_LARGE, "error_message": MSG_TOO_LARGE},
            )
        if not image_bytes:
            return JSONResponse(
                status_code=400,
                content={"success": False, "error": True, "message": MSG_EMPTY_IMAGE, "error_message": MSG_EMPTY_IMAGE},
            )

        logger.info(f"Rasm qabul qilindi: {len(image_bytes)} bytes, fan: {subject}, sinf: {grade}, tg: {telegram_id}")

        # Image preprocessing (CPU-bound — keep it off the event loop)
        try:
            processed_image = await asyncio.to_thread(image_processor.process_light, image_bytes)
            logger.info(f"Preprocessing: {len(image_bytes)} -> {len(processed_image)} bytes")
        except Exception as e:
            logger.warning(f"Preprocessing xato: {e}")
            processed_image = image_bytes
        mime_type = "image/jpeg"

        # Gemini AI tekshiruv
        ai_result = await gemini.check_homework(
            image_bytes=processed_image,
            subject=subject,
            grade=grade,
            topic="",
            mime_type=mime_type,
        )

        processing_time = int((time.time() - start_time) * 1000)

        if ai_result.get("ocr_error"):
            return JSONResponse(content={
                "success": False,
                "ocr_error": True,
                "not_homework": bool(ai_result.get("not_homework")),
                "message": ai_result.get("ocr_error_message", "Rasm o'qilmadi. Daftarni yorug' joyda, tekis qilib qayta suratga oling."),
                "processing_ms": processing_time,
            })

        if ai_result.get("error"):
            return JSONResponse(
                status_code=500,
                content={
                    "success": False,
                    "error": True,
                    "message": ai_result.get("error_message", MSG_FAILED),
                    "processing_ms": processing_time,
                }
            )

        # DB ga submission saqlash
        user = None
        if telegram_id and telegram_id != 0:
            result = await db.execute(
                select(User).where(User.telegram_id == telegram_id, User.role == "student")
            )
            user = result.scalars().first()

        # Agar telegram_id orqali topilmasa — submission saqlanmaydi (boshqa userga yozilmasin)
        submission_id = None
        game_result = None
        if not user:
            logger.warning(f"telegram_id={telegram_id} bo'yicha student topilmadi — submission saqlanmaydi")
        else:
            # Rasmni base64 formatda saqlash
            image_base64 = f"data:image/jpeg;base64,{base64.b64encode(processed_image).decode()}"

            # Assignment_id: valid UUID AND the assignment must exist, otherwise drop it
            assignment_uuid = None
            if assignment_id:
                try:
                    assignment_uuid = UUID(assignment_id)
                except (ValueError, TypeError):
                    logger.warning(f"Noto'g'ri assignment_id format: {assignment_id!r} — bog'lanmadi")
                if assignment_uuid is not None:
                    exists = await db.execute(select(Assignment.id).where(Assignment.id == assignment_uuid))
                    if exists.scalar_one_or_none() is None:
                        logger.warning(f"assignment_id={assignment_id} topilmadi — bog'lanmadi")
                        assignment_uuid = None

            score_pct = ai_result.get("score_percentage", 0)
            total_problems = ai_result.get("total_problems", 0)
            correct_count = ai_result.get("correct_count", 0)

            submission = Submission(
                student_id=user.id,
                assignment_id=assignment_uuid,
                image_url=image_base64,
                subject=subject,
                grade=grade,
                ocr_raw_text=ai_result.get("ocr_text", ""),
                ai_result=ai_result,
                score=score_pct,
                total_problems=total_problems,
                correct_count=correct_count,
                incorrect_count=ai_result.get("incorrect_count", 0),
                status="completed",
                processing_duration_ms=processing_time,
            )
            db.add(submission)
            await db.flush()
            submission_id = str(submission.id)
            logger.info(f"Submission saqlandi: {submission_id}, student: {user.id}")

            # Capture plain values now: a savepoint rollback below may expire `user`,
            # and lazy-loading an expired attribute on AsyncSession raises.
            parent_id = user.parent_id
            child_name = user.full_name

            # Gamification (same as bot/handlers/submit.py). A SAVEPOINT keeps a failure
            # here from poisoning the outer transaction that holds the submission.
            try:
                async with db.begin_nested():
                    game_result = await gamification_service.process_submission(
                        session=db,
                        user=user,
                        score_percentage=score_pct,
                        correct_count=correct_count,
                        total_problems=total_problems,
                    )
            except Exception as e:
                logger.warning(f"Gamification xatosi (submission saqlandi): {e}", exc_info=True)
                game_result = None

            # Ota-onaga notification (own session, bounded time, never fails the request)
            if parent_id:
                try:
                    async with async_session() as notify_session:
                        await asyncio.wait_for(
                            notification_service.notify_parent(
                                session=notify_session,
                                parent_id=str(parent_id),
                                child_name=child_name,
                                ai_result=ai_result,
                                subject=subject,
                            ),
                            timeout=8,
                        )
                except Exception as e:
                    logger.warning(f"Ota-onaga xabar yuborilmadi: {e}")

        logger.info(
            f"Tekshiruv yakunlandi: {processing_time}ms, "
            f"ball: {ai_result.get('score_percentage', 0)}%"
        )

        return JSONResponse(content={
            "success": True,
            "processing_ms": processing_time,
            "submission_id": submission_id,
            "gamification": game_result,
            "result": ai_result,
        })

    except Exception as e:
        processing_time = int((time.time() - start_time) * 1000)
        logger.error(f"Tekshirish xatosi: {str(e)}", exc_info=True)
        try:
            await db.rollback()  # don't let get_db commit a half-done/broken session
        except Exception:
            pass
        return JSONResponse(
            status_code=500,
            content={
                "success": False,
                "error": True,
                "message": MSG_FAILED,
                "processing_ms": processing_time,
            }
        )

"""Barcha API routerlarni birlashtirish."""

from fastapi import APIRouter

from backend.api.auth import router as auth_router
from backend.api.dashboard import router as dashboard_router
from backend.api.classrooms import router as classrooms_router
from backend.api.submissions import router as submissions_router
from backend.api.check import router as check_router
from backend.api.users import router as users_router
from backend.api.analysis import router as analysis_router
from backend.api.chat import router as chat_router
from backend.api.geo import router as geo_router
from backend.api.admin import router as admin_router
from backend.api.admin_upload import router as admin_upload_router
from backend.api.director import router as director_router
from backend.api.assignments import router as assignments_router
from backend.api.lessons import router as lessons_router
from backend.api.webauthn_routes import router as webauthn_router
from backend.api.lab import router as lab_router
from backend.api.demo import router as demo_router
from backend.api.quiz import router as quiz_router

api_router = APIRouter()

api_router.include_router(auth_router)
api_router.include_router(dashboard_router)
api_router.include_router(classrooms_router)
api_router.include_router(submissions_router)
api_router.include_router(check_router)
api_router.include_router(users_router)
api_router.include_router(analysis_router)
api_router.include_router(chat_router)
api_router.include_router(geo_router)
api_router.include_router(admin_router)
api_router.include_router(admin_upload_router)
api_router.include_router(director_router)
api_router.include_router(assignments_router)
api_router.include_router(lessons_router)
api_router.include_router(webauthn_router)
api_router.include_router(lab_router)
api_router.include_router(demo_router)
api_router.include_router(quiz_router)

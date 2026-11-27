"""Ota-onaga Telegram orqali xabar yuborish."""

import functools
import logging
from typing import Dict
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.models.user import User

logger = logging.getLogger(__name__)


class NotificationService:
    """Ota-onaga farzand natijalarini yuborish."""

    def __init__(self, bot=None):
        self.bot = bot  # telegram bot instance (keyinroq set qilinadi)

    def set_bot(self, bot):
        """Bot instance ni o'rnatish (app ishga tushganda)."""
        self.bot = bot

    async def notify_parent(
        self,
        session: AsyncSession,
        parent_id: str,
        child_name: str,
        ai_result: Dict,
        subject: str
    ):
        """Ota-onaga farzand natijasini yuborish (HTML, barcha matn escape qilinadi)."""
        # Imported lazily so this service module does not pull in telegram at import time
        from backend.bot.utils import esc, send_html

        if not self.bot:
            logger.warning("Bot instance yo'q, notification yuborilmadi")
            return

        # Ota-onaning telegram_id sini olish
        result = await session.execute(
            select(User).where(User.id == parent_id)
        )
        parent = result.scalars().first()
        # Browser accounts have synthetic negative telegram_id — no Telegram chat to send to
        if not parent or not parent.telegram_id or parent.telegram_id <= 0:
            return

        total = ai_result.get("total_problems", 0)
        correct = ai_result.get("correct_count", 0)
        partial = ai_result.get("partial_count")
        try:
            score = float(ai_result.get("score_percentage") or 0)
        except (TypeError, ValueError):
            score = 0.0
        score_text = str(int(score)) if score == int(score) else f"{score:g}"

        # Holat emoji va xabari
        if score >= 90:
            status_emoji = "🏆"
            status_message = "Ajoyib natija! Farzandingiz yaxshi tayyorlanmoqda."
        elif score >= 70:
            status_emoji = "👍"
            status_message = "Yaxshi natija. Bir oz mashq qilish kerak."
        elif score >= 50:
            status_emoji = "💪"
            status_message = "O'rtacha natija. Ko'proq mashq tavsiya etiladi."
        else:
            status_emoji = "📚"
            status_message = "Natija past. Farzandingizga yordam bering."

        recommendation = ai_result.get("recommendation") or "Mashq qilishni davom eting"

        lines = [
            f"📊 <b>{esc(child_name)}ning natijasi:</b>",
            "",
            f"📚 Fan: {esc(subject)}",
            f"✅ To'g'ri: {esc(correct)}/{esc(total)}",
        ]
        try:
            if partial is not None and float(partial) > 0:
                lines.append(f"🟡 Qisman to'g'ri: {esc(partial)}/{esc(total)}")
        except (TypeError, ValueError):
            pass
        lines += [
            f"📊 Ball: {score_text}%",
            "",
            f"{status_emoji} {status_message}",
            "",
            f"💡 <b>Tavsiya:</b> {esc(recommendation)}",
        ]
        text = "\n".join(lines)

        try:
            await send_html(
                text,
                send=functools.partial(self.bot.send_message, parent.telegram_id),
            )
            logger.info(f"Ota-onaga xabar yuborildi: {parent.telegram_id}")
        except Exception as e:
            logger.error(f"Ota-onaga xabar yuborishda xato: {e}")


notification_service = NotificationService()

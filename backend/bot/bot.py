"""Telegram bot — Application yaratish va handlerlarni register qilish."""

import logging
from telegram.request import HTTPXRequest
from telegram.ext import (
    Application,
    CommandHandler,
    MessageHandler,
    CallbackQueryHandler,
    filters,
)

from backend.config import settings
from backend.bot.handlers.start import start_command, handle_contact, handle_consent
from backend.bot.handlers.register import get_registration_handler
from backend.bot.handlers.submit import handle_photo
from backend.bot.handlers.explain import handle_explain_callback
from backend.bot.handlers.chat import (
    handle_chat_start,
    handle_chat_problem_selected,
    handle_chat_message,
    handle_chat_quick_button,
    handle_chat_resolved,
    tushundim_command,
)
from backend.bot.messages import HELP_MESSAGE, ERROR_NOT_IMAGE
from backend.bot.handlers.stats import stats_command
from backend.bot.handlers.parent import connect_child, myid_command
from backend.services.notification import notification_service

logger = logging.getLogger(__name__)


def create_bot() -> Application:
    """Bot application yaratish va barcha handlerlarni qo'shish."""
    # Tarmoq timeout'larini oshirish — Railway ↔ Telegram aloqasi turg'un emas
    request = HTTPXRequest(
        connection_pool_size=8,
        read_timeout=60,
        write_timeout=60,
        connect_timeout=30,
        pool_timeout=10,
    )
    app = (
        Application.builder()
        .token(settings.TELEGRAM_BOT_TOKEN)
        .request(request)
        .get_updates_request(request)
        # Grading takes 15-30s; without this one user's photo blocks everyone else's updates.
        # Every handler opens its own `async with async_session()`, so no session is shared.
        .concurrent_updates(True)
        .build()
    )

    # Notification service ga bot ni set qilish
    notification_service.set_bot(app.bot)

    # === Command handlers ===
    app.add_handler(CommandHandler("start", start_command))
    app.add_handler(CommandHandler("stats", stats_command))
    app.add_handler(CommandHandler("connect", connect_child))
    app.add_handler(CommandHandler("myid", myid_command))
    app.add_handler(CommandHandler("help", help_command))
    # /tushundim is a command, so the TEXT & ~COMMAND handler below never sees it
    app.add_handler(CommandHandler("tushundim", tushundim_command))

    # === Registration (ConversationHandler) ===
    app.add_handler(get_registration_handler())

    # === Contact handler (telefon raqam) ===
    app.add_handler(MessageHandler(filters.CONTACT, handle_contact))

    # === Photo handler (asosiy — rasm tekshirish) ===
    # Rasm fayl (document) sifatida yuborilsa ham shu handler ishlaydi
    app.add_handler(MessageHandler(
        filters.UpdateType.MESSAGE & (filters.PHOTO | filters.Document.IMAGE),
        handle_photo,
    ))
    app.add_handler(MessageHandler(
        filters.UpdateType.MESSAGE & filters.Document.ALL & ~filters.Document.IMAGE,
        _handle_non_image_document,
    ))

    # === Callback Query handlers ===
    # Rozilik (consent)
    app.add_handler(CallbackQueryHandler(handle_consent, pattern=r"^consent_agree$"))

    # Tushuntirish
    app.add_handler(CallbackQueryHandler(handle_explain_callback, pattern=r"^explain_"))

    # AI suhbat
    app.add_handler(CallbackQueryHandler(handle_chat_start, pattern=r"^chat_start_"))
    app.add_handler(CallbackQueryHandler(handle_chat_problem_selected, pattern=r"^chat_problem_"))
    app.add_handler(CallbackQueryHandler(handle_chat_quick_button, pattern=r"^chat_quick_"))
    app.add_handler(CallbackQueryHandler(handle_chat_resolved, pattern=r"^chat_resolved$"))

    # === Matnli xabar handler (suhbat uchun) ===
    # Bu handler eng oxirida — suhbat faol bo'lsa, xabarni oladi
    app.add_handler(MessageHandler(
        filters.UpdateType.MESSAGE & filters.TEXT & ~filters.COMMAND,
        _handle_text_message,
    ))

    # Noma'lum buyruqlar — jim qolmaslik uchun
    app.add_handler(MessageHandler(
        filters.UpdateType.MESSAGE & filters.COMMAND,
        _handle_unknown_command,
    ))

    # Global error handler — tarmoq xatolari botni o'chirib qo'ymasin
    app.add_error_handler(_global_error_handler)

    logger.info("Bot handlerlar ro'yxatdan o'tdi")
    return app


async def _global_error_handler(update, context):
    """Bot xatolarini logga yozish — crash bo'lmasin."""
    err = context.error
    err_str = str(err)
    # Tarmoq timeout'lari — kutilgan, ovoz ko'tarmasin
    if "TimedOut" in err_str or "timeout" in err_str.lower() or "ReadTimeout" in err_str:
        logger.warning(f"Telegram tarmoq timeout (qayta urinilyapti): {err_str[:100]}")
        return
    # Conflict — boshqa bot instance ishlayapti
    if "Conflict" in err_str:
        logger.warning(f"Bot conflict (boshqa instance?): {err_str[:100]}")
        return
    logger.error(f"Bot xatosi: {err}", exc_info=err)


async def _handle_text_message(update, context):
    """Matnli xabar — agar suhbat faol bo'lsa, chat handlerga yo'naltirish."""
    # Agar faol suhbat bo'lsa
    if context.user_data.get("active_conversation_id"):
        handled = await handle_chat_message(update, context)
        if handled:
            return

    # Bosh menyu tugmalari
    text = update.message.text or ""
    if "Vazifa yuborish" in text:
        await update.message.reply_text("📸 Daftaringizni suratga olib yuboring!")
    elif "Statistika" in text:
        await stats_command(update, context)
    elif "Yutuqlarim" in text:
        await stats_command(update, context)
    elif "Yordam" in text:
        await help_command(update, context)
    else:
        await update.message.reply_text(
            "📸 Tekshirish uchun daftar suratini yuboring. Buyruqlar ro'yxati: /help"
        )


async def help_command(update, context):
    """/help — qisqa yordam (o'zbek tilida)."""
    await update.effective_message.reply_text(HELP_MESSAGE, parse_mode="HTML")


async def _handle_non_image_document(update, context):
    """Rasm bo'lmagan fayl yuborilganda."""
    await update.message.reply_text(ERROR_NOT_IMAGE)


async def _handle_unknown_command(update, context):
    """Ro'yxatda yo'q buyruq."""
    await update.message.reply_text("Bunday buyruq yo'q. Mavjud buyruqlar: /help")


if __name__ == "__main__":
    logging.basicConfig(
        format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
        level=logging.INFO,
    )
    logger.info("TekshirAI bot ishga tushmoqda...")
    bot_app = create_bot()
    bot_app.run_polling(drop_pending_updates=True)

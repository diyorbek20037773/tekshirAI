"""Telegram bot tugmalari (keyboards)."""

from telegram import ReplyKeyboardMarkup, InlineKeyboardButton, InlineKeyboardMarkup

from backend.bot.utils import problem_token, problem_label


# === Reply Keyboards ===

def role_keyboard():
    """Rol tanlash."""
    return ReplyKeyboardMarkup(
        [
            ["📚 O'quvchi", "👨‍🏫 O'qituvchi"],
            ["👨‍👩‍👦 Ota-ona", "🏫 Direktor"],
        ],
        resize_keyboard=True,
        one_time_keyboard=True,
    )


def grade_keyboard():
    """Sinf tanlash (1-11)."""
    return ReplyKeyboardMarkup(
        [
            ["1", "2", "3", "4"],
            ["5", "6", "7", "8"],
            ["9", "10", "11"],
        ],
        resize_keyboard=True,
        one_time_keyboard=True,
    )


def subject_keyboard():
    """Fan tanlash."""
    return ReplyKeyboardMarkup(
        [
            ["📐 Matematika", "⚡ Fizika"],
            ["🧪 Kimyo", "🌿 Biologiya"],
            ["💻 Informatika"],
        ],
        resize_keyboard=True,
        one_time_keyboard=True,
    )


def main_menu_keyboard():
    """Bosh menyu."""
    return ReplyKeyboardMarkup(
        [
            ["📸 Vazifa yuborish"],
            ["📊 Statistika", "🎮 Yutuqlarim"],
            ["ℹ️ Yordam"],
        ],
        resize_keyboard=True,
    )


# === Inline Keyboards ===

def _needs_help(p: dict) -> bool:
    """Problem is wrong or only partially correct (score < 1)."""
    if not p.get("is_correct"):
        return True
    try:
        return p.get("score") is not None and float(p.get("score")) < 1
    except (TypeError, ValueError):
        return False


def _label(p: dict, default: str) -> str:
    """Short button label: original label ('2a') if present, else the number."""
    return problem_label(p, default)[:12]


def _callback(data: str) -> str | None:
    """Telegram rejects callback_data over 64 bytes — the whole message would fail."""
    return data if len(data.encode("utf-8")) <= 64 else None


def explain_keyboard(ai_result: dict, submission_id: str) -> InlineKeyboardMarkup | None:
    """Xato masalalar uchun 'Tushuntir' va 'Suhbat' tugmalari."""
    buttons = []
    row = []
    has_wrong = False

    for p in ai_result.get("problems") or []:
        if not isinstance(p, dict) or not _needs_help(p):
            continue
        has_wrong = True
        token = problem_token(p.get("number"))
        data = _callback(f"explain_{submission_id}_{token}")
        if not token or not data:
            continue
        row.append(InlineKeyboardButton(f"📝 {_label(p, token)}-masalani tushuntir", callback_data=data))
        if len(row) == 2:
            buttons.append(row)
            row = []

    if row:
        buttons.append(row)

    # Suhbat tugmasi — tushunmagan masala uchun
    if has_wrong or (ai_result.get("incorrect_count") or 0) > 0:
        buttons.append([
            InlineKeyboardButton(
                "💬 AI bilan suhbatlashish",
                callback_data=f"chat_start_{submission_id}"
            )
        ])

    if not buttons:
        return None

    return InlineKeyboardMarkup(buttons)


def chat_problem_keyboard(ai_result: dict, submission_id: str) -> InlineKeyboardMarkup:
    """Suhbat uchun masala tanlash tugmalari."""
    buttons = []
    for p in ai_result.get("problems") or []:
        if not isinstance(p, dict) or not _needs_help(p):
            continue
        token = problem_token(p.get("number"))
        data = _callback(f"chat_problem_{submission_id}_{token}")
        if not token or not data:
            continue
        buttons.append([
            InlineKeyboardButton(f"❌ {_label(p, token)}-masala haqida suhbat", callback_data=data)
        ])
    return InlineKeyboardMarkup(buttons)


def chat_options_keyboard() -> InlineKeyboardMarkup:
    """Suhbat davomida tezkor tugmalar."""
    return InlineKeyboardMarkup([
        [
            InlineKeyboardButton("❓ Nega bunday?", callback_data="chat_quick_nega"),
            InlineKeyboardButton("🔄 Boshqa usul", callback_data="chat_quick_boshqa"),
        ],
        [
            InlineKeyboardButton("📝 O'xshash masala", callback_data="chat_quick_oxshash"),
            InlineKeyboardButton("🌍 Hayotiy misol", callback_data="chat_quick_hayotiy"),
        ],
        [
            InlineKeyboardButton("✅ Tushundim!", callback_data="chat_resolved"),
        ],
    ])

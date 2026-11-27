"""Shared bot helpers: HTML escaping, safe message splitting/sending, user lookup.

All AI- or user-provided text must go through `esc()` before it is placed in an
HTML-formatted message. Templates must keep every HTML tag on a single line so
that `split_message()` (which cuts on line boundaries) never splits a tag pair.
"""

import html
import logging
import re
import uuid
from typing import Awaitable, Callable, Iterable, List, Optional

from sqlalchemy import select
from telegram.constants import ParseMode
from telegram.error import BadRequest

from backend.models.user import User

logger = logging.getLogger(__name__)

# Telegram allows 4096 characters (UTF-16 code units) per message; keep a margin.
MESSAGE_LIMIT = 3900

_TAG_RE = re.compile(r"<[^>]+>")


def esc(value) -> str:
    """HTML-escape any dynamic value (None -> empty string)."""
    if value is None:
        return ""
    return html.escape(str(value), quote=False)


def tg_len(text: str) -> int:
    """Length as Telegram counts it (UTF-16 code units; emoji count as 2)."""
    return len(text.encode("utf-16-le")) // 2


def html_to_plain(text: str) -> str:
    """Strip our HTML tags and unescape entities — fallback when HTML parsing fails."""
    return html.unescape(_TAG_RE.sub("", text))


def _hard_split_line(line: str, limit: int) -> List[str]:
    """Split one over-long line. Tags are dropped so no tag/entity is ever cut."""
    plain = html_to_plain(line)
    pieces: List[str] = []
    current = ""
    for word in re.split(r"(\s+)", plain):
        if not word:
            continue
        candidate = current + word
        if tg_len(esc(candidate)) <= limit:
            current = candidate
            continue
        if current:
            pieces.append(esc(current))
            current = ""
        # A single "word" longer than the limit: cut it by characters.
        while tg_len(esc(word)) > limit:
            cut = len(word)
            while cut > 1 and tg_len(esc(word[:cut])) > limit:
                cut = max(1, cut * 3 // 4)
            pieces.append(esc(word[:cut]))
            word = word[cut:]
        current = word
    if current.strip():
        pieces.append(esc(current))
    return pieces


def split_message(text: str, limit: int = MESSAGE_LIMIT) -> List[str]:
    """Split text into chunks of at most `limit` Telegram characters, on line boundaries."""
    if tg_len(text) <= limit:
        return [text]

    chunks: List[str] = []
    current = ""
    for line in text.split("\n"):
        if tg_len(line) > limit:
            if current.strip():
                chunks.append(current.rstrip("\n"))
            current = ""
            chunks.extend(_hard_split_line(line, limit))
            continue
        candidate = f"{current}\n{line}" if current else line
        if tg_len(candidate) <= limit:
            current = candidate
        else:
            if current.strip():
                chunks.append(current.rstrip("\n"))
            current = line
    if current.strip():
        chunks.append(current.rstrip("\n"))
    return chunks or [text[:limit]]


SendFn = Callable[..., Awaitable]


async def _send_one(fn: SendFn, chunk: str, reply_markup=None):
    """Send one HTML chunk; on BadRequest retry once as plain text."""
    try:
        return await fn(chunk, parse_mode=ParseMode.HTML, reply_markup=reply_markup)
    except BadRequest as e:
        msg = str(e).lower()
        if "message is not modified" in msg:
            return None
        if "message to edit not found" in msg or "can't be edited" in msg:
            raise
        logger.warning(f"HTML yuborishda BadRequest, oddiy matn bilan qayta urinish: {e}")
        return await fn(html_to_plain(chunk), reply_markup=reply_markup)


async def send_html(
    text: str,
    send: SendFn,
    first: Optional[SendFn] = None,
    reply_markup=None,
):
    """Send an HTML text as one or more messages.

    send   — function for new messages, e.g. `message.reply_text` or
             `functools.partial(bot.send_message, chat_id)`.
    first  — optional function for the first chunk, e.g. `processing_msg.edit_text`.
             If editing fails because the message is gone, `send` is used instead.
    reply_markup goes on the last chunk only.
    """
    chunks = split_message(text)
    last_index = len(chunks) - 1
    for i, chunk in enumerate(chunks):
        markup = reply_markup if i == last_index else None
        fn = first if (i == 0 and first is not None) else send
        try:
            await _send_one(fn, chunk, markup)
        except BadRequest:
            if fn is send:
                raise
            await _send_one(send, chunk, markup)


# === Problem numbers in callback data ===

def problem_token(number) -> str:
    """Stable, callback-safe token for a problem number (int, '2a', '3-masala', ...)."""
    token = str(number if number is not None else "").strip()
    token = re.sub(r"[\s_]+", "-", token)
    return token[:12]


def find_problem(problems: Iterable, token: str) -> Optional[dict]:
    """Find a problem dict whose number matches the callback token."""
    for p in problems or []:
        if isinstance(p, dict) and problem_token(p.get("number")) == token:
            return p
    return None


def problem_label(p: dict, default="?") -> str:
    """Human label for a problem: the original label ('2a') if the service kept one, else its number."""
    label = p.get("label") or p.get("number")
    return str(label) if label not in (None, "") else str(default)


def ai_failure_messages() -> set:
    """Fixed Uzbek failure strings GeminiService may return instead of an answer."""
    from backend.services import gemini_service as gs
    values = (getattr(gs, name) for name in dir(gs) if name.startswith("MSG_"))
    return {v for v in values if isinstance(v, str)}


def parse_uuid(value: str) -> Optional[uuid.UUID]:
    try:
        return uuid.UUID(str(value))
    except (ValueError, TypeError, AttributeError):
        return None


# === Users with several roles on one telegram_id ===

async def get_user_by_tg(session, telegram_id: int, roles=("student",), fallback: bool = True):
    """Return the User row for this telegram_id, preferring the given roles in order.

    One telegram_id can have several rows (e.g. parent + student), so
    scalar_one_or_none() would raise MultipleResultsFound. If none of the
    preferred roles exists and `fallback` is True, the first row is returned.
    """
    result = await session.execute(
        select(User).where(User.telegram_id == telegram_id).order_by(User.created_at)
    )
    users = list(result.scalars().all())
    if not users:
        return None
    for role in roles:
        for u in users:
            if u.role == role:
                return u
    return users[0] if fallback else None

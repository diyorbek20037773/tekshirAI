"""
Gemini API kalitlarni boshqarish — random tanlash + smart cooldown.
- Random kalit tanlash (bitta kalit bloklab qolmaydi)
- Rate limit (429) — kalitga 70s cooldown
- Invalid (400 API_KEY_INVALID) — kalit umuman ishlatilmaydi
- Daily limit — kalit ertaga qayta ishlatiladi

State is shared process-wide: GeminiService (and therefore KeyManager) is
instantiated in several modules (API routers, bot handlers), so every
KeyManager instance is a thin facade over one module-level `_PoolState`.
Counts, cooldowns and invalid flags are therefore consistent across the app.
"""

import logging
import random
import threading
import time
from datetime import date
from typing import Dict, List, Optional

from backend.config import settings

logger = logging.getLogger(__name__)


class NoGeminiKeyError(RuntimeError):
    """No usable Gemini API key is configured. Callers turn this into an Uzbek message."""


class _PoolState:
    """Process-wide key pool state (one instance per process)."""

    def __init__(self, keys: List[str]):
        self.lock = threading.RLock()
        self.keys: List[str] = keys
        self.current_key: Optional[str] = keys[0] if keys else None
        self.usage: Dict[str, Dict] = {k: self._fresh(date.today()) for k in keys}

    @staticmethod
    def _fresh(today: date, invalid: bool = False) -> Dict:
        return {
            "count": 0,
            "date": today,
            "exhausted": False,        # Kunlik limit tugagan
            "rate_limited_until": 0,   # Rate limit tugaydigan vaqt (timestamp)
            "invalid": invalid,        # API kalit noto'g'ri (umuman ishlatmaslik)
        }


_STATE: Optional[_PoolState] = None
_STATE_LOCK = threading.Lock()


def _get_state() -> _PoolState:
    global _STATE
    if _STATE is None:
        with _STATE_LOCK:
            if _STATE is None:
                keys = list(dict.fromkeys(settings.gemini_keys))  # dedupe, keep order
                if not keys:
                    logger.warning(
                        "GEMINI_API_KEYS .env da topilmadi — AI tekshiruv chaqirilganda xato qaytaradi"
                    )
                _STATE = _PoolState(keys)
    return _STATE


class KeyManager:
    """Gemini API kalitlarni boshqarish (shared process-wide state)."""

    RATE_LIMIT_COOLDOWN = 70  # 429 keyin necha sekund kutish (Gemini 60s tavsiya qiladi)
    daily_limit: int = 250    # Har bir kalit uchun kunlik limit

    def __init__(self):
        self._state = _get_state()

    # --- backward-compatible attributes ---
    @property
    def keys(self) -> List[str]:
        return self._state.keys

    @property
    def current_key(self) -> Optional[str]:
        """Last key handed out. Informational only — pass keys explicitly instead."""
        return self._state.current_key

    @property
    def _usage(self) -> Dict[str, Dict]:
        return self._state.usage

    # --- internals ---
    def _is_available(self, key: str, ignore_rate_limit: bool = False) -> bool:
        """Kalit hozir ishlatilishi mumkinmi?"""
        u = self._usage[key]
        if u["invalid"] or u["exhausted"]:
            return False
        if not ignore_rate_limit and u["rate_limited_until"] > time.time():
            return False
        return True

    def get_current_key(self, ignore_rate_limit: bool = False) -> str:
        """
        Tasodifiy ishlatilishi mumkin bo'lgan kalitni qaytarish.

        ignore_rate_limit=True skips the 429 cooldown check (used when falling back to
        a different model, which has its own per-model quota).
        Raises NoGeminiKeyError when no key is configured at all.
        """
        st = self._state
        with st.lock:
            if not st.keys:
                raise NoGeminiKeyError("GEMINI_API_KEYS is empty")
            self._reset_if_new_day()

            available = [k for k in st.keys if self._is_available(k, ignore_rate_limit)]
            if available:
                # Random tanlash — bitta kalitga zo'r berib bloklanib qolmaslik
                chosen = random.choice(available)
                st.current_key = chosen
                return chosen

            now = time.time()
            valid_keys = [k for k in st.keys if not self._usage[k]["invalid"] and not self._usage[k]["exhausted"]]
            if valid_keys:
                # Cooldown da bo'lganlardan eng yaqin tugaydiganini tanlash
                soonest = min(valid_keys, key=lambda k: self._usage[k]["rate_limited_until"])
                wait = max(0, self._usage[soonest]["rate_limited_until"] - now)
                logger.warning(f"Barcha kalitlar band! Eng yaqini ...{soonest[-6:]} ({wait:.0f}s kuting)")
                st.current_key = soonest
                return soonest

            # Umuman ishlamaydi — birinchi kalitni qaytarish (xato beradi)
            logger.error("Barcha API kalitlar invalid yoki exhausted!")
            st.current_key = st.keys[0]
            return st.keys[0]

    def has_usable_key(self) -> bool:
        """True if at least one key is neither invalid nor exhausted (cooldown ignored)."""
        st = self._state
        with st.lock:
            self._reset_if_new_day()
            return any(self._is_available(k, ignore_rate_limit=True) for k in st.keys)

    def mark_rate_limited(self, key: Optional[str] = None):
        """Kalit 429 oldi — cooldown ga qo'yish."""
        st = self._state
        with st.lock:
            k = key or st.current_key
            if k not in self._usage:
                return
            self._usage[k]["rate_limited_until"] = time.time() + self.RATE_LIMIT_COOLDOWN
        logger.warning(f"Kalit ...{k[-6:]} rate limited, {self.RATE_LIMIT_COOLDOWN}s cooldown")

    def mark_invalid(self, key: Optional[str] = None):
        """Kalit umuman ishlamayapti (400 API_KEY_INVALID) — qora ro'yxatga qo'shish."""
        st = self._state
        with st.lock:
            k = key or st.current_key
            if k not in self._usage:
                return
            self._usage[k]["invalid"] = True
        logger.error(f"Kalit ...{k[-6:]} INVALID — endi ishlatilmaydi")

    def get_cooldown_wait(self) -> float:
        """Eng yaqin kalit qachon ozod bo'ladi (sekund). 0 — hozir mavjud, -1 — umuman kalit yo'q."""
        st = self._state
        with st.lock:
            self._reset_if_new_day()
            now = time.time()
            if any(self._is_available(k) for k in st.keys):
                return 0
            valid_keys = [k for k in st.keys if not self._usage[k]["invalid"] and not self._usage[k]["exhausted"]]
            if not valid_keys:
                return -1
            soonest = min(self._usage[k]["rate_limited_until"] for k in valid_keys)
            return max(0, soonest - now)

    def rotate_key(self):
        """Eski API ga moslik — hozirgi kalitni cooldownga qo'yib, yangi tanlash."""
        self.mark_rate_limited(self._state.current_key)
        return self.get_current_key()

    def record_usage(self, key: Optional[str] = None):
        """Muvaffaqiyatli so'rovni qayd qilish (kalitni aniq uzating)."""
        st = self._state
        with st.lock:
            k = key or st.current_key
            if k not in self._usage:
                return
            self._reset_if_new_day()
            u = self._usage[k]
            u["count"] += 1
            if u["count"] >= self.daily_limit and not u["exhausted"]:
                u["exhausted"] = True
                logger.warning(f"Kalit ...{k[-6:]} kunlik limitga yetdi ({self.daily_limit})")

    def get_stats(self) -> dict:
        """API kalitlar statistikasi."""
        st = self._state
        with st.lock:
            self._reset_if_new_day()
            now = time.time()
            stats = {
                "total_keys": len(st.keys),
                "daily_limit_per_key": self.daily_limit,
                "total_daily_capacity": self.daily_limit * len(st.keys),
                "keys": [],
            }
            total_used = 0
            for i, key in enumerate(st.keys):
                usage = self._usage[key]
                total_used += usage["count"]
                cooldown_remaining = max(0, usage["rate_limited_until"] - now)
                stats["keys"].append({
                    "index": i,
                    "key_suffix": f"...{key[-6:]}",
                    "used_today": usage["count"],
                    "exhausted": usage["exhausted"],
                    "invalid": usage["invalid"],
                    "cooldown_seconds": int(cooldown_remaining),
                    "available": self._is_available(key),
                    "is_current": key == st.current_key,
                })
            stats["total_used_today"] = total_used
            stats["available_keys"] = sum(1 for k in st.keys if self._is_available(k))
            return stats

    def _reset_if_new_day(self):
        """Yangi kun boshlansa hisoblagichlarni nolga tushirish (invalid kalitlar saqlanadi)."""
        st = self._state
        today = date.today()
        with st.lock:
            for key in st.keys:
                if st.usage[key]["date"] != today:
                    st.usage[key] = _PoolState._fresh(today, invalid=st.usage[key]["invalid"])

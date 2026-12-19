"""Groq LLM client with automatic 3-key failover rotation and model fallback."""

from __future__ import annotations

import logging
import time
from dataclasses import dataclass, field
from typing import Any

from groq import Groq, APIConnectionError, APIStatusError, AuthenticationError, RateLimitError

from .config import load_groq_keys, settings

logger = logging.getLogger("dealmate.groq")


@dataclass
class KeySlotStatus:
    slot: int
    masked_key: str
    healthy: bool = True
    cooldown_until: float = 0.0
    total_calls: int = 0
    total_failures: int = 0
    last_error: str | None = None


@dataclass
class GroqCompletionResult:
    content: str
    model_used: str
    key_slot: int | None
    provider_mode: str  # "groq" or "demo_mock"
    failover_events: list[str] = field(default_factory=list)


class GroqKeyRotator:
    """Manages up to 3 Groq API keys and automatically rotates when one fails."""

    def __init__(self, cooldown_seconds: int = 60) -> None:
        self.cooldown_seconds = cooldown_seconds
        self._keys: list[str] = []
        self._statuses: list[KeySlotStatus] = []
        self._active_index: int = 0
        self.reload_keys()

    def reload_keys(self) -> None:
        """Reload keys from environment (supports hot-adding .env keys)."""
        new_keys = load_groq_keys()
        if new_keys == self._keys:
            return
        self._keys = new_keys
        self._statuses = [
            KeySlotStatus(
                slot=idx + 1,
                masked_key=f"{k[:6]}...{k[-4:]}" if len(k) > 10 else "configured",
            )
            for idx, k in enumerate(self._keys)
        ]
        self._active_index = 0

    def has_keys(self) -> bool:
        self.reload_keys()
        return len(self._keys) > 0

    def get_status_summary(self) -> dict[str, Any]:
        self.reload_keys()
        now = time.time()
        n = len(self._keys)
        return {
            "configured_key_count": n,
            "active_slot": (self._active_index + 1) if n else None,
            "role_assignments": {
                "buyer_agent": 1 if n >= 1 else None,
                "seller_agent": 2 if n >= 2 else (1 if n == 1 else None),
                "assistant": 3 if n >= 3 else (1 if n >= 1 else None),
            },
            "primary_model": settings.groq_primary_model,
            "fallback_model": settings.groq_fallback_model,
            "slots": [
                {
                    "slot": s.slot,
                    "masked_key": s.masked_key,
                    "healthy": s.healthy and now >= s.cooldown_until,
                    "in_cooldown": now < s.cooldown_until,
                    "total_calls": s.total_calls,
                    "total_failures": s.total_failures,
                    "last_error": s.last_error,
                }
                for s in self._statuses
            ],
        }

    def _ordered_indices(self, preferred_slot: int | None = None) -> list[int]:
        """Return key indices starting from preferred_slot (if given) or active index, ready keys first."""
        n = len(self._keys)
        if n == 0:
            return []
        now = time.time()
        if preferred_slot is not None and 1 <= preferred_slot <= n:
            start_idx = preferred_slot - 1
            # Prefer backup slot (3 -> 2 -> 1) before borrowing another agent's primary slot
            others = [i for i in reversed(range(n)) if i != start_idx]
            rotated = [start_idx] + others
        else:
            rotated = [(self._active_index + offset) % n for offset in range(n)]
        ready = [i for i in rotated if now >= self._statuses[i].cooldown_until]
        cooling = [i for i in rotated if now < self._statuses[i].cooldown_until]
        return ready + cooling

    def chat_completion(
        self,
        messages: list[dict[str, str]],
        temperature: float = 0.5,
        max_tokens: int = 600,
        json_mode: bool = False,
        preferred_slot: int | None = None,
        fast_mode: bool = False,
    ) -> GroqCompletionResult | None:
        """
        Execute a chat completion across configured Groq keys and models.
        Uses preferred_slot first when specified (e.g. Slot 1 Buyer, Slot 2 Seller),
        and automatically shifts to backup keys if a key fails.
        """
        self.reload_keys()
        if not self._keys:
            return None

        if fast_mode:
            models_to_try = []
            for m in (settings.groq_fallback_model, "qwen/qwen3.8-27b", settings.groq_primary_model):
                if m and m not in models_to_try:
                    models_to_try.append(m)
        else:
            models_to_try = [settings.groq_primary_model]
            for extra in (settings.groq_fallback_model, "qwen/qwen3.8-27b"):
                if extra and extra not in models_to_try:
                    models_to_try.append(extra)

        failover_events: list[str] = []
        indices = self._ordered_indices(preferred_slot=preferred_slot)

        for idx in indices:
            api_key = self._keys[idx]
            slot_status = self._statuses[idx]
            client = Groq(api_key=api_key, timeout=25.0)

            for model_name in models_to_try:
                try:
                    slot_status.total_calls += 1
                    kwargs: dict[str, Any] = {
                        "model": model_name,
                        "messages": messages,
                        "temperature": temperature,
                        "max_tokens": max_tokens,
                    }
                    if json_mode:
                        kwargs["response_format"] = {"type": "json_object"}

                    response = client.chat.completions.create(**kwargs)
                    content = (response.choices[0].message.content or "").strip()
                    if not content:
                        raise ValueError("Empty response from Groq")

                    slot_status.healthy = True
                    slot_status.cooldown_until = 0.0
                    slot_status.last_error = None
                    if preferred_slot is None:
                        self._active_index = idx

                    return GroqCompletionResult(
                        content=content,
                        model_used=model_name,
                        key_slot=slot_status.slot,
                        provider_mode="groq",
                        failover_events=failover_events,
                    )

                except AuthenticationError as exc:
                    # Key is invalid/revoked: mark long cooldown and immediately shift to next key
                    slot_status.healthy = False
                    slot_status.total_failures += 1
                    slot_status.cooldown_until = time.time() + 3600
                    slot_status.last_error = f"Auth error ({exc.status_code})"
                    msg = f"Key slot {slot_status.slot} failed auth; shifting to next key."
                    logger.warning(msg)
                    failover_events.append(msg)
                    break  # Don't retry another model on an invalid key

                except RateLimitError as exc:
                    slot_status.total_failures += 1
                    slot_status.cooldown_until = time.time() + self.cooldown_seconds
                    slot_status.last_error = f"Rate limit ({exc.status_code})"
                    msg = f"Key slot {slot_status.slot} rate-limited on {model_name}; trying fallback/next key."
                    logger.warning(msg)
                    failover_events.append(msg)
                    # Try fallback model on same key only if model-specific TPM/RPM, else rotate
                    continue

                except (APIStatusError, APIConnectionError, Exception) as exc:
                    slot_status.total_failures += 1
                    slot_status.cooldown_until = time.time() + 15
                    slot_status.last_error = str(exc)[:140]
                    msg = f"Key slot {slot_status.slot} error on {model_name}: {slot_status.last_error}"
                    logger.warning(msg)
                    failover_events.append(msg)
                    continue

            # Shift active index forward so next request prefers the next slot
            if preferred_slot is None:
                self._active_index = (idx + 1) % len(self._keys)

        return None


groq_rotator = GroqKeyRotator()

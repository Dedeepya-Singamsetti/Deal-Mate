"""Verify all 3 Groq API keys live and test negotiation + assistant endpoints."""

from __future__ import annotations

import sys
from pathlib import Path
from groq import Groq

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.config import load_groq_keys, settings  # noqa: E402
from app.services.negotiation_service import start_negotiation, submit_buyer_turn  # noqa: E402
from app.services.assistant_service import chat_with_assistant  # noqa: E402


def main() -> None:
    keys = load_groq_keys()
    print(f"Loaded {len(keys)} Groq API keys.")
    assert len(keys) == 3, f"Expected 3 keys, got {len(keys)}"

    for idx, key in enumerate(keys, start=1):
        masked = f"{key[:6]}...{key[-4:]}"
        try:
            client = Groq(api_key=key, timeout=20.0)
            resp = client.chat.completions.create(
                model=settings.groq_primary_model,
                messages=[{"role": "user", "content": "Reply with OK"}],
                max_tokens=10,
            )
            txt = (resp.choices[0].message.content or "").strip()
            print(f"Key Slot #{idx} ({masked}): LIVE OK -> {txt!r}")
        except Exception as exc:
            print(f"Key Slot #{idx} ({masked}): FAILED -> {exc}")

    # Test full negotiation flow via live Groq
    sess = start_negotiation(product_id="dm-laptop-pro-15", target_budget=1310)
    print(f"Negotiation start: mode={sess['provider_mode']}, model={sess['model_used']}, slot={sess['key_slot']}")
    assert sess["provider_mode"] == "groq", "Expected live Groq provider_mode"

    turn = submit_buyer_turn(sess["session_id"], "I can pay $1,290 right now if you include shipping.", 1290)
    print(f"Negotiation round 1: seller_ask={turn['current_seller_ask']}, status={turn['status']}, slot={turn['key_slot']}")

    # Test assistant chat via live Groq
    chat = chat_with_assistant("Which headphones have the best deal right now?", [], "explore")
    print(f"Assistant chat: mode={chat['provider_mode']}, model={chat['model_used']}, slot={chat['key_slot']}")
    assert chat["provider_mode"] == "groq", "Expected live Groq provider_mode for assistant"
    print("LIVE GROQ VERIFICATION PASSED")


if __name__ == "__main__":
    main()

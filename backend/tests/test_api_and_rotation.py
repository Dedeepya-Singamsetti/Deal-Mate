"""Smoke tests for DEAL-MATE FastAPI endpoints and 3-key Groq rotation logic."""

from __future__ import annotations

import os
import sys
from pathlib import Path
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.main import app  # noqa: E402
from app.groq_client import GroqKeyRotator  # noqa: E402


def test_api_end_to_end() -> None:
    client = TestClient(app)

    r = client.get("/api/health")
    assert r.status_code == 200
    h = r.json()
    assert h["status"] == "ok"
    assert h["database"]["engine"] == "sqlite"
    assert h["database"]["connected"] is True
    assert h["database"]["counts"]["products"] >= 12

    r = client.get("/api/products")
    assert r.status_code == 200
    products = r.json()["products"]
    assert len(products) >= 10

    r = client.get("/api/products/dm-laptop-pro-15")
    assert r.status_code == 200
    assert "floor_price" not in r.json()

    # Start negotiation (INR prices, max_rounds = 10)
    r = client.post("/api/negotiate/start", json={"product_id": "dm-laptop-pro-15", "target_budget": 109990})
    assert r.status_code == 200
    sess = r.json()
    sid = sess["session_id"]
    assert sess["max_rounds"] == 10
    assert sess["round"] == 1

    # Automated round step
    r = client.post(f"/api/negotiate/{sid}/auto-round")
    assert r.status_code == 200
    assert r.json()["round"] == 2

    # Auto-run remaining rounds until pending_approval
    r = client.post(f"/api/negotiate/{sid}/auto-run")
    assert r.status_code == 200
    auto_res = r.json()
    assert auto_res["round"] <= 10
    assert auto_res["status"] == "pending_approval"
    assert auto_res["buyer_approval"] == "pending"
    assert auto_res["seller_approval"] == "pending"

    # Buyer approves first -> still waiting for Seller
    r = client.post(f"/api/negotiate/{sid}/approve", json={"role": "buyer", "approved": True})
    assert r.status_code == 200
    assert r.json()["buyer_approval"] == "approved"
    assert r.json()["status"] == "pending_approval"

    # Seller approves -> Deal Closed with 48h validity window from seller_accepted_at!
    r = client.post(f"/api/negotiate/{sid}/approve", json={"role": "seller", "approved": True})
    assert r.status_code == 200
    accepted = r.json()
    assert accepted["seller_approval"] == "approved"
    assert accepted["status"] == "accepted"
    assert accepted["display_status"] == "Accepted"
    assert accepted["seller_accepted_at"] is not None
    assert accepted["expires_at"] is not None
    assert accepted["validity_hours"] == 48
    assert accepted["is_expired"] is False
    assert accepted["deal_code"].startswith("DEAL-")

    # Withdraw active offer flow
    r_w = client.post("/api/negotiate/start", json={"product_id": "dm-anc-headphones", "target_budget": 24000})
    assert r_w.status_code == 200
    w_sess = r_w.json()
    assert w_sess["display_status"] == "Active"
    r_wd = client.post(f"/api/negotiate/{w_sess['session_id']}/withdraw")
    assert r_wd.status_code == 200
    wd = r_wd.json()
    assert wd["status"] == "withdrawn"
    assert wd["display_status"] == "Withdrawn"

    # Assistant chat
    r = client.post("/api/assistant/chat", json={"message": "What is the best laptop deal?", "history": []})
    assert r.status_code == 200
    assert len(r.json()["reply"]) > 10

    # Auth login & signup
    r = client.post("/api/auth/login", json={"identifier": "alex.chen", "password": "demo1234"})
    assert r.status_code == 200
    assert r.json()["user"]["username"] == "alex.chen"

    # Checkout
    r = client.post(
        "/api/checkout",
        json={
            "customer_name": "Alex Chen",
            "customer_email": "alex@example.com",
            "shipping_address": "123 Market St",
            "items": [
                {
                    "id": "dm-laptop-pro-15",
                    "name": "AeroBook Pro 15 OLED",
                    "quantity": 1,
                    "original_price": 124990,
                    "unit_price": 109990,
                    "deal_code": "DEAL-TEST1",
                }
            ],
        },
    )
    assert r.status_code == 200
    assert r.json()["order"]["saved"] == 15000.0

    # Contact
    r = client.post(
        "/api/contact",
        json={
            "name": "Alex Chen",
            "email": "alex@example.com",
            "topic": "General Inquiry",
            "message": "Testing DEAL-MATE contact submission endpoint.",
        },
    )
    assert r.status_code == 200
    assert r.json()["status"] == "received"

    # Dashboard includes approved_deals & display_status
    r = client.get("/api/dashboard")
    assert r.status_code == 200
    dash = r.json()
    assert dash["metrics"]["total_saved"] >= 15000.0
    matched = [d for d in dash["approved_deals"] if d["session_id"] == sid]
    assert len(matched) == 1
    assert matched[0]["display_status"] == "Accepted"
    assert matched[0]["expires_at"] is not None


def test_deal_validity_and_expiry_statuses() -> None:
    from datetime import datetime, timedelta, timezone
    from app.services.negotiation_service import compute_deal_validity

    now = datetime.now(timezone.utc)
    # Expiring Soon (< 12h left)
    soon = compute_deal_validity(
        {
            "status": "accepted",
            "seller_approval": "approved",
            "seller_accepted_at": (now - timedelta(hours=42)).isoformat(),
            "expires_at": (now + timedelta(hours=6)).isoformat(),
        },
    )
    assert soon["display_status"] == "Expiring Soon"
    assert soon["is_expired"] is False

    # Expired (> 48h after seller acceptance)
    expired = compute_deal_validity(
        {
            "status": "accepted",
            "seller_approval": "approved",
            "seller_accepted_at": (now - timedelta(hours=50)).isoformat(),
            "expires_at": (now - timedelta(hours=2)).isoformat(),
        },
    )
    assert expired["display_status"] == "Expired"
    assert expired["is_expired"] is True

    # Checkout blocks expired deal codes
    from app.db import get_connection
    client = TestClient(app)
    with get_connection() as conn:
        row = conn.execute(
            "SELECT session_id, deal_code, negotiated_price FROM negotiation_sessions WHERE status = 'accepted' AND deal_code IS NOT NULL LIMIT 1"
        ).fetchone()
        if row:
            old_exp = (now - timedelta(hours=1)).isoformat()
            orig_row = conn.execute("SELECT expires_at FROM negotiation_sessions WHERE session_id = ?", (row["session_id"],)).fetchone()
            conn.execute("UPDATE negotiation_sessions SET expires_at = ? WHERE session_id = ?", (old_exp, row["session_id"]))
            conn.commit()
            resp = client.post(
                "/api/checkout",
                json={
                    "customer_name": "Expiry Check",
                    "customer_email": "exp@example.com",
                    "shipping_address": "Mumbai",
                    "items": [
                        {
                            "id": "dm-laptop-pro-15",
                            "name": "AeroBook Pro 15 OLED",
                            "quantity": 1,
                            "original_price": 124990,
                            "unit_price": row["negotiated_price"],
                            "deal_code": row["deal_code"],
                        }
                    ],
                },
            )
            assert resp.status_code == 400
            conn.execute("UPDATE negotiation_sessions SET expires_at = ? WHERE session_id = ?", (orig_row["expires_at"], row["session_id"]))
            conn.commit()


def test_pre_expiry_email_notification() -> None:
    from datetime import datetime, timedelta, timezone
    from app.db import get_connection
    from app.services.negotiation_service import dispatch_due_expiry_emails

    client = TestClient(app)
    r = client.post(
        "/api/negotiate/start",
        json={
            "product_id": "dm-anc-headphones",
            "target_budget": 24500,
            "buyer_email": "buyer.test@example.com",
            "expiry_reminder_enabled": True,
        },
    )
    assert r.status_code == 200
    sid = r.json()["session_id"]
    assert r.json()["buyer_email"] == "buyer.test@example.com"

    client.post(f"/api/negotiate/{sid}/auto-run")
    client.post(f"/api/negotiate/{sid}/approve", json={"role": "buyer", "approved": True})
    client.post(f"/api/negotiate/{sid}/approve", json={"role": "seller", "approved": True})

    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.content = b'{"id": "re_msg_test_123"}'
    mock_resp.json.return_value = {"id": "re_msg_test_123"}

    # Auto-dispatch checks Expiring Soon (< 12h left, strictly BEFORE expiration)
    now = datetime.now(timezone.utc)
    with get_connection() as conn:
        conn.execute(
            "UPDATE negotiation_sessions SET seller_accepted_at = ?, expires_at = ?, expiry_reminder_sent_at = NULL WHERE session_id = ?",
            ((now - timedelta(hours=42)).isoformat(), (now + timedelta(hours=6)).isoformat(), sid),
        )
        conn.commit()

    with patch("app.services.email_service.httpx.post", return_value=mock_resp) as m_post:
        sweep = dispatch_due_expiry_emails()
        assert sweep["sent"] >= 1
        assert m_post.called

    # Already-expired deal must be rejected before sending
    with get_connection() as conn:
        conn.execute(
            "UPDATE negotiation_sessions SET expires_at = ? WHERE session_id = ?",
            ((now - timedelta(hours=1)).isoformat(), sid),
        )
        conn.commit()

    bad = client.post(
        f"/api/negotiate/{sid}/expiry-email",
        json={"buyer_email": "buyer.test@example.com", "send_now": True, "enable_auto": True},
    )
    assert bad.status_code == 400


def test_three_key_rotation_failover() -> None:
    with patch.dict(
        os.environ,
        {
            "GROQ_API_KEY_1": "gsk_test_key_one_111111",
            "GROQ_API_KEY_2": "gsk_test_key_two_222222",
            "GROQ_API_KEY_3": "gsk_test_key_three_33333",
        },
        clear=False,
    ):
        rotator = GroqKeyRotator(cooldown_seconds=60)
        assert len(rotator._keys) == 3

        call_keys: list[str] = []

        def fake_groq_ctor(api_key: str, timeout: float = 25.0):
            call_keys.append(api_key)
            mock_client = MagicMock()
            if api_key in ("gsk_test_key_one_111111", "gsk_test_key_two_222222"):
                mock_client.chat.completions.create.side_effect = RuntimeError("Simulated 429 / failure")
            else:
                choice = MagicMock()
                choice.message.content = "Success from Key 3!"
                resp = MagicMock()
                resp.choices = [choice]
                mock_client.chat.completions.create.return_value = resp
            return mock_client

        with patch("app.groq_client.Groq", side_effect=fake_groq_ctor):
            res = rotator.chat_completion([{"role": "user", "content": "hi"}])

        assert res is not None
        assert res.content == "Success from Key 3!"
        assert res.key_slot == 3
        assert len(res.failover_events) >= 2
        assert call_keys == [
            "gsk_test_key_one_111111",
            "gsk_test_key_two_222222",
            "gsk_test_key_three_33333",
        ]


if __name__ == "__main__":
    test_api_end_to_end()
    test_deal_validity_and_expiry_statuses()
    test_pre_expiry_email_notification()
    test_three_key_rotation_failover()
    print("ALL BACKEND API & 3-KEY ROTATION TESTS PASSED")

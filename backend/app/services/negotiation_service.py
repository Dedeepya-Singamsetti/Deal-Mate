"""AI-powered autonomous dual-agent negotiation service with dedicated Groq keys and dual approval."""

from __future__ import annotations

import json
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import urlparse

from ..data.products import get_product_by_id
from ..db import db_session
from ..groq_client import groq_rotator
from .email_service import send_deal_expiring_email

MAX_NEGOTIATION_ROUNDS = 10
DEAL_VALIDITY_HOURS = 48
EXPIRING_SOON_THRESHOLD_HOURS = 12


def _save_session(session: dict[str, Any]) -> None:
    now_iso = datetime.now(timezone.utc).isoformat()
    with db_session() as conn:
        conn.execute(
            """
            INSERT INTO negotiation_sessions (
                session_id, created_at, updated_at, mode, strategy, buyer_note,
                product_json, floor_price, buyer_max_budget, original_price,
                target_budget, max_budget, current_buyer_offer, current_seller_ask,
                proposed_final_price, negotiated_price, round, max_rounds,
                round_history_json, fairness_score, alternative_benefit,
                status, buyer_approval, seller_approval, deal_code,
                seller_accepted_at, expires_at, buyer_email,
                expiry_reminder_enabled, expiry_reminder_sent_at, expiry_reminder_error,
                coach_note,
                suggested_bid, buyer_key_slot, seller_key_slot, buyer_model,
                seller_model, provider_mode, model_used, key_slot,
                failover_events_json, messages_json
            ) VALUES (
                ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
            )
            ON CONFLICT(session_id) DO UPDATE SET
                updated_at = excluded.updated_at,
                current_buyer_offer = excluded.current_buyer_offer,
                current_seller_ask = excluded.current_seller_ask,
                proposed_final_price = excluded.proposed_final_price,
                negotiated_price = excluded.negotiated_price,
                round = excluded.round,
                round_history_json = excluded.round_history_json,
                fairness_score = excluded.fairness_score,
                status = excluded.status,
                buyer_approval = excluded.buyer_approval,
                seller_approval = excluded.seller_approval,
                deal_code = excluded.deal_code,
                seller_accepted_at = excluded.seller_accepted_at,
                expires_at = excluded.expires_at,
                buyer_email = excluded.buyer_email,
                expiry_reminder_enabled = excluded.expiry_reminder_enabled,
                expiry_reminder_sent_at = excluded.expiry_reminder_sent_at,
                expiry_reminder_error = excluded.expiry_reminder_error,
                coach_note = excluded.coach_note,
                suggested_bid = excluded.suggested_bid,
                buyer_key_slot = excluded.buyer_key_slot,
                seller_key_slot = excluded.seller_key_slot,
                buyer_model = excluded.buyer_model,
                seller_model = excluded.seller_model,
                provider_mode = excluded.provider_mode,
                model_used = excluded.model_used,
                key_slot = excluded.key_slot,
                failover_events_json = excluded.failover_events_json,
                messages_json = excluded.messages_json
            """,
            (
                session["session_id"],
                session["created_at"],
                now_iso,
                session["mode"],
                session.get("strategy", "balanced"),
                session.get("buyer_note", ""),
                json.dumps(session["product"]),
                float(session["_floor_price"]),
                float(session["_buyer_max_budget"]),
                float(session["original_price"]),
                float(session["target_budget"]),
                float(session["max_budget"]),
                session["current_buyer_offer"],
                float(session["current_seller_ask"]),
                session["proposed_final_price"],
                session["negotiated_price"],
                int(session["round"]),
                int(session["max_rounds"]),
                json.dumps(session.get("round_history", [])),
                int(session.get("fairness_score", 92)),
                session.get("alternative_benefit", "Free delivery"),
                session["status"],
                session["buyer_approval"],
                session["seller_approval"],
                session["deal_code"],
                session.get("seller_accepted_at"),
                session.get("expires_at"),
                session.get("buyer_email"),
                1 if session.get("expiry_reminder_enabled", True) else 0,
                session.get("expiry_reminder_sent_at"),
                session.get("expiry_reminder_error"),
                session.get("coach_note", ""),
                float(session.get("suggested_bid", 0)),
                session.get("buyer_key_slot"),
                session.get("seller_key_slot"),
                session.get("buyer_model"),
                session.get("seller_model"),
                session.get("provider_mode"),
                session.get("model_used"),
                session.get("key_slot"),
                json.dumps(session.get("failover_events", [])),
                json.dumps(session.get("messages", [])),
            ),
        )


def _row_to_session(row: Any) -> dict[str, Any]:
    return {
        "session_id": row["session_id"],
        "created_at": row["created_at"],
        "mode": row["mode"],
        "strategy": row["strategy"],
        "buyer_note": row["buyer_note"],
        "product": json.loads(row["product_json"]),
        "_floor_price": float(row["floor_price"]),
        "_buyer_max_budget": float(row["buyer_max_budget"]),
        "original_price": float(row["original_price"]),
        "target_budget": float(row["target_budget"]),
        "max_budget": float(row["max_budget"]),
        "current_buyer_offer": row["current_buyer_offer"],
        "current_seller_ask": float(row["current_seller_ask"]),
        "proposed_final_price": row["proposed_final_price"],
        "negotiated_price": row["negotiated_price"],
        "round": int(row["round"]),
        "max_rounds": int(row["max_rounds"]),
        "round_history": json.loads(row["round_history_json"] or "[]"),
        "fairness_score": int(row["fairness_score"]),
        "alternative_benefit": row["alternative_benefit"],
        "status": row["status"],
        "buyer_approval": row["buyer_approval"],
        "seller_approval": row["seller_approval"],
        "deal_code": row["deal_code"],
        "seller_accepted_at": row["seller_accepted_at"] if "seller_accepted_at" in row.keys() else None,
        "expires_at": row["expires_at"] if "expires_at" in row.keys() else None,
        "buyer_email": row["buyer_email"] if "buyer_email" in row.keys() else None,
        "expiry_reminder_enabled": bool(row["expiry_reminder_enabled"]) if "expiry_reminder_enabled" in row.keys() else True,
        "expiry_reminder_sent_at": row["expiry_reminder_sent_at"] if "expiry_reminder_sent_at" in row.keys() else None,
        "expiry_reminder_error": row["expiry_reminder_error"] if "expiry_reminder_error" in row.keys() else None,
        "coach_note": row["coach_note"],
        "suggested_bid": float(row["suggested_bid"]),
        "buyer_key_slot": row["buyer_key_slot"],
        "seller_key_slot": row["seller_key_slot"],
        "buyer_model": row["buyer_model"],
        "seller_model": row["seller_model"],
        "provider_mode": row["provider_mode"],
        "model_used": row["model_used"],
        "key_slot": row["key_slot"],
        "failover_events": json.loads(row["failover_events_json"] or "[]"),
        "messages": json.loads(row["messages_json"] or "[]"),
    }


def _load_session(session_id: str) -> dict[str, Any] | None:
    with db_session() as conn:
        row = conn.execute(
            "SELECT * FROM negotiation_sessions WHERE session_id = ?", (session_id,)
        ).fetchone()
    return _row_to_session(row) if row else None


def get_public_session_by_id(session_id: str) -> dict[str, Any] | None:
    sess = _load_session(session_id)
    return _public_session(sess) if sess else None


def list_all_sessions() -> list[dict[str, Any]]:
    with db_session() as conn:
        rows = conn.execute(
            "SELECT * FROM negotiation_sessions ORDER BY created_at DESC"
        ).fetchall()
    return [_row_to_session(r) for r in rows]


def _infer_product_from_input(product_id: str | None, product_query: str | None) -> dict[str, Any]:
    """Resolve a catalog product or synthesize a realistic product profile from a name/URL."""
    if product_id:
        found = get_product_by_id(product_id)
        if found:
            return {
                "id": found["id"],
                "name": found["name"],
                "category": found["category"],
                "brand": found["brand"],
                "seller_name": found["seller_name"],
                "image": found["image"],
                "list_price": float(found["list_price"]),
                "floor_price": float(found["floor_price"]),
                "typical_deal_price": float(found["typical_deal_price"]),
                "is_custom": False,
                "source_url": None,
            }

    raw = (product_query or "").strip()
    is_url = raw.startswith("http://") or raw.startswith("https://")
    clean_name = raw or "Custom Smart Tech Bundle"
    source_url = raw if is_url else None

    if is_url:
        parsed = urlparse(raw)
        slug = parsed.path.strip("/").split("/")[-1] or parsed.netloc
        slug = re.sub(r"[-_]+", " ", slug).strip()
        slug = re.sub(r"\.[a-z0-9]+$", "", slug, flags=re.IGNORECASE)
        clean_name = slug.title() if len(slug) > 3 else f"Listing from {parsed.netloc}"

    lower = clean_name.lower()
    if any(k in lower for k in ("macbook", "laptop", "camera", "oled", "projector", "tv")):
        est_price = 99990.0
    elif any(k in lower for k in ("iphone", "phone", "monitor", "espresso", "desk")):
        est_price = 64990.0
    elif any(k in lower for k in ("watch", "headphone", "sony", "bose", "chair", "console")):
        est_price = 29990.0
    else:
        est_price = 14990.0

    floor = round(est_price * 0.78, 2)
    typical = round(est_price * 0.86, 2)

    return {
        "id": f"custom-{uuid.uuid4().hex[:8]}",
        "name": clean_name[:80],
        "category": "Custom Listing",
        "brand": "Verified Marketplace",
        "seller_name": "Verified Partner Seller",
        "image": "https://images.unsplash.com/photo-1526738549149-8e07eca6c147?auto=format&fit=crop&w=900&q=80",
        "list_price": est_price,
        "floor_price": floor,
        "typical_deal_price": typical,
        "is_custom": True,
        "source_url": source_url,
    }


def _extract_json(text: str) -> dict[str, Any] | None:
    try:
        return json.loads(text)
    except Exception:
        match = re.search(r"\{.*\}", text, re.DOTALL)
        if match:
            try:
                return json.loads(match.group(0))
            except Exception:
                return None
    return None


def _clamp_offer(value: float, low: float, high: float) -> float:
    lo, hi = min(low, high), max(low, high)
    return round(max(lo, min(hi, value)), 2)


def _format_money(val: float) -> str:
    n = round(float(val or 0))
    s = str(abs(n))
    if len(s) > 3:
        last3 = s[-3:]
        rest = s[:-3]
        parts = []
        while len(rest) > 2:
            parts.append(rest[-2:])
            rest = rest[:-2]
        if rest:
            parts.append(rest)
        s = ",".join(reversed(parts)) + "," + last3
    return f"{'-' if n < 0 else ''}₹{s}"


def start_negotiation(
    product_id: str | None = None,
    product_query: str | None = None,
    listed_price: float | None = None,
    target_budget: float | None = None,
    max_budget: float | None = None,
    mode: str = "autonomous",
    strategy: str = "balanced",
    max_rounds: int = MAX_NEGOTIATION_ROUNDS,
    buyer_note: str | None = None,
    buyer_email: str | None = None,
    expiry_reminder_enabled: bool = True,
) -> dict[str, Any]:
    """Create a multi-round dual-agent negotiation session with separate Buyer (Slot 1) and Seller (Slot 2) keys."""
    product = _infer_product_from_input(product_id, product_query)

    if listed_price and listed_price > 20:
        product["list_price"] = round(float(listed_price), 2)
        product["floor_price"] = round(product["list_price"] * 0.78, 2)
        product["typical_deal_price"] = round(product["list_price"] * 0.85, 2)

    list_p = product["list_price"]
    floor_p = product["floor_price"]
    budget = round(float(target_budget), 2) if target_budget and target_budget > 0 else round(list_p * 0.83, 2)
    budget = min(budget, list_p)
    clean_rounds = max(2, min(MAX_NEGOTIATION_ROUNDS, int(max_rounds or MAX_NEGOTIATION_ROUNDS)))
    clean_strategy = strategy if strategy in ("aggressive", "balanced", "fast_close") else "balanced"

    # Buyer max stretch budget allows agents to try maximum to close a deal across up to 10 rounds
    if max_budget and max_budget > 0:
        buyer_max = min(list_p * 0.96, max(budget, float(max_budget)))
    else:
        stretch = 1.06 if clean_strategy == "aggressive" else (1.12 if clean_strategy == "fast_close" else 1.10)
        buyer_max = min(list_p * 0.95, max(round(budget * stretch, 2), round(floor_p * 1.03, 2)))
    buyer_max = round(buyer_max, 2)

    session_id = f"neg-{uuid.uuid4().hex[:10]}"
    note_clause = f" Buyer also noted: '{buyer_note.strip()}'." if buyer_note and buyer_note.strip() else ""

    # Buyer Agent (Key Slot #1) opening message & anchor bid
    anchor_factor = 0.90 if clean_strategy == "aggressive" else (0.98 if clean_strategy == "fast_close" else 0.95)
    buyer_anchor = round(max(list_p * 0.70, budget * anchor_factor), 2)
    buyer_sys = (
        "You are a friendly, smart shopping assistant speaking on behalf of a buyer. "
        "Talk in warm, simple, everyday human language (no corporate or technical jargon). "
        "Write 1-2 short natural sentences politely asking if the seller can accept the starting offer. "
        'Respond ONLY with JSON: {"message": "..."}'
    )
    buyer_res = groq_rotator.chat_completion(
        messages=[
            {"role": "system", "content": buyer_sys},
            {
                "role": "user",
                "content": f"Item: {product['name']}, Seller Max Price: ₹{list_p:,.0f} INR, Opening Offer: ₹{buyer_anchor:,.0f} INR.{note_clause}",
            },
        ],
        temperature=0.55,
        max_tokens=180,
        preferred_slot=1,
        fast_mode=True,
    )
    buyer_slot = buyer_res.key_slot if buyer_res else None
    buyer_model = buyer_res.model_used if buyer_res else "local-buyer-fallback"
    buyer_msg = f"Hi! I really like the {product['name']}—would you be open to {_format_money(buyer_anchor)} if I buy it today?"
    if buyer_res:
        parsed = _extract_json(buyer_res.content)
        if parsed and parsed.get("message"):
            buyer_msg = str(parsed["message"])

    # Seller Agent (Key Slot #2) opening response
    drop_pct = 0.22 if clean_strategy == "fast_close" else 0.14
    seller_open_ask = round(max(floor_p, list_p - (list_p - floor_p) * drop_pct), 2)
    seller_sys = (
        "You are a friendly, helpful store representative talking directly to a shopper. "
        "Speak in warm, natural, everyday human language (no jargon like margins or floors). "
        "Write 1-2 short polite sentences thanking the buyer and offering a friendly first discount. "
        'Respond ONLY with JSON: {"message": "..."}'
    )
    seller_res = groq_rotator.chat_completion(
        messages=[
            {"role": "system", "content": seller_sys},
            {
                "role": "user",
                "content": f"Item: {product['name']} ({product['seller_name']}), Max Price: ₹{list_p:,.0f} INR, Buyer offered: ₹{buyer_anchor:,.0f} INR, Your friendly counter-offer: ₹{seller_open_ask:,.0f} INR.{note_clause}",
            },
        ],
        temperature=0.55,
        max_tokens=180,
        preferred_slot=2,
        fast_mode=True,
    )
    seller_slot = seller_res.key_slot if seller_res else None
    seller_model = seller_res.model_used if seller_res else "local-seller-fallback"
    seller_msg = (
        f"Welcome to {product['seller_name']}! {_format_money(buyer_anchor)} is a bit below our cost, "
        f"but I can start with an instant courtesy drop to {_format_money(seller_open_ask)}."
    )
    if seller_res:
        parsed = _extract_json(seller_res.content)
        if parsed and parsed.get("message"):
            seller_msg = str(parsed["message"])

    now_iso = datetime.now(timezone.utc).isoformat()
    session = {
        "session_id": session_id,
        "created_at": now_iso,
        "mode": mode,
        "strategy": clean_strategy,
        "buyer_note": (buyer_note or "").strip(),
        "product": {k: v for k, v in product.items() if k != "floor_price"},
        "_floor_price": floor_p,
        "_buyer_max_budget": buyer_max,
        "original_price": list_p,
        "target_budget": budget,
        "max_budget": buyer_max,
        "current_buyer_offer": buyer_anchor,
        "current_seller_ask": seller_open_ask,
        "proposed_final_price": None,
        "negotiated_price": None,
        "round": 1,
        "max_rounds": clean_rounds,
        "round_history": [
            {"round": 1, "buyer_offer": buyer_anchor, "seller_counter": seller_open_ask}
        ],
        "fairness_score": 92,
        "alternative_benefit": product.get("alternative_benefit", "Free delivery"),
        "status": "active",  # active | pending_approval | accepted | rejected
        "buyer_approval": "pending",  # pending | approved | rejected | withdrawn
        "seller_approval": "pending",  # pending | approved | rejected
        "deal_code": None,
        "seller_accepted_at": None,
        "expires_at": None,
        "buyer_email": (buyer_email.strip() if buyer_email and buyer_email.strip() else None),
        "expiry_reminder_enabled": bool(expiry_reminder_enabled),
        "expiry_reminder_sent_at": None,
        "expiry_reminder_error": None,
        "coach_note": (
            f"Round 1 started: Buyer opened at {_format_money(buyer_anchor)}; "
            f"Seller countered at {_format_money(seller_open_ask)}."
        ),
        "suggested_bid": round((buyer_anchor + seller_open_ask) / 2, 2),
        "buyer_key_slot": buyer_slot,
        "seller_key_slot": seller_slot,
        "buyer_model": buyer_model,
        "seller_model": seller_model,
        "provider_mode": "groq" if (buyer_res or seller_res) else "demo_mock",
        "model_used": buyer_model,
        "key_slot": buyer_slot,
        "failover_events": (buyer_res.failover_events if buyer_res else []) + (seller_res.failover_events if seller_res else []),
        "messages": [
            {
                "id": f"msg-{uuid.uuid4().hex[:6]}",
                "sender": "buyer",
                "sender_label": "Buyer",
                "round": 1,
                "price": buyer_anchor,
                "text": buyer_msg,
                "tag": f"Opening Bid -> {_format_money(buyer_anchor)}",
                "key_slot": buyer_slot,
                "model_used": buyer_model,
                "timestamp": now_iso,
            },
            {
                "id": f"msg-{uuid.uuid4().hex[:6]}",
                "sender": "seller",
                "sender_label": "Seller",
                "round": 1,
                "price": seller_open_ask,
                "text": seller_msg,
                "tag": f"Lowered {_format_money(list_p - seller_open_ask)} -> {_format_money(seller_open_ask)}",
                "key_slot": seller_slot,
                "model_used": seller_model,
                "timestamp": now_iso,
            },
        ],
    }

    _save_session(session)
    return _public_session(session)


def compute_deal_validity(session: dict[str, Any]) -> dict[str, Any]:
    """Compute the 5-state Buyer display status and 48-hour deal expiration details."""
    raw_status = session.get("status", "active")
    seller_accepted_at = session.get("seller_accepted_at")
    expires_at = session.get("expires_at")
    now = datetime.now(timezone.utc)
    remaining_seconds: int | None = None
    is_expired = False

    if expires_at:
        try:
            exp_dt = datetime.fromisoformat(expires_at)
            if exp_dt.tzinfo is None:
                exp_dt = exp_dt.replace(tzinfo=timezone.utc)
            delta = (exp_dt - now).total_seconds()
            remaining_seconds = max(0, int(delta))
            is_expired = delta <= 0
        except Exception:
            remaining_seconds = None

    if raw_status in ("withdrawn", "rejected"):
        display_status = "Withdrawn"
    elif raw_status == "accepted":
        if is_expired:
            display_status = "Expired"
        elif remaining_seconds is not None and remaining_seconds <= EXPIRING_SOON_THRESHOLD_HOURS * 3600:
            display_status = "Expiring Soon"
        else:
            display_status = "Accepted"
    else:
        display_status = "Active"

    return {
        "display_status": display_status,
        "seller_accepted_at": seller_accepted_at,
        "expires_at": expires_at,
        "remaining_seconds": remaining_seconds,
        "is_expired": is_expired,
        "validity_hours": DEAL_VALIDITY_HOURS,
    }


def _public_session(session: dict[str, Any]) -> dict[str, Any]:
    out = {k: v for k, v in session.items() if not k.startswith("_")}
    orig = session["original_price"]
    current_best = (
        session["negotiated_price"]
        or session["proposed_final_price"]
        or session["current_seller_ask"]
    )
    savings = max(0.0, round(orig - current_best, 2))
    out["savings_amount"] = savings
    out["savings_pct"] = round((savings / orig) * 100, 1) if orig > 0 else 0.0
    out.update(compute_deal_validity(session))

    if session["status"] in ("accepted", "pending_approval"):
        out["convergence_pct"] = 100
    elif session["current_buyer_offer"] is not None:
        gap = max(0.0, session["current_seller_ask"] - session["current_buyer_offer"])
        orig_gap = max(1.0, orig - session["target_budget"])
        progress = 100 - min(90, int((gap / orig_gap) * 80))
        out["convergence_pct"] = max(18, min(96, progress))
    else:
        out["convergence_pct"] = 10
    return out


def _enter_pending_approval(session: dict[str, Any], agreed_price: float, reason: str) -> None:
    """Pause at end of negotiation and explicitly request approval from BOTH Buyer and Seller."""
    agreed_price = round(float(agreed_price), 2)
    session["status"] = "pending_approval"
    session["proposed_final_price"] = agreed_price
    session["current_seller_ask"] = agreed_price
    session["buyer_approval"] = "pending"
    session["seller_approval"] = "pending"
    session["coach_note"] = reason
    session["messages"].append(
        {
            "id": f"msg-{uuid.uuid4().hex[:6]}",
            "sender": "coach",
            "sender_label": "Approval Gate",
            "round": session["round"],
            "price": agreed_price,
            "text": (
                f"{reason} Proposed final deal price: {_format_money(agreed_price)} "
                f"(saving {_format_money(session['original_price'] - agreed_price)} off retail). "
                "Awaiting explicit approval from BOTH the Buyer and the Seller."
            ),
            "tag": f"Approval Required · {_format_money(agreed_price)}",
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    )


def _compute_next_buyer_bid(session: dict[str, Any]) -> float:
    """Calculate buyer's next progressive bid trying hard to close within 10 rounds."""
    rnd = session["round"] + 1
    prev_buyer = session["current_buyer_offer"] or session["target_budget"] * 0.92
    seller_ask = session["current_seller_ask"]
    buyer_max = session["_buyer_max_budget"]
    target = session["target_budget"]

    max_r = session["max_rounds"]
    if seller_ask <= buyer_max and rnd >= max(2, max_r - 2):
        # Late-round deal-closing move: step right up to seller ask or midpoint
        return round(min(seller_ask, buyer_max), 2)

    # Progress smoothly from target toward buyer_max across rounds 2..max_r
    rounds_left = max(1, max_r - rnd + 1)
    ceiling = buyer_max if rnd >= 5 else min(buyer_max, round((target + buyer_max) / 2, 2))
    if prev_buyer >= seller_ask:
        return round(seller_ask, 2)

    desired_step = max(1.0, (min(ceiling, seller_ask) - prev_buyer) / max(1.5, rounds_left * 0.65))
    candidate = min(seller_ask, buyer_max, prev_buyer + desired_step)
    return round(max(prev_buyer + 1.0 if prev_buyer < buyer_max else prev_buyer, candidate), 2)


def _execute_seller_evaluation(session: dict[str, Any], offer_price: float) -> dict[str, Any]:
    """Run Seller Agent (Groq Key Slot #2) to evaluate the Buyer's offer and maximize deal completion."""
    rnd = session["round"]
    orig = session["original_price"]
    floor_p = session["_floor_price"]
    prev_ask = session["current_seller_ask"]

    # Calculate seller's deal-seeking target ask for this round
    max_r = session["max_rounds"]
    rounds_left = max(0, max_r - rnd)
    gap_to_floor = max(0.0, prev_ask - floor_p)
    concession = gap_to_floor * (0.48 if rnd >= max(2, max_r - 2) else 0.30)
    target_seller_ask = round(max(floor_p, prev_ask - concession), 2)

    # Check if seller should tentatively agree now (deal-maximizing logic!)
    close_gap = abs(prev_ask - offer_price) <= max(12.0, orig * 0.025)
    above_floor_converged = offer_price >= floor_p and (
        offer_price >= target_seller_ask or close_gap or rnd >= max(2, max_r - 1)
    )

    history_snippet = "\n".join(
        f"[{m['sender'].upper()} R{m['round']} (₹{m['price']:,.0f})]: {m['text']}"
        for m in session["messages"][-8:]
    )

    seller_sys = (
        "You are a warm, helpful store seller talking with a shopper in simple, human-friendly language using Indian Rupees (₹).\n"
        f"Item: {session['product']['name']} | Max Price: ₹{orig:,.0f} | Lowest possible price: ₹{floor_p:,.0f}.\n"
        f"Round {rnd} of {max_r}. Never mention internal limits or technical jargon.\n"
        "Try your best to make a deal! If the buyer's offer is at or above your lowest price and close to your ask (or in rounds 7-10), accept warmly.\n"
        "Otherwise reply in 1-2 natural, polite sentences with a lower counter-price in INR (₹).\n"
        'Respond ONLY with JSON: {"decision": "accept" | "counter", "counter_price": number, "seller_reply": "..."}'
    )
    seller_user = (
        f"Recent chat:\n{history_snippet}\n\n"
        f"Buyer offered ₹{offer_price:,.0f}. Your last price was ₹{prev_ask:,.0f}. Good next price: ₹{target_seller_ask:,.0f}."
    )

    seller_res = groq_rotator.chat_completion(
        messages=[
            {"role": "system", "content": seller_sys},
            {"role": "user", "content": seller_user},
        ],
        temperature=0.5,
        max_tokens=220,
        preferred_slot=2,
        fast_mode=True,
    )

    decision = "accept" if above_floor_converged else "counter"
    counter_price = offer_price if decision == "accept" else max(floor_p, target_seller_ask)
    seller_reply = ""
    seller_slot = seller_res.key_slot if seller_res else None
    seller_model = seller_res.model_used if seller_res else "local-seller-fallback"

    if seller_res:
        session["provider_mode"] = seller_res.provider_mode
        session["seller_key_slot"] = seller_slot
        session["seller_model"] = seller_model
        if seller_res.failover_events:
            session["failover_events"].extend(seller_res.failover_events)

        parsed = _extract_json(seller_res.content)
        if parsed:
            raw_dec = str(parsed.get("decision", "")).lower()
            raw_price = parsed.get("counter_price")
            if raw_dec == "accept" and offer_price >= floor_p:
                decision = "accept"
                counter_price = offer_price
            elif isinstance(raw_price, (int, float)):
                clamped = _clamp_offer(float(raw_price), floor_p, prev_ask)
                if clamped <= offer_price and offer_price >= floor_p:
                    decision = "accept"
                    counter_price = offer_price
                    seller_reply = (
                        f"That works great for me! I'm happy to accept {_format_money(offer_price)}—let's send this for Buyer & Seller approval."
                    )
                else:
                    decision = "counter"
                    counter_price = clamped
                    seller_reply = str(parsed.get("seller_reply") or "")
            if not seller_reply and decision == "accept":
                seller_reply = (
                    f"Sounds good! I'm happy to accept {_format_money(offer_price)}—sending this over for Buyer & Seller approval."
                )

    # On final round (max_rounds), force maximum effort to bridge the final gap!
    if rnd >= max_r and decision != "accept":
        buyer_max = session["_buyer_max_budget"]
        if buyer_max >= floor_p:
            # Overlap exists -> meet at optimal mutually acceptable price
            agreed = round((max(offer_price, floor_p) + min(counter_price, buyer_max)) / 2, 2)
            agreed = _clamp_offer(agreed, floor_p, buyer_max)
            decision = "accept"
            counter_price = agreed
            seller_reply = (
                f"Since this is our final round (Round {MAX_NEGOTIATION_ROUNDS}), I'll stretch to meet halfway at "
                f"{_format_money(agreed)} so we can close this deal!"
            )
        else:
            # Offer absolute floor as final proposal for both parties to review
            counter_price = floor_p
            seller_reply = (
                f"We've reached Round {MAX_NEGOTIATION_ROUNDS}. My absolute lowest floor price is "
                f"{_format_money(floor_p)}—let's submit this final offer for Buyer & Seller approval."
            )

    if not seller_reply:
        if decision == "accept":
            seller_reply = (
                f"I'm happy to agree on {_format_money(counter_price)} for the {session['product']['name']}! "
                "Sending this deal for both Buyer and Seller final approval."
            )
        else:
            seller_reply = (
                f"I want to make this deal happen—I can lower my ask to {_format_money(counter_price)} "
                f"(saving you {_format_money(orig - counter_price)} off list)."
            )

    drop = max(0.0, round(prev_ask - counter_price, 2))
    session["current_seller_ask"] = counter_price
    if not session.get("round_history"):
        session["round_history"] = []
    session["round_history"].append(
        {
            "round": rnd,
            "buyer_offer": offer_price,
            "seller_counter": counter_price,
        }
    )
    # Compute fairness score (balance between list price and floor/buyer offer)
    spread = max(1.0, orig - floor_p)
    pos = (counter_price - floor_p) / spread
    session["fairness_score"] = int(max(82, min(98, round(96 - abs(pos - 0.35) * 18))))

    if decision == "accept":
        seller_tag = f"Agreed -> {_format_money(counter_price)}"
    else:
        seller_tag = (
            f"Lowered {_format_money(drop)} -> {_format_money(counter_price)}"
            if drop > 0
            else f"Floor Offer -> {_format_money(counter_price)}"
        )

    session["messages"].append(
        {
            "id": f"msg-{uuid.uuid4().hex[:6]}",
            "sender": "seller",
            "sender_label": "Seller",
            "round": rnd,
            "price": counter_price,
            "text": seller_reply,
            "tag": seller_tag,
            "key_slot": seller_slot,
            "model_used": seller_model,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    )

    if decision == "accept":
        session["messages"].append(
            {
                "id": f"msg-{uuid.uuid4().hex[:6]}",
                "sender": "mediator",
                "sender_label": "Final Handshake",
                "round": rnd,
                "price": counter_price,
                "text": (
                    f"Both sides found common ground at {_format_money(counter_price)} with "
                    f"{session.get('alternative_benefit', 'Free delivery')}!"
                ),
                "tag": f"Agreed -> {_format_money(counter_price)}",
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }
        )
        _enter_pending_approval(
            session,
            counter_price,
            f"Both sides converged on {_format_money(counter_price)} in Round {rnd}!",
        )
    elif rnd >= session["max_rounds"]:
        _enter_pending_approval(
            session,
            counter_price,
            f"Reached final Round {session['max_rounds']} with Seller's best offer of {_format_money(counter_price)}.",
        )
    else:
        next_suggest = round((offer_price + counter_price) / 2, 2)
        session["suggested_bid"] = next_suggest
        session["coach_note"] = (
            f"Round {rnd} complete: gap narrowed to {_format_money(abs(counter_price - offer_price))}. "
            f"Next suggested offer ~{_format_money(next_suggest)}."
        )

    _save_session(session)
    return _public_session(session)


def submit_buyer_turn(
    session_id: str,
    buyer_message: str,
    proposed_price: float | None = None,
) -> dict[str, Any]:
    """Process a manual buyer offer/message and run Seller Agent (Key #2) evaluation."""
    session = _load_session(session_id)
    if not session:
        raise KeyError("Negotiation session not found")
    if session["status"] in ("accepted", "pending_approval", "rejected", "withdrawn"):
        return _public_session(session)
    if session["round"] >= session["max_rounds"]:
        _enter_pending_approval(
            session,
            session["current_seller_ask"],
            f"Reached maximum Round {session['max_rounds']}.",
        )
        _save_session(session)
        return _public_session(session)

    session["round"] += 1
    rnd = session["round"]

    offer_price = proposed_price
    if offer_price is None:
        nums = re.findall(r"[₹$]?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)", buyer_message)
        if nums:
            try:
                candidate = float(nums[-1].replace(",", ""))
                if candidate > 10:
                    offer_price = candidate
            except ValueError:
                offer_price = None

    if offer_price is None:
        offer_price = session["current_buyer_offer"] or round(session["target_budget"], 2)
    offer_price = round(float(offer_price), 2)

    prev_buyer = session["current_buyer_offer"]
    tag = (
        f"Raised {_format_money(offer_price - prev_buyer)} -> {_format_money(offer_price)}"
        if prev_buyer is not None and offer_price > prev_buyer
        else f"Proposed -> {_format_money(offer_price)}"
    )
    session["current_buyer_offer"] = offer_price
    session["messages"].append(
        {
            "id": f"msg-{uuid.uuid4().hex[:6]}",
            "sender": "buyer",
            "sender_label": "You (Buyer)",
            "round": rnd,
            "price": offer_price,
            "text": buyer_message.strip(),
            "tag": tag,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    )

    return _execute_seller_evaluation(session, offer_price)


def run_autonomous_round(session_id: str) -> dict[str, Any]:
    """Execute 1 full automated round: Buyer Agent (Key Slot #1) -> Seller Agent (Key Slot #2)."""
    session = _load_session(session_id)
    if not session:
        raise KeyError("Negotiation session not found")
    if session["status"] in ("accepted", "pending_approval", "rejected"):
        return _public_session(session)
    if session["round"] >= session["max_rounds"]:
        _enter_pending_approval(
            session,
            session["current_seller_ask"],
            f"Reached maximum Round {session['max_rounds']}.",
        )
        _save_session(session)
        return _public_session(session)

    next_bid = _compute_next_buyer_bid(session)
    session["round"] += 1
    rnd = session["round"]
    orig = session["original_price"]
    prev_buyer = session["current_buyer_offer"]

    history_snippet = "\n".join(
        f"[{m['sender'].upper()} R{m['round']} (₹{m['price']:,.0f})]: {m['text']}"
        for m in session["messages"][-6:]
    )

    buyer_sys = (
        "You are a friendly shopping helper speaking naturally for a buyer in everyday English using Indian Rupees (₹).\n"
        f"Item: {session['product']['name']} | Max Price: ₹{orig:,.0f} | Budget: ₹{session['target_budget']:,.0f} | Max Stretch: ₹{session['_buyer_max_budget']:,.0f}.\n"
        f"Round {rnd} of {session['max_rounds']}. Keep it warm, polite, and 1 short natural sentence proposing the exact offer in ₹.\n"
        'Respond ONLY with JSON: {"message": "..."}'
    )
    buyer_user = (
        f"Recent chat:\n{history_snippet}\n\n"
        f"Seller's current price is ₹{session['current_seller_ask']:,.0f}. Offer ₹{next_bid:,.0f} warmly."
    )

    buyer_res = groq_rotator.chat_completion(
        messages=[
            {"role": "system", "content": buyer_sys},
            {"role": "user", "content": buyer_user},
        ],
        temperature=0.55,
        max_tokens=160,
        preferred_slot=1,
        fast_mode=True,
    )

    buyer_slot = buyer_res.key_slot if buyer_res else None
    buyer_model = buyer_res.model_used if buyer_res else "local-buyer-fallback"
    buyer_text = (
        f"To help bridge the gap in Round {rnd}, I can raise my offer to {_format_money(next_bid)} for immediate checkout."
    )
    if buyer_res:
        session["buyer_key_slot"] = buyer_slot
        session["buyer_model"] = buyer_model
        if buyer_res.failover_events:
            session["failover_events"].extend(buyer_res.failover_events)
        parsed = _extract_json(buyer_res.content)
        if parsed and parsed.get("message"):
            buyer_text = str(parsed["message"])

    tag = (
        f"Raised {_format_money(next_bid - prev_buyer)} -> {_format_money(next_bid)}"
        if prev_buyer is not None and next_bid > prev_buyer
        else f"Proposed -> {_format_money(next_bid)}"
    )
    session["current_buyer_offer"] = next_bid
    session["messages"].append(
        {
            "id": f"msg-{uuid.uuid4().hex[:6]}",
            "sender": "buyer",
            "sender_label": "Buyer",
            "round": rnd,
            "price": next_bid,
            "text": buyer_text,
            "tag": tag,
            "key_slot": buyer_slot,
            "model_used": buyer_model,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    )

    return _execute_seller_evaluation(session, next_bid)


def run_full_autonomous_negotiation(session_id: str) -> dict[str, Any]:
    """Run automated Buyer vs Seller rounds up to session max_rounds until dual approval is reached."""
    session = _load_session(session_id)
    if not session:
        raise KeyError("Negotiation session not found")

    while session["status"] == "active" and session["round"] < session["max_rounds"]:
        res = run_autonomous_round(session_id)
        session = _load_session(session_id) or session
        if res["status"] != "active":
            return res

    return _public_session(session)


def list_seller_negotiations() -> list[dict[str, Any]]:
    """Return all negotiation sessions including private_floor for the dedicated Seller Portal."""
    items = []
    for s in list_all_sessions():
        pub = _public_session(s)
        pub["private_floor"] = s["_floor_price"]
        items.append(pub)
    return items


def request_approval_now(session_id: str) -> dict[str, Any]:
    """Move an active negotiation immediately into the dual Buyer + Seller approval gate at current seller ask."""
    session = _load_session(session_id)
    if not session:
        raise KeyError("Negotiation session not found")
    if session["status"] == "active":
        _enter_pending_approval(
            session,
            session["current_seller_ask"],
            f"Deal price {_format_money(session['current_seller_ask'])} submitted for final Buyer & Seller approval.",
        )
        _save_session(session)
    return _public_session(session)


def submit_party_approval(
    session_id: str,
    role: str,
    approved: bool,
    note: str | None = None,
) -> dict[str, Any]:
    """Record explicit approval or rejection from Buyer or Seller; finalize only when BOTH approve."""
    session = _load_session(session_id)
    if not session:
        raise KeyError("Negotiation session not found")

    clean_role = role.strip().lower()
    if clean_role not in ("buyer", "seller"):
        raise ValueError("Role must be 'buyer' or 'seller'")

    if session["status"] == "active":
        request_approval_now(session_id)
        session = _load_session(session_id) or session

    price = session["proposed_final_price"] or session["current_seller_ask"]
    decision_word = "APPROVED" if approved else "REJECTED"
    field_name = "buyer_approval" if clean_role == "buyer" else "seller_approval"
    session[field_name] = "approved" if approved else "rejected"

    default_note = (
        f"{clean_role.title()} approved the final negotiated price of {_format_money(price)}."
        if approved
        else f"{clean_role.title()} declined the proposed price of {_format_money(price)}."
    )
    session["messages"].append(
        {
            "id": f"msg-{uuid.uuid4().hex[:6]}",
            "sender": clean_role,
            "sender_label": f"{clean_role.title()} Decision",
            "round": session["round"],
            "price": price,
            "text": (note.strip() if note and note.strip() else default_note),
            "tag": f"{clean_role.title()} {decision_word}",
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    )

    if not approved:
        session["status"] = "rejected"
        session["coach_note"] = f"Deal declined by {clean_role.title()}. You can start a fresh negotiation anytime."
    else:
        if clean_role == "seller":
            now_dt = datetime.now(timezone.utc)
            session["seller_accepted_at"] = now_dt.isoformat()
            session["expires_at"] = (now_dt + timedelta(hours=DEAL_VALIDITY_HOURS)).isoformat()

        if session["buyer_approval"] == "approved" and session["seller_approval"] == "approved":
            session["status"] = "accepted"
            session["negotiated_price"] = price
            session["deal_code"] = f"DEAL-{uuid.uuid4().hex[:6].upper()}"
            if not session.get("seller_accepted_at"):
                now_dt = datetime.now(timezone.utc)
                session["seller_accepted_at"] = now_dt.isoformat()
                session["expires_at"] = (now_dt + timedelta(hours=DEAL_VALIDITY_HOURS)).isoformat()
            session["coach_note"] = (
                f"Both Buyer and Seller approved! Deal closed at {_format_money(price)} with voucher {session['deal_code']} (valid for 48 hours)."
            )
            session["messages"].append(
                {
                    "id": f"msg-{uuid.uuid4().hex[:6]}",
                    "sender": "coach",
                    "sender_label": "Deal Confirmation",
                    "round": session["round"],
                    "price": price,
                    "text": (
                        f"Dual approval complete! Buyer & Seller both confirmed {_format_money(price)}. "
                        f"Deal Voucher {session['deal_code']} is valid for 48 hours before checkout."
                    ),
                    "tag": "Deal Closed · Valid 48h",
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                }
            )
        else:
            waiting_for = "Seller" if session["buyer_approval"] == "approved" else "Buyer"
            session["coach_note"] = f"{clean_role.title()} approved! Now waiting for {waiting_for} approval to finalize the deal."

    _save_session(session)
    return _public_session(session)


def withdraw_offer(session_id: str, reason: str | None = None) -> dict[str, Any]:
    """Allow the buyer to withdraw an active or pending offer."""
    session = _load_session(session_id)
    if not session:
        raise KeyError("Negotiation session not found")
    if session["status"] not in ("active", "pending_approval"):
        raise ValueError("Only active or pending offers can be withdrawn.")

    session["status"] = "withdrawn"
    session["buyer_approval"] = "withdrawn"
    session["coach_note"] = "Offer withdrawn by Buyer."
    session["messages"].append(
        {
            "id": f"msg-{uuid.uuid4().hex[:6]}",
            "sender": "buyer",
            "sender_label": "Buyer",
            "round": session["round"],
            "price": session["current_buyer_offer"] or session["current_seller_ask"],
            "text": (reason.strip() if reason and reason.strip() else "I have decided to withdraw this offer."),
            "tag": "Offer Withdrawn",
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    )
    _save_session(session)
    return _public_session(session)


def send_or_schedule_expiry_email(
    session_id: str,
    buyer_email: str | None = None,
    send_now: bool = True,
    enable_auto: bool = True,
) -> dict[str, Any]:
    """Save buyer email / auto-reminder preference or send pre-expiration reminder via Resend before deal expires."""
    session = _load_session(session_id)
    if not session:
        raise KeyError("Negotiation session not found")

    clean_email = (buyer_email if buyer_email is not None else session.get("buyer_email") or "").strip()
    if not clean_email or "@" not in clean_email:
        raise ValueError("Please enter a valid buyer email address.")

    session["buyer_email"] = clean_email
    session["expiry_reminder_enabled"] = bool(enable_auto)

    validity = compute_deal_validity(session)
    if validity["is_expired"]:
        raise ValueError("Cannot send expiration alert because this deal has already expired.")

    email_result: dict[str, Any] = {
        "sent": False,
        "scheduled": bool(enable_auto),
        "to": clean_email,
        "error": None,
    }

    should_send = send_now or (
        enable_auto
        and session["status"] == "accepted"
        and validity["display_status"] == "Expiring Soon"
        and not session.get("expiry_reminder_sent_at")
    )

    if should_send:
        if session["status"] != "accepted" or not session.get("expires_at"):
            raise ValueError("Expiration alerts can be sent after the Seller accepts the deal.")
        res = send_deal_expiring_email(
            to_email=clean_email,
            product_name=session["product"]["name"],
            deal_code=session.get("deal_code") or "DEAL",
            negotiated_price=float(session["negotiated_price"] or session["proposed_final_price"] or session["original_price"]),
            original_price=float(session["original_price"]),
            expires_at_iso=session["expires_at"],
            remaining_seconds=validity.get("remaining_seconds"),
        )
        email_result = res
        if res.get("sent"):
            session["expiry_reminder_sent_at"] = datetime.now(timezone.utc).isoformat()
            session["expiry_reminder_error"] = None
        else:
            session["expiry_reminder_error"] = res.get("error")

    _save_session(session)
    return {
        "session": _public_session(session),
        "email_result": email_result,
    }


def dispatch_due_expiry_emails() -> dict[str, Any]:
    """Automatically send Resend reminder emails for Expiring Soon deals strictly before they expire."""
    checked = 0
    sent_count = 0
    results: list[dict[str, Any]] = []
    for session in list_all_sessions():
        if session.get("status") != "accepted":
            continue
        if not session.get("expiry_reminder_enabled", True):
            continue
        if session.get("expiry_reminder_sent_at"):
            continue
        clean_email = (session.get("buyer_email") or "").strip()
        if not clean_email or "@" not in clean_email:
            continue

        checked += 1
        validity = compute_deal_validity(session)
        # Strictly send ONLY while Expiring Soon and BEFORE expiration
        if validity["is_expired"] or validity["display_status"] != "Expiring Soon":
            continue

        res = send_deal_expiring_email(
            to_email=clean_email,
            product_name=session["product"]["name"],
            deal_code=session.get("deal_code") or "DEAL",
            negotiated_price=float(session["negotiated_price"] or session["proposed_final_price"] or session["original_price"]),
            original_price=float(session["original_price"]),
            expires_at_iso=session["expires_at"],
            remaining_seconds=validity.get("remaining_seconds"),
        )
        if res.get("sent"):
            session["expiry_reminder_sent_at"] = datetime.now(timezone.utc).isoformat()
            session["expiry_reminder_error"] = None
            sent_count += 1
        else:
            session["expiry_reminder_error"] = res.get("error")
        _save_session(session)
        results.append({"session_id": session["session_id"], **res})

    return {"checked": checked, "sent": sent_count, "results": results}


# Backwards-compatible alias for any callers using old helper name
def run_autonomous_buyer_step(session_id: str) -> dict[str, Any]:
    return run_autonomous_round(session_id)


def accept_current_offer(session_id: str) -> dict[str, Any]:
    return request_approval_now(session_id)

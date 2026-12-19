"""DEAL-MATE FastAPI Backend Application."""

from __future__ import annotations

import asyncio
import hashlib
import json
import uuid
from contextlib import asynccontextmanager, suppress
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .config import settings
from .data.products import (
    add_seller_product,
    delete_seller_product,
    get_product_by_id,
    list_public_products,
    list_seller_inventory,
)
from .db import db_session, get_db_counts
from .groq_client import groq_rotator
from .services.assistant_service import chat_with_assistant
from .services.negotiation_service import (
    accept_current_offer,
    compute_deal_validity,
    dispatch_due_expiry_emails,
    get_public_session_by_id,
    list_all_sessions,
    list_seller_negotiations,
    run_autonomous_round,
    run_full_autonomous_negotiation,
    send_or_schedule_expiry_email,
    start_negotiation,
    submit_buyer_turn,
    submit_party_approval,
    withdraw_offer,
)


async def _expiry_email_scheduler() -> None:
    """Periodically check for Expiring Soon deals and email buyers before expiration."""
    while True:
        with suppress(Exception):
            await asyncio.to_thread(dispatch_due_expiry_emails)
        await asyncio.sleep(60)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    task = asyncio.create_task(_expiry_email_scheduler())
    try:
        yield
    finally:
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task


app = FastAPI(
    title="DEAL-MATE AI Negotiation API",
    description="Backend REST API & Groq-powered AI Negotiation Agent for DEAL-MATE.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


# --- Request Schemas ---
class NegotiateStartRequest(BaseModel):
    product_id: str | None = None
    product_query: str | None = None
    listed_price: float | None = Field(default=None, gt=0)
    target_budget: float | None = Field(default=None, gt=0)
    max_budget: float | None = Field(default=None, gt=0)
    mode: str = "autonomous"
    strategy: str = "balanced"
    max_rounds: int = Field(default=10, ge=2, le=10)
    buyer_note: str | None = Field(default=None, max_length=300)
    buyer_email: str | None = Field(default=None, max_length=120)
    expiry_reminder_enabled: bool = True


class ExpiryEmailRequest(BaseModel):
    buyer_email: str | None = Field(default=None, max_length=120)
    send_now: bool = True
    enable_auto: bool = True


class SellerProductCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=90)
    list_price: float = Field(..., gt=1)
    floor_price: float = Field(..., gt=1)
    stock: int = Field(default=15, ge=1, le=10000)
    category: str = Field(default="Electronics", min_length=2, max_length=50)
    image: str = Field(default="")
    max_discount_pct: int = Field(default=15, ge=1, le=60)
    alternative_benefit: str = Field(default="Free delivery", max_length=60)
    short_description: str = Field(default="", max_length=500)
    seller_name: str = Field(default="Seller Studio", max_length=80)


class NegotiateMessageRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=1000)
    proposed_price: float | None = Field(default=None, gt=0)


class NegotiateApprovalRequest(BaseModel):
    role: str = Field(..., pattern="^(buyer|seller)$")
    approved: bool = True
    note: str | None = Field(default=None, max_length=500)


class AssistantChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=1500)
    history: list[dict[str, str]] = Field(default_factory=list)
    current_page: str | None = None


class LoginRequest(BaseModel):
    identifier: str = Field(..., min_length=2)
    password: str = Field(..., min_length=4)


class SignupRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=80)
    username: str = Field(..., min_length=2, max_length=40)
    email: str = Field(..., min_length=5, max_length=120)
    password: str = Field(..., min_length=8, max_length=120)
    role: str = "buyer"


class ResetPasswordRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=120)


class ContactRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=80)
    email: str = Field(..., min_length=5, max_length=120)
    topic: str = Field(default="General Inquiry", max_length=80)
    message: str = Field(..., min_length=10, max_length=2000)


class CheckoutItem(BaseModel):
    id: str
    name: str
    quantity: int = Field(ge=1)
    original_price: float = Field(gt=0)
    unit_price: float = Field(gt=0)
    deal_code: str | None = None


class CheckoutRequest(BaseModel):
    customer_name: str = Field(..., min_length=2)
    customer_email: str = Field(..., min_length=5)
    shipping_address: str = Field(..., min_length=5)
    items: list[CheckoutItem] = Field(..., min_length=1)


# --- Health & Status ---
@app.get("/api/health")
def health_check() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "DEAL-MATE Backend",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "database": {
            "engine": "sqlite",
            "path": "backend/dealmate.db",
            "connected": True,
            "counts": get_db_counts(),
        },
        "groq": groq_rotator.get_status_summary(),
        "resend_configured": bool(settings.resend_api_key),
    }


# --- Product Endpoints ---
@app.get("/api/products")
def get_products(
    q: str | None = Query(default=None),
    category: str | None = Query(default=None),
    max_price: float | None = Query(default=None),
    sort: str = Query(default="popularity"),
) -> dict[str, Any]:
    items = list_public_products()

    if q:
        needle = q.strip().lower()
        items = [
            p for p in items
            if needle in p["name"].lower()
            or needle in p["category"].lower()
            or needle in p["brand"].lower()
            or needle in p["short_description"].lower()
        ]

    if category and category.lower() != "all":
        items = [p for p in items if p["category"].lower() == category.strip().lower()]

    if max_price is not None and max_price > 0:
        items = [p for p in items if p["list_price"] <= max_price]

    if sort == "price_asc":
        items.sort(key=lambda p: p["list_price"])
    elif sort == "price_desc":
        items.sort(key=lambda p: p["list_price"], reverse=True)
    elif sort == "savings":
        items.sort(key=lambda p: p["potential_savings_pct"], reverse=True)
    else:
        items.sort(key=lambda p: p["popularity"], reverse=True)

    categories = sorted({p["category"] for p in list_public_products()})
    return {
        "count": len(items),
        "categories": categories,
        "products": items,
    }


@app.get("/api/products/{product_id}")
def get_product_detail(product_id: str) -> dict[str, Any]:
    found = get_product_by_id(product_id)
    if not found:
        raise HTTPException(status_code=404, detail="Product not found")
    safe = {k: v for k, v in found.items() if k != "floor_price"}
    safe["potential_savings"] = round(found["list_price"] - found["typical_deal_price"], 2)
    safe["potential_savings_pct"] = round(
        ((found["list_price"] - found["typical_deal_price"]) / found["list_price"]) * 100
    )
    return safe


@app.get("/api/seller/inventory")
def api_seller_inventory() -> dict[str, Any]:
    items = list_seller_inventory()
    sessions = list_seller_negotiations()
    awaiting = len([s for s in sessions if s["status"] == "pending_approval"])
    return {
        "active_skus": len(items),
        "awaiting_approval": awaiting,
        "inventory": items,
    }


@app.post("/api/seller/products")
def api_seller_add_product(payload: SellerProductCreateRequest) -> dict[str, Any]:
    if payload.floor_price > payload.list_price:
        raise HTTPException(status_code=400, detail="Private minimum floor price cannot exceed listed price.")
    created = add_seller_product(
        name=payload.name,
        list_price=payload.list_price,
        floor_price=payload.floor_price,
        stock=payload.stock,
        category=payload.category,
        image=payload.image,
        max_discount_pct=payload.max_discount_pct,
        alternative_benefit=payload.alternative_benefit,
        short_description=payload.short_description,
        seller_name=payload.seller_name,
    )
    return {
        "status": "published",
        "product": created,
        "message": f'"{created["name"]}" published at ₹{created["list_price"]:,.0f} and synced to Buyer Storefront!',
    }


@app.delete("/api/seller/products/{product_id}")
def api_seller_delete_product(product_id: str) -> dict[str, str]:
    deleted = delete_seller_product(product_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Product not found.")
    return {
        "status": "deleted",
        "product_id": product_id,
        "message": "Product removed from Seller Inventory and Buyer Storefront.",
    }


@app.get("/api/seller/negotiations")
def api_seller_negotiations() -> dict[str, Any]:
    sessions = list_seller_negotiations()
    return {
        "count": len(sessions),
        "live": [s for s in sessions if s["status"] == "active"],
        "pending_approval": [s for s in sessions if s["status"] == "pending_approval"],
        "completed": [s for s in sessions if s["status"] in ("accepted", "rejected")],
        "all": sessions,
    }


# --- AI Negotiation Endpoints ---
@app.post("/api/negotiate/start")
def api_negotiate_start(payload: NegotiateStartRequest) -> dict[str, Any]:
    if not payload.product_id and not payload.product_query:
        raise HTTPException(status_code=400, detail="Provide product_id or product_query.")
    return start_negotiation(
        product_id=payload.product_id,
        product_query=payload.product_query,
        listed_price=payload.listed_price,
        target_budget=payload.target_budget,
        max_budget=payload.max_budget,
        mode=payload.mode,
        strategy=payload.strategy,
        max_rounds=payload.max_rounds,
        buyer_note=payload.buyer_note,
        buyer_email=payload.buyer_email,
        expiry_reminder_enabled=payload.expiry_reminder_enabled,
    )


@app.get("/api/negotiate/{session_id}")
def api_negotiate_get(session_id: str) -> dict[str, Any]:
    sess = get_public_session_by_id(session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="Negotiation session not found.")
    return sess


@app.post("/api/negotiate/{session_id}/message")
def api_negotiate_message(session_id: str, payload: NegotiateMessageRequest) -> dict[str, Any]:
    try:
        return submit_buyer_turn(
            session_id=session_id,
            buyer_message=payload.message,
            proposed_price=payload.proposed_price,
        )
    except KeyError:
        raise HTTPException(status_code=404, detail="Negotiation session not found.")


@app.post("/api/negotiate/{session_id}/auto-round")
def api_negotiate_auto_round(session_id: str) -> dict[str, Any]:
    try:
        return run_autonomous_round(session_id)
    except KeyError:
        raise HTTPException(status_code=404, detail="Negotiation session not found.")


@app.post("/api/negotiate/{session_id}/auto-run")
def api_negotiate_auto_run(session_id: str) -> dict[str, Any]:
    try:
        return run_full_autonomous_negotiation(session_id)
    except KeyError:
        raise HTTPException(status_code=404, detail="Negotiation session not found.")


@app.post("/api/negotiate/{session_id}/accept")
def api_negotiate_accept(session_id: str) -> dict[str, Any]:
    try:
        return accept_current_offer(session_id)
    except KeyError:
        raise HTTPException(status_code=404, detail="Negotiation session not found.")


@app.post("/api/negotiate/{session_id}/approve")
def api_negotiate_approve(session_id: str, payload: NegotiateApprovalRequest) -> dict[str, Any]:
    try:
        return submit_party_approval(
            session_id=session_id,
            role=payload.role,
            approved=payload.approved,
            note=payload.note,
        )
    except KeyError:
        raise HTTPException(status_code=404, detail="Negotiation session not found.")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/negotiate/{session_id}/withdraw")
def api_negotiate_withdraw(session_id: str) -> dict[str, Any]:
    try:
        return withdraw_offer(session_id)
    except KeyError:
        raise HTTPException(status_code=404, detail="Negotiation session not found.")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/negotiate/{session_id}/expiry-email")
def api_negotiate_expiry_email(session_id: str, payload: ExpiryEmailRequest) -> dict[str, Any]:
    try:
        return send_or_schedule_expiry_email(
            session_id=session_id,
            buyer_email=payload.buyer_email,
            send_now=payload.send_now,
            enable_auto=payload.enable_auto,
        )
    except KeyError:
        raise HTTPException(status_code=404, detail="Negotiation session not found.")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/deals/check-expiry-emails")
def api_check_expiry_emails() -> dict[str, Any]:
    return dispatch_due_expiry_emails()


# --- Floating AI Assistant ---
@app.post("/api/assistant/chat")
def api_assistant_chat(payload: AssistantChatRequest) -> dict[str, Any]:
    return chat_with_assistant(
        message=payload.message,
        history=payload.history,
        current_page=payload.current_page,
    )


# --- Auth & User Dashboard (SQLite-backed) ---
@app.post("/api/auth/login")
def api_login(payload: LoginRequest) -> dict[str, Any]:
    ident = payload.identifier.strip().lower()
    pw_hash = hashlib.sha256(payload.password.encode()).hexdigest()

    with db_session() as conn:
        row = conn.execute(
            "SELECT * FROM users WHERE lower(username) = ? OR lower(email) = ?",
            (ident, ident),
        ).fetchone()

    if not row or row["password_hash"] != pw_hash:
        raise HTTPException(status_code=401, detail="Invalid username/email or password.")

    user = {k: row[k] for k in ("id", "full_name", "username", "email", "role", "joined_at")}
    return {
        "token": f"dm-tok-{uuid.uuid4().hex}",
        "user": user,
    }


@app.post("/api/auth/signup")
def api_signup(payload: SignupRequest) -> dict[str, Any]:
    uname = payload.username.strip().lower()
    email = payload.email.strip().lower()
    user_id = f"usr-{uuid.uuid4().hex[:8]}"
    role = payload.role if payload.role in ("buyer", "seller") else "buyer"
    pw_hash = hashlib.sha256(payload.password.encode()).hexdigest()
    joined_at = datetime.now(timezone.utc).isoformat()

    with db_session() as conn:
        if conn.execute("SELECT 1 FROM users WHERE lower(username) = ?", (uname,)).fetchone():
            raise HTTPException(status_code=409, detail="Username is already taken.")
        if conn.execute("SELECT 1 FROM users WHERE lower(email) = ?", (email,)).fetchone():
            raise HTTPException(status_code=409, detail="Email is already registered.")

        conn.execute(
            """
            INSERT INTO users (id, full_name, username, email, role, password_hash, joined_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (user_id, payload.full_name.strip(), uname, email, role, pw_hash, joined_at),
        )

    return {
        "token": f"dm-tok-{uuid.uuid4().hex}",
        "user": {
            "id": user_id,
            "full_name": payload.full_name.strip(),
            "username": uname,
            "email": email,
            "role": role,
            "joined_at": joined_at,
        },
    }


@app.post("/api/auth/reset-password")
def api_reset_password(payload: ResetPasswordRequest) -> dict[str, str]:
    return {
        "status": "sent",
        "message": f"If an account exists for {payload.email}, recovery instructions have been dispatched.",
    }


@app.get("/api/dashboard")
def api_dashboard() -> dict[str, Any]:
    active_sessions = []
    for s in list_all_sessions():
        validity = compute_deal_validity(s)
        active_sessions.append(
            {
                "session_id": s["session_id"],
                "product_id": s["product"]["id"],
                "product_name": s["product"]["name"],
                "category": s["product"].get("category", "Marketplace"),
                "image": s["product"].get("image", ""),
                "original_price": s["original_price"],
                "current_buyer_offer": s.get("current_buyer_offer"),
                "current_seller_ask": s["current_seller_ask"],
                "proposed_final_price": s.get("proposed_final_price"),
                "negotiated_price": s["negotiated_price"],
                "savings_amount": round(s["original_price"] - (s["negotiated_price"] or s.get("proposed_final_price") or s["current_seller_ask"]), 2),
                "alternative_benefit": s.get("alternative_benefit", "Free delivery"),
                "status": s["status"],
                "buyer_approval": s.get("buyer_approval", "pending"),
                "seller_approval": s.get("seller_approval", "pending"),
                "round": s["round"],
                "deal_code": s["deal_code"],
                "buyer_email": s.get("buyer_email"),
                "expiry_reminder_enabled": s.get("expiry_reminder_enabled", True),
                "expiry_reminder_sent_at": s.get("expiry_reminder_sent_at"),
                "expiry_reminder_error": s.get("expiry_reminder_error"),
                **validity,
            }
        )
    with db_session() as conn:
        order_rows = conn.execute(
            "SELECT order_id, date, product_name, original_price, paid_price, saved, status, deal_code, customer_name FROM orders ORDER BY created_at DESC"
        ).fetchall()
    orders = [dict(r) for r in order_rows]

    approved_deals = [s for s in active_sessions if s["status"] == "accepted"]
    total_saved = sum(o["saved"] for o in orders) + sum(d["savings_amount"] for d in approved_deals if not d["is_expired"])
    return {
        "metrics": {
            "total_saved": round(total_saved, 2),
            "completed_orders": len(orders),
            "active_negotiations": len([s for s in active_sessions if s["display_status"] == "Active"]),
            "won_deals": len([d for d in approved_deals if not d["is_expired"]]) + len(orders),
        },
        "orders": orders,
        "approved_deals": approved_deals,
        "recent_negotiations": active_sessions[:20],
        "groq_status": groq_rotator.get_status_summary(),
    }


@app.post("/api/checkout")
def api_checkout(payload: CheckoutRequest) -> dict[str, Any]:
    # Enforce 48-hour deal validity before checkout
    all_sessions = list_all_sessions()
    for item in payload.items:
        if item.deal_code:
            matched = next((s for s in all_sessions if s.get("deal_code") == item.deal_code), None)
            if matched:
                validity = compute_deal_validity(matched)
                if validity["is_expired"]:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Deal {item.deal_code} expired on {validity['expires_at']}. Deals are valid for 48 hours after Seller acceptance.",
                    )
    order_id = f"ORD-{uuid.uuid4().hex[:5].upper()}"
    orig_total = sum(i.original_price * i.quantity for i in payload.items)
    paid_total = sum(i.unit_price * i.quantity for i in payload.items)
    saved_total = max(0.0, round(orig_total - paid_total, 2))

    summary_name = (
        payload.items[0].name
        if len(payload.items) == 1
        else f"{payload.items[0].name} + {len(payload.items) - 1} more"
    )
    order_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    deal_code = next((i.deal_code for i in payload.items if i.deal_code), "STANDARD")
    order_record = {
        "order_id": order_id,
        "date": order_date,
        "product_name": summary_name,
        "original_price": round(orig_total, 2),
        "paid_price": round(paid_total, 2),
        "saved": saved_total,
        "status": "Confirmed",
        "deal_code": deal_code,
        "customer_name": payload.customer_name,
    }
    with db_session() as conn:
        conn.execute(
            """
            INSERT INTO orders (
                order_id, date, product_name, original_price, paid_price,
                saved, status, deal_code, customer_name, customer_email,
                shipping_address, items_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                order_id,
                order_date,
                summary_name,
                order_record["original_price"],
                order_record["paid_price"],
                saved_total,
                "Confirmed",
                deal_code,
                payload.customer_name,
                payload.customer_email,
                payload.shipping_address,
                json.dumps([i.model_dump() for i in payload.items]),
            ),
        )
    return {
        "status": "confirmed",
        "order": order_record,
        "message": f"Order {order_id} confirmed! You saved ₹{saved_total:,.0f} with DEAL-MATE.",
    }


@app.post("/api/contact")
def api_contact(payload: ContactRequest) -> dict[str, Any]:
    ticket_id = f"msg-{uuid.uuid4().hex[:6]}"
    received_at = datetime.now(timezone.utc).isoformat()
    with db_session() as conn:
        conn.execute(
            """
            INSERT INTO contact_messages (id, name, email, topic, message, received_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (ticket_id, payload.name, payload.email, payload.topic, payload.message, received_at),
        )
    return {
        "status": "received",
        "ticket_id": ticket_id,
        "message": "Thank you for contacting DEAL-MATE! Our support & AI team will reply within 24 hours.",
    }


# Serve static frontend files if present (must be mounted after /api routes)
FRONTEND_DIR = Path(__file__).resolve().parent.parent.parent / "frontend"
if FRONTEND_DIR.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")

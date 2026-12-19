"""Resend email delivery service for DEAL-MATE pre-expiration buyer notifications."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from html import escape
from typing import Any

import httpx

from ..config import settings

RESEND_API_URL = "https://api.resend.com/emails"


def _format_inr(val: float | int) -> str:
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


def _format_expiry_display(expires_at_iso: str) -> str:
    try:
        dt = datetime.fromisoformat(expires_at_iso)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        ist_dt = dt.astimezone(timezone(timedelta(hours=5, minutes=30)))
        return f"{ist_dt.strftime('%d %b %Y, %I:%M %p')} IST ({dt.astimezone(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')})"
    except Exception:
        return expires_at_iso


def send_deal_expiring_email(
    *,
    to_email: str,
    product_name: str,
    deal_code: str,
    negotiated_price: float,
    original_price: float,
    expires_at_iso: str,
    remaining_seconds: int | None = None,
) -> dict[str, Any]:
    """Send a Resend notification reminding the buyer before their 48-hour deal expires."""
    clean_to = (to_email or "").strip()
    if not clean_to or "@" not in clean_to:
        return {"sent": False, "to": clean_to, "error": "A valid buyer email address is required."}

    api_key = settings.resend_api_key
    if not api_key:
        return {"sent": False, "to": clean_to, "error": "RESEND_API_KEY is not configured in backend/.env."}

    expiry_label = _format_expiry_display(expires_at_iso)
    savings = max(0.0, round(float(original_price) - float(negotiated_price), 2))
    price_str = _format_inr(negotiated_price)
    orig_str = _format_inr(original_price)
    save_str = _format_inr(savings)

    if remaining_seconds is not None and remaining_seconds > 0:
        hrs = remaining_seconds // 3600
        mins = (remaining_seconds % 3600) // 60
        rem_text = f"about {hrs}h {mins}m remaining" if hrs > 0 else f"about {max(1, mins)} minutes remaining"
    else:
        rem_text = "before the 48-hour checkout window closes"

    subject = f"DEAL-MATE Alert: Your deal for {product_name} ({deal_code}) expires soon"
    safe_prod = escape(product_name)
    safe_code = escape(deal_code)
    safe_exp = escape(expiry_label)

    html = f"""
    <div style="font-family:Inter,Segoe UI,Arial,sans-serif;max-width:580px;margin:0 auto;padding:24px;background:#f8fafc;color:#0f172a;">
      <div style="background:#ffffff;border:1px solid #dbeafe;border-radius:16px;padding:26px;">
        <div style="display:inline-block;padding:4px 10px;border-radius:999px;background:#fef3c7;color:#b45309;font-weight:700;font-size:12px;margin-bottom:12px;">
          Deal Expiring Soon
        </div>
        <h2 style="margin:0 0 8px;font-size:20px;color:#0f172a;">Complete Checkout Before Your Deal Expires</h2>
        <p style="margin:0 0 16px;color:#475569;font-size:14px;line-height:1.5;">
          Your Seller-approved deal on <strong>DEAL-MATE</strong> has <strong>{escape(rem_text)}</strong>. Every approved deal stays valid for 48 hours from Seller acceptance.
        </p>
        <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;padding:16px;margin-bottom:16px;">
          <div style="font-weight:700;font-size:16px;color:#1e3a8a;margin-bottom:6px;">{safe_prod}</div>
          <div style="font-size:14px;color:#0f172a;margin-bottom:4px;">
            Final Agreed Price: <strong style="color:#059669;">{price_str}</strong>
            <span style="color:#64748b;text-decoration:line-through;margin-left:6px;">{orig_str}</span>
            <span style="color:#059669;font-weight:700;margin-left:6px;">(You save {save_str})</span>
          </div>
          <div style="font-size:13px;color:#334155;margin-bottom:4px;">Deal Voucher: <strong>{safe_code}</strong></div>
          <div style="font-size:13px;color:#b45309;font-weight:700;">Exact Expiration Date &amp; Time: {safe_exp}</div>
        </div>
        <p style="margin:0;font-size:13px;color:#64748b;">
          Open your DEAL-MATE Cart or My Deals page to complete checkout before the expiration timestamp above.
        </p>
      </div>
    </div>
    """

    text = (
        f"DEAL-MATE Deal Expiration Reminder\n\n"
        f"Product: {product_name}\n"
        f"Agreed Price: {price_str} (Original: {orig_str}, Savings: {save_str})\n"
        f"Voucher Code: {deal_code}\n"
        f"Time Remaining: {rem_text}\n"
        f"Exact Expiration Date & Time: {expiry_label}\n\n"
        f"Please complete checkout in DEAL-MATE before the 48-hour deal window ends."
    )

    try:
        resp = httpx.post(
            RESEND_API_URL,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json={
                "from": settings.resend_from_email,
                "to": [clean_to],
                "subject": subject,
                "html": html,
                "text": text,
            },
            timeout=15.0,
        )
        data = resp.json() if resp.content else {}
        if 200 <= resp.status_code < 300:
            return {
                "sent": True,
                "id": data.get("id"),
                "to": clean_to,
                "error": None,
            }
        err_msg = data.get("message") or data.get("error") or f"Resend HTTP {resp.status_code}"
        return {
            "sent": False,
            "id": None,
            "to": clean_to,
            "status_code": resp.status_code,
            "error": str(err_msg),
        }
    except Exception as exc:
        return {
            "sent": False,
            "id": None,
            "to": clean_to,
            "error": f"Resend request failed: {exc}",
        }

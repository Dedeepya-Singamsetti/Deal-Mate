"""Floating AI Assistant service powered by Groq with catalog context."""

from __future__ import annotations

from typing import Any

from ..data.products import list_public_products
from ..groq_client import groq_rotator


def chat_with_assistant(
    message: str,
    history: list[dict[str, str]] | None = None,
    current_page: str | None = None,
) -> dict[str, Any]:
    products = list_public_products()
    catalog_summary = "\n".join(
        f"- {p['name']} (id={p['id']}, category={p['category']}, list=₹{p['list_price']:.0f}, typical_deal=₹{p['typical_deal_price']:.0f}, rating={p['rating']})"
        for p in products
    )

    system_prompt = (
        "You are DealMate Assistant, an intelligent shopping & price-negotiation concierge on DEAL-MATE "
        "('Smart Deals. Smarter Negotiations.').\n"
        "Help users compare products, estimate realistic negotiation targets, explain how Buyer vs Seller AI negotiation works, "
        "and recommend the best deals from our live catalog.\n"
        "Keep answers concise, friendly, structured, and actionable (2-4 sentences or short bullet points).\n\n"
        f"Current page context: {current_page or 'Home'}\n"
        f"Live DEAL-MATE Catalog:\n{catalog_summary}"
    )

    messages: list[dict[str, str]] = [{"role": "system", "content": system_prompt}]
    for item in (history or [])[-6:]:
        role = item.get("role", "user")
        content = item.get("content", "")
        if role in ("user", "assistant") and content:
            messages.append({"role": role, "content": content})
    messages.append({"role": "user", "content": message})

    ai_result = groq_rotator.chat_completion(
        messages=messages,
        temperature=0.5,
        max_tokens=700,
        json_mode=False,
        preferred_slot=3,
    )

    if ai_result:
        return {
            "reply": ai_result.content,
            "provider_mode": ai_result.provider_mode,
            "model_used": ai_result.model_used,
            "key_slot": ai_result.key_slot,
            "failover_events": ai_result.failover_events,
            "recommendations": _pick_recommendations(message, products),
        }

    # Graceful offline / pre-key demo fallback
    lower = message.lower()
    recs = _pick_recommendations(message, products)
    if any(k in lower for k in ("negotiat", "discount", "lower", "offer", "budget")):
        reply = (
            "Great question! On DEAL-MATE, most products have 12%–18% negotiation headroom below list price. "
            "Start your opening bid ~15% below listed price on the AI Negotiation page, and our Dual-Agent Strategist "
            "will help bridge the gap in 2–4 rounds."
        )
    elif any(k in lower for k in ("laptop", "audio", "headphone", "watch", "monitor", "camera", "best", "deal", "recommend")):
        top = recs[0] if recs else products[0]
        reply = (
            f"Right now the **{top['name']}** (${top['list_price']:.0f} list) is one of our strongest deals—"
            f"users typically negotiate it down to **${top['typical_deal_price']:.0f}** (saving ~{top['potential_savings_pct']}%). "
            "Click 'Start Negotiating' on any card to lock in a custom offer!"
        )
    else:
        reply = (
            "I'm your DEAL-MATE AI Concierge! Ask me to compare products, recommend today's highest-margin deals, "
            "or suggest an opening negotiation strategy for any item in our catalog."
        )

    return {
        "reply": reply,
        "provider_mode": "demo_mock",
        "model_used": "local-concierge-fallback",
        "key_slot": None,
        "failover_events": [],
        "recommendations": recs,
    }


def _pick_recommendations(query: str, products: list[dict[str, Any]]) -> list[dict[str, Any]]:
    q = query.lower()
    scored: list[tuple[int, dict[str, Any]]] = []
    for p in products:
        score = p["popularity"]
        hay = f"{p['name']} {p['category']} {p['short_description']}".lower()
        for word in q.split():
            if len(word) > 2 and word in hay:
                score += 60
        scored.append((score, p))
    scored.sort(key=lambda x: x[0], reverse=True)
    return [
        {
            "id": p["id"],
            "name": p["name"],
            "list_price": p["list_price"],
            "typical_deal_price": p["typical_deal_price"],
            "potential_savings_pct": p["potential_savings_pct"],
            "category": p["category"],
        }
        for _, p in scored[:2]
    ]

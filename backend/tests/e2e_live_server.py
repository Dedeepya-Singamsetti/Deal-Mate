"""Live HTTP end-to-end check against running DEAL-MATE server on 127.0.0.1:8000."""

import time
import httpx

BASE = "http://127.0.0.1:8000"

PAGES = [
    "/",
    "/index.html",
    "/buyer.html",
    "/explore.html",
    "/product.html",
    "/negotiate.html",
    "/cart.html",
    "/about.html",
    "/contact.html",
    "/auth.html",
    "/dashboard.html",
    "/role.html",
    "/seller.html",
    "/css/styles.css",
    "/js/config.js",
    "/js/store.js",
    "/js/api.js",
    "/js/ui.js",
    "/js/pages/home.js",
    "/js/pages/explore.js",
    "/js/pages/product.js",
    "/js/pages/negotiate.js",
    "/js/pages/cart.js",
    "/js/pages/contact.js",
    "/js/pages/auth.js",
    "/js/pages/dashboard.js",
    "/js/pages/seller.js",
]


def main() -> None:
    for path in PAGES:
        r = httpx.get(BASE + path, timeout=10)
        assert r.status_code == 200, f"{path} returned {r.status_code}"
    print(f"All {len(PAGES)} frontend pages & modules returned HTTP 200 OK.")

    health = httpx.get(BASE + "/api/health", timeout=10).json()
    roles = health["groq"]["role_assignments"]
    db_info = health["database"]
    print(
        f"Health: {health['status']} | DB: {db_info['engine']} ({db_info['counts']}) | Keys: {health['groq']['configured_key_count']} | "
        f"Buyer=Key#{roles['buyer_agent']} Seller=Key#{roles['seller_agent']} Assistant=Key#{roles['assistant']}"
    )
    assert health["status"] == "ok"
    assert health["resend_configured"] is True
    assert db_info["engine"] == "sqlite" and db_info["connected"] is True
    assert roles["buyer_agent"] == 1
    assert roles["seller_agent"] == 2
    assert roles["assistant"] == 3

    # Verify unique product names & images and zero removed buyer/negotiation sections
    buyer_html = httpx.get(BASE + "/buyer.html", timeout=10).text
    assert "Trending Deals Carousel" not in buyer_html
    assert "Live Negotiated Deals" not in buyer_html
    assert "48 hours" in buyer_html

    neg_html = httpx.get(BASE + "/negotiate.html", timeout=10).text
    assert "Want to ask for one more tweak?" not in neg_html
    assert "Negotiation Depth" not in neg_html
    assert "neg-rounds-slider" not in neg_html
    assert "Withdraw Offer" in neg_html
    assert "48 hours" in neg_html
    assert "Deal Expiration Email Alert" in neg_html

    neg_js = httpx.get(BASE + "/js/pages/negotiate.js", timeout=10).text
    assert "neg-rounds-slider" not in neg_js

    prods = httpx.get(BASE + "/api/products", timeout=10).json()["products"]
    assert len({p["name"] for p in prods}) == len(prods)
    assert len({p["image"] for p in prods}) == len(prods)
    print(f"Verified {len(prods)} products with unique names and unique images.")

    t0 = time.time()
    neg = httpx.post(
        BASE + "/api/negotiate/start",
        json={"product_id": "dm-anc-headphones", "target_budget": 24500, "max_budget": 27000},
        timeout=45,
    ).json()
    sid = neg["session_id"]
    print(
        f"Negotiate Start: max_rounds={neg['max_rounds']}, buyer_slot=#{neg['buyer_key_slot']}, seller_slot=#{neg['seller_key_slot']}"
    )
    assert neg["max_rounds"] == 10
    assert neg["buyer_key_slot"] == 1
    assert neg["seller_key_slot"] == 2
    assert neg["display_status"] == "Active"

    auto_res = httpx.post(BASE + f"/api/negotiate/{sid}/auto-run", timeout=120).json()
    elapsed = round(time.time() - t0, 2)
    print(
        f"Autonomous Run ({elapsed}s): finished at Round {auto_res['round']}/{auto_res['max_rounds']}, "
        f"status={auto_res['status']}, proposed=₹{auto_res['proposed_final_price']}"
    )
    for m in auto_res["messages"][-4:]:
        print(f"  [{m['sender_label']}]: {m['text']}")
    assert auto_res["status"] == "pending_approval"
    assert auto_res["buyer_approval"] == "pending"
    assert auto_res["seller_approval"] == "pending"

    b_app = httpx.post(
        BASE + f"/api/negotiate/{sid}/approve",
        json={"role": "buyer", "approved": True},
        timeout=15,
    ).json()
    assert b_app["status"] == "pending_approval"

    # Verify Seller Portal sees pending deal with private_floor
    seller_negs = httpx.get(BASE + "/api/seller/negotiations", timeout=15).json()
    assert any(x["session_id"] == sid and "private_floor" in x for x in seller_negs["pending_approval"])

    # Seller approves inside Seller Portal
    s_app = httpx.post(
        BASE + f"/api/negotiate/{sid}/approve",
        json={"role": "seller", "approved": True},
        timeout=15,
    ).json()
    print(
        f"Dual Approval Complete: status={s_app['status']}, display_status={s_app['display_status']}, "
        f"expires_at={s_app['expires_at']}, code={s_app['deal_code']}, final_price=₹{s_app['negotiated_price']}"
    )
    assert s_app["status"] == "accepted"
    assert s_app["display_status"] == "Accepted"
    assert s_app["seller_accepted_at"] is not None
    assert s_app["expires_at"] is not None

    # Verify Resend pre-expiry email endpoint on accepted deal (before expiry)
    email_res = httpx.post(
        BASE + f"/api/negotiate/{sid}/expiry-email",
        json={"buyer_email": "delivered@resend.dev", "send_now": True, "enable_auto": True},
        timeout=20,
    )
    assert email_res.status_code == 200
    email_payload = email_res.json()
    print(f"Resend Pre-Expiry Email Result: {email_payload['email_result']}")
    assert email_payload["email_result"]["sent"] is True
    assert email_payload["session"]["expiry_reminder_sent_at"] is not None

    # Verify Withdraw Offer flow
    w_start = httpx.post(
        BASE + "/api/negotiate/start",
        json={"product_id": "dm-anc-headphones", "target_budget": 24500},
        timeout=30,
    ).json()
    assert w_start["display_status"] == "Active"
    w_done = httpx.post(BASE + f"/api/negotiate/{w_start['session_id']}/withdraw", timeout=15).json()
    assert w_done["status"] == "withdrawn"
    assert w_done["display_status"] == "Withdrawn"
    print("Withdraw Offer flow verified (Active -> Withdrawn).")

    # Verify dual-approved deal is automatically in My Deals (/api/dashboard -> approved_deals)
    dash = httpx.get(BASE + "/api/dashboard", timeout=15).json()
    assert any(d["session_id"] == sid and d["deal_code"] == s_app["deal_code"] for d in dash["approved_deals"])
    print("Approved deal synced to My Deals (/api/dashboard -> approved_deals).")

    # Seller publishes a new product & verifies it syncs to Buyer catalog (without floor_price)
    pub = httpx.post(
        BASE + "/api/seller/products",
        json={
            "name": "Seller Test Studio Speaker",
            "list_price": 34990,
            "floor_price": 27990,
            "stock": 12,
            "category": "Audio",
            "max_discount_pct": 20,
            "alternative_benefit": "Free delivery",
            "short_description": "Hi-fi studio wireless speaker.",
        },
        timeout=15,
    ).json()
    assert pub["status"] == "published"
    buyer_catalog = httpx.get(BASE + "/api/products", timeout=15).json()["products"]
    synced = [p for p in buyer_catalog if p["id"] == pub["product"]["id"]]
    assert len(synced) == 1 and "floor_price" not in synced[0]
    print("Seller Publish -> Buyer Catalog Sync Verified.")

    # Seller removes the uploaded product -> verifies removal from Seller Inventory & Buyer Catalog
    del_res = httpx.delete(BASE + f"/api/seller/products/{pub['product']['id']}", timeout=15)
    assert del_res.status_code == 200 and del_res.json()["status"] == "deleted"
    after_catalog = httpx.get(BASE + "/api/products", timeout=15).json()["products"]
    assert not any(p["id"] == pub["product"]["id"] for p in after_catalog)
    print("Seller Remove Uploaded Product Verified.")

    chat = httpx.post(
        BASE + "/api/assistant/chat",
        json={"message": "Recommend a laptop deal", "history": []},
        timeout=30,
    ).json()
    print(f"Assistant Chat: mode={chat['provider_mode']}, slot=#{chat['key_slot']}, reply_len={len(chat['reply'])}")
    assert chat["provider_mode"] == "groq"
    assert chat["key_slot"] == 3

    print("LIVE E2E SERVER CHECK PASSED")


if __name__ == "__main__":
    main()

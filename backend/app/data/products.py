"""Centralized product catalog (INR) backed by SQLite for DEAL-MATE."""

from __future__ import annotations

import json
import uuid
from typing import Any

from ..db import db_session, init_db

PRODUCTS: list[dict[str, Any]] = [
    {
        "id": "dm-laptop-pro-15",
        "name": "AeroBook Pro 15 OLED",
        "category": "Laptops",
        "brand": "AeroTech",
        "list_price": 124990.00,
        "floor_price": 102000.00,
        "typical_deal_price": 109990.00,
        "rating": 4.9,
        "reviews_count": 342,
        "popularity": 98,
        "badge": "Hot Deal",
        "stock": 14,
        "seller_name": "AeroTech Official Store",
        "image": "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=900&q=80",
        "short_description": "15.6\" 3K OLED creator laptop with 32GB unified memory, 1TB NVMe SSD, and 18-hour battery.",
        "description": "Engineered for developers, designers, and AI workflows, the AeroBook Pro 15 OLED pairs a factory-calibrated 120Hz OLED display with whisper-quiet dual vapor cooling and ultra-fast PCIe 4.0 storage.",
        "specs": {
            "Processor": "12-Core Neural Ultra X3",
            "Memory": "32GB LPDDR5X",
            "Storage": "1TB PCIe 4.0 NVMe SSD",
            "Display": "15.6\" 3K 120Hz OLED",
            "Battery": "Up to 18 Hours",
            "Warranty": "2-Year Express Coverage"
        },
        "sample_negotiation": [
            {"sender": "buyer", "round": 1, "price": 101500, "message": "I'm ready to buy today, could you do ₹1,01,500?"},
            {"sender": "seller", "round": 1, "price": 117500, "message": "This is our current OLED flagship with 32GB RAM, so I can trim it to ₹1,17,500."},
            {"sender": "buyer", "round": 2, "price": 107500, "message": "I appreciate the drop! If we meet at ₹1,07,500 I'll check out right now."},
            {"sender": "seller", "round": 2, "price": 112000, "message": "Let's bridge the gap—I can lock ₹1,12,000 including free express delivery."},
            {"sender": "buyer", "round": 3, "price": 109990, "message": "Make it ₹1,09,990 and we have a deal right now."},
            {"sender": "seller", "round": 3, "price": 109990, "message": "Deal accepted at ₹1,09,990! Ready for Buyer & Seller approval."}
        ]
    },
    {
        "id": "dm-anc-headphones",
        "name": "SoundPulse Studio ANC Pro",
        "category": "Audio",
        "brand": "SoundPulse",
        "list_price": 29990.00,
        "floor_price": 22500.00,
        "typical_deal_price": 24990.00,
        "rating": 4.8,
        "reviews_count": 518,
        "popularity": 95,
        "badge": "Best Seller",
        "stock": 29,
        "seller_name": "SoundPulse Flagship",
        "image": "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=80",
        "short_description": "Adaptive 48dB hybrid noise-cancelling headphones with spatial audio and 45-hour battery.",
        "description": "Studio-grade 40mm beryllium drivers paired with 8-mic adaptive ANC that continuously tunes out cabin hum and office chatter while delivering lossless USB-C audio.",
        "specs": {
            "Drivers": "40mm Beryllium Dynamic",
            "ANC": "Adaptive Hybrid up to 48dB",
            "Battery": "45 Hours (ANC On)",
            "Connectivity": "Bluetooth 5.4 + USB-C Lossless",
            "Weight": "248g Memory Foam"
        },
        "sample_negotiation": [
            {"sender": "buyer", "round": 1, "price": 22000, "message": "Would you accept ₹22,000 for the SoundPulse Studio ANC Pro?"},
            {"sender": "seller", "round": 1, "price": 27500, "message": "That's a little low for our flagship drivers, but I can offer ₹27,500 today."},
            {"sender": "buyer", "round": 2, "price": 24990, "message": "I'm comparing two pairs right now—₹24,990 wins my order immediately."},
            {"sender": "seller", "round": 2, "price": 24990, "message": "Agreed at ₹24,990 with hard travel case included."}
        ]
    },
    {
        "id": "dm-watch-ultra",
        "name": "PulseSync Titanium Watch X",
        "category": "Wearables",
        "brand": "PulseSync",
        "list_price": 44990.00,
        "floor_price": 36000.00,
        "typical_deal_price": 38500.00,
        "rating": 4.7,
        "reviews_count": 214,
        "popularity": 89,
        "badge": "AI Pick",
        "stock": 18,
        "seller_name": "PulseSync Direct",
        "image": "https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=900&q=80",
        "short_description": "Grade-5 titanium smartwatch with dual-frequency GPS, sapphire glass, and 7-day endurance.",
        "description": "Built for endurance athletes and busy founders alike, featuring ECG & HRV telemetry, offline topo maps, and a 2,400-nit sapphire LTPO AMOLED display.",
        "specs": {
            "Case": "47mm Grade-5 Titanium",
            "Glass": "Sapphire Crystal",
            "Water Resistance": "100m / EN13319",
            "Battery": "Up to 7 Days",
            "Sensors": "ECG, SpO2, Dual-Band GPS"
        },
        "sample_negotiation": []
    },
    {
        "id": "dm-4k-monitor",
        "name": "VisionEdge 32\" 4K Mini-LED",
        "category": "Monitors",
        "brand": "VisionEdge",
        "list_price": 74990.00,
        "floor_price": 59900.00,
        "typical_deal_price": 63990.00,
        "rating": 4.9,
        "reviews_count": 186,
        "popularity": 92,
        "badge": "Top Rated",
        "stock": 9,
        "seller_name": "VisionEdge Pro Displays",
        "image": "https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?auto=format&fit=crop&w=900&q=80",
        "short_description": "32-inch 144Hz 4K Mini-LED studio display with 1152 dimming zones and 96W USB-C hub.",
        "description": "True HDR1000 peak luminance and 99% DCI-P3 coverage with single-cable 96W laptop charging and an integrated KVM switch.",
        "specs": {
            "Panel": "32\" 4K IPS Mini-LED (1152 Zones)",
            "Refresh Rate": "144Hz",
            "Color": "99% DCI-P3, Delta E < 1",
            "Power Delivery": "96W USB-C + KVM",
            "Stand": "Ergonomic Height/Pivot/Tilt"
        },
        "sample_negotiation": []
    },
    {
        "id": "dm-camera-mirrorless",
        "name": "Lumina Z7 Mirrorless Kit",
        "category": "Cameras",
        "brand": "Lumina",
        "list_price": 154990.00,
        "floor_price": 129000.00,
        "typical_deal_price": 136500.00,
        "rating": 4.9,
        "reviews_count": 143,
        "popularity": 91,
        "badge": "Save Up to ₹25k",
        "stock": 7,
        "seller_name": "Lumina Optics Authorized",
        "image": "https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=900&q=80",
        "short_description": "33MP full-frame mirrorless camera with 28-70mm f/2.8 lens and 4K60 10-bit recording.",
        "description": "Capture crisp low-light stills and cinematic 10-bit 4:2:2 video with AI subject-tracking autofocus and 5-axis in-body stabilization.",
        "specs": {
            "Sensor": "33MP Full-Frame BSI CMOS",
            "Lens Included": "28-70mm f/2.8 Standard Zoom",
            "Video": "4K 60fps 10-bit 4:2:2",
            "Stabilization": "5-Axis IBIS (7 Stops)",
            "Card Slots": "Dual CFexpress / UHS-II"
        },
        "sample_negotiation": []
    },
    {
        "id": "dm-mech-keyboard",
        "name": "KeyCraft Halo 75 Wireless",
        "category": "Accessories",
        "brand": "KeyCraft",
        "list_price": 16990.00,
        "floor_price": 12800.00,
        "typical_deal_price": 13990.00,
        "rating": 4.8,
        "reviews_count": 412,
        "popularity": 87,
        "badge": "Popular",
        "stock": 42,
        "seller_name": "KeyCraft Studio",
        "image": "https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=900&q=80",
        "short_description": "CNC aluminum gasket-mount 75% mechanical keyboard with hot-swap tactile switches.",
        "description": "Precision-milled 6063 aluminum chassis, triple-mode wireless (2.4GHz/BT/USB-C), PBT double-shot keycaps, and QMK/VIA programmability.",
        "specs": {
            "Layout": "75% Compact (84 Keys)",
            "Chassis": "CNC 6063 Anodized Aluminum",
            "Switches": "Pre-lubed Tactile Hot-Swap",
            "Battery": "4000mAh (Up to 200h)",
            "Firmware": "QMK / VIA Custom Keymaps"
        },
        "sample_negotiation": []
    },
    {
        "id": "dm-ergo-chair",
        "name": "PostureFlow Mesh Task Chair",
        "category": "Workspace",
        "brand": "PostureFlow",
        "list_price": 52990.00,
        "floor_price": 40500.00,
        "typical_deal_price": 43990.00,
        "rating": 4.7,
        "reviews_count": 267,
        "popularity": 85,
        "badge": "Negotiable",
        "stock": 16,
        "seller_name": "PostureFlow Ergonomics",
        "image": "https://images.unsplash.com/photo-1580480055273-228ff5388ef8?auto=format&fit=crop&w=900&q=80",
        "short_description": "Dynamic lumbar ergonomic chair with breathable Korean elastomer mesh and 4D armrests.",
        "description": "Designed for 10+ hour workdays with weight-activated synchro-tilt, adjustable seat depth, and a 12-year structural warranty.",
        "specs": {
            "Mesh": "High-Tension Elastomer Weave",
            "Lumbar": "Dynamic Dual-Zone Support",
            "Armrests": "4D Soft-Touch",
            "Recline": "135-Degree 4-Lock Tilt",
            "Warranty": "12-Year Frame & Cylinder"
        },
        "sample_negotiation": []
    },
    {
        "id": "dm-smart-espresso",
        "name": "BaristaIQ Dual-Boiler Espresso",
        "category": "Smart Home",
        "brand": "BaristaIQ",
        "list_price": 89990.00,
        "floor_price": 71500.00,
        "typical_deal_price": 75990.00,
        "rating": 4.8,
        "reviews_count": 195,
        "popularity": 88,
        "badge": "Free Delivery",
        "stock": 11,
        "seller_name": "BaristaIQ Home",
        "image": "https://images.unsplash.com/photo-1517668808822-9ebb02f2a0e6?auto=format&fit=crop&w=900&q=80",
        "short_description": "PID-regulated dual-boiler espresso machine with integrated conical burr grinder.",
        "description": "Pull cafe-grade shots in 90 seconds with pre-infusion pressure profiling, commercial 58mm portafilter, and app-controlled brew recipes.",
        "specs": {
            "Boilers": "Dual Stainless PID",
            "Grinder": "30-Step Conical Burr",
            "Portafilter": "58mm Commercial",
            "Pump": "15-Bar Italian Rotary",
            "Tank": "2.5L Filtered Reservoir"
        },
        "sample_negotiation": []
    },
    {
        "id": "dm-gaming-handheld",
        "name": "NovaPlay OLED Handheld 1TB",
        "category": "Gaming",
        "brand": "NovaPlay",
        "list_price": 62990.00,
        "floor_price": 51900.00,
        "typical_deal_price": 54990.00,
        "rating": 4.9,
        "reviews_count": 389,
        "popularity": 94,
        "badge": "Gamer Favorite",
        "stock": 21,
        "seller_name": "NovaPlay Direct",
        "image": "https://images.unsplash.com/photo-1612287230202-1ff1d85d1bdf?auto=format&fit=crop&w=900&q=80",
        "short_description": "7.4\" 90Hz HDR OLED portable PC gaming console with Hall-effect sticks and 1TB SSD.",
        "description": "Play AAA titles anywhere with custom RDNA graphics, whisper-quiet thermal envelope, Wi-Fi 6E, and 55Wh fast-charge battery.",
        "specs": {
            "Display": "7.4\" 90Hz HDR OLED",
            "Storage": "1TB M.2 NVMe SSD",
            "Memory": "24GB LPDDR5",
            "Controls": "Hall-Effect Sticks & Triggers",
            "Connectivity": "Wi-Fi 6E + Dual USB4"
        },
        "sample_negotiation": []
    },
    {
        "id": "dm-earbuds-pro",
        "name": "BeatSphere Pods Nano",
        "category": "Audio",
        "brand": "BeatSphere",
        "list_price": 18990.00,
        "floor_price": 14400.00,
        "typical_deal_price": 15490.00,
        "rating": 4.7,
        "reviews_count": 621,
        "popularity": 93,
        "badge": "Flash Deal",
        "stock": 54,
        "seller_name": "BeatSphere Acoustics",
        "image": "https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=900&q=80",
        "short_description": "Featherlight ANC wireless earbuds with multipoint pairing and wireless charging case.",
        "description": "Zero-pressure acoustic vents, custom EQ profiles, IP55 sweat resistance, and 36 hours total playback.",
        "specs": {
            "ANC": "42dB Real-Time Adaptive",
            "Playback": "8h Buds + 28h Case",
            "Waterproof": "IP55 Dust & Sweat",
            "Charging": "USB-C + Qi Wireless"
        },
        "sample_negotiation": []
    },
    {
        "id": "dm-standing-desk",
        "name": "ElevaDesk Walnut Standing Desk",
        "category": "Workspace",
        "brand": "ElevaDesk",
        "list_price": 64990.00,
        "floor_price": 51500.00,
        "typical_deal_price": 55490.00,
        "rating": 4.8,
        "reviews_count": 152,
        "popularity": 83,
        "badge": "Free Freight",
        "stock": 12,
        "seller_name": "ElevaDesk Studio",
        "image": "https://images.unsplash.com/photo-1593642632559-0c6d3fc62b89?auto=format&fit=crop&w=900&q=80",
        "short_description": "60x30\" solid walnut standing desk with dual whisper motors and hidden cable tray.",
        "description": "Anti-collision dual-motor frame lifts up to 160 kg smoothly from 24\" to 50\" with 4 programmable height presets.",
        "specs": {
            "Desktop": "60\" x 30\" Solid American Walnut",
            "Motors": "Dual Whisper-Quiet (<42dB)",
            "Load Capacity": "160 kg",
            "Height Range": "24\" – 50\" Memory Presets"
        },
        "sample_negotiation": []
    },
    {
        "id": "dm-smart-projector",
        "name": "CineBeam 4K Laser Projector",
        "category": "Smart Home",
        "brand": "CineBeam",
        "list_price": 114990.00,
        "floor_price": 92000.00,
        "typical_deal_price": 97990.00,
        "rating": 4.8,
        "reviews_count": 118,
        "popularity": 86,
        "badge": "Save 15%+",
        "stock": 8,
        "seller_name": "CineBeam Home Theater",
        "image": "https://images.unsplash.com/photo-1478720568477-152d9b164e26?auto=format&fit=crop&w=900&q=80",
        "short_description": "Compact RGB triple-laser 4K smart projector casting up to 150 inches with auto-keystone.",
        "description": "2,600 ANSI lumens, built-in Dolby Atmos speakers, Google TV OS, and instant ToF laser autofocus for effortless movie nights.",
        "specs": {
            "Resolution": "True 4K UHD (3840x2160)",
            "Brightness": "2,600 ANSI Lumens Triple-Laser",
            "Screen Size": "60\" to 150\"",
            "Audio": "2x15W Dolby Atmos"
        },
        "sample_negotiation": []
    }
]


def _row_to_product(row: Any) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "category": row["category"],
        "brand": row["brand"],
        "list_price": float(row["list_price"]),
        "floor_price": float(row["floor_price"]),
        "typical_deal_price": float(row["typical_deal_price"]),
        "rating": float(row["rating"]),
        "reviews_count": int(row["reviews_count"]),
        "popularity": int(row["popularity"]),
        "badge": row["badge"],
        "stock": int(row["stock"]),
        "seller_name": row["seller_name"],
        "max_discount_pct": int(row["max_discount_pct"]),
        "alternative_benefit": row["alternative_benefit"],
        "image": row["image"],
        "short_description": row["short_description"],
        "description": row["description"],
        "specs": json.loads(row["specs_json"] or "{}"),
        "sample_negotiation": json.loads(row["sample_negotiation_json"] or "[]"),
    }


def _ensure_seeded() -> None:
    init_db(PRODUCTS)


_ensure_seeded()


def list_public_products() -> list[dict[str, Any]]:
    """Return products safe for public catalog views (omits internal seller floor_price)."""
    _ensure_seeded()
    with db_session() as conn:
        rows = conn.execute(
            "SELECT * FROM products ORDER BY created_at DESC, popularity DESC"
        ).fetchall()
    result = []
    for row in rows:
        p = _row_to_product(row)
        copy = {k: v for k, v in p.items() if k != "floor_price"}
        copy["potential_savings"] = round(p["list_price"] - p["typical_deal_price"], 2)
        copy["potential_savings_pct"] = round(
            ((p["list_price"] - p["typical_deal_price"]) / p["list_price"]) * 100
        )
        result.append(copy)
    return result


def list_seller_inventory() -> list[dict[str, Any]]:
    """Return full inventory including private floor_price for the Seller Portal only."""
    _ensure_seeded()
    with db_session() as conn:
        rows = conn.execute(
            "SELECT * FROM products ORDER BY created_at DESC, popularity DESC"
        ).fetchall()
    items = []
    for r in rows:
        item = _row_to_product(r)
        item["is_uploaded"] = item["id"].startswith("dm-seller-")
        items.append(item)
    return items


def add_seller_product(
    name: str,
    list_price: float,
    floor_price: float,
    stock: int,
    category: str,
    image: str,
    max_discount_pct: int,
    alternative_benefit: str,
    short_description: str,
    seller_name: str = "Seller Studio",
) -> dict[str, Any]:
    """Publish a new product from the Seller Portal straight into the SQLite catalog."""
    _ensure_seeded()
    clean_list = round(float(list_price), 2)
    clean_floor = round(min(clean_list, max(1.0, float(floor_price))), 2)
    typical = round(clean_floor + (clean_list - clean_floor) * 0.35, 2)

    with db_session() as conn:
        existing_imgs = {
            r["image"] for r in conn.execute("SELECT image FROM products").fetchall()
        }

    chosen_img = (
        image.strip()
        or "https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?auto=format&fit=crop&w=900&q=80"
    )
    if chosen_img in existing_imgs and not image.strip():
        chosen_img = f"https://images.unsplash.com/photo-1546435770-a3e426bf472b?auto=format&fit=crop&w=900&q=80&v={uuid.uuid4().hex[:4]}"

    new_id = f"dm-seller-{uuid.uuid4().hex[:6]}"
    clean_cat = category.strip() or "Electronics"
    clean_name = name.strip()
    clean_desc = short_description.strip() or f"{clean_name} with {alternative_benefit.lower()}."
    badge = alternative_benefit if alternative_benefit != "No additional benefit" else "New Seller Deal"
    specs = {
        "Category": clean_cat,
        "Seller Benefit": alternative_benefit,
        "Stock Available": str(max(1, int(stock))),
    }

    with db_session() as conn:
        conn.execute(
            """
            INSERT INTO products (
                id, name, category, brand, list_price, floor_price, typical_deal_price,
                rating, reviews_count, popularity, badge, stock, seller_name,
                max_discount_pct, alternative_benefit, image, short_description,
                description, specs_json, sample_negotiation_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                new_id,
                clean_name,
                clean_cat,
                seller_name.split()[0],
                clean_list,
                clean_floor,
                typical,
                4.9,
                1,
                99,
                badge,
                max(1, int(stock)),
                seller_name,
                max(1, min(60, int(max_discount_pct))),
                alternative_benefit,
                chosen_img,
                clean_desc,
                f"{clean_name} listed directly by {seller_name}.",
                json.dumps(specs),
                "[]",
            ),
        )
        row = conn.execute("SELECT * FROM products WHERE id = ?", (new_id,)).fetchone()
    return _row_to_product(row)


def get_product_by_id(product_id: str) -> dict[str, Any] | None:
    _ensure_seeded()
    with db_session() as conn:
        row = conn.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()
    return _row_to_product(row) if row else None


def delete_seller_product(product_id: str) -> bool:
    """Remove a product from the SQLite catalog."""
    _ensure_seeded()
    with db_session() as conn:
        cur = conn.execute("DELETE FROM products WHERE id = ?", (product_id,))
        return cur.rowcount > 0

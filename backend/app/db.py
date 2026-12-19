"""SQLite database initialization and connection helpers for DEAL-MATE."""

from __future__ import annotations

import hashlib
import json
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

BACKEND_DIR = Path(__file__).resolve().parent.parent
DB_PATH = BACKEND_DIR / "dealmate.db"


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


@contextmanager
def db_session() -> Iterator[sqlite3.Connection]:
    conn = get_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db(seed_products: list[dict[str, Any]] | None = None) -> None:
    """Create database tables if missing and seed initial catalog/user/order rows once."""
    with db_session() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS products (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                category TEXT NOT NULL,
                brand TEXT NOT NULL,
                list_price REAL NOT NULL,
                floor_price REAL NOT NULL,
                typical_deal_price REAL NOT NULL,
                rating REAL NOT NULL DEFAULT 4.8,
                reviews_count INTEGER NOT NULL DEFAULT 0,
                popularity INTEGER NOT NULL DEFAULT 80,
                badge TEXT NOT NULL DEFAULT 'Negotiable',
                stock INTEGER NOT NULL DEFAULT 10,
                seller_name TEXT NOT NULL,
                max_discount_pct INTEGER NOT NULL DEFAULT 15,
                alternative_benefit TEXT NOT NULL DEFAULT 'Free delivery',
                image TEXT NOT NULL,
                short_description TEXT NOT NULL,
                description TEXT NOT NULL,
                specs_json TEXT NOT NULL DEFAULT '{}',
                sample_negotiation_json TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                full_name TEXT NOT NULL,
                username TEXT NOT NULL UNIQUE,
                email TEXT NOT NULL UNIQUE,
                role TEXT NOT NULL DEFAULT 'buyer',
                password_hash TEXT NOT NULL,
                joined_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS negotiation_sessions (
                session_id TEXT PRIMARY KEY,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                mode TEXT NOT NULL,
                strategy TEXT NOT NULL DEFAULT 'balanced',
                buyer_note TEXT NOT NULL DEFAULT '',
                product_json TEXT NOT NULL,
                floor_price REAL NOT NULL,
                buyer_max_budget REAL NOT NULL,
                original_price REAL NOT NULL,
                target_budget REAL NOT NULL,
                max_budget REAL NOT NULL,
                current_buyer_offer REAL,
                current_seller_ask REAL NOT NULL,
                proposed_final_price REAL,
                negotiated_price REAL,
                round INTEGER NOT NULL,
                max_rounds INTEGER NOT NULL,
                round_history_json TEXT NOT NULL DEFAULT '[]',
                fairness_score INTEGER NOT NULL DEFAULT 92,
                alternative_benefit TEXT NOT NULL DEFAULT 'Free delivery',
                status TEXT NOT NULL,
                buyer_approval TEXT NOT NULL DEFAULT 'pending',
                seller_approval TEXT NOT NULL DEFAULT 'pending',
                deal_code TEXT,
                seller_accepted_at TEXT,
                expires_at TEXT,
                buyer_email TEXT,
                expiry_reminder_enabled INTEGER NOT NULL DEFAULT 1,
                expiry_reminder_sent_at TEXT,
                expiry_reminder_error TEXT,
                coach_note TEXT NOT NULL DEFAULT '',
                suggested_bid REAL NOT NULL DEFAULT 0,
                buyer_key_slot INTEGER,
                seller_key_slot INTEGER,
                buyer_model TEXT,
                seller_model TEXT,
                provider_mode TEXT,
                model_used TEXT,
                key_slot INTEGER,
                failover_events_json TEXT NOT NULL DEFAULT '[]',
                messages_json TEXT NOT NULL DEFAULT '[]'
            );

            CREATE TABLE IF NOT EXISTS orders (
                order_id TEXT PRIMARY KEY,
                date TEXT NOT NULL,
                product_name TEXT NOT NULL,
                original_price REAL NOT NULL,
                paid_price REAL NOT NULL,
                saved REAL NOT NULL,
                status TEXT NOT NULL,
                deal_code TEXT NOT NULL,
                customer_name TEXT NOT NULL DEFAULT 'Alex Chen',
                customer_email TEXT NOT NULL DEFAULT 'alex@example.com',
                shipping_address TEXT NOT NULL DEFAULT '',
                items_json TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS contact_messages (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                email TEXT NOT NULL,
                topic TEXT NOT NULL,
                message TEXT NOT NULL,
                received_at TEXT NOT NULL
            );
            """
        )

        # Safe schema migration for existing dealmate.db files
        existing_cols = {
            r[1] for r in conn.execute("PRAGMA table_info(negotiation_sessions)").fetchall()
        }
        if "seller_accepted_at" not in existing_cols:
            conn.execute("ALTER TABLE negotiation_sessions ADD COLUMN seller_accepted_at TEXT")
        if "expires_at" not in existing_cols:
            conn.execute("ALTER TABLE negotiation_sessions ADD COLUMN expires_at TEXT")
        if "buyer_email" not in existing_cols:
            conn.execute("ALTER TABLE negotiation_sessions ADD COLUMN buyer_email TEXT")
        if "expiry_reminder_enabled" not in existing_cols:
            conn.execute(
                "ALTER TABLE negotiation_sessions ADD COLUMN expiry_reminder_enabled INTEGER NOT NULL DEFAULT 1"
            )
        if "expiry_reminder_sent_at" not in existing_cols:
            conn.execute("ALTER TABLE negotiation_sessions ADD COLUMN expiry_reminder_sent_at TEXT")
        if "expiry_reminder_error" not in existing_cols:
            conn.execute("ALTER TABLE negotiation_sessions ADD COLUMN expiry_reminder_error TEXT")

        # Seed demo user if empty
        user_count = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        if user_count == 0:
            conn.execute(
                """
                INSERT INTO users (id, full_name, username, email, role, password_hash, joined_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    "usr-demo-1",
                    "Alex Chen",
                    "alex.chen",
                    "alex@example.com",
                    "buyer",
                    hashlib.sha256("demo1234".encode()).hexdigest(),
                    "2026-01-15T10:00:00Z",
                ),
            )

        # Seed sample orders if empty
        order_count = conn.execute("SELECT COUNT(*) FROM orders").fetchone()[0]
        if order_count == 0:
            sample_orders = [
                (
                    "ORD-88412",
                    "2026-11-28",
                    "SoundPulse Studio ANC Pro",
                    29990.00,
                    24990.00,
                    5000.00,
                    "Delivered",
                    "DEAL-SP48X2",
                    "Alex Chen",
                    "alex@example.com",
                ),
                (
                    "ORD-89105",
                    "2026-12-10",
                    "KeyCraft Halo 75 Wireless",
                    16990.00,
                    13990.00,
                    3000.00,
                    "Shipped",
                    "DEAL-KC75M9",
                    "Alex Chen",
                    "alex@example.com",
                ),
            ]
            conn.executemany(
                """
                INSERT INTO orders (
                    order_id, date, product_name, original_price, paid_price,
                    saved, status, deal_code, customer_name, customer_email
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                sample_orders,
            )

        # Seed catalog products if empty
        if seed_products:
            prod_count = conn.execute("SELECT COUNT(*) FROM products").fetchone()[0]
            if prod_count == 0:
                for p in seed_products:
                    max_disc = p.get(
                        "max_discount_pct",
                        max(5, round(((p["list_price"] - p["floor_price"]) / p["list_price"]) * 100)),
                    )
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
                            p["id"],
                            p["name"],
                            p["category"],
                            p["brand"],
                            float(p["list_price"]),
                            float(p["floor_price"]),
                            float(p["typical_deal_price"]),
                            float(p.get("rating", 4.8)),
                            int(p.get("reviews_count", 0)),
                            int(p.get("popularity", 85)),
                            p.get("badge", "Negotiable"),
                            int(p.get("stock", 10)),
                            p["seller_name"],
                            int(max_disc),
                            p.get("alternative_benefit", "Free delivery"),
                            p["image"],
                            p["short_description"],
                            p.get("description", p["short_description"]),
                            json.dumps(p.get("specs", {})),
                            json.dumps(p.get("sample_negotiation", [])),
                        ),
                    )


def get_db_counts() -> dict[str, int]:
    with db_session() as conn:
        return {
            "products": conn.execute("SELECT COUNT(*) FROM products").fetchone()[0],
            "users": conn.execute("SELECT COUNT(*) FROM users").fetchone()[0],
            "negotiation_sessions": conn.execute("SELECT COUNT(*) FROM negotiation_sessions").fetchone()[0],
            "orders": conn.execute("SELECT COUNT(*) FROM orders").fetchone()[0],
            "contact_messages": conn.execute("SELECT COUNT(*) FROM contact_messages").fetchone()[0],
        }

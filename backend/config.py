"""Application configuration for the clustering dashboard API."""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent

# Load backend/.env without overriding variables already exported by the
# shell or container runtime.
load_dotenv(BASE_DIR / ".env", override=False)

ARTIFACT_DIR = BASE_DIR / "artifacts"

MODEL_PATH = ARTIFACT_DIR / "clustering_model.pkl"
SUMMARY_PATH = ARTIFACT_DIR / "cluster_summary.json"
CLUSTERED_DATA_PATH = ARTIFACT_DIR / "ecommerce_logistics_clustered.csv"

# Mirrors FEATURE_SPEC_15 in export_manual_artifacts.py.  The artifact itself
# stores this schema, but keeping a local copy makes the API contract explicit.
FEATURES: dict[str, dict[str, list[str]]] = {
    "15": {
        "num": [
            "item_price_usd",
            "quantity",
            "total_order_value_usd",
            "return_rate",
            "fraud_rate",
            "customer_review_score",
            "actual_delivery_days",
            "delivery_delay_days",
            "shipping_distance_km",
            "package_weight_kg",
            "account_age_months",
        ],
        "cat": [
            "payment_status",
            "carrier_type",
            "location_type",
            "product_category",
        ],
        "log": [
            "item_price_usd",
            "total_order_value_usd",
            "shipping_distance_km",
            "package_weight_kg",
        ],
    }
}

FEATURE_SET = os.getenv("FEATURE_SET", "15")
if FEATURE_SET not in FEATURES:
    raise RuntimeError(
        f"Unknown FEATURE_SET={FEATURE_SET!r}. Available: {sorted(FEATURES)}"
    )

DEFAULT_PAGE_SIZE = 100
MAX_PAGE_SIZE = 500

# Explicit origins are required because allow_credentials=True cannot be
# combined with allow_origins=["*"].
FRONTEND_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "FRONTEND_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000,http://localhost:3001",
    ).split(",")
    if origin.strip()
]

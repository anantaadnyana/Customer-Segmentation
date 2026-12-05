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

PREDICTION_HISTORY_DEFAULT_LIMIT = 20
PREDICTION_HISTORY_MAX_LIMIT = 100

# Optional Supabase/PostgreSQL connection.  An empty value keeps the API fully
# functional using the local clustered CSV artifacts.
DATABASE_URL = os.getenv("DATABASE_URL", "").strip()
DATABASE_POOL_MIN = int(os.getenv("DATABASE_POOL_MIN", "1"))
DATABASE_POOL_MAX = int(os.getenv("DATABASE_POOL_MAX", "5"))
DATABASE_CONNECT_TIMEOUT = int(os.getenv("DATABASE_CONNECT_TIMEOUT", "10"))

if DATABASE_POOL_MIN < 0:
    raise RuntimeError("DATABASE_POOL_MIN must be >= 0")
if DATABASE_POOL_MAX < 1:
    raise RuntimeError("DATABASE_POOL_MAX must be >= 1")
if DATABASE_POOL_MIN > DATABASE_POOL_MAX:
    raise RuntimeError("DATABASE_POOL_MIN cannot exceed DATABASE_POOL_MAX")
if DATABASE_CONNECT_TIMEOUT < 1:
    raise RuntimeError("DATABASE_CONNECT_TIMEOUT must be >= 1")

# Supabase Auth is optional locally, but predict/history endpoints return 503
# until either SUPABASE_URL (JWKS) or SUPABASE_JWT_SECRET (legacy HS256) is set.
SUPABASE_URL = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
SUPABASE_JWT_SECRET = os.getenv("SUPABASE_JWT_SECRET", "").strip()
SUPABASE_JWT_AUDIENCE = os.getenv(
    "SUPABASE_JWT_AUDIENCE", "authenticated"
).strip()
SUPABASE_JWT_ISSUER = os.getenv(
    "SUPABASE_JWT_ISSUER",
    f"{SUPABASE_URL}/auth/v1" if SUPABASE_URL else "",
).strip()

# Explicit origins are required because allow_credentials=True cannot be
# combined with allow_origins=["*"].
#
# Local origins are always kept so `next dev` keeps working even when
# FRONTEND_ORIGINS is configured only with deployed domains.  The regex below
# covers Vercel preview and production deployments, which use generated
# `*.vercel.app` hostnames.  CORSMiddleware applies `allow_origin_regex`
# in addition to `allow_origins`.
_DEFAULT_FRONTEND_ORIGINS = (
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:3001",
)
_CONFIGURED_FRONTEND_ORIGINS = [
    origin.strip()
    for origin in os.getenv("FRONTEND_ORIGINS", "").split(",")
    if origin.strip()
]
FRONTEND_ORIGINS = list(
    dict.fromkeys(
        [*_DEFAULT_FRONTEND_ORIGINS, *_CONFIGURED_FRONTEND_ORIGINS]
    )
)

FRONTEND_ORIGIN_REGEX = (
    os.getenv(
        "FRONTEND_ORIGIN_REGEX",
        r"https://.*\.vercel\.app",
    ).strip()
    or None
)

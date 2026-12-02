from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Dict, Optional

import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware

try:
    from .schemas import (
        BatchPredictResponse,
        BatchPrediction,
        CustomerOrderInput,
        PredictResponse,
    )
except ImportError:
    from schemas import (
        BatchPredictResponse,
        BatchPrediction,
        CustomerOrderInput,
        PredictResponse,
    )


ARTIFACT_DIR = Path(__file__).resolve().parent / "artifacts"
NUMERIC_FEATURES = [
    "item_price_usd", "quantity", "total_order_value_usd", "return_rate",
    "fraud_rate", "customer_review_score", "actual_delivery_days",
    "delivery_delay_days", "shipping_distance_km", "package_weight_kg",
    "account_age_months",
]
CATEGORICAL_FEATURES = [
    "payment_status", "carrier_type", "location_type", "product_category",
]
LOG_FEATURES = [
    "item_price_usd", "total_order_value_usd", "shipping_distance_km",
    "package_weight_kg",
]


RECOMMENDATIONS = {
    "Budget & Smooth Everyday Shoppers": (
        "Teruskan promosi bernilai tinggi dan pengiriman cepat; tawarkan paket hemat "
        "serta upsell kategori Clothing/Toys untuk meningkatkan keranjang."
    ),
    "Bulk Grocery Buyers": (
        "Prioritaskan promo bundling Groceries, volume discount, dan pengiriman efisien "
        "karena pelanggan pada klaster ini membeli dalam jumlah besar."
    ),
    "High-Value Electronics & Home Buyers": (
        "Berikan perlindungan transaksi, proteksi garansi, pengiriman terpantau, dan "
        "penawaran premium untuk Electronics/Home tanpa mengabaikan risiko fraud."
    ),
    "At-Risk Rural & Delayed Orders": (
        "Aktifkan peringatan logistik, estimasi pengiriman realistis, retensi proaktif, "
        "dan layanan compensatory untuk menurunkan keterlambatan dan tingkat return."
    ),
}


class AppState:
    kmeans: Any = None
    surrogate: Any = None
    scaler: Any = None
    encoder: Any = None
    preprocessing: Dict[str, Any] = {}
    summary: Dict[str, Any] = {}
    startup_error: Optional[str] = None


state = AppState()


@asynccontextmanager
async def lifespan(app: FastAPI):
    required = [
        "kmeans_model.joblib", "surrogate_tree.joblib", "scaler.joblib",
        "encoder.joblib", "dashboard_summary.json",
    ]
    missing = [name for name in required if not (ARTIFACT_DIR / name).exists()]
    if missing:
        state.startup_error = (
            "Artifacts not found: " + ", ".join(missing)
            + ". Run: python backend/train_export.py --data <path-to-ecommerce-logistics.csv>"
        )
    else:
        try:
            state.kmeans = joblib.load(ARTIFACT_DIR / "kmeans_model.joblib")
            state.surrogate = joblib.load(ARTIFACT_DIR / "surrogate_tree.joblib")
            state.scaler = joblib.load(ARTIFACT_DIR / "scaler.joblib")
            state.encoder = joblib.load(ARTIFACT_DIR / "encoder.joblib")
            if (ARTIFACT_DIR / "preprocessing.joblib").exists():
                state.preprocessing = joblib.load(ARTIFACT_DIR / "preprocessing.joblib")
            import json
            with (ARTIFACT_DIR / "dashboard_summary.json").open("r", encoding="utf-8") as f:
                state.summary = json.load(f)
            state.startup_error = None
        except Exception as exc:
            state.startup_error = f"Failed to load artifacts: {exc}"
    yield


app = FastAPI(title="E-Commerce Customer & Logistics Intelligence API", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def ensure_artifacts():
    if state.startup_error:
        raise HTTPException(status_code=503, detail=state.startup_error)


def transform_frame(frame: pd.DataFrame):
    frame = frame.copy()
    for col in LOG_FEATURES:
        frame[col] = np.log1p(np.maximum(frame[col].astype(float), 0))
    numeric = state.scaler.transform(frame[NUMERIC_FEATURES])
    categorical = state.encoder.transform(frame[CATEGORICAL_FEATURES].astype(str))
    return np.hstack([numeric, categorical])


def persona_for_cluster(cluster_id: int) -> str:
    profiles = state.summary.get("cluster_profiles", {})
    profile = profiles.get(str(cluster_id))
    if profile and profile.get("persona"):
        return str(profile["persona"])
    return {
        0: "Budget & Smooth Everyday Shoppers",
        1: "Bulk Grocery Buyers",
        2: "High-Value Electronics & Home Buyers",
        3: "At-Risk Rural & Delayed Orders",
    }.get(cluster_id, f"Cluster {cluster_id}")


def decision_rule_path(frame: pd.DataFrame) -> str:
    if state.surrogate is None:
        return "Model artifact unavailable"

    surrogate_frame = pd.get_dummies(frame[NUMERIC_FEATURES + CATEGORICAL_FEATURES], columns=CATEGORICAL_FEATURES, dtype=int)
    feature_names = getattr(state.surrogate, "feature_names_in_", None)
    if feature_names is None:
        feature_names = state.preprocessing.get("surrogate_feature_names", list(surrogate_frame.columns))
    surrogate_frame = surrogate_frame.reindex(columns=list(feature_names), fill_value=0)

    node_indicator = state.surrogate.decision_path(surrogate_frame)
    node_ids = node_indicator.indices[node_indicator.indptr[0]:node_indicator.indptr[1]]
    tree = state.surrogate.tree_
    steps = []
    names = list(feature_names)

    for node_id in node_ids:
        if tree.children_left[node_id] == tree.children_right[node_id]:
            continue
        name = names[tree.feature[node_id]]
        threshold = float(tree.threshold[node_id])
        value = float(surrogate_frame.iloc[0][name])
        operator = "<= " if value <= threshold else "> "
        steps.append(f"{name} {operator}{threshold:.4f}")

    return " -> ".join(steps) if steps else "Root -> leaf"


def profile_for_cluster(cluster_id: int) -> Optional[Dict[str, Any]]:
    return state.summary.get("cluster_profiles", {}).get(str(cluster_id))


@app.get("/api/summary")
def get_summary():
    ensure_artifacts()
    return state.summary


@app.post("/api/predict", response_model=PredictResponse)
def predict(payload: CustomerOrderInput):
    ensure_artifacts()
    frame = pd.DataFrame([payload.model_dump()])
    encoded = transform_frame(frame)
    cluster_id = int(state.kmeans.predict(encoded)[0])
    persona = persona_for_cluster(cluster_id)

    return PredictResponse(
        cluster_id=cluster_id,
        persona_name=persona,
        decision_rule_path=decision_rule_path(frame),
        recommendation=RECOMMENDATIONS.get(persona, "Tinjau profil klaster secara berkala dan sesuaikan strategi CRM/logistik."),
        profile=profile_for_cluster(cluster_id),
    )


def bool_from_value(value: Any) -> bool:
    text = str(value).strip().lower()
    return text in {"yes", "1", "true", "y"}


def clean_and_prepare_batch(df: pd.DataFrame):
    raw_rows = len(df)
    work = df.copy()

    derived_status = [col for col in ["return_rate", "fraud_rate"] if col in work]
    if "return_rate" not in work and "product_returned" in work:
        work["return_rate"] = work["product_returned"].apply(bool_from_value)
    if "fraud_rate" not in work and "fraud_flag" in work:
        work["fraud_rate"] = work["fraud_flag"].apply(bool_from_value)

    required = set(NUMERIC_FEATURES + CATEGORICAL_FEATURES)
    missing_columns = sorted(required.difference(work.columns))
    if missing_columns:
        raise HTTPException(
            status_code=400,
            detail=f"CSV missing required columns: {missing_columns}",
        )

    for col in NUMERIC_FEATURES:
        work[col] = pd.to_numeric(work[col], errors="coerce")

    reasons = {
        "missing_or_invalid_values": int(work[list(required)].isna().any(axis=1).sum()),
        "customer_age_gt_100": int((work["customer_age"] > 100).sum()) if "customer_age" in work else 0,
        "package_weight_lt_0": int((work["package_weight_kg"] < 0).sum()),
        "actual_delivery_days_lt_0": int((work["actual_delivery_days"] < 0).sum()),
        "shipping_distance_gt_100000": int((work["shipping_distance_km"] > 100000).sum()),
        "item_price_gt_10000": int((work["item_price_usd"] > 10000).sum()),
    }

    invalid_mask = work[list(required)].isna().any(axis=1)
    invalid_mask |= work["package_weight_kg"] < 0
    invalid_mask |= work["actual_delivery_days"] < 0
    invalid_mask |= work["shipping_distance_km"] > 100000
    invalid_mask |= work["item_price_usd"] > 10000
    if "customer_age" in work:
        invalid_mask |= work["customer_age"] > 100
    if "total_order_value_usd" in work:
        mismatch = (work["total_order_value_usd"] - work["item_price_usd"] * work["quantity"]).abs() > 1
        reasons["order_total_mismatch_gt_1"] = int(mismatch.sum())
        invalid_mask |= mismatch

    invalid_reasons = {key: value for key, value in reasons.items() if value > 0}
    valid_raw_count = int((~invalid_mask).sum())
    valid = work.loc[~invalid_mask].copy()

    if "customer_id" in valid:
        valid = valid.groupby("customer_id", sort=False).agg(
            item_price_usd=("item_price_usd", "mean"),
            quantity=("quantity", "sum"),
            total_order_value_usd=("total_order_value_usd", "sum"),
            return_rate=("return_rate", "mean"),
            fraud_rate=("fraud_rate", "mean"),
            customer_review_score=("customer_review_score", "mean"),
            actual_delivery_days=("actual_delivery_days", "mean"),
            delivery_delay_days=("delivery_delay_days", "mean"),
            shipping_distance_km=("shipping_distance_km", "mean"),
            package_weight_kg=("package_weight_kg", "mean"),
            account_age_months=("account_age_months", "first"),
            payment_status=("payment_status", lambda s: s.mode().iloc[0] if not s.mode().empty else "Unknown"),
            carrier_type=("carrier_type", lambda s: s.mode().iloc[0] if not s.mode().empty else "Unknown"),
            location_type=("location_type", lambda s: s.mode().iloc[0] if not s.mode().empty else "Unknown"),
            product_category=("product_category", lambda s: s.mode().iloc[0] if not s.mode().empty else "Unknown"),
        ).reset_index()

    return raw_rows, valid_raw_count, valid, invalid_reasons


@app.post("/api/predict-batch", response_model=BatchPredictResponse)
async def predict_batch(file: UploadFile = File(...)):
    ensure_artifacts()
    if not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only .csv files are supported")

    try:
        df = pd.read_csv(file.file)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Unable to read CSV: {exc}")

    raw_rows, valid_raw_count, valid, invalid_reasons = clean_and_prepare_batch(df)
    if valid.empty:
        return BatchPredictResponse(
            raw_rows=raw_rows,
            valid_rows=0,
            invalid_rows=raw_rows,
            invalid_reasons=invalid_reasons,
            cluster_distribution={},
            results=[],
        )

    encoded = transform_frame(valid)
    cluster_ids = state.kmeans.predict(encoded).astype(int)
    distribution: Dict[str, int] = {}
    results = []

    for row_number, cluster_id in enumerate(cluster_ids, start=1):
        persona = persona_for_cluster(int(cluster_id))
        distribution[str(int(cluster_id))] = distribution.get(str(int(cluster_id)), 0) + 1
        results.append(BatchPrediction(
            row=row_number,
            cluster_id=int(cluster_id),
            persona_name=persona,
            recommendation=RECOMMENDATIONS.get(persona, "Tinjau profil klaster secara berkala dan sesuaikan strategi CRM/logistik."),
        ))

    invalid_rows = raw_rows - valid_raw_count

    return BatchPredictResponse(
        raw_rows=raw_rows,
        valid_rows=valid_raw_count,
        invalid_rows=invalid_rows,
        invalid_reasons=invalid_reasons,
        cluster_distribution=distribution,
        results=results,
    )

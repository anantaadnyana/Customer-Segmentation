#!/usr/bin/env python3
"""Train and export the customer segmentation models and dashboard metrics."""

import argparse
import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.metrics import (
    adjusted_rand_score,
    davies_bouldin_score,
    calinski_harabasz_score,
    normalized_mutual_info_score,
    silhouette_score,
)
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import OneHotEncoder, RobustScaler
from sklearn.tree import DecisionTreeClassifier, export_text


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


def clean_data(df: pd.DataFrame):
    required = {
        "customer_id", "item_price_usd", "quantity", "total_order_value_usd",
        "product_returned", "fraud_flag", "customer_review_score",
        "actual_delivery_days", "delivery_delay_days", "shipping_distance_km",
        "package_weight_kg", "account_age_months",
        "payment_status", "carrier_type", "location_type", "product_category",
    }
    missing = sorted(required.difference(df.columns))
    if missing:
        raise ValueError(f"Dataset is missing required columns: {missing}")

    before = len(df)
    df = df.copy()
    df["expected_total"] = df["item_price_usd"] * df["quantity"]
    df["flag_mismatch"] = (df["total_order_value_usd"] - df["expected_total"]).abs() > 1

    rules = {
        "customer_age_gt_100": df["customer_age"] > 100 if "customer_age" in df else pd.Series(False, index=df.index),
        "package_weight_lt_0": df["package_weight_kg"] < 0,
        "actual_delivery_days_lt_0": df["actual_delivery_days"] < 0,
        "shipping_distance_gt_100000": df["shipping_distance_km"] > 100000,
        "item_price_gt_10000": df["item_price_usd"] > 10000,
        "order_total_mismatch_gt_1": df["flag_mismatch"],
    }
    violation_counts = {name: int(mask.sum()) for name, mask in rules.items()}
    invalid = pd.concat(rules.values(), axis=1).any(axis=1)
    clean = df.loc[~invalid].copy()
    clean = clean.drop(columns=["expected_total", "flag_mismatch"], errors="ignore")

    summary = {
        "raw_rows": before,
        "removed_rows": before - len(clean),
        "removed_percent": round((before - len(clean)) / before * 100, 4) if before else 0,
        "clean_rows": len(clean),
        "violation_counts": violation_counts,
        "duplicate_rows": int(clean.duplicated().sum()),
        "missing_values": int(clean.isna().sum().sum()),
    }
    return clean, summary


def aggregate_customers(df: pd.DataFrame) -> pd.DataFrame:
    if "customer_id" not in df:
        raise ValueError("Dataset is missing required column: customer_id")

    work = df.copy()
    work["return_rate"] = work["product_returned"].astype(str).str.lower().isin(["yes", "1", "true"])
    work["fraud_rate"] = work["fraud_flag"].astype(str).str.lower().isin(["yes", "1", "true"])

    if "customer_segment" in work:
        legacy = work.groupby("customer_id", sort=False)["customer_segment"].agg(lambda s: s.mode().iloc[0] if not s.mode().empty else "Unknown")
    else:
        legacy = pd.Series(index=[], dtype="object", name="customer_segment")

    agg = work.groupby("customer_id", sort=False).agg(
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

    agg["legacy_segment"] = agg["customer_id"].map(legacy)
    return agg


def json_ready(value):
    if isinstance(value, dict):
        return {str(k): json_ready(v) for k, v in value.items()}
    if isinstance(value, (list, tuple, np.ndarray)):
        return [json_ready(v) for v in value]
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating,)):
        return float(value)
    if isinstance(value, (pd.Series,)):
        return json_ready(value.to_dict())
    if pd.isna(value):
        return None
    return value


def encode_features(df: pd.DataFrame):
    base = df[NUMERIC_FEATURES + CATEGORICAL_FEATURES].copy()
    transformed = base.copy()
    for col in LOG_FEATURES:
        transformed[col] = np.log1p(np.maximum(transformed[col], 0))

    scaler = RobustScaler()
    numeric_scaled = scaler.fit_transform(transformed[NUMERIC_FEATURES])
    encoder = OneHotEncoder(handle_unknown="ignore", sparse_output=False)
    categorical_encoded = encoder.fit_transform(transformed[CATEGORICAL_FEATURES].astype(str))
    matrix = np.hstack([numeric_scaled, categorical_encoded])
    return matrix, base, transformed, scaler, encoder


def lift_for_categories(df: pd.DataFrame, labels: np.ndarray):
    work = df[CATEGORICAL_FEATURES].copy()
    work["cluster"] = labels
    output = {}
    for col in CATEGORICAL_FEATURES:
        inside = pd.crosstab(work["cluster"], work[col], normalize="index")
        overall = work[col].value_counts(normalize=True)
        lift = inside.div(overall, axis=1).fillna(0)
        output[col] = json_ready({int(r): {str(c): round(float(v), 4) for c, v in row.items()} for r, row in lift.iterrows()})
    return output


def cluster_profiles(df: pd.DataFrame, labels: np.ndarray):
    work = df[NUMERIC_FEATURES + CATEGORICAL_FEATURES].copy()
    work["cluster"] = labels
    profiles = {}
    global_z = work[NUMERIC_FEATURES].mean()
    global_std = work[NUMERIC_FEATURES].std(ddof=0).replace(0, 1)
    z_scores = {}

    lift = lift_for_categories(df, labels)
    sizes = work["cluster"].value_counts(normalize=True).sort_index()

    for cluster in sorted(work["cluster"].unique().tolist()):
        group = work.loc[work["cluster"] == cluster]
        means = group[NUMERIC_FEATURES].mean()
        z = ((means - global_z) / global_std).replace([np.inf, -np.inf], 0).fillna(0)
        z_scores[str(cluster)] = json_ready({col: round(float(v), 4) for col, v in z.items()})

        dominant_categories = {}
        for col in CATEGORICAL_FEATURES:
            counts = group[col].value_counts(normalize=True)
            if not counts.empty:
                dominant_categories[col] = str(counts.index[0])

        price = float(means["item_price_usd"])
        quantity = float(means["quantity"])
        rural_lift = lift["location_type"].get(str(cluster), {}).get("Rural", 1.0)
        grocery_lift = lift["product_category"].get(str(cluster), {}).get("Groceries", 1.0)
        electronics_lift = lift["product_category"].get(str(cluster), {}).get("Electronics", 1.0)
        delay = float(means["delivery_delay_days"])

        if grocery_lift >= 1.5 and quantity >= work["quantity"].mean():
            persona = "Bulk Grocery Buyers"
        elif rural_lift >= 1.8 or delay >= work["delivery_delay_days"].mean() + global_std["delivery_delay_days"]:
            persona = "At-Risk Rural & Delayed Orders"
        elif electronics_lift >= 1.5 or price >= work["item_price_usd"].mean() + global_std["item_price_usd"]:
            persona = "High-Value Electronics & Home Buyers"
        else:
            persona = "Budget & Smooth Everyday Shoppers"

        profiles[str(cluster)] = {
            "persona": persona,
            "size": int(len(group)),
            "size_percent": round(float(sizes.loc[cluster] * 100), 4),
            "numeric_means": json_ready({col: round(float(v), 4) for col, v in means.items()}),
            "dominant_categories": dominant_categories,
        }

    return profiles, z_scores


def subsample_stability(matrix: np.ndarray, k: int, seed: int = 42):
    rng = np.random.RandomState(seed)
    reference = KMeans(n_clusters=k, init="k-means++", n_init=50, random_state=seed).fit(matrix).labels_
    scores = []
    for boot in range(10):
        idx = rng.choice(len(matrix), int(0.8 * len(matrix)), replace=False)
        model = KMeans(n_clusters=k, init="k-means++", n_init=10, random_state=seed + boot + 1).fit(matrix[idx])
        scores.append(adjusted_rand_score(reference, model.predict(matrix)))
    return {"mean_ari": round(float(np.mean(scores)), 4), "std_ari": round(float(np.std(scores)), 4)}


def kprototypes_comparison(customer_df: pd.DataFrame, matrix: np.ndarray, labels: np.ndarray):
    try:
        from kmodes.kprototypes import KPrototypes
    except Exception as exc:
        return {"available": False, "error": f"K-Prototypes unavailable: {exc}"}

    numeric_df = customer_df[NUMERIC_FEATURES].copy()
    for col in LOG_FEATURES:
        numeric_df[col] = np.log1p(np.maximum(numeric_df[col], 0))
    scaler = RobustScaler()
    numeric_scaled = scaler.fit_transform(numeric_df[NUMERIC_FEATURES])
    categorical = customer_df[CATEGORICAL_FEATURES].astype(str).to_numpy()
    mixed = np.hstack([numeric_scaled, categorical])
    cat_indices = list(range(len(NUMERIC_FEATURES), len(NUMERIC_FEATURES) + len(CATEGORICAL_FEATURES)))

    model = KPrototypes(n_clusters=4, gamma=2.0, init="random", n_init=5, random_state=42)
    kp_labels = model.fit_predict(mixed, categorical=cat_indices)

    comparison = {
        "available": True,
        "parameters": {"k": 4, "gamma": 2.0, "init": "random", "n_init": 5, "random_state": 42},
        "kmeans": {
            "silhouette_encoded": round(float(silhouette_score(matrix, labels)), 4),
            "ari_vs_kprototypes": round(float(adjusted_rand_score(labels, kp_labels)), 4),
        },
        "kprototypes": {
            "silhouette_encoded": round(float(silhouette_score(numeric_scaled, kp_labels)), 4),
            "cost": round(float(model.cost_), 4),
        },
    }

    try:
        import gower
        sample_n = min(3500, len(customer_df))
        rng = np.random.RandomState(42)
        idx = rng.choice(len(customer_df), sample_n, replace=False)
        gdf = customer_df.iloc[idx][NUMERIC_FEATURES + CATEGORICAL_FEATURES].copy()
        gdf[CATEGORICAL_FEATURES] = gdf[CATEGORICAL_FEATURES].astype(str)
        cat_mask = [False] * len(NUMERIC_FEATURES) + [True] * len(CATEGORICAL_FEATURES)
        distance = gower.gower_matrix(gdf, cat_features=cat_mask)
        km_labels = labels[idx]
        kp_labels_eval = kp_labels[idx]
        comparison["gower_silhouette"] = {
            "kmeans": round(float(silhouette_score(distance, km_labels, metric="precomputed")), 4),
            "kprototypes": round(float(silhouette_score(distance, kp_labels_eval, metric="precomputed")), 4),
        }
    except Exception as exc:
        comparison["gower_silhouette"] = {"available": False, "error": str(exc)}

    return comparison


def legacy_audit(clean_df: pd.DataFrame, customer_df: pd.DataFrame, labels: np.ndarray):
    if "customer_segment" not in clean_df:
        return {"available": False}

    legacy_customer = clean_df.groupby("customer_id", sort=False)["customer_segment"].agg(lambda s: s.mode().iloc[0] if not s.mode().empty else "Unknown")
    old = customer_df["customer_id"].map(legacy_customer)
    old_clean = old.fillna("Unknown")

    audit = {
        "available": True,
        "distribution": json_ready(old_clean.value_counts(normalize=True).mul(100).round(4).to_dict()),
        "ari_vs_kmeans": round(float(adjusted_rand_score(old_clean, labels)), 4),
        "nmi_vs_kmeans": round(float(normalized_mutual_info_score(old_clean, labels)), 4),
        "contingency_percent": json_ready(pd.crosstab(labels, old_clean, normalize="index").mul(100).round(4).to_dict()),
    }

    proxy_columns = [c for c in ["discount_applied_percent", "shipping_method", "customer_age"] if c in clean_df]
    if proxy_columns:
        proxy = clean_df.groupby("customer_id", sort=False)[proxy_columns].first().reindex(customer_df["customer_id"]).reset_index(drop=True)
        proxy_encoded = pd.get_dummies(proxy, columns=[c for c in proxy_columns if proxy[c].dtype == "object"], dtype=int)
        tree = DecisionTreeClassifier(max_depth=4, random_state=42)
        X_train, X_test, y_train, y_test = train_test_split(proxy_encoded, old_clean, test_size=0.3, random_state=42, stratify=old_clean)
        tree.fit(X_train, y_train)
        audit["depth_4_tree_accuracy"] = round(float(tree.score(X_test, y_test)), 4)

    return audit


def main():
    parser = argparse.ArgumentParser(description="Train customer segmentation models")
    parser.add_argument("--data", required=True, help="Path to ecommerce_logistics.csv")
    args = parser.parse_args()

    data_path = Path(args.data).expanduser().resolve()
    if not data_path.exists():
        raise FileNotFoundError(f"Dataset not found: {data_path}")

    df_raw = pd.read_csv(data_path)
    clean_df, cleaning = clean_data(df_raw)
    customer_df = aggregate_customers(clean_df)

    model_df = customer_df[NUMERIC_FEATURES + CATEGORICAL_FEATURES].copy()
    matrix, base, transformed, scaler, encoder = encode_features(model_df)

    kmeans = KMeans(n_clusters=4, init="k-means++", n_init=50, random_state=42)
    labels = kmeans.fit_predict(matrix)

    X_surrogate = pd.get_dummies(base, columns=CATEGORICAL_FEATURES, dtype=int)
    X_train, X_test, y_train, y_test = train_test_split(
        X_surrogate, labels, test_size=0.3, random_state=42, stratify=labels
    )
    surrogate = DecisionTreeClassifier(max_depth=3, random_state=42)
    surrogate.fit(X_train, y_train)
    surrogate_accuracy = float(surrogate.score(X_test, y_test))

    profiles, z_scores = cluster_profiles(model_df, labels)
    silhouette = float(silhouette_score(matrix, labels))

    summary = {
        "generated_from": str(data_path),
        "n_clusters": 4,
        "kmeans_parameters": {"init": "k-means++", "n_init": 50, "random_state": 42},
        "surrogate_parameters": {"max_depth": 3, "random_state": 42},
        "data": cleaning,
        "customer_level_rows": len(customer_df),
        "feature_schema": {
            "numeric": NUMERIC_FEATURES,
            "categorical": CATEGORICAL_FEATURES,
            "log_transform": LOG_FEATURES,
            "encoded_shape": list(matrix.shape),
        },
        "kmeans_metrics": {
            "inertia": round(float(kmeans.inertia_), 4),
            "silhouette_encoded": round(silhouette, 4),
            "davies_bouldin": round(float(davies_bouldin_score(matrix, labels)), 4),
            "calinski_harabasz": round(float(calinski_harabasz_score(matrix, labels)), 4),
            "subsample_stability": subsample_stability(matrix, 4, 42),
        },
        "model_comparison": kprototypes_comparison(customer_df, matrix, labels),
        "surrogate_tree": {
            "test_accuracy": round(surrogate_accuracy, 4),
            "feature_names": list(X_surrogate.columns),
            "rules": export_text(surrogate, feature_names=list(X_surrogate.columns)),
        },
        "cluster_profiles": profiles,
        "z_scores": z_scores,
        "category_lift": lift_for_categories(model_df, labels),
        "legacy_segment_audit": legacy_audit(clean_df, customer_df, labels),
    }

    artifacts = Path(__file__).resolve().parent / "artifacts"
    artifacts.mkdir(parents=True, exist_ok=True)
    joblib.dump(kmeans, artifacts / "kmeans_model.joblib")
    joblib.dump(surrogate, artifacts / "surrogate_tree.joblib")
    joblib.dump(scaler, artifacts / "scaler.joblib")
    joblib.dump(encoder, artifacts / "encoder.joblib")
    joblib.dump({
        "numeric_features": NUMERIC_FEATURES,
        "categorical_features": CATEGORICAL_FEATURES,
        "log_features": LOG_FEATURES,
        "surrogate_feature_names": list(X_surrogate.columns),
    }, artifacts / "preprocessing.joblib")

    with (artifacts / "dashboard_summary.json").open("w", encoding="utf-8") as f:
        json.dump(json_ready(summary), f, ensure_ascii=False, indent=2)

    print(f"Clean rows: {len(clean_df):,}")
    print(f"Customer rows: {len(customer_df):,}")
    print(f"Encoded shape: {matrix.shape}")
    print(f"Surrogate test accuracy: {surrogate_accuracy:.4f}")
    print(f"Artifacts written to: {artifacts}")


if __name__ == "__main__":
    main()

"""Export the best manual segmentation model and its business artefacts.

The notebook section at the bottom calls :func:`export_best_manual_model`.
This module is also runnable:

    python -m backend.export_manual_artifacts

It writes three files into ``backend/artifacts``:

* ``clustering_model.pkl``
* ``ecommerce_logistics_clustered.csv``
* ``cluster_summary.json``
"""

from __future__ import annotations

import json
import pickle
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Mapping

import numpy as np
import pandas as pd

try:
    from .ml_models import (
        ManualKMeans,
        ManualKPrototypes,
        ManualOneHotEncoder,
        ManualRobustScaler,
    )
except ImportError:  # Allows running from the backend directory.
    from ml_models import (  # type: ignore[no-redef]
        ManualKMeans,
        ManualKPrototypes,
        ManualOneHotEncoder,
        ManualRobustScaler,
    )


SEED = 42
PROJECT_ROOT = Path(__file__).resolve().parent.parent
ARTIFACT_DIR = Path(__file__).resolve().parent / "artifacts"
DEFAULT_VALIDATION_CSV = ARTIFACT_DIR / "manual_validation_ninit5_full" / "validation_report.csv"


def _portable_path(path: Path | str) -> str:
    """Return a repo-relative POSIX path; never leak an absolute local path."""
    resolved = Path(path).resolve()
    try:
        return resolved.relative_to(PROJECT_ROOT).as_posix()
    except ValueError:
        try:
            return resolved.relative_to(Path.cwd().resolve()).as_posix()
        except ValueError:
            return resolved.name

# This is the FEATURES["15"] schema used by the final notebook model.
FEATURE_SPEC_15: dict[str, list[str]] = {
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


# ---------------------------------------------------------------------------
# JSON / numpy helpers
# ---------------------------------------------------------------------------
def _json_default(value: Any):
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating,)):
        return float(value)
    if isinstance(value, (np.bool_,)):
        return bool(value)
    if isinstance(value, np.ndarray):
        return value.tolist()
    if isinstance(value, (pd.Series, pd.Index)):
        return value.tolist()
    if isinstance(value, pd.Timestamp):
        return value.isoformat()
    if isinstance(value, float) and (np.isnan(value) or np.isinf(value)):
        return None
    raise TypeError(f"Object of type {type(value).__name__} is not JSON serializable")


def _to_builtin(value: Any) -> Any:
    """Recursively convert numpy/pandas values and replace NaN/inf with None."""
    if isinstance(value, Mapping):
        return {str(k): _to_builtin(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_to_builtin(v) for v in value]
    if isinstance(value, np.ndarray):
        return _to_builtin(value.tolist())
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating,)):
        value = float(value)
    if isinstance(value, (np.bool_,)):
        return bool(value)
    if isinstance(value, float) and (np.isnan(value) or np.isinf(value)):
        return None
    return value


def _write_json(path: Path, payload: Mapping[str, Any]) -> None:
    path.write_text(
        json.dumps(_to_builtin(payload), indent=2, ensure_ascii=False, allow_nan=False),
        encoding="utf-8",
    )


# ---------------------------------------------------------------------------
# Matrix construction
# ---------------------------------------------------------------------------
def build_manual_matrices(
    df_customer: pd.DataFrame, features: Mapping[str, Iterable[str]] | None = None
) -> dict[str, Any]:
    """Reproduce the notebook's manual preprocessing and return both matrices."""
    spec = dict(features or FEATURE_SPEC_15)
    num_features = list(spec["num"])
    cat_features = list(spec["cat"])
    log_features = list(spec.get("log", []))

    required = num_features + cat_features
    missing = [col for col in required if col not in df_customer.columns]
    if missing:
        raise KeyError(f"df_customer is missing required feature columns: {missing}")

    base = df_customer[required].reset_index(drop=True).copy()
    tf = base.copy()
    if log_features:
        tf[log_features] = np.log1p(tf[log_features].astype(float))

    scaler = ManualRobustScaler()
    Xn = pd.DataFrame(
        scaler.fit_transform(tf[num_features]),
        columns=num_features,
    )

    encoder = ManualOneHotEncoder(handle_unknown="ignore")
    Xc = pd.DataFrame(
        encoder.fit_transform(tf[cat_features].astype(str)),
        columns=encoder.get_feature_names_out(cat_features),
    )
    Xkmeans = np.hstack([Xn.to_numpy(), Xc.to_numpy()])

    Xkp_df = pd.concat(
        [Xn, tf[cat_features].astype(str).reset_index(drop=True)],
        axis=1,
    )
    cat_idx = [Xkp_df.columns.get_loc(col) for col in cat_features]
    Xkp = Xkp_df.to_numpy(dtype=object)

    return {
        "base": base,
        "tf": tf,
        "Xkmeans": Xkmeans,
        "Xkp": Xkp,
        "Xkp_df": Xkp_df,
        "cat_idx": cat_idx,
        "scaler": scaler,
        "encoder": encoder,
        "spec": {
            "num": num_features,
            "cat": cat_features,
            "log": log_features,
        },
    }


def _gower_silhouette(gower_matrix, labels: np.ndarray, idx_eval) -> float | None:
    if gower_matrix is None or idx_eval is None:
        return None
    from sklearn.metrics import silhouette_score

    if len(np.unique(labels)) < 2:
        return None
    return float(
        silhouette_score(
            np.asarray(gower_matrix),
            np.asarray(labels)[np.asarray(idx_eval)],
            metric="precomputed",
        )
    )


# ---------------------------------------------------------------------------
# Model selection
# ---------------------------------------------------------------------------
def select_best_model_and_k(
    matrices: Mapping[str, Any],
    *,
    ks: Iterable[int] = range(2, 11),
    gower_matrix=None,
    idx_eval=None,
    kp_n_init: int = 5,
    kmeans_n_init: int = 20,
    gamma: float = 2.0,
    init: str = "random",
    random_state: int = SEED,
    kmeans_max_iter: int = 300,
    kp_max_iter: int = 100,
    min_cluster_pct: float = 5.0,
    model_types: Iterable[str] = ("ManualKMeans", "ManualKPrototypes"),
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Fit the requested manual models and pick the best interpretable k.

    Selection rule: among ``k >= 3`` with every cluster containing at least
    ``min_cluster_pct`` percent of customers, maximise Gower silhouette on the
    fixed evaluation sample for the allowed model family.  This avoids the
    degenerate two-cluster solution and tiny, unactionable segments.  If no
    Gower matrix is available, fall back to the lowest objective value.
    """
    Xkp = matrices["Xkp"]
    Xkmeans = matrices["Xkmeans"]
    cat_idx = matrices["cat_idx"]
    allowed = set(model_types)
    valid = {"ManualKMeans", "ManualKPrototypes"}
    unknown = allowed - valid
    if unknown:
        raise ValueError(f"Unknown model types: {sorted(unknown)}")

    candidates: list[dict[str, Any]] = []
    models: dict[tuple[str, int], Any] = {}

    for k in [int(value) for value in ks]:
        if "ManualKMeans" in allowed:
            kmeans = ManualKMeans(
                n_clusters=k,
                init="k-means++",
                n_init=kmeans_n_init,
                max_iter=kmeans_max_iter,
                random_state=random_state,
            ).fit(Xkmeans)
            models[("ManualKMeans", k)] = kmeans
            sizes = (
                np.bincount(kmeans.labels_, minlength=k)
                / len(kmeans.labels_)
                * 100.0
            )
            candidates.append(
                {
                    "model_type": "ManualKMeans",
                    "k": k,
                    "init": "k-means++",
                    "n_init": int(kmeans_n_init),
                    "max_iter": int(kmeans_max_iter),
                    "gower_silhouette": _gower_silhouette(
                        gower_matrix, kmeans.labels_, idx_eval
                    ),
                    "objective_name": "inertia",
                    "objective": float(kmeans.inertia_),
                    "min_cluster_pct": float(sizes.min()),
                    "max_cluster_pct": float(sizes.max()),
                }
            )

        if "ManualKPrototypes" in allowed:
            kprototypes = ManualKPrototypes(
                n_clusters=k,
                init=init,
                gamma=gamma,
                n_init=kp_n_init,
                max_iter=kp_max_iter,
                random_state=random_state,
            ).fit(Xkp, categorical=cat_idx)
            models[("ManualKPrototypes", k)] = kprototypes
            sizes = (
                np.bincount(kprototypes.labels_, minlength=k)
                / len(kprototypes.labels_)
                * 100.0
            )
            candidates.append(
                {
                    "model_type": "ManualKPrototypes",
                    "k": k,
                    "init": init,
                    "n_init": int(kp_n_init),
                    "max_iter": int(kp_max_iter),
                    "gower_silhouette": _gower_silhouette(
                        gower_matrix, kprototypes.labels_, idx_eval
                    ),
                    "objective_name": "cost",
                    "objective": float(kprototypes.cost_),
                    "min_cluster_pct": float(sizes.min()),
                    "max_cluster_pct": float(sizes.max()),
                }
            )

    eligible = [
        row
        for row in candidates
        if row["k"] >= 3 and row["min_cluster_pct"] >= min_cluster_pct
    ]
    if not eligible:
        eligible = [row for row in candidates if row["k"] >= 3] or candidates

    has_gower = any(row["gower_silhouette"] is not None for row in eligible)
    if has_gower:
        best = max(
            eligible,
            key=lambda row: (
                row["gower_silhouette"]
                if row["gower_silhouette"] is not None
                else -np.inf
            ),
        )
    else:
        best = min(eligible, key=lambda row: row["objective"])

    best_key = (best["model_type"], int(best["k"]))
    for row in candidates:
        row["selected"] = (row["model_type"], int(row["k"])) == best_key

    selected = dict(best)
    selected["model"] = models[best_key]
    selected["model_type"] = best_key[0]
    selected["k"] = best_key[1]
    return selected, candidates


# ---------------------------------------------------------------------------
# Business naming and profiling
# ---------------------------------------------------------------------------
def _category_lifts(
    labels: np.ndarray, base: pd.DataFrame, cat_features: list[str]
) -> dict[str, dict[int, dict[str, float]]]:
    lifts: dict[str, dict[int, dict[str, float]]] = {}
    for col in cat_features:
        freq = pd.crosstab(labels, base[col], normalize="index")
        overall = base[col].value_counts(normalize=True)
        lift_df = freq.div(overall, axis=1)
        lifts[col] = {
            int(cluster): {
                str(category): float(lift_df.loc[cluster, category])
                for category in lift_df.columns
            }
            for cluster in lift_df.index
        }
    return lifts


def _z_profile(base: pd.DataFrame, labels: np.ndarray, num_features: list[str]) -> pd.DataFrame:
    profile = base.groupby(labels)[num_features].mean()
    overall_mean = base[num_features].mean()
    overall_std = base[num_features].std(ddof=0).replace(0, 1)
    return (profile - overall_mean) / overall_std


def _business_name(
    cluster: int,
    z_row: pd.Series,
    cat_lifts: Mapping[str, Mapping[int, Mapping[str, float]]],
) -> str:
    def z(col: str) -> float:
        return float(z_row.get(col, 0.0))

    electronics_lift = (
        cat_lifts.get("product_category", {})
        .get(cluster, {})
        .get("Electronics", 0.0)
    )

    if z("total_order_value_usd") > 1.0 and electronics_lift > 2.0:
        return "Premium Electronics Buyers"
    if z("package_weight_kg") > 1.0:
        return "Bulk Home Essentials Buyers"
    if z("quantity") > 1.0:
        return "Frequent Grocery Shoppers"
    if z("delivery_delay_days") > 1.0 or z("return_rate") > 0.5:
        return "At-Risk Rural Returns"
    if z("total_order_value_usd") < -0.3:
        return "Budget Everyday Shoppers"
    return "Balanced Customers"


def _cluster_names(
    base: pd.DataFrame,
    labels: np.ndarray,
    spec: Mapping[str, Any],
) -> dict[int, str]:
    num_features = list(spec["num"])
    cat_features = list(spec["cat"])
    z_profile = _z_profile(base, labels, num_features)
    cat_lifts = _category_lifts(labels, base, cat_features)

    names: dict[int, str] = {}
    for cluster in sorted(np.unique(labels)):
        names[int(cluster)] = _business_name(int(cluster), z_profile.loc[cluster], cat_lifts)

    # Keep names unique if a rule ever collides.
    seen: dict[str, int] = {}
    for cluster, name in names.items():
        if name in seen:
            names[cluster] = f"{name} ({cluster})"
        else:
            seen[name] = cluster
    return names


def _percentage_flag(series: pd.Series, affirmative: set[str]) -> float:
    normalized = series.astype("string").str.strip().str.casefold()
    valid = normalized.notna()
    if not valid.any():
        raise ValueError(f"KPI flag column {series.name!r} contains no valid values.")
    return float(normalized.loc[valid].isin(affirmative).mean() * 100.0)


def _kpi_metrics(frame: pd.DataFrame) -> dict[str, Any]:
    """Compute report KPIs in percent units from the cleaned transaction rows."""
    if frame.empty:
        raise ValueError("Cannot calculate KPI metrics from an empty frame.")
    if "total_order_value_usd" not in frame.columns:
        raise KeyError("KPI source data is missing 'total_order_value_usd'.")

    order_value = pd.to_numeric(frame["total_order_value_usd"], errors="coerce").dropna()
    if order_value.empty:
        raise ValueError("KPI order value column contains no valid values.")

    if "discount_applied_percent" not in frame.columns:
        discount = pd.Series(0.0, index=frame.index, name="discount_applied_percent")
    else:
        discount = pd.to_numeric(frame["discount_applied_percent"], errors="coerce").dropna()
    if "delivery_delay_days" not in frame.columns:
        delay = pd.Series(0.0, index=frame.index, name="delivery_delay_days")
    else:
        delay = pd.to_numeric(frame["delivery_delay_days"], errors="coerce").dropna()
    if discount.empty or delay.empty:
        raise ValueError("KPI numeric source columns contain no valid values.")

    def flag_column(source: str, fallback: str | None = None) -> pd.Series:
        if source in frame.columns:
            return frame[source]
        if fallback and fallback in frame.columns:
            return frame[fallback]
        raise KeyError(f"KPI source data is missing '{source}'.")

    returned = flag_column("product_returned", "return_rate")
    fraud = flag_column("fraud_flag", "fraud_rate")
    delivery = (
        frame["delivery_status"]
        if "delivery_status" in frame.columns
        else pd.Series("", index=frame.index, name="delivery_status")
    )
    payment = (
        frame["payment_status"]
        if "payment_status" in frame.columns
        else pd.Series("", index=frame.index, name="payment_status")
    )
    if discount.empty or delay.empty:
        raise ValueError("KPI numeric source columns contain no valid values.")

    return {
        "sample_size": int(len(frame)),
        "kpi_01_gmv": {
            "total": float(order_value.sum()),
            "aov": float(order_value.mean()),
        },
        "kpi_02_mov": {
            "median": float(order_value.median()),
            "q1": float(order_value.quantile(0.25)),
            "q3": float(order_value.quantile(0.75)),
        },
        "kpi_03_discount_rate": {
            "mean": float(discount.mean()),
            "median": float(discount.median()),
        },
        "kpi_04_otdr": _percentage_flag(delivery, {"on time"}),
        "kpi_05_avg_delay": {
            "mean": float(delay.mean()),
            "median": float(delay.median()),
        },
        "kpi_06_return_rate": _percentage_flag(
            returned, {"yes", "1", "true"}
        ),
        "kpi_07_fraud_rate": {
            "fraud_rate": _percentage_flag(fraud, {"yes", "1", "true"}),
            "payment_failure_rate": _percentage_flag(payment, {"failed"}),
        },
    }


def _kpis_by_cluster(
    frame: pd.DataFrame, labels: np.ndarray
) -> dict[str, Any]:
    if len(frame) != len(labels):
        raise ValueError("KPI rows and cluster labels must have equal lengths.")
    grouped: dict[str, Any] = {}
    for cluster in sorted(np.unique(labels)):
        mask = np.asarray(labels) == cluster
        grouped[f"C{int(cluster)}"] = _kpi_metrics(frame.loc[mask])
    return grouped


def _cluster_profiles(
    base: pd.DataFrame,
    labels: np.ndarray,
    names: Mapping[int, str],
    spec: Mapping[str, Any],
    kpis_by_cluster: Mapping[str, Any] | None = None,
) -> list[dict[str, Any]]:
    num_features = list(spec["num"])
    cat_features = list(spec["cat"])
    z_profile = _z_profile(base, labels, num_features)
    cat_lifts = _category_lifts(labels, base, cat_features)
    overall_cat = {
        col: base[col].value_counts(normalize=True).to_dict() for col in cat_features
    }

    profiles: list[dict[str, Any]] = []
    for cluster in sorted(np.unique(labels)):
        cluster_int = int(cluster)
        mask = labels == cluster
        size = int(mask.sum())
        cat_distribution: dict[str, dict[str, float]] = {}
        cat_top: dict[str, dict[str, Any]] = {}
        for col in cat_features:
            counts = base.loc[mask, col].value_counts(normalize=True)
            cat_distribution[col] = {
                str(category): float(share) for category, share in counts.items()
            }
            top_category = str(counts.index[0])
            cat_top[col] = {
                "value": top_category,
                "share": float(counts.iloc[0]),
                "lift_vs_overall": float(
                    counts.iloc[0] / max(overall_cat[col].get(top_category, 0.0), 1e-12)
                ),
            }

        profiles.append(
            {
                "cluster_label": cluster_int,
                "cluster_name": names[cluster_int],
                "size": size,
                "percentage": float(size / len(labels) * 100.0),
                "numeric_means": {
                    col: float(base.loc[mask, col].mean()) for col in num_features
                },
                "numeric_zscore_vs_overall": {
                    col: float(z_profile.loc[cluster, col]) for col in num_features
                },
                "categorical_distribution": cat_distribution,
                "categorical_top": cat_top,
                "categorical_lift": {
                    col: cat_lifts[col][cluster_int] for col in cat_features
                },
                "kpis": (kpis_by_cluster or {}).get(f"C{cluster_int}"),
            }
        )
    return profiles


# ---------------------------------------------------------------------------
# Artefact writing / pickle verification
# ---------------------------------------------------------------------------
def _library_reference(path: Path | None, k: int) -> dict[str, Any] | None:
    if path is None or not path.exists():
        return None
    report = pd.read_csv(path)
    if "k" not in report.columns:
        return None
    row = report[report["k"] == k]
    if row.empty:
        return None
    return {
        "source": _portable_path(path),
        "k": k,
        "metrics": {str(key): _to_builtin(value) for key, value in row.iloc[0].to_dict().items()},
    }


def verify_pickle_artifact(
    artifact_path: Path,
    df_customer: pd.DataFrame,
    expected_labels: np.ndarray | None = None,
    n_samples: int = 10,
) -> dict[str, Any]:
    """Load the pickle in this process and score a small raw-data sample."""
    with artifact_path.open("rb") as handle:
        artifact = pickle.load(handle)

    spec = artifact["features"]
    num_features = list(spec["num"])
    cat_features = list(spec["cat"])
    log_features = list(spec.get("log", []))
    scaler = artifact["preprocessing_objects"]["scaler"]
    encoder = artifact["preprocessing_objects"]["encoder"]

    sample = df_customer.head(n_samples)[num_features + cat_features].reset_index(drop=True)
    transformed = sample.copy()
    if log_features:
        transformed[log_features] = np.log1p(transformed[log_features].astype(float))

    Xn = scaler.transform(transformed[num_features])
    encoded = encoder.transform(transformed[cat_features].astype(str))
    input_format = artifact.get(
        "input_format",
        "kmeans_matrix"
        if type(artifact["model"]).__name__ == "ManualKMeans"
        else "kprototypes_mixed",
    )

    if input_format == "kmeans_matrix":
        X_model = np.hstack([Xn, encoded])
        predictions = artifact["model"].predict(X_model)
    else:
        X_model = pd.concat(
            [
                pd.DataFrame(Xn, columns=num_features),
                transformed[cat_features].astype(str).reset_index(drop=True),
            ],
            axis=1,
        ).to_numpy(dtype=object)
        predictions = artifact["model"].predict(
            X_model, categorical=artifact["cat_idx"]
        )

    labels_match = None
    if expected_labels is not None:
        labels_match = bool(
            np.array_equal(
                np.asarray(predictions),
                np.asarray(expected_labels)[:n_samples],
            )
        )

    result = {
        "pickle_loaded": True,
        "n_samples_scored": int(len(predictions)),
        "predictions": [int(value) for value in predictions],
        "cluster_names": [artifact["cluster_names"][int(value)] for value in predictions],
        "predictions_match_exported_labels": labels_match,
        "model_class": type(artifact["model"]).__name__,
        "model_module": type(artifact["model"]).__module__,
        "input_format": input_format,
    }
    if labels_match is False:
        raise AssertionError("pickle.predict() tidak cocok dengan label hasil export.")
    return result


def export_best_manual_model(
    df_customer: pd.DataFrame,
    features: Mapping[str, Iterable[str]] | None = None,
    *,
    gower_matrix=None,
    idx_eval=None,
    old_segment=None,
    artifact_dir: str | Path | None = None,
    ks: Iterable[int] = range(2, 11),
    n_init: int = 5,
    gamma: float = 2.0,
    init: str = "random",
    random_state: int = SEED,
    max_iter: int = 100,
    kmeans_n_init: int = 20,
    kmeans_max_iter: int = 300,
    min_cluster_pct: float = 5.0,
    model_types: Iterable[str] = ("ManualKPrototypes",),
    library_validation_csv: str | Path | None = None,
    test_sample_size: int = 10,
) -> dict[str, Any]:
    """Fit the best manual model and write artefacts.

    Defaults to K-Prototypes because the segmentation must preserve the
    categorical structure natively.  K-Means remains a benchmark only.
    """
    out_dir = Path(artifact_dir) if artifact_dir is not None else ARTIFACT_DIR
    out_dir.mkdir(parents=True, exist_ok=True)

    matrices = build_manual_matrices(df_customer, features)
    spec = matrices["spec"]
    Xkp = matrices["Xkp"]
    cat_idx = matrices["cat_idx"]

    # Make the notebook cell self-sufficient: if the earlier evaluation cell
    # was not run, rebuild the fixed Gower evaluation sample here.
    if gower_matrix is None:
        import gower

        rng = np.random.RandomState(random_state)
        idx_tune = rng.choice(
            len(df_customer), min(8000, len(df_customer)), replace=False
        )
        idx_eval = idx_tune[: min(3500, len(idx_tune))]
        gdf = matrices["tf"].copy()
        gdf[spec["cat"]] = gdf[spec["cat"]].astype(str)
        gcat_mask = [col in spec["cat"] for col in gdf.columns]
        gower_matrix = gower.gower_matrix(
            gdf.iloc[idx_eval], cat_features=gcat_mask
        )

    selected, candidates = select_best_model_and_k(
        matrices,
        ks=ks,
        gower_matrix=gower_matrix,
        idx_eval=idx_eval,
        kp_n_init=n_init,
        kmeans_n_init=kmeans_n_init,
        gamma=gamma,
        init=init,
        random_state=random_state,
        kp_max_iter=max_iter,
        kmeans_max_iter=kmeans_max_iter,
        min_cluster_pct=min_cluster_pct,
        model_types=model_types,
    )
    model = selected["model"]
    best_k = int(selected["k"])
    model_type = str(selected["model_type"])
    is_kmeans = model_type == "ManualKMeans"
    input_format = "kmeans_matrix" if is_kmeans else "kprototypes_mixed"
    selected_init = str(selected["init"])
    selected_n_init = int(selected["n_init"])
    selected_max_iter = int(selected["max_iter"])

    labels = np.asarray(model.labels_)
    names = _cluster_names(matrices["base"], labels, spec)
    if "order_id" in df_customer.columns:
        transaction_rows = df_customer.copy()
        transaction_rows["cluster_label"] = labels
        kpis = _kpi_metrics(transaction_rows)
        kpis_by_cluster = _kpis_by_cluster(transaction_rows, labels)
    else:
        if "customer_id" not in df_customer.columns:
            raise KeyError("KPI/report source data requires 'customer_id'.")
        if df_customer["customer_id"].duplicated().any():
            raise ValueError("Model input must contain one row per customer.")
        # Model input is customer-aggregated, while KPI values are transaction-level.
        customer_labels = pd.DataFrame(
            {"customer_id": df_customer["customer_id"], "cluster_label": labels}
        )
        transaction_source_path = Path(__file__).resolve().parent / "ecommerce_logistics.csv"
        try:
            from .validate_manual_clustering import load_and_prepare
        except ImportError:
            from validate_manual_clustering import load_and_prepare  # type: ignore[no-redef]

        _, cleaned_transactions, _, _ = load_and_prepare(transaction_source_path)
        transaction_rows = cleaned_transactions.merge(
            customer_labels, on="customer_id", how="inner", validate="many_to_one"
        )
        kpis = _kpi_metrics(transaction_rows)
        kpis_by_cluster = _kpis_by_cluster(
            transaction_rows, transaction_rows["cluster_label"].to_numpy()
        )
    profiles = _cluster_profiles(
        matrices["base"], labels, names, spec, kpis_by_cluster
    )
    gower_sil = _gower_silhouette(gower_matrix, labels, idx_eval)

    clustered = df_customer.reset_index(drop=True).copy()
    clustered["cluster_label"] = labels.astype(int)
    clustered["cluster_name"] = clustered["cluster_label"].map(names)

    csv_path = out_dir / "ecommerce_logistics_clustered.csv"
    clustered.to_csv(csv_path, index=False)

    model_path = out_dir / "clustering_model.pkl"
    encoder_feature_names = list(
        matrices["encoder"].get_feature_names_out(spec["cat"])
    )
    feature_order = (
        list(spec["num"]) + encoder_feature_names
        if is_kmeans
        else list(matrices["Xkp_df"].columns)
    )
    artifact = {
        "artifact_version": 1,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "model": model,
        "model_type": type(model).__name__,
        "model_family": model_type,
        "input_format": input_format,
        "k": int(best_k),
        "gamma": float(model.gamma_) if not is_kmeans else None,
        "init": selected_init,
        "n_init": selected_n_init,
        "max_iter": selected_max_iter,
        "random_state": int(random_state),
        "features": {
            "num": list(spec["num"]),
            "cat": list(spec["cat"]),
            "log": list(spec["log"]),
        },
        "numeric_features": list(spec["num"]),
        "categorical_features": list(spec["cat"]),
        "log_features": list(spec["log"]),
        "cat_idx": list(cat_idx) if not is_kmeans else [],
        "feature_order": feature_order,
        "training_columns": list(df_customer.columns),
        "n_samples": int(len(df_customer)),
        "preprocessing": {
            "log1p_features": list(spec["log"]),
            "scaler_fit_on": "log1p-transformed numeric features",
            "encoder_fit_on": "stringified categorical features",
        },
        "scaler_params": {
            "type": "ManualRobustScaler",
            "median": matrices["scaler"].center_.tolist(),
            "iqr": matrices["scaler"].scale_.tolist(),
            "center": matrices["scaler"].center_.tolist(),
            "scale": matrices["scaler"].scale_.tolist(),
            "quantile_range": list(matrices["scaler"].quantile_range),
        },
        "encoder_params": {
            "type": "ManualOneHotEncoder",
            "handle_unknown": "ignore",
            "categories": [cats.tolist() for cats in matrices["encoder"].categories_],
            "feature_names": encoder_feature_names,
        },
        "preprocessing_objects": {
            "scaler": matrices["scaler"],
            "encoder": matrices["encoder"],
        },
        "cluster_names": names,
        "label_to_name": {int(key): value for key, value in names.items()},
    }
    with model_path.open("wb") as handle:
        pickle.dump(artifact, handle, protocol=pickle.HIGHEST_PROTOCOL)

    validation_csv = (
        Path(library_validation_csv)
        if library_validation_csv is not None
        else DEFAULT_VALIDATION_CSV
    )
    library_reference = _library_reference(validation_csv, best_k)

    verification = verify_pickle_artifact(
        model_path,
        df_customer,
        expected_labels=labels,
        n_samples=test_sample_size,
    )

    sizes = np.bincount(labels, minlength=best_k) / len(labels) * 100.0
    objective = float(model.inertia_ if is_kmeans else model.cost_)
    objective_name = "inertia" if is_kmeans else "cost"
    model_scope = ", ".join(model_types)
    ari_old = None
    if old_segment is not None and len(old_segment) == len(labels):
        from sklearn.metrics import adjusted_rand_score

        ari_old = float(adjusted_rand_score(old_segment, labels))

    summary = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "artifacts": {
            "model": _portable_path(model_path),
            "clustered_csv": _portable_path(csv_path),
            "summary_json": _portable_path(out_dir / "cluster_summary.json"),
        },
        "model": {
            "type": type(model).__name__,
            "family": model_type,
            "input_format": input_format,
            "k": int(best_k),
            "gamma": float(model.gamma_) if not is_kmeans else None,
            "init": selected_init,
            "n_init": selected_n_init,
            "max_iter": selected_max_iter,
            "random_state": int(random_state),
            "n_customers": int(len(df_customer)),
            "n_features": len(feature_order),
            "n_numeric_features": len(spec["num"]),
            "n_categorical_features": len(spec["cat"]),
            "objective_name": objective_name,
            "objective": objective,
        },
        "cluster_names": names,
        "selection": {
            "rule": (
                "k >= 3, min cluster percentage >= "
                f"{min_cluster_pct:.1f}%, maximize Gower silhouette on the fixed "
                f"evaluation sample within {model_scope}; fallback to the lowest "
                "objective if no Gower matrix is supplied. K-Prototypes is the "
                "intended final model because it preserves categorical structure "
                "natively; K-Means is only a benchmark."
            ),
            "model_scope": model_scope,
            "selected_model": model_type,
            "selected_k": int(best_k),
            "candidates": candidates,
        },
        "evaluation": {
            "manual": {
                "gower_silhouette": gower_sil,
                objective_name: objective,
                "min_cluster_pct": float(sizes.min()),
                "max_cluster_pct": float(sizes.max()),
                "adjusted_rand_index_vs_old_segment": ari_old,
            },
            "library_reference": library_reference,
        },
        "kpis": {
            "overall": kpis,
            "by_cluster": kpis_by_cluster,
        },
        "feature_schema": {
            "features": {
                "num": list(spec["num"]),
                "cat": list(spec["cat"]),
                "log": list(spec["log"]),
            },
            "input_format": input_format,
            "feature_order": feature_order,
            "cat_idx": list(cat_idx) if not is_kmeans else [],
            "matrix_shape": [int(len(df_customer)), len(feature_order)],
        },
        "cluster_distribution": {
            "counts": {
                int(cluster): int(count)
                for cluster, count in enumerate(
                    np.bincount(labels, minlength=best_k)
                )
            },
            "percentages": {
                int(cluster): float(percentage)
                for cluster, percentage in enumerate(sizes)
            },
        },
        "clusters": profiles,
        "artifact_validation": verification,
    }
    summary_path = out_dir / "cluster_summary.json"
    _write_json(summary_path, summary)

    return {
        "model_path": str(model_path),
        "csv_path": str(csv_path),
        "summary_path": str(summary_path),
        "best_model": model_type,
        "best_k": int(best_k),
        "cluster_names": names,
        "evaluation": summary["evaluation"],
        "verification": verification,
    }


def main() -> None:
    try:
        from .validate_manual_clustering import build_matrices, load_and_prepare
    except ImportError:
        from validate_manual_clustering import (  # type: ignore[no-redef]
            build_matrices,
            load_and_prepare,
        )

    import gower

    root = Path(__file__).resolve().parent
    csv_path = root / "ecommerce_logistics.csv"
    df, df_clean, df_customer, old_seg = load_and_prepare(csv_path)
    matrices = build_matrices(df_customer)

    rng = np.random.RandomState(SEED)
    idx_tune = rng.choice(
        len(matrices["Xkp"]), min(8000, len(matrices["Xkp"])), replace=False
    )
    idx_eval = idx_tune[: min(3500, len(idx_tune))]
    gower_matrix = gower.gower_matrix(
        matrices["gdf"].iloc[idx_eval], cat_features=matrices["gcat_mask"]
    )

    result = export_best_manual_model(
        df_customer,
        FEATURE_SPEC_15,
        gower_matrix=gower_matrix,
        idx_eval=idx_eval,
        old_segment=old_seg,
    )
    print(json.dumps(_to_builtin(result), indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()

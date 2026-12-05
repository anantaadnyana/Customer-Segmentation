#!/usr/bin/env python3
"""Validate the manual clustering implementations against the library ones.

The script reproduces the notebook's cleaning, customer aggregation, feature
engineering and evaluation sample, then compares:

* scikit-learn KMeans vs ManualKMeans
* kmodes KPrototypes vs ManualKPrototypes

on Gower silhouette (same sample / same Gower matrix) and ARI (library labels
vs manual labels).
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import gower
import numpy as np
import pandas as pd
from kmodes.kprototypes import KPrototypes as RefKPrototypes
from sklearn.cluster import KMeans as RefKMeans
from sklearn.metrics import adjusted_rand_score, silhouette_score

try:
    from .core import (
        ManualKMeans,
        ManualKPrototypes,
        ManualOneHotEncoder,
        ManualRobustScaler,
    )
except ImportError:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from backend.core import (
        ManualKMeans,
        ManualKPrototypes,
        ManualOneHotEncoder,
        ManualRobustScaler,
    )


SEED = 42
PROJECT_ROOT = Path(__file__).resolve().parents[1]
SIL_N = 5000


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
NUM_FEATURES = [
    "item_price_usd", "quantity", "total_order_value_usd",
    "return_rate", "fraud_rate", "customer_review_score",
    "actual_delivery_days", "delivery_delay_days",
    "shipping_distance_km", "package_weight_kg", "account_age_months",
]
CAT_FEATURES = ["payment_status", "carrier_type", "location_type", "product_category"]
LOG_FEATURES = [
    "item_price_usd", "total_order_value_usd",
    "shipping_distance_km", "package_weight_kg",
]


def load_and_prepare(csv_path: Path):
    df = pd.read_csv(csv_path)
    df_prep = df.copy()

    df_prep["flag_age"] = df_prep["customer_age"] > 100
    df_prep["flag_weight"] = df_prep["package_weight_kg"] < 0
    df_prep["flag_delivery"] = df_prep["actual_delivery_days"] < 0
    df_prep["flag_distance"] = df_prep["shipping_distance_km"] > 100_000
    df_prep["flag_price"] = df_prep["item_price_usd"] > 10_000
    df_prep["expected_total"] = df_prep["item_price_usd"] * df_prep["quantity"]
    df_prep["selisih"] = (
        df_prep["total_order_value_usd"] - df_prep["expected_total"]
    ).abs()
    df_prep["flag_mismatch"] = df_prep["selisih"] > 1
    flag_cols = [c for c in df_prep.columns if c.startswith("flag_")]
    df_prep["n_flags"] = df_prep[flag_cols].sum(axis=1)
    df_clean = df_prep[~df_prep[flag_cols].any(axis=1)].drop(columns=["n_flags"]).copy()

    df_clean["product_returned_num"] = df_clean["product_returned"].map({"Yes": 1, "No": 0})
    df_clean["fraud_flag_num"] = df_clean["fraud_flag"].map({"Yes": 1, "No": 0})

    def _mode_or_unknown(series):
        mode = series.mode()
        return mode.iloc[0] if not mode.empty else "Unknown"

    df_customer = df_clean.groupby("customer_id").agg({
        "total_order_value_usd": "sum",
        "quantity": "sum",
        "item_price_usd": "mean",
        "product_returned_num": "mean",
        "fraud_flag_num": "mean",
        "delivery_delay_days": "mean",
        "shipping_distance_km": "mean",
        "package_weight_kg": "mean",
        "actual_delivery_days": "mean",
        "customer_review_score": "mean",
        "account_age_months": "first",
        "location_type": "first",
        "product_category": _mode_or_unknown,
        "payment_status": _mode_or_unknown,
        "carrier_type": _mode_or_unknown,
    }).reset_index()
    df_customer = df_customer.rename(columns={
        "product_returned_num": "return_rate",
        "fraud_flag_num": "fraud_rate",
    })

    old_seg = (
        df_clean.groupby("customer_id")["customer_segment"].first()
        .reindex(df_customer["customer_id"])
        .reset_index(drop=True)
    )
    return df, df_clean, df_customer, old_seg


def build_matrices(df_customer: pd.DataFrame):
    base = df_customer[NUM_FEATURES + CAT_FEATURES].reset_index(drop=True)
    tf = base.copy()
    tf[LOG_FEATURES] = np.log1p(tf[LOG_FEATURES])

    scaler = ManualRobustScaler()
    Xn = pd.DataFrame(scaler.fit_transform(tf[NUM_FEATURES]), columns=NUM_FEATURES)

    ohe = ManualOneHotEncoder(handle_unknown="ignore")
    Xc = pd.DataFrame(
        ohe.fit_transform(tf[CAT_FEATURES].astype(str)),
        columns=ohe.get_feature_names_out(CAT_FEATURES),
    )
    Xkmeans = np.hstack([Xn.to_numpy(), Xc.to_numpy()])

    Xkp_df = pd.concat([Xn, tf[CAT_FEATURES].astype(str).reset_index(drop=True)], axis=1)
    cat_idx = [Xkp_df.columns.get_loc(c) for c in CAT_FEATURES]
    Xkp = Xkp_df.to_numpy(dtype=object)

    gdf = tf.copy()
    gcat_mask = [c in CAT_FEATURES for c in gdf.columns]
    gdf[CAT_FEATURES] = gdf[CAT_FEATURES].astype(str)
    return dict(base=base, tf=tf, Xkmeans=Xkmeans, Xkp=Xkp, cat_idx=cat_idx,
                gdf=gdf, gcat_mask=gcat_mask, scaler=scaler, ohe=ohe)


def compare_preprocessing(df_customer, matrices):
    from sklearn.preprocessing import OneHotEncoder, RobustScaler

    tf = matrices["tf"]
    lib_scaler = RobustScaler().fit(tf[NUM_FEATURES])
    man_scaler = matrices["scaler"]
    lib_ohe = OneHotEncoder(handle_unknown="ignore", sparse_output=False).fit(
        tf[CAT_FEATURES].astype(str)
    )
    man_ohe = matrices["ohe"]

    return dict(
        robust_center_allclose=bool(np.allclose(lib_scaler.center_, man_scaler.center_)),
        robust_scale_allclose=bool(np.allclose(lib_scaler.scale_, man_scaler.scale_)),
        ohe_categories_equal=bool(all(
            np.array_equal(a, b) for a, b in zip(lib_ohe.categories_, man_ohe.categories_)
        )),
        ohe_matrix_equal=bool(np.array_equal(
            lib_ohe.transform(tf[CAT_FEATURES].astype(str)),
            man_ohe.transform(tf[CAT_FEATURES].astype(str)),
        )),
        ohe_names_equal=bool(list(lib_ohe.get_feature_names_out(CAT_FEATURES))
                             == list(man_ohe.get_feature_names_out(CAT_FEATURES))),
        kmeans_matrix_allclose=bool(np.allclose(
            np.hstack([
                lib_scaler.transform(tf[NUM_FEATURES]),
                lib_ohe.transform(tf[CAT_FEATURES].astype(str)),
            ]),
            matrices["Xkmeans"],
            atol=1e-12,
        )),
    )


def gower_silhouette(GOWER, labels):
    if len(np.unique(labels)) < 2:
        return float("nan")
    return float(silhouette_score(GOWER, labels, metric="precomputed"))


def run(csv_path: Path, ks: list[int], kp_n_init: int, gamma: float, init: str,
        n_init_km: int, out_dir: Path):
    t0 = time.time()
    df, df_clean, df_customer, old_seg = load_and_prepare(csv_path)
    M = build_matrices(df_customer)
    prep = compare_preprocessing(df_customer, M)
    print("Preprocessing equality:", json.dumps(prep, indent=2))
    if not all(prep.values()):
        raise SystemExit("Preprocessing manual tidak identik dengan library.")

    rng = np.random.RandomState(SEED)
    idx_tune = rng.choice(len(M["Xkp"]), min(8000, len(M["Xkp"])), replace=False)
    idx_eval = idx_tune[: min(3500, len(idx_tune))]

    print(f"Building Gower matrix on {len(idx_eval)} rows ...")
    t_gower = time.time()
    GOWER = gower.gower_matrix(
        M["gdf"].iloc[idx_eval], cat_features=M["gcat_mask"]
    )
    print(f"Gower matrix ready in {time.time() - t_gower:.1f}s")

    rows = []
    for k in ks:
        t_k = time.time()
        lib_km = RefKMeans(
            k, init="k-means++", n_init=n_init_km, max_iter=300, random_state=SEED
        ).fit(M["Xkmeans"])
        man_km = ManualKMeans(
            k, init="k-means++", n_init=n_init_km, max_iter=300, random_state=SEED
        ).fit(M["Xkmeans"])

        lib_kp = RefKPrototypes(
            n_clusters=k, init=init, gamma=gamma, n_init=kp_n_init,
            max_iter=100, random_state=SEED, n_jobs=1,
        ).fit(M["Xkp"], categorical=M["cat_idx"])
        man_kp = ManualKPrototypes(
            n_clusters=k, init=init, gamma=gamma, n_init=kp_n_init,
            max_iter=100, random_state=SEED,
        ).fit(M["Xkp"], categorical=M["cat_idx"])

        rows.append(dict(
            k=k,
            gower_sil_kmeans_lib=gower_silhouette(GOWER, lib_km.labels_[idx_eval]),
            gower_sil_kmeans_manual=gower_silhouette(GOWER, man_km.labels_[idx_eval]),
            ari_kmeans_lib_vs_manual=adjusted_rand_score(lib_km.labels_, man_km.labels_),
            inertia_gap_pct=abs(man_km.inertia_ - lib_km.inertia_) / max(lib_km.inertia_, 1e-12) * 100,
            gower_sil_kproto_lib=gower_silhouette(GOWER, lib_kp.labels_[idx_eval]),
            gower_sil_kproto_manual=gower_silhouette(GOWER, man_kp.labels_[idx_eval]),
            ari_kproto_lib_vs_manual=adjusted_rand_score(lib_kp.labels_, man_kp.labels_),
            cost_gap_pct=abs(man_kp.cost_ - lib_kp.cost_) / max(lib_kp.cost_, 1e-12) * 100,
        ))
        print(f"k={k} done ({time.time() - t_k:.1f}s)")

    report = pd.DataFrame(rows)
    report["gower_gap_kmeans"] = (
        report["gower_sil_kmeans_manual"] - report["gower_sil_kmeans_lib"]
    ).abs()
    report["gower_gap_kproto"] = (
        report["gower_sil_kproto_manual"] - report["gower_sil_kproto_lib"]
    ).abs()

    out_dir.mkdir(parents=True, exist_ok=True)
    report.to_csv(out_dir / "validation_report.csv", index=False)
    (out_dir / "validation_config.json").write_text(json.dumps(dict(
        csv=_portable_path(csv_path), ks=ks, gamma=gamma, init=init,
        n_init_km=n_init_km, kp_n_init=kp_n_init,
        idx_eval_size=int(len(idx_eval)), n_customers=int(len(df_customer)),
        preprocessing=prep,
    ), indent=2), encoding="utf-8")

    print("\n=== Gower silhouette & ARI validation ===")
    with pd.option_context("display.width", 200, "display.max_columns", None):
        print(report.round(4).to_string(index=False))
    print(f"\nSaved report to {out_dir}")
    print(f"Total elapsed: {time.time() - t0:.1f}s")
    return report


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--csv",
        default=str(Path(__file__).resolve().parent / "ecommerce_logistics.csv"),
    )
    parser.add_argument("--ks", default="2,3,4,5,6,7,8,9,10")
    parser.add_argument("--kp-n-init", type=int, default=1,
                        help="n_init for BOTH library and manual K-Prototypes")
    parser.add_argument("--gamma", type=float, default=2.0)
    parser.add_argument("--init", default="random")
    parser.add_argument("--n-init-km", type=int, default=20)
    parser.add_argument(
        "--out-dir",
        default=str(Path(__file__).resolve().parent / "artifacts" / "manual_validation"),
    )
    args = parser.parse_args()
    ks = [int(x) for x in args.ks.split(",") if x.strip()]
    run(Path(args.csv), ks, args.kp_n_init, args.gamma, args.init,
        args.n_init_km, Path(args.out_dir))


if __name__ == "__main__":
    main()

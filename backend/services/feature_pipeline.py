"""Manual preprocessing and inference for the exported clustering model."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

import numpy as np
import pandas as pd

from .artifact_store import AppArtifacts


def _as_frame(data: Mapping[str, Any] | pd.DataFrame) -> pd.DataFrame:
    if isinstance(data, pd.DataFrame):
        return data.copy()
    return pd.DataFrame([dict(data)])


def _validate_features(frame: pd.DataFrame, artifacts: AppArtifacts) -> None:
    required = artifacts.features["num"] + artifacts.features["cat"]
    missing = [col for col in required if col not in frame.columns]
    if missing:
        raise ValueError(f"Missing required feature columns: {missing}")
    if frame.empty:
        raise ValueError("No input rows were provided")


def _coerce_frame(frame: pd.DataFrame, artifacts: AppArtifacts) -> pd.DataFrame:
    _validate_features(frame, artifacts)
    prepared = frame.copy()

    for col in artifacts.features["num"]:
        try:
            prepared[col] = pd.to_numeric(prepared[col], errors="raise").astype(float)
        except (TypeError, ValueError) as exc:
            raise ValueError(f"Feature {col!r} must be numeric") from exc

    numeric_values = prepared[artifacts.features["num"]].to_numpy(dtype=float)
    if not np.isfinite(numeric_values).all():
        raise ValueError("Numeric features must not contain NaN or infinity")

    for col in artifacts.features["cat"]:
        prepared[col] = prepared[col].astype(str)
        allowed = artifacts.categories.get(col)
        if allowed:
            unknown = sorted(set(prepared[col]) - set(allowed))
            if unknown:
                raise ValueError(
                    f"Unknown category for {col!r}: {unknown}. "
                    f"Allowed values: {allowed}"
                )

    return prepared


def build_model_matrix(frame: pd.DataFrame, artifacts: AppArtifacts) -> np.ndarray:
    """Reproduce the export pipeline: log1p -> scaler -> model input matrix."""
    prepared = _coerce_frame(frame, artifacts)
    num_features = artifacts.features["num"]
    cat_features = artifacts.features["cat"]

    transformed = prepared[num_features].copy()
    for col in artifacts.features["log"]:
        transformed[col] = np.log1p(np.maximum(transformed[col].to_numpy(), 0.0))

    numeric_scaled = artifacts.scaler.transform(transformed[num_features])

    if artifacts.input_format == "kmeans_matrix":
        encoded = artifacts.encoder.transform(prepared[cat_features].astype(str))
        return np.hstack([numeric_scaled, encoded])

    # K-Prototypes expects numeric columns followed by raw categorical strings.
    mixed = pd.concat(
        [
            pd.DataFrame(numeric_scaled, columns=num_features, index=prepared.index),
            prepared[cat_features].reset_index(drop=True),
        ],
        axis=1,
    )
    return mixed.to_numpy(dtype=object)


def predict_labels(
    artifacts: AppArtifacts,
    data: Mapping[str, Any] | pd.DataFrame,
) -> np.ndarray:
    frame = _as_frame(data)
    matrix = build_model_matrix(frame, artifacts)

    if artifacts.input_format == "kmeans_matrix":
        labels = artifacts.model.predict(matrix)
    else:
        labels = artifacts.model.predict(matrix, categorical=artifacts.cat_idx)

    return np.asarray(labels, dtype=int).reshape(-1)


def cluster_name(artifacts: AppArtifacts, label: int) -> str:
    name = artifacts.label_to_name.get(int(label))
    if name:
        return name
    summary_names = artifacts.summary.get("cluster_names") or {}
    if isinstance(summary_names, dict):
        name = summary_names.get(str(label))
        if name:
            return str(name)
    return f"Cluster {label}"


def predict_cluster(
    artifacts: AppArtifacts,
    data: Mapping[str, Any] | pd.DataFrame,
) -> tuple[int, str]:
    label = int(predict_labels(artifacts, data)[0])
    return label, cluster_name(artifacts, label)

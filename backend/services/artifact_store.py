"""Load and cache the clustering artifacts exactly once at application startup."""

from __future__ import annotations

import json
import logging
import pickle
import sys
import types
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import pandas as pd

try:
    from ..config import (
        CLUSTERED_DATA_PATH,
        FEATURE_SET,
        FEATURES,
        MODEL_PATH,
        SUMMARY_PATH,
    )
except ImportError:  # Allows running `uvicorn main:app` from backend/.
    from config import (  # type: ignore[no-redef]
        CLUSTERED_DATA_PATH,
        FEATURE_SET,
        FEATURES,
        MODEL_PATH,
        SUMMARY_PATH,
    )

logger = logging.getLogger(__name__)


class ArtifactLoadError(RuntimeError):
    """Raised when one or more required artifacts cannot be loaded."""


@dataclass(slots=True)
class AppArtifacts:
    model: Any
    scaler: Any
    encoder: Any
    features: dict[str, list[str]]
    cat_idx: list[int]
    input_format: str
    label_to_name: dict[int, str]
    categories: dict[str, list[str]]
    summary: dict[str, Any]
    dataframe: pd.DataFrame
    model_path: Path = MODEL_PATH
    summary_path: Path = SUMMARY_PATH
    data_path: Path = CLUSTERED_DATA_PATH
    model_type: str = ""
    k: int = 0
    generated_at: str | None = None
    metadata: dict[str, Any] = field(default_factory=dict)


def _ensure_ml_models_importable() -> None:
    """Make every module path used by the pickle importable.

    The artifact is exported from the repository root, so its classes are
    pickled as ``backend.ml_models.*``.  When Vercel deploys with Root
    Directory ``backend/``, only ``backend/`` exists at runtime and
    ``backend`` is not an importable package.  Import the module as
    ``ml_models`` in that case and register a ``backend.ml_models`` alias so
    ``pickle.load`` can still resolve the recorded class paths.
    """
    backend_dir = Path(__file__).resolve().parents[1]
    project_root = backend_dir.parent
    for candidate in (project_root, backend_dir):
        if str(candidate) not in sys.path:
            sys.path.insert(0, str(candidate))

    try:
        import backend.ml_models as ml_models_module
    except ImportError:
        import ml_models as ml_models_module

        backend_package = sys.modules.get("backend")
        if backend_package is None:
            backend_package = types.ModuleType("backend")
            backend_package.__path__ = []  # type: ignore[attr-defined]
            sys.modules["backend"] = backend_package
        sys.modules.setdefault("backend.ml_models", ml_models_module)
        setattr(backend_package, "ml_models", ml_models_module)


def _normalise_label_map(raw: Any) -> dict[int, str]:
    mapping: dict[int, str] = {}
    if isinstance(raw, dict):
        for key, value in raw.items():
            try:
                mapping[int(key)] = str(value)
            except (TypeError, ValueError):
                continue
    return mapping


def _load_model_bundle(path: Path) -> dict[str, Any]:
    _ensure_ml_models_importable()
    with path.open("rb") as handle:
        bundle = pickle.load(handle)

    if not isinstance(bundle, dict):
        raise ArtifactLoadError("clustering_model.pkl is not a dictionary bundle")
    for key in ("model", "features", "input_format"):
        if key not in bundle:
            raise ArtifactLoadError(f"clustering_model.pkl is missing key: {key}")

    preprocessing = bundle.get("preprocessing_objects") or {}
    if "scaler" not in preprocessing or "encoder" not in preprocessing:
        raise ArtifactLoadError(
            "clustering_model.pkl is missing preprocessing_objects.scaler/encoder"
        )
    return bundle


def load_artifacts() -> AppArtifacts:
    missing = [
        str(path)
        for path in (MODEL_PATH, SUMMARY_PATH, CLUSTERED_DATA_PATH)
        if not path.exists()
    ]
    if missing:
        raise ArtifactLoadError(
            "Required artifacts are missing: " + ", ".join(missing)
        )

    try:
        bundle = _load_model_bundle(MODEL_PATH)
        summary = json.loads(SUMMARY_PATH.read_text(encoding="utf-8"))
        dataframe = pd.read_csv(CLUSTERED_DATA_PATH)
    except ArtifactLoadError:
        raise
    except Exception as exc:  # pragma: no cover - depends on external files
        raise ArtifactLoadError(f"Failed to load artifacts: {exc}") from exc

    features = bundle.get("features") or FEATURES[FEATURE_SET]
    num_features = [str(col) for col in features.get("num", [])]
    cat_features = [str(col) for col in features.get("cat", [])]
    log_features = [str(col) for col in features.get("log", [])]
    if not num_features or not cat_features:
        raise ArtifactLoadError("Artifact feature schema is empty or invalid")

    required_columns = num_features + cat_features
    missing_columns = [
        col for col in required_columns if col not in dataframe.columns
    ]
    missing_columns += [
        col
        for col in ("cluster_label", "cluster_name")
        if col not in dataframe.columns
    ]
    if missing_columns:
        raise ArtifactLoadError(
            "Clustered CSV is missing columns: " + ", ".join(sorted(set(missing_columns)))
        )

    label_to_name = _normalise_label_map(
        bundle.get("label_to_name") or bundle.get("cluster_names")
    )
    if not label_to_name:
        label_to_name = _normalise_label_map(summary.get("cluster_names"))

    preprocessing = bundle["preprocessing_objects"]
    encoder = preprocessing["encoder"]
    categories: dict[str, list[str]] = {}
    encoder_categories = getattr(encoder, "categories_", None)
    if encoder_categories is not None:
        for name, values in zip(cat_features, encoder_categories):
            categories[name] = [str(value) for value in values]

    cat_idx = [
        int(index)
        for index in (
            bundle.get("cat_idx")
            or list(range(len(num_features), len(num_features) + len(cat_features)))
        )
    ]

    model = bundle["model"]
    model_summary = summary.get("model") or {}
    model_type = str(
        bundle.get("model_type")
        or model_summary.get("type")
        or type(model).__name__
    )
    k = int(
        bundle.get("k")
        or model_summary.get("k")
        or getattr(model, "n_clusters", 0)
        or 0
    )

    logger.info(
        "Loaded clustering artifacts: model=%s k=%s rows=%s",
        model_type,
        k,
        len(dataframe),
    )

    return AppArtifacts(
        model=model,
        scaler=preprocessing["scaler"],
        encoder=encoder,
        features={
            "num": num_features,
            "cat": cat_features,
            "log": log_features,
        },
        cat_idx=cat_idx,
        input_format=str(bundle.get("input_format", "kprototypes_mixed")),
        label_to_name=label_to_name,
        categories=categories,
        summary=summary,
        dataframe=dataframe,
        model_type=model_type,
        k=k,
        generated_at=summary.get("generated_at"),
        metadata={
            "artifact_version": bundle.get("artifact_version"),
            "feature_set": FEATURE_SET,
            "n_rows": int(len(dataframe)),
        },
    )

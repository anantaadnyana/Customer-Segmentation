"""Clustering dashboard endpoints."""

from __future__ import annotations

import logging
from typing import Any, Optional

import numpy as np
import pandas as pd
from fastapi import APIRouter, HTTPException, Query, Request

try:
    from ..config import DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE
    from ..schemas import (
        ClusterDataResponse,
        ClusterPredictionResponse,
        CustomerOrderInput,
    )
    from ..services.artifact_store import AppArtifacts
    from ..services.feature_pipeline import predict_cluster
except ImportError:  # Allows running `uvicorn main:app` from backend/.
    from config import DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE  # type: ignore[no-redef]
    from schemas import (  # type: ignore[no-redef]
        ClusterDataResponse,
        ClusterPredictionResponse,
        CustomerOrderInput,
    )
    from services.artifact_store import AppArtifacts  # type: ignore[no-redef]
    from services.feature_pipeline import predict_cluster  # type: ignore[no-redef]

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/clusters", tags=["clusters"])


def _get_artifacts(request: Request) -> AppArtifacts:
    artifacts = getattr(request.app.state, "artifacts", None)
    error = getattr(request.app.state, "artifact_error", None)
    if artifacts is None or error:
        raise HTTPException(
            status_code=503,
            detail=error or "Artifacts have not been loaded",
        )
    return artifacts


def _json_safe(value: Any) -> Any:
    if value is None:
        return None
    try:
        if pd.isna(value):
            return None
    except (TypeError, ValueError):
        pass
    if isinstance(value, np.integer):
        return int(value)
    if isinstance(value, np.floating):
        return float(value)
    if isinstance(value, np.bool_):
        return bool(value)
    return value


@router.get("/summary")
def get_cluster_summary(request: Request) -> dict[str, Any]:
    """Return the complete cluster_summary.json payload."""
    return _get_artifacts(request).summary


@router.get("/data", response_model=ClusterDataResponse)
def get_cluster_data(
    request: Request,
    page: int = Query(1, ge=1, description="1-based page number"),
    limit: int = Query(
        DEFAULT_PAGE_SIZE,
        ge=1,
        le=MAX_PAGE_SIZE,
        description="Rows per page",
    ),
    cluster_label: Optional[int] = Query(
        None,
        ge=0,
        description="Filter by cluster_label",
    ),
) -> ClusterDataResponse:
    artifacts = _get_artifacts(request)
    frame = artifacts.dataframe

    if cluster_label is not None:
        available = sorted(int(value) for value in frame["cluster_label"].unique())
        if cluster_label not in available:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Unknown cluster_label {cluster_label}. "
                    f"Available labels: {available}"
                ),
            )
        frame = frame[frame["cluster_label"] == cluster_label]

    total = int(len(frame))
    total_pages = (total + limit - 1) // limit if total else 0
    start = (page - 1) * limit
    subset = frame.iloc[start : start + limit]

    items = [
        {column: _json_safe(value) for column, value in record.items()}
        for record in subset.to_dict(orient="records")
    ]

    return ClusterDataResponse(
        items=items,
        page=page,
        limit=limit,
        total=total,
        total_pages=total_pages,
        has_next=page < total_pages,
        has_prev=page > 1,
        cluster_label=cluster_label,
    )


@router.post("/predict", response_model=ClusterPredictionResponse)
def predict_customer(
    payload: CustomerOrderInput,
    request: Request,
) -> ClusterPredictionResponse:
    artifacts = _get_artifacts(request)
    try:
        label, name = predict_cluster(artifacts, payload.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:  # pragma: no cover - unexpected model failure
        logger.exception("Prediction failed")
        raise HTTPException(
            status_code=500,
            detail=f"Prediction failed: {exc}",
        ) from exc

    return ClusterPredictionResponse(cluster_label=label, cluster_name=name)

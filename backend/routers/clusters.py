"""Clustering dashboard endpoints."""

from __future__ import annotations

import logging
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request

try:
    from ..auth import AuthUser, get_current_user
    from ..config import (
        DEFAULT_PAGE_SIZE,
        MAX_PAGE_SIZE,
        PREDICTION_HISTORY_DEFAULT_LIMIT,
        PREDICTION_HISTORY_MAX_LIMIT,
    )
    from ..db.connection import DatabaseUnavailable
    from ..schemas import (
        ClusterDataResponse,
        ClusterPredictionResponse,
        CustomerOrderInput,
        PredictionHistoryResponse,
    )
    from ..services.artifact_store import AppArtifacts
    from ..services.cluster_data_service import (
        UnknownClusterLabel,
        fetch_cluster_data_page,
    )
    from ..services.feature_pipeline import predict_cluster
    from ..services.prediction_service import (
        get_prediction_history as fetch_prediction_history,
    )
    from ..services.prediction_service import log_prediction
except ImportError:  # Allows running `uvicorn main:app` from backend/.
    from auth import AuthUser, get_current_user  # type: ignore[no-redef]
    from config import (  # type: ignore[no-redef]
        DEFAULT_PAGE_SIZE,
        MAX_PAGE_SIZE,
        PREDICTION_HISTORY_DEFAULT_LIMIT,
        PREDICTION_HISTORY_MAX_LIMIT,
    )
    from db.connection import DatabaseUnavailable  # type: ignore[no-redef]
    from schemas import (  # type: ignore[no-redef]
        ClusterDataResponse,
        ClusterPredictionResponse,
        CustomerOrderInput,
        PredictionHistoryResponse,
    )
    from services.artifact_store import AppArtifacts  # type: ignore[no-redef]
    from services.cluster_data_service import (  # type: ignore[no-redef]
        UnknownClusterLabel,
        fetch_cluster_data_page,
    )
    from services.feature_pipeline import predict_cluster  # type: ignore[no-redef]
    from services.prediction_service import (  # type: ignore[no-redef]
        get_prediction_history as fetch_prediction_history,
    )
    from services.prediction_service import log_prediction  # type: ignore[no-redef]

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


def _get_database(request: Request):
    return getattr(request.app.state, "database", None)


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
    try:
        return fetch_cluster_data_page(
            artifacts,
            _get_database(request),
            page=page,
            limit=limit,
            cluster_label=cluster_label,
        )
    except UnknownClusterLabel as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except DatabaseUnavailable as exc:
        logger.error("Clustered data query failed: %s", exc)
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.post("/predict", response_model=ClusterPredictionResponse)
def predict_customer(
    payload: CustomerOrderInput,
    request: Request,
    user: AuthUser = Depends(get_current_user),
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

    log_prediction(
        _get_database(request),
        payload=payload.model_dump(),
        cluster_id=label,
        cluster_name=name,
        user_id=user.id,
    )

    return ClusterPredictionResponse(cluster_label=label, cluster_name=name)


@router.get("/predictions", response_model=PredictionHistoryResponse)
def get_predictions(
    request: Request,
    user: AuthUser = Depends(get_current_user),
    limit: int = Query(
        PREDICTION_HISTORY_DEFAULT_LIMIT,
        ge=1,
        le=PREDICTION_HISTORY_MAX_LIMIT,
        description="Maximum number of history rows to return",
    ),
) -> PredictionHistoryResponse:
    try:
        return fetch_prediction_history(
            _get_database(request),
            user_id=user.id,
            limit=limit,
        )
    except DatabaseUnavailable as exc:
        logger.error("Prediction history query failed: %s", exc)
        raise HTTPException(status_code=503, detail=str(exc)) from exc

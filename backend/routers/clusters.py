"""Clustering dashboard endpoints."""

from __future__ import annotations

import csv
import io
import logging
from typing import Any, Optional

import numpy as np
import pandas as pd
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile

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
        BatchPrediction,
        BatchPredictResponse,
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
    from ..services.feature_pipeline import cluster_name, predict_cluster, predict_labels
    from ..services.prediction_service import (
        get_prediction_history as fetch_prediction_history,
    )
    from ..services.prediction_service import log_prediction, log_predictions
    from ..services.recommendations import get_cluster_recommendation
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
        BatchPrediction,
        BatchPredictResponse,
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
    from services.feature_pipeline import (  # type: ignore[no-redef]
        cluster_name,
        predict_cluster,
        predict_labels,
    )
    from services.prediction_service import (  # type: ignore[no-redef]
        get_prediction_history as fetch_prediction_history,
    )
    from services.prediction_service import (  # type: ignore[no-redef]
        log_prediction,
        log_predictions,
    )
    from services.recommendations import (  # type: ignore[no-redef]
        get_cluster_recommendation,
    )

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


def _recommendation_fields(cluster_label: int) -> dict[str, str]:
    recommendation = get_cluster_recommendation(cluster_label)
    return {
        "recommendation": (
            f"{recommendation['title']}. {recommendation['detail']}"
        ),
        "recommendation_title": recommendation["title"],
        "recommendation_detail": recommendation["detail"],
        "stakeholder_kpi": recommendation["stakeholder_kpi"],
    }


def _with_recommendations(summary: dict[str, Any]) -> dict[str, Any]:
    """Attach canonical recommendations to each cluster profile."""
    clusters = summary.get("clusters")
    if isinstance(clusters, list):
        enriched_clusters = []
        for cluster in clusters:
            if not isinstance(cluster, dict):
                enriched_clusters.append(cluster)
                continue
            label = cluster.get("cluster_label")
            if label is None:
                enriched_clusters.append(cluster)
                continue
            enriched_clusters.append(
                {
                    **cluster,
                    "recommendation": get_cluster_recommendation(int(label)),
                }
            )
        return {**summary, "clusters": enriched_clusters}

    if isinstance(clusters, dict):
        enriched_clusters = {}
        for key, cluster in clusters.items():
            if not isinstance(cluster, dict):
                enriched_clusters[key] = cluster
                continue
            raw_label = cluster.get("cluster_label", key)
            try:
                label = int(raw_label)
            except (TypeError, ValueError):
                enriched_clusters[key] = cluster
                continue
            enriched_clusters[key] = {
                **cluster,
                "recommendation": get_cluster_recommendation(label),
            }
        return {**summary, "clusters": enriched_clusters}

    return summary


@router.get("/summary")
def get_cluster_summary(request: Request) -> dict[str, Any]:
    """Return the complete cluster_summary.json payload."""
    return _with_recommendations(_get_artifacts(request).summary)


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
    product_category: Optional[str] = Query(None, min_length=1, max_length=100),
    carrier_type: Optional[str] = Query(None, min_length=1, max_length=100),
    location_type: Optional[str] = Query(None, min_length=1, max_length=100),
) -> ClusterDataResponse:
    artifacts = _get_artifacts(request)
    try:
        return fetch_cluster_data_page(
            artifacts,
            _get_database(request),
            page=page,
            limit=limit,
            cluster_label=cluster_label,
            product_category=product_category,
            carrier_type=carrier_type,
            location_type=location_type,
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

    return ClusterPredictionResponse(
        cluster_label=label,
        cluster_name=name,
        **_recommendation_fields(label),
    )


@router.post("/predict/batch", response_model=BatchPredictResponse)
async def predict_customer_batch(
    request: Request,
    file: UploadFile = File(...),
    user: AuthUser = Depends(get_current_user),
) -> BatchPredictResponse:
    artifacts = _get_artifacts(request)
    if not (file.filename or "").lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only .csv files are supported")

    try:
        content = await file.read()
        if not content:
            raise ValueError("CSV file is empty")
        try:
            header = next(csv.reader(io.StringIO(content.decode("utf-8-sig"))))
        except (UnicodeDecodeError, csv.Error, StopIteration) as exc:
            raise ValueError(f"Invalid CSV header: {exc}") from exc
        if len(header) != len(set(header)):
            raise ValueError("CSV contains duplicate column names")
        frame = pd.read_csv(io.BytesIO(content), encoding="utf-8-sig")
    except (UnicodeDecodeError, pd.errors.ParserError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=f"Unable to read CSV: {exc}") from exc
    finally:
        await file.close()

    required = artifacts.features["num"] + artifacts.features["cat"]
    missing = [column for column in required if column not in frame.columns]
    if missing:
        raise HTTPException(
            status_code=400,
            detail=f"CSV missing required feature columns: {', '.join(missing)}",
        )
    if frame.empty:
        raise HTTPException(status_code=400, detail="CSV must contain at least one data row")

    try:
        frame = frame.replace({np.nan: None})
        labels = predict_labels(artifacts, frame[required])
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=f"Invalid CSV values: {exc}") from exc
    except Exception as exc:  # pragma: no cover - unexpected model failure
        logger.exception("Batch prediction failed")
        raise HTTPException(status_code=500, detail="Batch prediction failed") from exc

    if np.any((labels < 0) | (labels > 4)):
        logger.error("Batch prediction returned labels outside the expected 0-4 range")
        raise HTTPException(status_code=500, detail="Model returned an unsupported cluster label")

    distribution = {f"C{label}": int((labels == label).sum()) for label in range(5)}
    results = []
    for index, label in enumerate(labels, start=1):
        label_int = int(label)
        name = cluster_name(artifacts, label_int)
        recommendation = _recommendation_fields(label_int)
        results.append(
            BatchPrediction(
                row=index,
                cluster_id=label_int,
                cluster_name=name,
                persona_name=name,
                **recommendation,
            )
        )
    log_predictions(
        _get_database(request),
        predictions=[
            {
                "payload": frame.iloc[index][required].to_dict(),
                "recommendation": result.recommendation,
                "cluster_id": result.cluster_id,
                "cluster_name": result.cluster_name,
            }
            for index, result in enumerate(results)
        ],
        user_id=user.id,
    )
    return BatchPredictResponse(
        raw_rows=len(frame),
        valid_rows=len(results),
        invalid_rows=0,
        invalid_reasons={},
        cluster_distribution=distribution,
        results=results,
    )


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

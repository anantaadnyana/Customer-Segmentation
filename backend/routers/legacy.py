"""Backward-compatible endpoints kept for the existing frontend.

The new API lives under /api/clusters/*.  These routes intentionally preserve
the old response shapes so the current Next.js pages keep working.
"""

from __future__ import annotations

import logging
from typing import Any, Optional

import pandas as pd
from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile

try:
    from ..auth import get_current_user
    from ..schemas import (
        BatchPrediction,
        BatchPredictResponse,
        ClusterProfile,
        CustomerOrderInput,
        PredictResponse,
    )
    from ..services.artifact_store import AppArtifacts
    from ..services.feature_pipeline import cluster_name, predict_cluster
    from ..services.recommendations import get_cluster_recommendation
except ImportError:  # Allows running `uvicorn main:app` from backend/.
    from auth import get_current_user  # type: ignore[no-redef]
    from schemas import (  # type: ignore[no-redef]
        BatchPrediction,
        BatchPredictResponse,
        ClusterProfile,
        CustomerOrderInput,
        PredictResponse,
    )
    from services.artifact_store import AppArtifacts  # type: ignore[no-redef]
    from services.feature_pipeline import (  # type: ignore[no-redef]
        cluster_name,
        predict_cluster,
    )
    from services.recommendations import (  # type: ignore[no-redef]
        get_cluster_recommendation,
    )

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["legacy"])


def _get_artifacts(request: Request) -> AppArtifacts:
    artifacts = getattr(request.app.state, "artifacts", None)
    error = getattr(request.app.state, "artifact_error", None)
    if artifacts is None or error:
        raise HTTPException(
            status_code=503,
            detail=error or "Artifacts have not been loaded",
        )
    return artifacts


def _profile_for_label(
    artifacts: AppArtifacts,
    label: int,
    name: str,
) -> Optional[ClusterProfile]:
    profiles = artifacts.summary.get("clusters") or []
    if isinstance(profiles, dict):
        profiles = [profiles.get(str(label), profiles.get(label))]
    profile = next(
        (
            item
            for item in profiles
            if isinstance(item, dict)
            and int(item.get("cluster_label", -1)) == label
        ),
        None,
    )
    if not profile:
        return None

    top = profile.get("categorical_top") or {}
    dominant = {
        str(column): str(values.get("value"))
        for column, values in top.items()
        if isinstance(values, dict) and values.get("value") is not None
    }
    numeric_means = profile.get("numeric_means") or {}

    return ClusterProfile(
        persona=name,
        size=profile.get("size"),
        size_percent=profile.get("percentage"),
        numeric_means={
            str(key): float(value)
            for key, value in numeric_means.items()
            if value is not None
        },
        dominant_categories=dominant,
    )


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


@router.get("/summary", include_in_schema=False)
def legacy_summary(request: Request) -> dict[str, Any]:
    return _get_artifacts(request).summary


@router.post(
    "/predict",
    response_model=PredictResponse,
    include_in_schema=False,
    dependencies=[Depends(get_current_user)],
)
def legacy_predict(
    payload: CustomerOrderInput,
    request: Request,
) -> PredictResponse:
    artifacts = _get_artifacts(request)
    try:
        label, name = predict_cluster(artifacts, payload.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    recommendation = _recommendation_fields(label)
    return PredictResponse(
        cluster_id=label,
        persona_name=name,
        decision_rule_path=(
            f"ManualKPrototypes distance assignment (k={artifacts.k})"
        ),
        recommendation=recommendation["recommendation"],
        recommendation_title=recommendation["recommendation_title"],
        recommendation_detail=recommendation["recommendation_detail"],
        stakeholder_kpi=recommendation["stakeholder_kpi"],
        profile=_profile_for_label(artifacts, label, name),
    )


@router.post(
    "/predict-batch",
    response_model=BatchPredictResponse,
    include_in_schema=False,
    dependencies=[Depends(get_current_user)],
)
async def legacy_predict_batch(
    request: Request,
    file: UploadFile = File(...),
) -> BatchPredictResponse:
    artifacts = _get_artifacts(request)
    if not (file.filename or "").lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only .csv files are supported")

    try:
        frame = pd.read_csv(file.file)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Unable to read CSV: {exc}") from exc

    required = artifacts.features["num"] + artifacts.features["cat"]
    missing = [col for col in required if col not in frame.columns]
    if missing:
        raise HTTPException(
            status_code=400,
            detail=f"CSV missing required columns: {missing}",
        )

    results: list[BatchPrediction] = []
    distribution: dict[str, int] = {}
    invalid_reasons: dict[str, int] = {}

    for index, row in frame.iterrows():
        try:
            label, name = predict_cluster(artifacts, row.to_dict())
        except Exception as exc:
            reason = str(exc).split(":", 1)[0][:120] or "invalid_row"
            invalid_reasons[reason] = invalid_reasons.get(reason, 0) + 1
            continue

        key = str(label)
        distribution[key] = distribution.get(key, 0) + 1
        recommendation = _recommendation_fields(label)
        results.append(
            BatchPrediction(
                row=len(results) + 1,
                cluster_id=label,
                cluster_name=name,
                persona_name=name,
                **recommendation,
            )
        )

    raw_rows = int(len(frame))
    valid_rows = len(results)
    return BatchPredictResponse(
        raw_rows=raw_rows,
        valid_rows=valid_rows,
        invalid_rows=raw_rows - valid_rows,
        invalid_reasons=invalid_reasons,
        cluster_distribution=distribution,
        results=results,
    )

"""Read clustered segment data from PostgreSQL, falling back to the local CSV."""

from __future__ import annotations

import logging
from typing import Any

import numpy as np
import pandas as pd

try:
    from ..db.connection import Database, DatabaseUnavailable
    from ..repositories.segments import fetch_segments_page
    from ..schemas import ClusterDataResponse
    from ..services.artifact_store import AppArtifacts
except ImportError:  # Allows running `uvicorn main:app` from backend/.
    from db.connection import Database, DatabaseUnavailable  # type: ignore[no-redef]
    from repositories.segments import (  # type: ignore[no-redef]
        fetch_segments_page,
    )
    from schemas import ClusterDataResponse  # type: ignore[no-redef]
    from services.artifact_store import AppArtifacts  # type: ignore[no-redef]

logger = logging.getLogger(__name__)


class UnknownClusterLabel(ValueError):
    """Raised when a requested cluster label is not present in the artifact."""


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


def _available_labels(artifacts: AppArtifacts) -> list[int]:
    return sorted(
        int(value)
        for value in artifacts.dataframe["cluster_label"].dropna().unique()
    )


def _build_response(
    *,
    items: list[dict[str, Any]],
    page: int,
    limit: int,
    total: int,
    cluster_label: int | None,
) -> ClusterDataResponse:
    total_pages = (total + limit - 1) // limit if total else 0
    return ClusterDataResponse(
        items=[
            {column: _json_safe(value) for column, value in record.items()}
            for record in items
        ],
        page=page,
        limit=limit,
        total=total,
        total_pages=total_pages,
        has_next=page < total_pages,
        has_prev=page > 1,
        cluster_label=cluster_label,
    )


def _apply_filters(frame: pd.DataFrame, filters: dict[str, Any]) -> pd.DataFrame:
    for column, value in filters.items():
        if value is not None:
            if column not in frame.columns:
                return frame.iloc[0:0]
            frame = frame[frame[column].astype(str) == str(value)]
    return frame


def _csv_page(
    artifacts: AppArtifacts,
    *,
    page: int,
    limit: int,
    filters: dict[str, Any],
) -> ClusterDataResponse:
    frame = _apply_filters(artifacts.dataframe, filters)
    cluster_label = filters.get("cluster_label")

    total = int(len(frame))
    start = (page - 1) * limit
    subset = frame.iloc[start : start + limit]
    items = subset.to_dict(orient="records")

    return _build_response(
        items=items,
        page=page,
        limit=limit,
        total=total,
        cluster_label=cluster_label,
    )


def fetch_cluster_data_page(
    artifacts: AppArtifacts,
    database: Database | None,
    *,
    page: int,
    limit: int,
    cluster_label: int | None,
    product_category: str | None = None,
    carrier_type: str | None = None,
    location_type: str | None = None,
) -> ClusterDataResponse:
    """Use PostgreSQL when configured; otherwise keep the local data behavior."""
    filters = {
        "cluster_label": cluster_label,
        "product_category": product_category,
        "carrier_type": carrier_type,
        "location_type": location_type,
    }
    available = _available_labels(artifacts)
    if cluster_label is not None and cluster_label not in available:
        raise UnknownClusterLabel(
            f"Unknown cluster_label {cluster_label}. "
            f"Available labels: {available}"
        )

    if database is None or not database.is_configured:
        return _csv_page(
            artifacts,
            page=page,
            limit=limit,
            filters=filters,
        )

    if not database.is_available:
        raise DatabaseUnavailable(
            database.last_error or "PostgreSQL is configured but unavailable"
        )

    try:
        with database.session() as session:
            items, total = fetch_segments_page(
                session,
                page=page,
                limit=limit,
                cluster_label=cluster_label,
                product_category=product_category,
                carrier_type=carrier_type,
                location_type=location_type,
            )
    except DatabaseUnavailable:
        raise
    except Exception as exc:  # pragma: no cover - depends on external DB
        logger.exception("Failed to query clustered_segments")
        raise DatabaseUnavailable(
            "Failed to query clustered segment data from PostgreSQL"
        ) from exc

    return _build_response(
        items=items,
        page=page,
        limit=limit,
        total=total,
        cluster_label=cluster_label,
    )

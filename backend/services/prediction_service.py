"""Prediction logging and history reads for the optional PostgreSQL backend."""

from __future__ import annotations

import logging
import uuid
from typing import Any

try:
    from ..db.connection import Database, DatabaseUnavailable
    from ..repositories.predictions import fetch_predictions, insert_prediction
    from ..schemas import PredictionHistoryResponse, PredictionLogItem
except ImportError:  # Allows running `uvicorn main:app` from backend/.
    from db.connection import Database, DatabaseUnavailable  # type: ignore[no-redef]
    from repositories.predictions import (  # type: ignore[no-redef]
        fetch_predictions,
        insert_prediction,
    )
    from schemas import (  # type: ignore[no-redef]
        PredictionHistoryResponse,
        PredictionLogItem,
    )

logger = logging.getLogger(__name__)


def log_prediction(
    database: Database | None,
    *,
    payload: dict[str, Any],
    cluster_id: int,
    cluster_name: str,
    user_id: uuid.UUID,
) -> None:
    """Best-effort insert; prediction success must never depend on the DB."""
    if database is None or not database.is_configured:
        return

    if not database.is_available:
        logger.warning(
            "Skipping prediction log because PostgreSQL is unavailable: %s",
            database.last_error,
        )
        return

    try:
        with database.session() as session:
            insert_prediction(
                session,
                payload=payload,
                cluster_id=cluster_id,
                cluster_name=cluster_name,
                user_id=user_id,
            )
    except Exception:  # pragma: no cover - depends on external DB
        logger.exception("Failed to write prediction log")


def log_predictions(
    database: Database | None,
    *,
    predictions: list[dict[str, Any]],
    user_id: uuid.UUID,
) -> None:
    """Best-effort bulk insert; each valid batch row is a history record."""
    if database is None or not database.is_configured or not predictions:
        return

    if not database.is_available:
        logger.warning(
            "Skipping batch prediction logs because PostgreSQL is unavailable: %s",
            database.last_error,
        )
        return

    try:
        with database.session() as session:
            for prediction in predictions:
                insert_prediction(
                    session,
                    payload={
                        **prediction["payload"],
                        "recommendation": prediction.get("recommendation"),
                    },
                    cluster_id=prediction["cluster_id"],
                    cluster_name=prediction["cluster_name"],
                    user_id=user_id,
                )
    except Exception:  # pragma: no cover - depends on external DB
        logger.exception("Failed to write batch prediction logs")


def get_prediction_history(
    database: Database | None,
    *,
    user_id: uuid.UUID,
    limit: int,
) -> PredictionHistoryResponse:
    if database is None or not database.is_configured:
        return PredictionHistoryResponse(
            items=[],
            limit=limit,
            total=0,
            database_enabled=False,
        )

    if not database.is_available:
        raise DatabaseUnavailable(
            database.last_error or "PostgreSQL is configured but unavailable"
        )

    try:
        with database.session() as session:
            rows, total = fetch_predictions(
                session,
                user_id=user_id,
                limit=limit,
            )
    except DatabaseUnavailable:
        raise
    except Exception as exc:  # pragma: no cover - depends on external DB
        logger.exception("Failed to query prediction history")
        raise DatabaseUnavailable(
            "Failed to query prediction history from PostgreSQL"
        ) from exc

    return PredictionHistoryResponse(
        items=[PredictionLogItem(**row) for row in rows],
        limit=limit,
        total=total,
        database_enabled=True,
    )

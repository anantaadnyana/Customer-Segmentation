"""SQLAlchemy queries for the prediction_logs table."""

from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

try:
    from ..db.models import PredictionLog
except ImportError:  # Allows running `uvicorn main:app` from backend/.
    from db.models import PredictionLog  # type: ignore[no-redef]


def insert_prediction(
    session: Session,
    *,
    payload: dict[str, Any],
    cluster_id: int,
    cluster_name: str,
    user_id: uuid.UUID,
) -> int:
    log = PredictionLog(
        input=payload,
        cluster_id=cluster_id,
        cluster_name=cluster_name,
        user_id=user_id,
    )
    session.add(log)
    session.flush()
    return int(log.id)


def fetch_predictions(
    session: Session,
    *,
    user_id: uuid.UUID,
    limit: int,
) -> tuple[list[dict[str, Any]], int]:
    count_stmt = (
        select(func.count())
        .select_from(PredictionLog)
        .where(PredictionLog.user_id == user_id)
    )
    total = int(session.scalar(count_stmt) or 0)

    stmt = (
        select(PredictionLog)
        .where(PredictionLog.user_id == user_id)
        .order_by(PredictionLog.created_at.desc(), PredictionLog.id.desc())
        .limit(limit)
    )
    rows = session.scalars(stmt).all()

    items = [
        {
            "id": row.id,
            "input": row.input,
            "cluster_id": row.cluster_id,
            "cluster_name": row.cluster_name,
            "created_at": row.created_at,
            "recommendation": row.input.get("recommendation") if isinstance(row.input, dict) else None,
        }
        for row in rows
    ]
    return items, total

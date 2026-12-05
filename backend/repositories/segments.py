"""SQLAlchemy queries for the clustered_segments table."""

from __future__ import annotations

from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

try:
    from ..db.models import ClusteredSegment
except ImportError:  # Allows running `uvicorn main:app` from backend/.
    from db.models import ClusteredSegment  # type: ignore[no-redef]

SEGMENT_COLUMNS = (
    "customer_id",
    "total_order_value_usd",
    "quantity",
    "item_price_usd",
    "return_rate",
    "fraud_rate",
    "delivery_delay_days",
    "shipping_distance_km",
    "package_weight_kg",
    "actual_delivery_days",
    "customer_review_score",
    "account_age_months",
    "location_type",
    "product_category",
    "payment_status",
    "carrier_type",
    "cluster_label",
    "cluster_name",
)


def fetch_segments_page(
    session: Session,
    *,
    page: int,
    limit: int,
    cluster_label: int | None,
    product_category: str | None = None,
    carrier_type: str | None = None,
    location_type: str | None = None,
) -> tuple[list[dict[str, Any]], int]:
    """Return one page of filtered segments plus the total count."""
    filters = []
    if cluster_label is not None:
        filters.append(ClusteredSegment.cluster_label == cluster_label)
    if product_category is not None:
        filters.append(ClusteredSegment.product_category == product_category)
    if carrier_type is not None:
        filters.append(ClusteredSegment.carrier_type == carrier_type)
    if location_type is not None:
        filters.append(ClusteredSegment.location_type == location_type)

    count_stmt = select(func.count()).select_from(ClusteredSegment)
    if filters:
        count_stmt = count_stmt.where(*filters)
    total = int(session.scalar(count_stmt) or 0)

    stmt = (
        select(ClusteredSegment)
        .order_by(ClusteredSegment.customer_id)
        .offset((page - 1) * limit)
        .limit(limit)
    )
    if filters:
        stmt = stmt.where(*filters)

    rows = session.scalars(stmt).all()
    items = [
        {column: getattr(row, column) for column in SEGMENT_COLUMNS}
        for row in rows
    ]
    return items, total

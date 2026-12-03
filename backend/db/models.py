"""SQLAlchemy models for the optional PostgreSQL/Supabase data path."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    DateTime,
    Float,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
    Uuid,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

try:
    from .base import Base
except ImportError:  # Allows running `uvicorn main:app` from backend/.
    from db.base import Base  # type: ignore[no-redef]


class ClusteredSegment(Base):
    __tablename__ = "clustered_segments"
    __table_args__ = (
        Index("ix_clustered_segments_cluster_label", "cluster_label"),
        Index("ix_clustered_segments_product_category", "product_category"),
        Index("ix_clustered_segments_location_type", "location_type"),
        Index("ix_clustered_segments_carrier_type", "carrier_type"),
    )

    customer_id: Mapped[str] = mapped_column(String, primary_key=True)
    total_order_value_usd: Mapped[float] = mapped_column(Float, nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    item_price_usd: Mapped[float] = mapped_column(Float, nullable=False)
    return_rate: Mapped[float] = mapped_column(Float, nullable=False)
    fraud_rate: Mapped[float] = mapped_column(Float, nullable=False)
    delivery_delay_days: Mapped[float] = mapped_column(Float, nullable=False)
    shipping_distance_km: Mapped[float] = mapped_column(Float, nullable=False)
    package_weight_kg: Mapped[float] = mapped_column(Float, nullable=False)
    actual_delivery_days: Mapped[float] = mapped_column(Float, nullable=False)
    customer_review_score: Mapped[float] = mapped_column(Float, nullable=False)
    account_age_months: Mapped[int] = mapped_column(Integer, nullable=False)
    location_type: Mapped[str] = mapped_column(Text, nullable=False)
    product_category: Mapped[str] = mapped_column(Text, nullable=False)
    payment_status: Mapped[str] = mapped_column(Text, nullable=False)
    carrier_type: Mapped[str] = mapped_column(Text, nullable=False)
    cluster_label: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    cluster_name: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )


class PredictionLog(Base):
    __tablename__ = "prediction_logs"
    __table_args__ = (
        Index(
            "ix_prediction_logs_user_created_at",
            "user_id",
            "created_at",
        ),
        Index("ix_prediction_logs_created_at", "created_at"),
    )

    id: Mapped[int] = mapped_column(
        BigInteger,
        primary_key=True,
        autoincrement=True,
    )
    input: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    cluster_id: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    cluster_name: Mapped[str] = mapped_column(Text, nullable=False)
    # The FK to auth.users is created by the Alembic migration when the
    # Supabase auth schema exists.  Do not model it here: SQLAlchemy would
    # require the Supabase-managed table in metadata just to flush a row.
    user_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

"""Idempotently seed clustered_segments from the exported clustered CSV."""

from __future__ import annotations

import argparse
import logging
import sys
from pathlib import Path
from typing import Sequence

import pandas as pd
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

try:
    from ..config import CLUSTERED_DATA_PATH, DATABASE_URL
    from ..db.connection import Database
    from ..db.models import ClusteredSegment
except ImportError:  # Allows `python backend/scripts/seed_supabase.py`.
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from backend.config import CLUSTERED_DATA_PATH, DATABASE_URL  # type: ignore[no-redef]
    from backend.db.connection import Database  # type: ignore[no-redef]
    from backend.db.models import ClusteredSegment  # type: ignore[no-redef]

logger = logging.getLogger("seed_supabase")

EXPECTED_COLUMNS = (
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

EXPECTED_ROW_COUNT = 24_550
DEFAULT_BATCH_SIZE = 1_000


def _load_rows(csv_path: Path, expected_rows: int) -> list[tuple[object, ...]]:
    frame = pd.read_csv(csv_path)

    missing = [column for column in EXPECTED_COLUMNS if column not in frame.columns]
    if missing:
        raise ValueError(f"CSV is missing required columns: {', '.join(missing)}")

    if len(frame) != expected_rows:
        raise ValueError(
            f"Expected {expected_rows} CSV rows, found {len(frame)}. "
            "Use --expected-rows if the dataset changed intentionally."
        )

    subset = frame[list(EXPECTED_COLUMNS)]
    if subset.isna().any().any():
        null_columns = subset.columns[subset.isna().any()].tolist()
        raise ValueError(f"CSV contains null values in: {', '.join(null_columns)}")

    if not subset["customer_id"].is_unique:
        raise ValueError("CSV customer_id values must be unique")

    labels = sorted(int(value) for value in subset["cluster_label"].unique())
    if any(label < 0 for label in labels):
        raise ValueError(f"CSV contains negative cluster labels: {labels}")

    rows: list[tuple[object, ...]] = []
    for record in subset.itertuples(index=False, name=None):
        (
            customer_id,
            total_order_value_usd,
            quantity,
            item_price_usd,
            return_rate,
            fraud_rate,
            delivery_delay_days,
            shipping_distance_km,
            package_weight_kg,
            actual_delivery_days,
            customer_review_score,
            account_age_months,
            location_type,
            product_category,
            payment_status,
            carrier_type,
            cluster_label,
            cluster_name,
        ) = record

        rows.append(
            (
                str(customer_id),
                float(total_order_value_usd),
                int(quantity),
                float(item_price_usd),
                float(return_rate),
                float(fraud_rate),
                float(delivery_delay_days),
                float(shipping_distance_km),
                float(package_weight_kg),
                float(actual_delivery_days),
                float(customer_review_score),
                int(account_age_months),
                str(location_type),
                str(product_category),
                str(payment_status),
                str(carrier_type),
                int(cluster_label),
                str(cluster_name),
            )
        )

    return rows


def _run_migrations() -> None:
    from alembic import command
    from alembic.config import Config

    root = Path(__file__).resolve().parents[2]
    alembic_cfg = Config(str(root / "alembic.ini"))
    command.upgrade(alembic_cfg, "head")


def _seed(
    session: Session,
    rows: Sequence[tuple[object, ...]],
    *,
    batch_size: int,
) -> None:
    insert_statement = insert(ClusteredSegment)
    update_columns = {
        column: getattr(insert_statement.excluded, column)
        for column in EXPECTED_COLUMNS
        if column != "customer_id"
    }
    update_columns["updated_at"] = func.now()
    statement = insert_statement.on_conflict_do_update(
        index_elements=[ClusteredSegment.customer_id],
        set_=update_columns,
    )

    for start in range(0, len(rows), batch_size):
        batch = rows[start : start + batch_size]
        values = [
            dict(zip(EXPECTED_COLUMNS, row, strict=True)) for row in batch
        ]
        # Pass values as executemany parameters instead of building one huge
        # VALUES clause; PostgreSQL rejects statements with >65535 parameters.
        session.execute(statement, values)
        session.commit()
        logger.info(
            "Seeded %s/%s rows",
            min(start + len(batch), len(rows)),
            len(rows),
        )


def _verify(session: Session, expected_rows: int) -> None:
    count = int(session.scalar(select(func.count()).select_from(ClusteredSegment)) or 0)

    if count < expected_rows:
        raise RuntimeError(
            f"Seed verification failed: expected at least {expected_rows} rows, "
            f"found {count}"
        )
    if count > expected_rows:
        logger.warning(
            "Table contains %s rows; %s are extra rows not present in this CSV. "
            "They were left untouched for safety.",
            count,
            count - expected_rows,
        )
    logger.info("Verified %s rows in clustered_segments", count)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Idempotently seed clustered_segments from the clustered CSV."
    )
    parser.add_argument(
        "--csv",
        type=Path,
        default=CLUSTERED_DATA_PATH,
        help=f"Clustered CSV path (default: {CLUSTERED_DATA_PATH})",
    )
    parser.add_argument(
        "--batch-size",
        type=int,
        default=DEFAULT_BATCH_SIZE,
        help=f"Rows per upsert batch (default: {DEFAULT_BATCH_SIZE})",
    )
    parser.add_argument(
        "--expected-rows",
        type=int,
        default=EXPECTED_ROW_COUNT,
        help=f"Expected CSV row count (default: {EXPECTED_ROW_COUNT})",
    )
    parser.add_argument(
        "--init-schema",
        action="store_true",
        help="Run `alembic upgrade head` before seeding.",
    )
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    args = build_parser().parse_args(argv)

    if not DATABASE_URL:
        logger.error(
            "DATABASE_URL is empty. Set it in backend/.env before seeding."
        )
        return 2

    if args.batch_size < 1:
        logger.error("--batch-size must be >= 1")
        return 2

    try:
        rows = _load_rows(args.csv, args.expected_rows)
    except Exception as exc:
        logger.error("CSV validation failed: %s", exc)
        return 2

    database = Database.from_settings()

    try:
        if args.init_schema:
            _run_migrations()
            logger.info("Applied Alembic migrations")

        database.open()
        with database.session() as session:
            _seed(session, rows, batch_size=args.batch_size)
            _verify(session, args.expected_rows)
    except Exception as exc:
        logger.error("Seeding failed: %s", exc)
        return 1
    finally:
        database.close()

    logger.info("Seeding complete: %s rows", len(rows))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

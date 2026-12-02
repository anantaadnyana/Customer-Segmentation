from typing import Any, Dict, List, Optional

from pydantic import BaseModel, ConfigDict, Field


class CustomerOrderInput(BaseModel):
    model_config = ConfigDict(extra="ignore")

    item_price_usd: float = Field(..., ge=0)
    quantity: float = Field(..., ge=0)
    total_order_value_usd: float = Field(..., ge=0)
    return_rate: float = Field(..., ge=0, le=1)
    fraud_rate: float = Field(..., ge=0, le=1)
    customer_review_score: float = Field(..., ge=0, le=5)
    actual_delivery_days: float = Field(..., ge=0)
    delivery_delay_days: float
    shipping_distance_km: float = Field(..., ge=0)
    package_weight_kg: float = Field(..., ge=0)
    account_age_months: float = Field(..., ge=0)
    payment_status: str
    carrier_type: str
    location_type: str
    product_category: str


class ClusterProfile(BaseModel):
    persona: str
    size: Optional[int] = None
    size_percent: Optional[float] = None
    numeric_means: Optional[Dict[str, float]] = None
    dominant_categories: Optional[Dict[str, str]] = None


class PredictResponse(BaseModel):
    cluster_id: int
    persona_name: str
    decision_rule_path: str
    recommendation: str
    profile: Optional[ClusterProfile] = None


class BatchPrediction(BaseModel):
    row: int
    cluster_id: int
    persona_name: str
    recommendation: str


class BatchPredictResponse(BaseModel):
    raw_rows: int
    valid_rows: int
    invalid_rows: int
    invalid_reasons: Dict[str, int]
    cluster_distribution: Dict[str, int]
    results: List[BatchPrediction]


class SummaryResponse(BaseModel):
    summary: Dict[str, Any]

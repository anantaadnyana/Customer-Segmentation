from datetime import datetime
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
    recommendation_title: str
    recommendation_detail: str
    stakeholder_kpi: str
    profile: Optional[ClusterProfile] = None


class BatchPrediction(BaseModel):
    row: int
    cluster_id: int
    cluster_name: str
    persona_name: str
    recommendation: str
    recommendation_title: str
    recommendation_detail: str
    stakeholder_kpi: str


class BatchPredictResponse(BaseModel):
    raw_rows: int
    valid_rows: int
    invalid_rows: int
    invalid_reasons: Dict[str, int]
    cluster_distribution: Dict[str, int]
    results: List[BatchPrediction]


class SummaryResponse(BaseModel):
    summary: Dict[str, Any]


class HealthResponse(BaseModel):
    status: str
    model_loaded: bool
    summary_loaded: bool
    data_loaded: bool
    model_type: Optional[str] = None
    k: Optional[int] = None
    n_rows: Optional[int] = None
    artifact_file: Optional[str] = None
    generated_at: Optional[str] = None
    detail: Optional[str] = None


class ClusterPredictionResponse(BaseModel):
    cluster_label: int
    cluster_name: str
    recommendation: str
    recommendation_title: str
    recommendation_detail: str
    stakeholder_kpi: str


class ClusterDataResponse(BaseModel):
    items: List[Dict[str, Any]]
    page: int
    limit: int
    total: int
    total_pages: int
    has_next: bool
    has_prev: bool
    cluster_label: Optional[int] = None


class PredictionLogItem(BaseModel):
    id: int
    cluster_id: int
    cluster_name: str
    created_at: datetime
    recommendation: Optional[str] = None
    recommendation_title: Optional[str] = None
    recommendation_detail: Optional[str] = None
    stakeholder_kpi: Optional[str] = None
    input: Dict[str, Any]


class PredictionHistoryResponse(BaseModel):
    items: List[PredictionLogItem]
    limit: int
    total: int
    database_enabled: bool

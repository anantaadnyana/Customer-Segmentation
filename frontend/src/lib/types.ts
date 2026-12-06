export interface ModelMetadata {
  type: string;
  family?: string;
  input_format: string;
  k: number;
  gamma?: number;
  init?: string;
  n_init?: number;
  max_iter?: number;
  random_state?: number;
  n_customers: number;
  n_features: number;
  n_numeric_features: number;
  n_categorical_features: number;
  objective_name?: string;
  objective?: number;
}

export interface SelectionCandidate {
  model_type: string;
  k: number;
  init?: string;
  n_init?: number;
  max_iter?: number;
  gower_silhouette: number;
  objective_name?: string;
  objective?: number;
  min_cluster_pct: number;
  max_cluster_pct: number;
  selected: boolean;
}

export interface Selection {
  rule: string;
  model_scope: string;
  selected_model: string;
  selected_k: number;
  candidates: SelectionCandidate[];
}

export interface ManualEvaluation {
  gower_silhouette: number;
  cost: number;
  min_cluster_pct: number;
  max_cluster_pct: number;
  adjusted_rand_index_vs_old_segment: number;
}

export interface LibraryEvaluation {
  source?: string;
  k?: number;
  metrics?: Record<string, number>;
}

export interface Evaluation {
  manual: ManualEvaluation;
  library_reference?: LibraryEvaluation;
}

export interface FeatureSchema {
  features: {
    num: string[];
    cat: string[];
    log: string[];
  };
  input_format: string;
  feature_order: string[];
  cat_idx: number[];
  matrix_shape: [number, number];
}

export interface ClusterDistribution {
  counts: Record<string, number>;
  percentages: Record<string, number>;
}

export interface CategoricalTop {
  value: string;
  share: number;
  lift_vs_overall: number;
}

export interface ClusterRecommendation {
  title: string;
  detail: string;
  stakeholder_kpi: string;
}

export interface ClusterProfile {
  cluster_label: number;
  cluster_name: string;
  size: number;
  percentage: number;
  numeric_means: Record<string, number>;
  numeric_zscore_vs_overall: Record<string, number>;
  categorical_distribution: Record<string, Record<string, number>>;
  categorical_top: Record<string, CategoricalTop>;
  categorical_lift: Record<string, Record<string, number>>;
  recommendation?: ClusterRecommendation;
}

export interface ArtifactValidation {
  pickle_loaded?: boolean;
  n_samples_scored?: number;
  predictions?: number[];
  cluster_names?: string[];
  predictions_match_exported_labels?: boolean;
  model_class?: string;
  model_module?: string;
  input_format?: string;
}

export interface KpiMetrics {
  sample_size: number;
  kpi_01_gmv: { total: number; aov: number };
  kpi_02_mov: { median: number; q1: number; q3: number };
  kpi_03_discount_rate: { mean: number; median: number };
  kpi_04_otdr: number;
  kpi_05_avg_delay: { mean: number; median: number };
  kpi_06_return_rate: number;
  kpi_07_fraud_rate: { fraud_rate: number; payment_failure_rate: number };
}

export interface ClusterSummary {
  generated_at: string;
  kpis?: { overall: KpiMetrics; by_cluster: Record<string, KpiMetrics> };

  artifacts: Record<string, string>;
  model: ModelMetadata;
  cluster_names: Record<string, string>;
  selection: Selection;
  evaluation: Evaluation;
  feature_schema: FeatureSchema;
  cluster_distribution: ClusterDistribution;
  clusters: ClusterProfile[];
  artifact_validation: ArtifactValidation;
}

export interface ClusterDataRow {
  customer_id: string;
  total_order_value_usd: number;
  quantity: number;
  item_price_usd: number;
  return_rate: number;
  fraud_rate: number;
  delivery_delay_days: number;
  shipping_distance_km: number;
  package_weight_kg: number;
  actual_delivery_days: number;
  customer_review_score: number;
  account_age_months: number;
  location_type: string;
  product_category: string;
  payment_status: string;
  carrier_type: string;
  cluster_label: number;
  cluster_name: string;
  [key: string]: unknown;
}

export interface ClusterDataResponse {
  items: ClusterDataRow[];
  page: number;
  limit: number;
  total: number;
  total_pages: number;
  has_next: boolean;
  has_prev: boolean;
  cluster_label: number | null;
}

export interface ClusterDataQuery {
  page?: number;
  limit?: number;
  clusterLabel?: number;
}

export interface CustomerOrderInput {
  item_price_usd: number;
  quantity: number;
  total_order_value_usd: number;
  return_rate: number;
  fraud_rate: number;
  customer_review_score: number;
  actual_delivery_days: number;
  delivery_delay_days: number;
  shipping_distance_km: number;
  package_weight_kg: number;
  account_age_months: number;
  payment_status: string;
  carrier_type: string;
  location_type: string;
  product_category: string;
}

export interface ClusterPredictionResponse {
  cluster_label: number;
  cluster_name: string;
  recommendation: string;
  recommendation_title: string;
  recommendation_detail: string;
  stakeholder_kpi: string;
}

export interface BatchPredictionResult {
  row: number;
  cluster_id: number;
  cluster_name: string;
  persona_name: string;
  recommendation: string;
  recommendation_title: string;
  recommendation_detail: string;
  stakeholder_kpi: string;
}

export interface BatchPredictResponse {
  raw_rows: number;
  valid_rows: number;
  invalid_rows: number;
  invalid_reasons: Record<string, number>;
  cluster_distribution: Record<string, number>;
  results: BatchPredictionResult[];
}

export interface PredictionLogItem {
  id: number;
  cluster_id: number;
  cluster_name: string;
  created_at: string;
  recommendation?: string;
  recommendation_title?: string;
  recommendation_detail?: string;
  stakeholder_kpi?: string;
  input: CustomerOrderInput;
}

export interface PredictionHistoryResponse {
  items: PredictionLogItem[];
  limit: number;
  total: number;
  database_enabled: boolean;
}

export interface HealthResponse {
  status: string;
  model_loaded: boolean;
  summary_loaded: boolean;
  data_loaded: boolean;
  model_type?: string;
  k?: number;
  n_rows?: number;
  artifact_file?: string;
  generated_at?: string;
  detail?: string;
}

const integerFormatter = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 0,
});

const decimalFormatter = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 2,
});

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

const compactFormatter = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

export const NUMERIC_FEATURE_LABELS: Record<string, string> = {
  item_price_usd: "Harga item",
  quantity: "Jumlah item",
  total_order_value_usd: "Nilai pesanan",
  return_rate: "Return rate",
  fraud_rate: "Fraud rate",
  customer_review_score: "Skor ulasan",
  actual_delivery_days: "Durasi pengiriman",
  delivery_delay_days: "Keterlambatan",
  shipping_distance_km: "Jarak pengiriman",
  package_weight_kg: "Berat paket",
  account_age_months: "Usia akun",
};

export const CATEGORICAL_FEATURE_LABELS: Record<string, string> = {
  payment_status: "Status pembayaran",
  carrier_type: "Tipe kurir",
  location_type: "Tipe lokasi",
  product_category: "Kategori produk",
};

export const CLUSTER_COLORS = [
  "#6366f1",
  "#f59e0b",
  "#10b981",
  "#f43f5e",
  "#8b5cf6",
  "#0ea5e9",
  "#84cc16",
  "#ec4899",
  "#14b8a6",
  "#f97316",
];

const CURRENCY_FEATURES = new Set(["item_price_usd", "total_order_value_usd"]);
const RATE_FEATURES = new Set(["return_rate", "fraud_rate"]);
const DAY_FEATURES = new Set(["actual_delivery_days", "delivery_delay_days"]);

export function formatNumber(value: number, maximumFractionDigits = 0): string {
  if (!Number.isFinite(value)) return "—";
  if (maximumFractionDigits === 0) return integerFormatter.format(value);
  return new Intl.NumberFormat("id-ID", {
    maximumFractionDigits,
  }).format(value);
}

export function formatDecimal(value: number): string {
  if (!Number.isFinite(value)) return "—";
  return decimalFormatter.format(value);
}

export function formatCurrency(value: number): string {
  if (!Number.isFinite(value)) return "—";
  return currencyFormatter.format(value);
}

export function formatCompact(value: number): string {
  if (!Number.isFinite(value)) return "—";
  return compactFormatter.format(value);
}

export function formatPercent(value: number, maximumFractionDigits = 1): string {
  if (!Number.isFinite(value)) return "—";
  return `${new Intl.NumberFormat("id-ID", {
    maximumFractionDigits,
  }).format(value)}%`;
}

export function formatRate(value: number, maximumFractionDigits = 1): string {
  if (!Number.isFinite(value)) return "—";
  return formatPercent(value * 100, maximumFractionDigits);
}

export function formatMetricValue(feature: string, value: number): string {
  if (!Number.isFinite(value)) return "—";
  if (CURRENCY_FEATURES.has(feature)) return formatCurrency(value);
  if (RATE_FEATURES.has(feature)) return formatRate(value, 2);
  if (DAY_FEATURES.has(feature)) return `${formatDecimal(value)} hari`;
  if (feature === "shipping_distance_km") return `${formatNumber(value)} km`;
  if (feature === "package_weight_kg") return `${formatDecimal(value)} kg`;
  if (feature === "account_age_months") return `${formatNumber(value)} bln`;
  if (feature === "quantity") return formatDecimal(value);
  if (feature === "customer_review_score") return formatDecimal(value);
  return formatDecimal(value);
}

export function featureLabel(feature: string): string {
  return (
    NUMERIC_FEATURE_LABELS[feature] ??
    CATEGORICAL_FEATURE_LABELS[feature] ??
    feature.replaceAll("_", " ")
  );
}

export function formatDate(value: string | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function clusterColor(label: number): string {
  return CLUSTER_COLORS[Math.abs(label) % CLUSTER_COLORS.length];
}

export function clusterShortLabel(label: number, fullName: string): string {
  const normalized = fullName.toLowerCase();
  if (normalized.includes("budget")) return `C${label} · Budget`;
  if (normalized.includes("bulk home")) return `C${label} · Bulk Home`;
  if (normalized.includes("grocery")) return `C${label} · Grocery`;
  if (normalized.includes("rural")) return `C${label} · Rural Risk`;
  if (normalized.includes("premium")) return `C${label} · Premium`;
  return `C${label}`;
}

export function shortClusterName(name: string, maximum = 26): string {
  if (name.length <= maximum) return name;
  return `${name.slice(0, maximum - 1).trimEnd()}…`;
}

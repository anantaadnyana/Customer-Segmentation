"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import {
  CheckCircle2,
  Download,
  History,
  LoaderCircle,
  LogIn,
  Play,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { predictCluster, predictClusterBatch } from "@/lib/api";
import {
  Badge,
  EmptyState,
  InlineError,
  SectionCard,
  StatTile,
} from "@/components/ui";
import {
  clusterColor,
  formatCurrency,
  formatDate,
  formatMetricValue,
  formatNumber,
  formatPercent,
  featureLabel,
} from "@/lib/format";
import { useClusterSummary } from "@/lib/use-cluster-summary";
import { usePredictionHistory } from "@/lib/use-prediction-history";
import type {
  BatchPredictResponse,
  ClusterPredictionResponse,
  ClusterProfile,
  CustomerOrderInput,
} from "@/lib/types";

type NumericKey =
  | "item_price_usd"
  | "quantity"
  | "total_order_value_usd"
  | "return_rate"
  | "fraud_rate"
  | "customer_review_score"
  | "actual_delivery_days"
  | "delivery_delay_days"
  | "shipping_distance_km"
  | "package_weight_kg"
  | "account_age_months";

type CategoricalKey =
  | "payment_status"
  | "carrier_type"
  | "location_type"
  | "product_category";

interface FormValues {
  numeric: Record<NumericKey, string>;
  categorical: Record<CategoricalKey, string>;
}

interface NumericField {
  key: NumericKey;
  label: string;
  step: string;
  min?: number;
  max?: number;
  hint?: string;
}

const NUMERIC_FIELDS: NumericField[] = [
  { key: "item_price_usd", label: "Harga item (USD)", step: "any", min: 0 },
  {
    key: "quantity",
    label: "Jumlah item",
    step: "any",
    min: 0,
  },
  {
    key: "total_order_value_usd",
    label: "Nilai pesanan (USD)",
    step: "any",
    min: 0,
  },
  {
    key: "return_rate",
    label: "Return rate",
    step: "0.01",
    min: 0,
    max: 1,
    hint: "0–1",
  },
  {
    key: "fraud_rate",
    label: "Fraud rate",
    step: "0.01",
    min: 0,
    max: 1,
    hint: "0–1",
  },
  {
    key: "customer_review_score",
    label: "Skor ulasan",
    step: "any",
    min: 0,
    max: 5,
    hint: "0–5",
  },
  {
    key: "actual_delivery_days",
    label: "Durasi pengiriman (hari)",
    step: "any",
    min: 0,
  },
  {
    key: "delivery_delay_days",
    label: "Keterlambatan (hari)",
    step: "any",
  },
  {
    key: "shipping_distance_km",
    label: "Jarak pengiriman (km)",
    step: "any",
    min: 0,
  },
  {
    key: "package_weight_kg",
    label: "Berat paket (kg)",
    step: "any",
    min: 0,
  },
  {
    key: "account_age_months",
    label: "Usia akun (bulan)",
    step: "any",
    min: 0,
  },
];

const CATEGORICAL_FIELDS: {
  key: CategoricalKey;
  label: string;
  options: { value: string; label: string }[];
}[] = [
  {
    key: "payment_status",
    label: "Status pembayaran",
    options: [
      { value: "Success", label: "Berhasil" },
      { value: "Failed", label: "Gagal" },
    ],
  },
  {
    key: "carrier_type",
    label: "Tipe kurir",
    options: [
      { value: "Internal_Fleet", label: "Kurir internal" },
      { value: "Third_Party_Ground", label: "Kurir pihak ketiga (darat)" },
      { value: "Third_Party_Air", label: "Kurir pihak ketiga (udara)" },
    ],
  },
  {
    key: "location_type",
    label: "Tipe lokasi",
    options: [
      { value: "Urban", label: "Perkotaan" },
      { value: "Suburban", label: "Pinggiran kota" },
      { value: "Rural", label: "Pedesaan" },
    ],
  },
  {
    key: "product_category",
    label: "Kategori produk",
    options: [
      { value: "Clothing", label: "Pakaian" },
      { value: "Home", label: "Perlengkapan rumah" },
      { value: "Electronics", label: "Elektronik" },
      { value: "Toys", label: "Mainan" },
      { value: "Groceries", label: "Bahan kebutuhan sehari-hari" },
    ],
  },
];

function createDefaultForm(): FormValues {
  return {
    numeric: {
      item_price_usd: "120",
      quantity: "2",
      total_order_value_usd: calculateOrderValue("120", "2"),
      return_rate: "0.08",
      fraud_rate: "0.02",
      customer_review_score: "4.3",
      actual_delivery_days: "4",
      delivery_delay_days: "0.5",
      shipping_distance_km: "300",
      package_weight_kg: "4",
      account_age_months: "18",
    },
    categorical: {
      payment_status: "Success",
      carrier_type: "Internal_Fleet",
      location_type: "Urban",
      product_category: "Clothing",
    },
  };
}

function toInputValue(value: number | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "0";
  return String(Number(value.toFixed(2)));
}

function calculateOrderValue(itemPrice: string, quantity: string): string {
  if (itemPrice.trim() === "" || quantity.trim() === "") return "";

  const price = Number(itemPrice);
  const itemCount = Number(quantity);
  const total = price * itemCount;

  if (
    !Number.isFinite(price) ||
    !Number.isFinite(itemCount) ||
    !Number.isFinite(total) ||
    price < 0 ||
    itemCount < 0
  ) {
    return "";
  }

  return String(Number(total.toFixed(2)));
}

function categoricalLabel(key: CategoricalKey, value: string): string {
  return (
    CATEGORICAL_FIELDS.find((field) => field.key === key)?.options.find(
      (option) => option.value === value,
    )?.label ?? value
  );
}

function formFromProfile(profile: ClusterProfile): FormValues {
  const numeric = {} as Record<NumericKey, string>;

  for (const field of NUMERIC_FIELDS) {
    numeric[field.key] = toInputValue(profile.numeric_means[field.key]);
  }

  numeric.total_order_value_usd = calculateOrderValue(
    numeric.item_price_usd,
    numeric.quantity,
  );

  const categorical = {} as Record<CategoricalKey, string>;
  for (const field of CATEGORICAL_FIELDS) {
    const top = profile.categorical_top[field.key]?.value;
    categorical[field.key] = field.options.some((option) => option.value === top)
      ? (top as string)
      : field.options[0].value;
  }

  return { numeric, categorical };
}

function buildPayload(form: FormValues): {
  payload: CustomerOrderInput | null;
  error: string | null;
} {
  const numeric = {} as Record<NumericKey, number>;

  for (const field of NUMERIC_FIELDS) {
    const rawValue = form.numeric[field.key].trim();
    const value = rawValue === "" ? Number.NaN : Number(rawValue);

    if (!Number.isFinite(value)) {
      return {
        payload: null,
        error: `${field.label} harus berupa angka yang valid.`,
      };
    }

    if (typeof field.min === "number" && value < field.min) {
      return {
        payload: null,
        error: `${field.label} minimal ${field.min}.`,
      };
    }

    if (typeof field.max === "number" && value > field.max) {
      return {
        payload: null,
        error: `${field.label} maksimal ${field.max}.`,
      };
    }

    numeric[field.key] = value;
  }

  return {
    payload: {
      ...numeric,
      payment_status: form.categorical.payment_status,
      carrier_type: form.categorical.carrier_type,
      location_type: form.categorical.location_type,
      product_category: form.categorical.product_category,
    },
    error: null,
  };
}

const FEATURE_COLUMNS = [
  "item_price_usd",
  "quantity",
  "total_order_value_usd",
  "return_rate",
  "fraud_rate",
  "customer_review_score",
  "actual_delivery_days",
  "delivery_delay_days",
  "shipping_distance_km",
  "package_weight_kg",
  "account_age_months",
  "payment_status",
  "carrier_type",
  "location_type",
  "product_category",
] as const;

const SAMPLE_ROWS = [
  [120, 2, 240, 0.08, 0.02, 4.3, 4, 0.5, 300, 4, 18, "Success", "Internal_Fleet", "Urban", "Clothing"],
  [35, 1, 35, 0.02, 0.01, 4.8, 2, 0, 40, 0.8, 36, "Success", "Third_Party_Ground", "Suburban", "Groceries"],
  [850, 1, 850, 0.05, 0.03, 4.6, 3, 0, 120, 2.5, 24, "Success", "Third_Party_Air", "Urban", "Electronics"],
  [65, 3, 195, 0.12, 0.04, 3.9, 7, 2, 650, 6, 8, "Failed", "Third_Party_Ground", "Rural", "Home"],
  [22, 4, 88, 0.03, 0, 4.1, 5, 0.5, 180, 3, 12, "Success", "Internal_Fleet", "Suburban", "Toys"],
] as const;

function csvEscape(value: unknown): string {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"') {
      if (quoted && line[index + 1] === '"') {
        field += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === "," && !quoted) {
      fields.push(field);
      field = "";
    } else {
      field += character;
    }
  }
  fields.push(field);
  return fields;
}

function downloadCsv(filename: string, rows: readonly (readonly unknown[])[]) {
  const csv = rows.map((row) => row.map(csvEscape).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function BatchDistribution({
  batchResult,
  profiles,
}: {
  batchResult: BatchPredictResponse;
  profiles: ClusterProfile[];
}) {
  const [selectedCluster, setSelectedCluster] = useState<number | null>(null);
  const distribution = Array.from({ length: 5 }, (_, cluster) => ({
    cluster,
    count: batchResult.cluster_distribution[`C${cluster}`] ?? 0,
    name:
      profiles.find((profile) => profile.cluster_label === cluster)?.cluster_name ??
      `Cluster ${cluster}`,
  })).filter((item) => item.count > 0);
  const visibleResults = batchResult.results.filter(
    (result) => selectedCluster === null || result.cluster_id === selectedCluster,
  );

  return (
    <div className="space-y-5">
      <div className="grid gap-4 md:grid-cols-[minmax(220px,280px)_1fr] md:items-center">
        <div className="h-56 min-w-0" aria-label="Diagram distribusi hasil batch per cluster">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={distribution}
                dataKey="count"
                nameKey="name"
                innerRadius={55}
                outerRadius={86}
                paddingAngle={3}
                onClick={(_, index) => setSelectedCluster(distribution[index]?.cluster ?? null)}
                style={{ cursor: "pointer" }}
              >
                {distribution.map((item) => (
                  <Cell key={item.cluster} fill={clusterColor(item.cluster)} />
                ))}
              </Pie>
              <Tooltip formatter={(value) => [`${value} baris`, "Jumlah"]} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="space-y-2">
          {distribution.map((item) => {
            const percentage = batchResult.valid_rows
              ? (item.count / batchResult.valid_rows) * 100
              : 0;
            const selected = selectedCluster === item.cluster;
            return (
              <button
                key={item.cluster}
                type="button"
                onClick={() => setSelectedCluster(selected ? null : item.cluster)}
                aria-pressed={selected}
                className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition ${selected ? "border-indigo-300 bg-indigo-50" : "border-slate-100 bg-white hover:bg-slate-50"}`}
              >
                <span className="flex min-w-0 items-center gap-2 text-xs font-semibold text-slate-700">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: clusterColor(item.cluster) }} />
                  <span className="truncate">{item.name}</span>
                </span>
                <span className="shrink-0 text-right text-xs text-slate-500">
                  {item.count} baris · {formatPercent(percentage)}
                </span>
              </button>
            );
          })}
          {distribution.length === 0 && (
            <p className="text-xs text-slate-500">Tidak ada hasil valid untuk ditampilkan.</p>
          )}
        </div>
      </div>

      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">
            Detail hasil {selectedCluster === null ? "semua cluster" : `· ${distribution.find((item) => item.cluster === selectedCluster)?.name ?? `Cluster ${selectedCluster}`}`}
          </h2>
          {selectedCluster !== null && (
            <button type="button" onClick={() => setSelectedCluster(null)} className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700">
              Hapus filter
            </button>
          )}
        </div>
        <div className="overflow-x-auto rounded-xl border border-slate-100">
          <table className="min-w-full text-left text-xs">
            <thead><tr className="border-b border-slate-100 bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-400"><th className="px-3 py-2.5">Baris</th><th className="px-3 py-2.5">Cluster</th><th className="px-3 py-2.5">Rekomendasi bisnis</th></tr></thead>
            <tbody>{visibleResults.map((result) => <tr key={result.row} className="border-b border-slate-50 last:border-0"><td className="px-3 py-3 text-slate-500">{result.row}</td><td className="whitespace-nowrap px-3 py-3 align-top"><span className="inline-flex items-center gap-2 font-semibold text-slate-700"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: clusterColor(result.cluster_id) }} />{result.cluster_name}</span></td><td className="px-3 py-3 leading-5 text-slate-600"><p className="font-bold text-slate-800">{result.recommendation_title}</p><p className="mt-0.5">{result.recommendation_detail}</p><p className="mt-1 text-[10px] font-semibold text-indigo-600">{result.stakeholder_kpi}</p></td></tr>)}</tbody>
          </table>
        </div>
        {visibleResults.length === 0 && <p className="py-5 text-center text-xs text-slate-500">Tidak ada hasil untuk cluster ini.</p>}
      </div>
    </div>
  );
}

function profileKeyMetrics(): string[] {
  return [
    "total_order_value_usd",
    "customer_review_score",
    "delivery_delay_days",
    "return_rate",
  ];
}

export default function SimulatorPage() {
  const auth = useAuth();
  const summary = useClusterSummary();
  const history = usePredictionHistory(100, auth.user?.id ?? null);
  const [form, setForm] = useState<FormValues>(createDefaultForm);
  const [prediction, setPrediction] = useState<ClusterPredictionResponse | null>(
    null,
  );
  const [mode, setMode] = useState<"manual" | "batch">("manual");
  const [batchFile, setBatchFile] = useState<File | null>(null);
  const [batchResult, setBatchResult] = useState<BatchPredictResponse | null>(null);
  const [batchLoading, setBatchLoading] = useState(false);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [historyCluster, setHistoryCluster] = useState("all");
  const [historyCategory, setHistoryCategory] = useState("all");
  const [historyLocation, setHistoryLocation] = useState("all");
  const [historyMinOrder, setHistoryMinOrder] = useState("");
  const [historyMaxOrder, setHistoryMaxOrder] = useState("");
  const [historySort, setHistorySort] = useState<"newest" | "oldest" | "order-desc" | "order-asc">("newest");
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPageSize, setHistoryPageSize] = useState(10);

  const profiles = useMemo(
    () =>
      [...(summary.data?.clusters ?? [])].sort(
        (a, b) => a.cluster_label - b.cluster_label,
      ),
    [summary.data],
  );

  const activeProfile = useMemo(
    () =>
      prediction
        ? (profiles.find(
            (profile) => profile.cluster_label === prediction.cluster_label,
          ) ?? null)
        : null,
    [prediction, profiles],
  );

  const filteredHistory = useMemo(() => {
    const items = history.data?.items ?? [];
    const minOrder = historyMinOrder.trim() === "" ? null : Number(historyMinOrder);
    const maxOrder = historyMaxOrder.trim() === "" ? null : Number(historyMaxOrder);
    return items
      .filter((item) => historyCluster === "all" || item.cluster_id === Number(historyCluster))
      .filter((item) => historyCategory === "all" || item.input.product_category === historyCategory)
      .filter((item) => historyLocation === "all" || item.input.location_type === historyLocation)
      .filter((item) => minOrder === null || item.input.total_order_value_usd >= minOrder)
      .filter((item) => maxOrder === null || item.input.total_order_value_usd <= maxOrder)
      .sort((a, b) => {
        if (historySort === "oldest") return a.created_at.localeCompare(b.created_at) || a.id - b.id;
        if (historySort === "order-desc") return b.input.total_order_value_usd - a.input.total_order_value_usd || b.id - a.id;
        if (historySort === "order-asc") return a.input.total_order_value_usd - b.input.total_order_value_usd || a.id - b.id;
        return b.created_at.localeCompare(a.created_at) || b.id - a.id;
      });
  }, [history.data, historyCategory, historyCluster, historyLocation, historyMaxOrder, historyMinOrder, historySort]);
  const historyPageCount = Math.max(1, Math.ceil(filteredHistory.length / historyPageSize));
  const pagedHistory = filteredHistory.slice((historyPage - 1) * historyPageSize, historyPage * historyPageSize);

  function updateNumeric(key: NumericKey, value: string) {
    setForm((current) => {
      const numeric = { ...current.numeric, [key]: value };

      if (key === "item_price_usd" || key === "quantity") {
        numeric.total_order_value_usd = calculateOrderValue(
          numeric.item_price_usd,
          numeric.quantity,
        );
      }

      return { ...current, numeric };
    });
  }

  function updateCategorical(key: CategoricalKey, value: string) {
    setForm((current) => ({
      ...current,
      categorical: { ...current.categorical, [key]: value },
    }));
  }

  function applyProfile(profile: ClusterProfile) {
    setForm(formFromProfile(profile));
    setPrediction(null);
    setError(null);
  }

  function resetForm() {
    setForm(createDefaultForm());
    setPrediction(null);
    setError(null);
  }

  async function submitBatch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBatchError(null);
    setBatchResult(null);

    if (!auth.configured) {
      setBatchError("Supabase Auth belum dikonfigurasi. Prediction endpoint membutuhkan JWT.");
      return;
    }
    if (!auth.user) {
      setBatchError("Silakan masuk terlebih dahulu untuk menjalankan prediksi.");
      return;
    }
    if (!batchFile) {
      setBatchError("Pilih file CSV terlebih dahulu.");
      return;
    }
    if (!batchFile.name.toLowerCase().endsWith(".csv")) {
      setBatchError("File harus berformat .csv.");
      return;
    }

    setBatchLoading(true);
    try {
      setBatchResult(await predictClusterBatch(batchFile));
      history.reload();
    } catch (cause) {
      setBatchError(cause instanceof Error ? cause.message : "Prediksi batch gagal diproses oleh backend.");
    } finally {
      setBatchLoading(false);
    }
  }

  function downloadTemplate() {
    downloadCsv("template-batch-inference.csv", [FEATURE_COLUMNS, ...SAMPLE_ROWS]);
  }

  function downloadBatchResults() {
    if (!batchResult || !batchFile) return;
    const source = batchFile;
    void source.text().then((text) => {
      const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim());
      const headers = parseCsvLine(lines[0]);
      const outputRows = [
        [...headers, "predicted_cluster", "persona", "recommendation"],
      ];
      lines.slice(1).forEach((line, index) => {
        const result = batchResult.results[index];
        if (!result) return;
        outputRows.push([
          ...parseCsvLine(line),
          result.cluster_name,
          result.persona_name,
          result.recommendation,
        ]);
      });
      downloadCsv("hasil-prediksi-batch.csv", outputRows);
    });
  }

  async function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!auth.configured) {
      setError(
        "Supabase Auth belum dikonfigurasi. Prediction endpoint membutuhkan JWT.",
      );
      return;
    }
    if (!auth.user) {
      setError("Silakan masuk terlebih dahulu untuk menjalankan prediksi.");
      return;
    }

    const { payload, error: validationError } = buildPayload(form);
    if (!payload) {
      setError(validationError);
      return;
    }

    setLoading(true);
    setPrediction(null);

    try {
      const result = await predictCluster(payload);
      setPrediction(result);
      history.reload();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Prediksi cluster gagal diproses oleh backend.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-1 text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">
            Inference workspace
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            Simulasi Prediksi Cluster
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
            Masukkan 15 fitur perilaku pelanggan untuk memanggil{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">
              POST /api/clusters/predict
            </code>{" "}
            dan melihat segmen hasil model secara langsung.
          </p>
        </div>
        <Badge tone="bg-emerald-50 text-emerald-700">
          {summary.data ? `${summary.data.model.k} cluster · ${summary.data.model.type}` : "Memuat model…"}
        </Badge>
      </header>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_360px]">
        <SectionCard
          title="Input data pelanggan"
          description="Semua nilai dikirim sebagai JSON sesuai schema CustomerOrderInput di backend."
          action={<SlidersHorizontal size={18} className="text-slate-400" />}
        >
          {!auth.loading && (!auth.configured || !auth.user) && (
            <div className="mb-5 flex flex-wrap items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900">
              <div className="flex items-start gap-2">
                <ShieldAlert size={16} className="mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-bold">
                    {auth.configured
                      ? "Login diperlukan untuk prediksi"
                      : "Supabase Auth belum dikonfigurasi"}
                  </p>
                  <p className="mt-0.5 max-w-xl text-[11px] leading-5 text-amber-700">
                    {auth.configured
                      ? "Form tetap bisa diisi, tetapi tombol prediksi dan riwayat hanya aktif setelah masuk."
                      : "Isi NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY agar endpoint prediksi dapat diakses."}
                  </p>
                </div>
              </div>
              <Link
                href="/login"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-2.5 text-[11px] font-bold text-amber-800 transition hover:bg-amber-100"
              >
                <LogIn size={13} /> Masuk
              </Link>
            </div>
          )}

          <div className="mb-5 flex rounded-xl border border-slate-200 bg-slate-100 p-1" role="tablist" aria-label="Mode input prediksi">
            <button type="button" role="tab" aria-selected={mode === "manual"} onClick={() => setMode("manual")} className={`flex-1 rounded-lg px-3 py-2 text-xs font-bold transition ${mode === "manual" ? "bg-white text-indigo-700 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>
              Input Manual (1 Data)
            </button>
            <button type="button" role="tab" aria-selected={mode === "batch"} onClick={() => setMode("batch")} className={`flex-1 rounded-lg px-3 py-2 text-xs font-bold transition ${mode === "batch" ? "bg-white text-indigo-700 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>
              Upload File CSV (Batch)
            </button>
          </div>

          {mode === "manual" && <>
          <div className="mb-5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-slate-700">
                  Preset dari profil cluster
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Isi form otomatis dengan rata-rata numerik dan kategori dominan.
                </p>
              </div>
              {summary.loading && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                  <LoaderCircle size={13} className="animate-spin" /> Memuat
                  preset…
                </span>
              )}
            </div>

            {summary.error ? (
              <div className="mt-3">
                <InlineError
                  message={`Preset tidak tersedia karena ringkasan gagal dimuat (${summary.error.message}). Form tetap dapat diisi manual.`}
                />
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                {profiles.map((profile) => (
                  <button
                    key={profile.cluster_label}
                    type="button"
                    onClick={() => applyProfile(profile)}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-600 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{
                        backgroundColor: clusterColor(profile.cluster_label),
                      }}
                    />
                    C{profile.cluster_label} · {profile.cluster_name}
                  </button>
                ))}
                {!summary.loading && profiles.length === 0 && (
                  <span className="text-[11px] text-slate-400">
                    Belum ada profil cluster yang bisa dijadikan preset.
                  </span>
                )}
              </div>
            )}
          </div>

          <form onSubmit={submitOrder}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {NUMERIC_FIELDS.map((field) => (
                <label key={field.key} className="block">
                  <span className="mb-1.5 flex items-center justify-between gap-2 text-[11px] font-bold text-slate-600">
                    {field.label}
                    {field.hint && (
                      <span className="font-medium text-slate-400">
                        {field.hint}
                      </span>
                    )}
                  </span>
                  <input
                    type="number"
                    step={field.step}
                    min={field.min}
                    max={field.max}
                    value={form.numeric[field.key]}
                    onChange={(event) =>
                      updateNumeric(field.key, event.target.value)
                    }
                    readOnly={field.key === "total_order_value_usd"}
                    aria-describedby={
                      field.key === "total_order_value_usd"
                        ? "total-order-value-hint"
                        : undefined
                    }
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 read-only:bg-slate-50 read-only:text-slate-500"
                    required
                  />
                  {field.key === "total_order_value_usd" && (
                    <span
                      id="total-order-value-hint"
                      className="mt-1 block text-[10px] text-slate-400"
                    >
                      Otomatis dihitung dari harga item × jumlah item.
                    </span>
                  )}
                </label>
              ))}

              {CATEGORICAL_FIELDS.map((field) => (
                <label key={field.key} className="block">
                  <span className="mb-1.5 block text-[11px] font-bold text-slate-600">
                    {field.label}
                  </span>
                  <select
                    value={form.categorical[field.key]}
                    onChange={(event) =>
                      updateCategorical(field.key, event.target.value)
                    }
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
                  >
                     {field.options.map((option) => (
                       <option key={option.value} value={option.value}>
                         {option.label}
                       </option>
                     ))}
                  </select>
                </label>
              ))}
            </div>

            {error && (
              <div className="mt-4">
                <InlineError message={error} />
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 px-3 text-xs font-bold text-slate-600 transition hover:bg-slate-50"
              >
                <RefreshCw size={14} /> Reset
              </button>
              <button
                type="submit"
                disabled={
                  loading ||
                  auth.loading ||
                  !auth.configured ||
                  !auth.user
                }
                title={
                  auth.configured
                    ? auth.user
                      ? undefined
                      : "Masuk untuk menjalankan prediksi"
                    : "Supabase Auth belum dikonfigurasi"
                }
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <LoaderCircle size={15} className="animate-spin" />
                ) : (
                  <Play size={15} fill="currentColor" />
                )}
                {loading ? "Memprediksi…" : "Prediksi cluster"}
              </button>
            </div>
          </form>
          </>}

          {mode === "batch" && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-100 bg-indigo-50/60 p-4">
                <div>
                  <p className="text-xs font-bold text-slate-800">Format file CSV</p>
                  <p className="mt-1 text-[11px] leading-5 text-slate-500">Wajib memuat 15 kolom fitur. Setiap baris harus berisi angka dan kategori yang valid.</p>
                </div>
                <button type="button" onClick={downloadTemplate} className="inline-flex h-9 items-center gap-2 rounded-lg border border-indigo-200 bg-white px-3 text-xs font-bold text-indigo-700 transition hover:bg-indigo-50">
                  <Download size={14} /> Download Template CSV
                </button>
              </div>

              <form onSubmit={submitBatch} className="space-y-4">
                <label className="block">
                  <span className="mb-1.5 block text-[11px] font-bold text-slate-600">Pilih file .csv</span>
                  <input type="file" accept=".csv,text/csv" onChange={(event) => { setBatchFile(event.target.files?.[0] ?? null); setBatchResult(null); setBatchError(null); }} className="block w-full rounded-lg border border-slate-200 bg-white text-sm text-slate-600 file:mr-3 file:border-0 file:bg-slate-50 file:px-3 file:py-2.5 file:text-xs file:font-bold file:text-slate-700" />
                  {batchFile && <span className="mt-1 block text-[11px] text-slate-400">{batchFile.name} · {(batchFile.size / 1024).toFixed(1)} KB</span>}
                </label>
                {batchError && <InlineError message={batchError} />}
                <div className="flex justify-end border-t border-slate-100 pt-4">
                  <button type="submit" disabled={batchLoading || auth.loading || !auth.configured || !auth.user || !batchFile} className="inline-flex h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60">
                    {batchLoading ? <LoaderCircle size={15} className="animate-spin" /> : <Play size={15} fill="currentColor" />}
                    {batchLoading ? "Memproses batch…" : "Jalankan Prediksi Batch"}
                  </button>
                </div>
              </form>

              {batchResult && (
                <div className="space-y-5 border-t border-slate-100 pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">Ringkasan distribusi</h2>
                      <p className="mt-1 text-[11px] text-slate-500">{batchResult.valid_rows} dari {batchResult.raw_rows} baris berhasil diprediksi.</p>
                    </div>
                    <button type="button" onClick={downloadBatchResults} className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50">
                      <Download size={14} /> Download Hasil (.csv)
                    </button>
                  </div>
                  <BatchDistribution
                    batchResult={batchResult}
                    profiles={profiles}
                  />
                </div>
              )}
            </div>
          )}
        </SectionCard>

        <aside className="h-fit space-y-5 xl:sticky xl:top-7">
          <SectionCard
            title="Hasil prediksi"
            description="Respons langsung dari endpoint inferensi."
            action={<Sparkles size={18} className="text-slate-400" />}
          >
            {loading ? (
              <div className="flex min-h-[240px] flex-col items-center justify-center gap-3 text-center">
                <LoaderCircle size={26} className="animate-spin text-indigo-600" />
                <p className="text-sm font-bold text-slate-700">
                  Mengirim data ke model…
                </p>
                <p className="text-xs text-slate-400">
                  Backend sedang menghitung jarak ke centroid cluster.
                </p>
              </div>
            ) : prediction ? (
              <div className="space-y-4">
                <div
                  className="rounded-xl p-4 text-white"
                  style={{
                    backgroundColor: clusterColor(prediction.cluster_label),
                  }}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wide text-white/70">
                        Hasil prediksi
                      </p>
                      <p className="mt-1 text-base font-bold leading-6">
                        {prediction.cluster_name}
                      </p>
                    </div>
                    <CheckCircle2 size={22} className="shrink-0 text-white/90" />
                  </div>
                  {activeProfile && (
                    <p className="mt-3 text-xs font-semibold text-white/80">
                      {formatPercent(activeProfile.percentage)} dari populasi ·{" "}
                      {formatNumber(activeProfile.size)} pelanggan
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                    Rekomendasi bisnis
                  </p>
                  <p className="mt-1 text-sm font-bold leading-5 text-slate-900">
                    {prediction.recommendation_title}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-slate-600">
                    {prediction.recommendation_detail}
                  </p>
                  <p className="mt-2 text-[10px] font-semibold text-indigo-600">
                    {prediction.stakeholder_kpi}
                  </p>
                </div>

                {activeProfile && (
                  <>
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                        Kategori dominan
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {Object.entries(activeProfile.categorical_top).map(
                          ([key, top]) => (
                            <span
                              key={key}
                              className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-600"
                              title={`${featureLabel(key)}: ${formatPercent(top.share * 100)}`}
                            >
                              {featureLabel(key)}: {top.value}
                            </span>
                          ),
                        )}
                      </div>
                    </div>

                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                        Rata-rata profil cluster
                      </p>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        {profileKeyMetrics().map((key) => (
                          <StatTile
                            key={key}
                            label={featureLabel(key)}
                            value={formatMetricValue(
                              key,
                              activeProfile.numeric_means[key] ?? 0,
                            )}
                          />
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <EmptyState
                title="Belum ada prediksi"
                message="Isi form atau pilih preset cluster, lalu jalankan prediksi untuk melihat segmen pelanggan."
                className="min-h-[240px]"
              />
            )}
          </SectionCard>

          <SectionCard
            title="Catatan teknis"
            description="Kontrak input yang harus dipenuhi."
          >
            <div className="space-y-2 text-[11px] leading-5 text-slate-500">
              <p>
                <span className="font-bold text-slate-700">Endpoint:</span>{" "}
                POST /api/clusters/predict
              </p>
              <p>
                <span className="font-bold text-slate-700">Kategori:</span>{" "}
                Success/Failed, Internal_Fleet/Third_Party_Ground/Third_Party_Air,
                Urban/Suburban/Rural, Clothing/Home/Electronics/Toys/Groceries.
              </p>
              <p>
                <span className="font-bold text-slate-700">Rate:</span> return
                rate dan fraud rate memakai skala 0–1.
              </p>
              {summary.data && (
                <p>
                  <span className="font-bold text-slate-700">Model:</span>{" "}
                  {summary.data.model.type} · k={summary.data.model.k} ·{" "}
                  {summary.data.model.n_features} fitur
                </p>
              )}
            </div>
          </SectionCard>
        </aside>
      </div>

      <div className="mt-5">
        <SectionCard
          title="Riwayat prediksi"
            description="Filter dan urutkan hingga 100 prediksi terbaru yang tersedia dari akun ini."
          action={
            <div className="flex items-center gap-2">
              <History size={16} className="text-slate-400" />
              <button
                type="button"
                onClick={history.reload}
                disabled={history.loading || !auth.user}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-[11px] font-bold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <RefreshCw
                  size={13}
                  className={history.loading ? "animate-spin" : ""}
                />
                Refresh
              </button>
            </div>
          }
        >
          {!auth.configured ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-800">
              Riwayat membutuhkan Supabase Auth. Isi{" "}
              <code>NEXT_PUBLIC_SUPABASE_URL</code> dan{" "}
              <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> di{" "}
              <code>frontend/.env.local</code>.
            </div>
          ) : auth.loading ? (
            <div className="flex min-h-[120px] items-center justify-center gap-2 text-xs font-semibold text-slate-400">
              <LoaderCircle size={15} className="animate-spin" /> Memeriksa
              sesi…
            </div>
          ) : !auth.user ? (
            <div className="flex min-h-[120px] flex-col items-center justify-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-5 text-center">
              <p className="text-xs font-bold text-slate-700">
                Masuk untuk melihat riwayat prediksi
              </p>
              <p className="max-w-md text-[11px] leading-5 text-slate-400">
                Riwayat difilter berdasarkan akun yang sedang login. Dashboard
                dan eksplorasi cluster tetap dapat diakses tanpa akun.
              </p>
              <Link
                href="/login"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-[11px] font-bold text-white transition hover:bg-indigo-700"
              >
                <LogIn size={13} /> Masuk
              </Link>
            </div>
          ) : (
            <>
              {history.error && (
                <InlineError
                  message={`Gagal memuat riwayat prediksi: ${history.error.message}`}
                />
              )}

              {history.data && !history.data.database_enabled ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-800">
                  Riwayat prediksi membutuhkan <code>DATABASE_URL</code>. Selama
                  database belum dikonfigurasi, prediksi tetap berjalan dan data
                  dashboard tetap dibaca dari CSV lokal.
                </div>
              ) : history.loading && !history.data ? (
                <div className="flex min-h-[120px] items-center justify-center gap-2 text-xs font-semibold text-slate-400">
                  <LoaderCircle size={15} className="animate-spin" /> Memuat
                  riwayat…
                </div>
              ) : history.data && history.data.items.length > 0 ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                    <label className="text-[11px] font-semibold text-slate-600">Cluster
                      <select value={historyCluster} onChange={(event) => { setHistoryCluster(event.target.value); setHistoryPage(1); }} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs">
                        <option value="all">Semua cluster</option>{profiles.map((profile) => <option key={profile.cluster_label} value={profile.cluster_label}>{profile.cluster_name}</option>)}
                      </select>
                    </label>
                    <label className="text-[11px] font-semibold text-slate-600">Kategori
                      <select value={historyCategory} onChange={(event) => { setHistoryCategory(event.target.value); setHistoryPage(1); }} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs">
                        <option value="all">Semua kategori</option>{CATEGORICAL_FIELDS.find((field) => field.key === "product_category")?.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                      </select>
                    </label>
                    <label className="text-[11px] font-semibold text-slate-600">Lokasi
                      <select value={historyLocation} onChange={(event) => { setHistoryLocation(event.target.value); setHistoryPage(1); }} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs">
                        <option value="all">Semua lokasi</option>{CATEGORICAL_FIELDS.find((field) => field.key === "location_type")?.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                      </select>
                    </label>
                    <label className="text-[11px] font-semibold text-slate-600">Order minimum (USD)
                      <input type="number" min="0" value={historyMinOrder} onChange={(event) => { setHistoryMinOrder(event.target.value); setHistoryPage(1); }} placeholder="Tanpa batas" className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 text-xs" />
                    </label>
                    <label className="text-[11px] font-semibold text-slate-600">Order maksimum (USD)
                      <input type="number" min="0" value={historyMaxOrder} onChange={(event) => { setHistoryMaxOrder(event.target.value); setHistoryPage(1); }} placeholder="Tanpa batas" className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 text-xs" />
                    </label>
                    <label className="text-[11px] font-semibold text-slate-600">Urutkan
                      <select value={historySort} onChange={(event) => { setHistorySort(event.target.value as typeof historySort); setHistoryPage(1); }} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs">
                        <option value="newest">Waktu: terbaru</option><option value="oldest">Waktu: terlama</option><option value="order-desc">Order: terbesar</option><option value="order-asc">Order: terkecil</option>
                      </select>
                    </label>
                  </div>
                  {history.data.total > history.data.items.length && <p className="text-[11px] text-amber-700">Filter dan urutan hanya mencakup 100 data terbaru. Terdapat {history.data.total - history.data.items.length} riwayat yang lebih lama dan belum dimuat.</p>}
                  <div className="overflow-x-auto">
                  <table className="min-w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                        <th className="px-2 py-2">Waktu</th>
                        <th className="px-2 py-2">Cluster</th>
                        <th className="px-2 py-2">Rekomendasi bisnis</th>
                        <th className="px-2 py-2">Kategori</th>
                        <th className="px-2 py-2">Nilai order</th>
                        <th className="px-2 py-2">Lokasi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedHistory.map((item) => (
                        <tr
                          key={item.id}
                          className="border-b border-slate-50 last:border-0"
                        >
                          <td className="whitespace-nowrap px-2 py-3 text-slate-500">
                            {formatDate(item.created_at)}
                          </td>
                          <td className="whitespace-nowrap px-2 py-3">
                            <span className="inline-flex items-center gap-2 font-semibold text-slate-700">
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{
                                  backgroundColor: clusterColor(item.cluster_id),
                                }}
                              />
                              {item.cluster_name}
                            </span>
                          </td>
                          <td className="min-w-[280px] px-2 py-3 align-top">
                            <p className="font-bold text-slate-700">
                              {item.recommendation_title ?? "Rekomendasi bisnis"}
                            </p>
                            <p className="mt-0.5 leading-5 text-slate-500">
                              {item.recommendation_detail ??
                                item.recommendation ??
                                "—"}
                            </p>
                            {item.stakeholder_kpi && (
                              <p className="mt-1 text-[10px] font-semibold text-indigo-600">
                                {item.stakeholder_kpi}
                              </p>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-2 py-3 text-slate-500">
                            {categoricalLabel(
                              "product_category",
                              item.input.product_category,
                            )}
                          </td>
                          <td className="whitespace-nowrap px-2 py-3 text-slate-500">
                            {formatCurrency(item.input.total_order_value_usd)}
                          </td>
                          <td className="whitespace-nowrap px-2 py-3 text-slate-500">
                            {categoricalLabel(
                              "location_type",
                              item.input.location_type,
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <p className="text-[11px] text-slate-500">{filteredHistory.length} hasil · Halaman {Math.min(historyPage, historyPageCount)} dari {historyPageCount}</p>
                      <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-600">
                        Baris per halaman
                        <select
                          value={historyPageSize}
                          onChange={(event) => {
                            setHistoryPageSize(Number(event.target.value));
                            setHistoryPage(1);
                          }}
                          className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-[11px]"
                        >
                          {[10, 25, 50, 100].map((pageSize) => (
                            <option key={pageSize} value={pageSize}>
                              {pageSize}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => setHistoryPage((page) => Math.max(1, page - 1))} disabled={historyPage <= 1} className="h-8 rounded-lg border border-slate-200 px-3 text-[11px] font-semibold disabled:opacity-40">Sebelumnya</button>
                      <button type="button" onClick={() => setHistoryPage((page) => Math.min(historyPageCount, page + 1))} disabled={historyPage >= historyPageCount} className="h-8 rounded-lg border border-slate-200 px-3 text-[11px] font-semibold disabled:opacity-40">Berikutnya</button>
                    </div>
                  </div>
                </div>
              ) : (
                <EmptyState
                  title={history.data?.items.length ? "Tidak ada hasil sesuai filter" : "Belum ada riwayat"}
                  message={history.data?.items.length ? "Ubah atau reset filter untuk melihat riwayat lainnya." : "Jalankan prediksi pertama untuk mulai mencatat riwayat ke database."}
                  className="min-h-[120px]"
                />
              )}
            </>
          )}
        </SectionCard>
      </div>
    </div>
  );
}

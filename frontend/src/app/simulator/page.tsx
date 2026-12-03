"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import {
  CheckCircle2,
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
import { predictCluster } from "@/lib/api";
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
  { key: "item_price_usd", label: "Harga item (USD)", step: "0.01", min: 0 },
  {
    key: "quantity",
    label: "Jumlah item",
    step: "0.01",
    min: 0,
  },
  {
    key: "total_order_value_usd",
    label: "Nilai pesanan (USD)",
    step: "0.01",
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
    step: "0.1",
    min: 0,
    max: 5,
    hint: "0–5",
  },
  {
    key: "actual_delivery_days",
    label: "Durasi pengiriman (hari)",
    step: "0.1",
    min: 0,
  },
  {
    key: "delivery_delay_days",
    label: "Keterlambatan (hari)",
    step: "0.1",
  },
  {
    key: "shipping_distance_km",
    label: "Jarak pengiriman (km)",
    step: "0.1",
    min: 0,
  },
  {
    key: "package_weight_kg",
    label: "Berat paket (kg)",
    step: "0.01",
    min: 0,
  },
  {
    key: "account_age_months",
    label: "Usia akun (bulan)",
    step: "0.1",
    min: 0,
  },
];

const CATEGORICAL_FIELDS: {
  key: CategoricalKey;
  label: string;
  options: string[];
}[] = [
  {
    key: "payment_status",
    label: "Status pembayaran",
    options: ["Success", "Failed"],
  },
  {
    key: "carrier_type",
    label: "Tipe kurir",
    options: ["Internal_Fleet", "Third_Party_Ground", "Third_Party_Air"],
  },
  {
    key: "location_type",
    label: "Tipe lokasi",
    options: ["Urban", "Suburban", "Rural"],
  },
  {
    key: "product_category",
    label: "Kategori produk",
    options: ["Clothing", "Home", "Electronics", "Toys", "Groceries"],
  },
];

function createDefaultForm(): FormValues {
  return {
    numeric: {
      item_price_usd: "120",
      quantity: "2",
      total_order_value_usd: "240",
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

function formFromProfile(profile: ClusterProfile): FormValues {
  const numeric = {} as Record<NumericKey, string>;

  for (const field of NUMERIC_FIELDS) {
    numeric[field.key] = toInputValue(profile.numeric_means[field.key]);
  }

  const categorical = {} as Record<CategoricalKey, string>;
  for (const field of CATEGORICAL_FIELDS) {
    const top = profile.categorical_top[field.key]?.value;
    categorical[field.key] = field.options.includes(top ?? "")
      ? (top as string)
      : field.options[0];
  }

  return { numeric, categorical };
}

function buildPayload(form: FormValues): {
  payload: CustomerOrderInput | null;
  error: string | null;
} {
  const numeric = {} as Record<NumericKey, number>;

  for (const field of NUMERIC_FIELDS) {
    const value = Number(form.numeric[field.key]);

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
  const history = usePredictionHistory(20, auth.user?.id ?? null);
  const [form, setForm] = useState<FormValues>(createDefaultForm);
  const [prediction, setPrediction] = useState<ClusterPredictionResponse | null>(
    null,
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  function updateNumeric(key: NumericKey, value: string) {
    setForm((current) => ({
      ...current,
      numeric: { ...current.numeric, [key]: value },
    }));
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
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
                    required
                  />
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
                      <option key={option} value={option}>
                        {option}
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
                        Cluster {prediction.cluster_label}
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
          description="20 prediksi terbaru dari endpoint GET /api/clusters/predictions."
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
                <div className="overflow-x-auto">
                  <table className="min-w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                        <th className="px-2 py-2">Waktu</th>
                        <th className="px-2 py-2">Cluster</th>
                        <th className="px-2 py-2">Persona</th>
                        <th className="px-2 py-2">Kategori</th>
                        <th className="px-2 py-2">Nilai order</th>
                        <th className="px-2 py-2">Lokasi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {history.data.items.map((item) => (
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
                              C{item.cluster_id}
                            </span>
                          </td>
                          <td className="min-w-[180px] px-2 py-3 font-medium text-slate-700">
                            {item.cluster_name}
                          </td>
                          <td className="whitespace-nowrap px-2 py-3 text-slate-500">
                            {item.input.product_category}
                          </td>
                          <td className="whitespace-nowrap px-2 py-3 text-slate-500">
                            {formatCurrency(item.input.total_order_value_usd)}
                          </td>
                          <td className="whitespace-nowrap px-2 py-3 text-slate-500">
                            {item.input.location_type}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyState
                  title="Belum ada riwayat"
                  message="Jalankan prediksi pertama untuk mulai mencatat riwayat ke database."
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

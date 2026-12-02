"use client";

import { ChangeEvent, DragEvent, FormEvent, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  LoaderCircle,
  Play,
  RefreshCw,
  UploadCloud,
  UserRound,
  UsersRound,
  WandSparkles,
} from "lucide-react";
import { apiFetch, getApiUrl } from "@/lib/api";

interface OrderInput {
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

interface PredictResponse {
  cluster_id: number;
  persona_name: string;
  decision_rule_path: string;
  recommendation: string;
  profile?: { persona: string; size_percent?: number };
}

interface BatchPrediction {
  row: number;
  cluster_id: number;
  persona_name: string;
  recommendation: string;
}

interface BatchResponse {
  raw_rows: number;
  valid_rows: number;
  invalid_rows: number;
  invalid_reasons: Record<string, number>;
  cluster_distribution: Record<string, number>;
  results: BatchPrediction[];
}

const defaultOrder: OrderInput = {
  item_price_usd: 120,
  quantity: 2,
  total_order_value_usd: 240,
  return_rate: 0.08,
  fraud_rate: 0.02,
  customer_review_score: 4.3,
  actual_delivery_days: 4,
  delivery_delay_days: 0.5,
  shipping_distance_km: 300,
  package_weight_kg: 4,
  account_age_months: 18,
  payment_status: "Completed",
  carrier_type: "Standard",
  location_type: "Urban",
  product_category: "Clothing",
};

const presets: { label: string; cluster: number; values: OrderInput }[] = [
  { label: "Budget Everyday", cluster: 0, values: { ...defaultOrder, item_price_usd: 69.38, quantity: 2, total_order_value_usd: 138.76, return_rate: 0.05, fraud_rate: 0.01, customer_review_score: 4.69, actual_delivery_days: 3.4, delivery_delay_days: 0.4, shipping_distance_km: 220, package_weight_kg: 2.65, product_category: "Clothing", location_type: "Urban" } },
  { label: "Bulk Grocery", cluster: 1, values: { ...defaultOrder, item_price_usd: 26.97, quantity: 6, total_order_value_usd: 161.82, return_rate: 0.04, fraud_rate: 0.01, customer_review_score: 4.57, actual_delivery_days: 3.8, delivery_delay_days: 0.76, shipping_distance_km: 280, package_weight_kg: 11.19, product_category: "Groceries", location_type: "Suburban" } },
  { label: "High-Value", cluster: 2, values: { ...defaultOrder, item_price_usd: 719.75, quantity: 2, total_order_value_usd: 1439.5, return_rate: 0.07, fraud_rate: 0.08, customer_review_score: 4.41, actual_delivery_days: 5, delivery_delay_days: 1.12, shipping_distance_km: 520, package_weight_kg: 14.43, payment_status: "Completed", carrier_type: "Premium", product_category: "Electronics", location_type: "Suburban" } },
  { label: "At-Risk Rural", cluster: 3, values: { ...defaultOrder, item_price_usd: 124.6, quantity: 1, total_order_value_usd: 124.6, return_rate: 0.27, fraud_rate: 0.04, customer_review_score: 3.27, actual_delivery_days: 6.92, delivery_delay_days: 3.94, shipping_distance_km: 980, package_weight_kg: 5.8, carrier_type: "Standard", location_type: "Rural", product_category: "Home" } },
];

const numericFields: { key: keyof OrderInput; label: string; step: string }[] = [
  { key: "item_price_usd", label: "Item price (USD)", step: "0.01" },
  { key: "quantity", label: "Quantity", step: "1" },
  { key: "total_order_value_usd", label: "Total order value", step: "0.01" },
  { key: "return_rate", label: "Return rate", step: "0.01" },
  { key: "fraud_rate", label: "Fraud rate", step: "0.01" },
  { key: "customer_review_score", label: "Review score", step: "0.1" },
  { key: "actual_delivery_days", label: "Actual delivery days", step: "0.1" },
  { key: "delivery_delay_days", label: "Delivery delay days", step: "0.1" },
  { key: "shipping_distance_km", label: "Shipping distance (km)", step: "1" },
  { key: "package_weight_kg", label: "Package weight (kg)", step: "0.1" },
  { key: "account_age_months", label: "Account age (months)", step: "1" },
];

const categoricalFields: { key: keyof OrderInput; label: string; options: string[] }[] = [
  { key: "payment_status", label: "Payment status", options: ["Completed", "Pending", "Failed", "Refunded"] },
  { key: "carrier_type", label: "Carrier type", options: ["Standard", "Express", "Premium", "Economy"] },
  { key: "location_type", label: "Location type", options: ["Urban", "Suburban", "Rural"] },
  { key: "product_category", label: "Product category", options: ["Clothing", "Groceries", "Electronics", "Home", "Toys", "Sports", "Books"] },
];

export default function SimulatorPage() {
  const [tab, setTab] = useState<"single" | "batch">("single");
  const [order, setOrder] = useState<OrderInput>(defaultOrder);
  const [prediction, setPrediction] = useState<PredictResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [batchFile, setBatchFile] = useState<File | null>(null);
  const [batchLoading, setBatchLoading] = useState(false);
  const [batchResult, setBatchResult] = useState<BatchResponse | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function updateNumeric(key: keyof OrderInput, value: string) {
    setOrder((current) => ({ ...current, [key]: Number(value) }));
  }

  async function submitOrder(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setPrediction(null);
    try {
      const result = await apiFetch<PredictResponse>("/api/predict", {
        method: "POST",
        body: JSON.stringify(order),
      });
      setPrediction(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Prediction request failed");
    } finally {
      setLoading(false);
    }
  }

  async function uploadBatch(file: File) {
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setError("Please upload a CSV file.");
      return;
    }
    setBatchFile(file);
    setBatchLoading(true);
    setBatchResult(null);
    setError("");
    const form = new FormData();
    form.append("file", file);
    try {
      const response = await fetch(`${getApiUrl()}/api/predict-batch`, { method: "POST", body: form });
      if (!response.ok) throw new Error(`Batch prediction failed (${response.status})`);
      setBatchResult(await response.json() as BatchResponse);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to process the CSV");
    } finally {
      setBatchLoading(false);
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) void uploadBatch(file);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void uploadBatch(file);
  }

  function downloadResults() {
    if (!batchResult) return;
    const header = ["row", "cluster_id", "persona_name", "recommendation"];
    const rows = batchResult.results.map((item) => [item.row, item.cluster_id, item.persona_name, item.recommendation]);
    const csv = [header, ...rows].map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "cluster_predictions.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto max-w-[1500px] px-8 py-7">
      <header className="mb-7 flex items-end justify-between">
        <div>
          <p className="mb-1 text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">Inference workspace</p>
          <h1 className="text-3xl font-bold tracking-tight text-slate-950">Simulator prediksi</h1>
          <p className="mt-2 text-sm text-slate-500">Uji satu pesanan atau klasifikasikan banyak pelanggan sekaligus</p>
        </div>
        <div className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-500">FastAPI · K-Means OHE</div>
      </header>

      <div className="mb-5 inline-flex rounded-xl border border-slate-200 bg-white p-1">
        <button type="button" onClick={() => setTab("single")} className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-bold transition ${tab === "single" ? "bg-indigo-600 text-white shadow-sm" : "text-slate-500 hover:text-slate-900"}`}>
          <UserRound size={16} /> Single Order
        </button>
        <button type="button" onClick={() => setTab("batch")} className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-bold transition ${tab === "batch" ? "bg-indigo-600 text-white shadow-sm" : "text-slate-500 hover:text-slate-900"}`}>
          <UsersRound size={16} /> Batch CSV Upload
        </button>
      </div>

      {tab === "single" ? (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_340px]">
          <form onSubmit={submitOrder} className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Input pesanan</h2>
                <p className="mt-1 text-xs text-slate-400">15 fitur perilaku &amp; logistik</p>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                {presets.map((preset) => (
                  <button key={preset.cluster} type="button" title={`Load Cluster ${preset.cluster} example`} onClick={() => { setOrder(preset.values); setPrediction(null); }} className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-600 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700">
                    <WandSparkles size={12} /> {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {numericFields.map((field) => (
                <label key={field.key} className="block">
                  <span className="mb-1.5 block text-[11px] font-bold text-slate-600">{field.label}</span>
                  <input
                    type="number"
                    step={field.step}
                    value={order[field.key] as number}
                    onChange={(event) => updateNumeric(field.key, event.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
                    required
                  />
                </label>
              ))}
              {categoricalFields.map((field) => (
                <label key={field.key} className="block">
                  <span className="mb-1.5 block text-[11px] font-bold text-slate-600">{field.label}</span>
                  <select
                    value={order[field.key] as string}
                    onChange={(event) => setOrder((current) => ({ ...current, [field.key]: event.target.value }))}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
                  >
                    {field.options.map((option) => <option key={option} value={option}>{option}</option>)}
                  </select>
                </label>
              ))}
            </div>

            {error && <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-semibold text-rose-700"><AlertCircle size={15} />{error}</div>}

            <div className="mt-5 flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
              <button type="button" onClick={() => { setOrder(defaultOrder); setPrediction(null); setError(""); }} className="flex h-10 items-center gap-2 rounded-lg border border-slate-200 px-3 text-xs font-bold text-slate-600 hover:bg-slate-50"><RefreshCw size={14} />Reset</button>
              <button type="submit" disabled={loading} className="flex h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60">
                {loading ? <LoaderCircle size={15} className="animate-spin" /> : <Play size={15} fill="currentColor" />} Prediksi klaster
              </button>
            </div>
          </form>

          <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-5 xl:sticky xl:top-7">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Hasil prediksi</p>
            {prediction ? (
              <div className="mt-4">
                <div className="flex items-center gap-3 rounded-xl border border-emerald-100 bg-emerald-50 p-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500 text-white"><CheckCircle2 size={20} /></div>
                  <div>
                    <p className="text-[10px] font-bold uppercase text-emerald-600">Cluster {prediction.cluster_id}</p>
                    <p className="text-sm font-bold leading-5 text-slate-900">{prediction.persona_name}</p>
                  </div>
                </div>
                {prediction.profile?.size_percent !== undefined && <div className="mt-4 rounded-xl border border-slate-200 p-3"><p className="text-[10px] font-bold uppercase text-slate-400">Ukuran klaster</p><p className="mt-1 text-2xl font-bold text-slate-950">{prediction.profile.size_percent}%</p></div>}
                <div className="mt-4">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Jalur keputusan</p>
                  <p className="mt-2 rounded-lg bg-slate-50 p-3 text-[11px] leading-5 text-slate-600">{prediction.decision_rule_path}</p>
                </div>
                <div className="mt-4 border-t border-slate-100 pt-4">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Rekomendasi</p>
                  <p className="mt-2 text-xs leading-5 text-slate-700">{prediction.recommendation}</p>
                </div>
              </div>
            ) : (
              <div className="flex min-h-[300px] flex-col items-center justify-center text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400"><UserRound size={22} /></div>
                <p className="mt-3 text-sm font-bold text-slate-700">Belum ada prediksi</p>
                <p className="mt-1 max-w-[220px] text-xs leading-5 text-slate-400">Pilih preset demo atau isi form, lalu jalankan prediksi.</p>
              </div>
            )}
          </aside>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[360px_1fr]">
          <article className="h-fit rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-base font-bold text-slate-900">Unggah file CSV</h2>
            <p className="mt-1 text-xs text-slate-400">Wajib memuat 15 kolom fitur model</p>
            <div
              onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`mt-4 flex min-h-[220px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-5 text-center transition ${dragging ? "border-indigo-400 bg-indigo-50" : "border-slate-200 bg-slate-50 hover:border-indigo-300 hover:bg-indigo-50/40"}`}
            >
              <input ref={fileInputRef} type="file" accept=".csv,text/csv" onChange={handleFileChange} className="hidden" />
              {batchLoading ? <LoaderCircle size={28} className="animate-spin text-indigo-600" /> : <UploadCloud size={30} className="text-indigo-500" />}
              <p className="mt-3 text-sm font-bold text-slate-700">{batchLoading ? "Memproses CSV..." : "Tarik & lepas CSV di sini"}</p>
              <p className="mt-1 text-xs text-slate-400">atau klik untuk memilih file</p>
              {batchFile && <p className="mt-3 max-w-full truncate rounded-full bg-white px-3 py-1 text-[11px] font-bold text-slate-600">{batchFile.name}</p>}
            </div>

            {batchResult && (
              <div className="mt-4 grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-slate-200 p-3 text-center"><p className="text-lg font-bold text-slate-900">{batchResult.raw_rows}</p><p className="text-[10px] font-bold text-slate-400">RAW</p></div>
                <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-center"><p className="text-lg font-bold text-emerald-700">{batchResult.valid_rows}</p><p className="text-[10px] font-bold text-emerald-600">VALID</p></div>
                <div className="rounded-xl border border-rose-100 bg-rose-50 p-3 text-center"><p className="text-lg font-bold text-rose-700">{batchResult.invalid_rows}</p><p className="text-[10px] font-bold text-rose-600">INVALID</p></div>
              </div>
            )}
            {error && <div className="mt-3 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700"><AlertCircle size={14} />{error}</div>}
          </article>

          <article className="min-h-[420px] rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-start justify-between">
              <div><h2 className="text-base font-bold text-slate-900">Ringkasan hasil klasterisasi</h2><p className="mt-1 text-xs text-slate-400">Distribusi dan detail prediksi per baris</p></div>
              {batchResult && <button type="button" onClick={downloadResults} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"><Download size={14} />Download CSV</button>}
            </div>

            {!batchResult ? (
              <div className="flex min-h-[340px] flex-col items-center justify-center text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-400"><FileSpreadsheet size={22} /></div>
                <p className="mt-3 text-sm font-bold text-slate-700">Belum ada hasil batch</p>
                <p className="mt-1 text-xs text-slate-400">Unggah file untuk melihat ringkasan dan tabel hasil.</p>
              </div>
            ) : (
              <>
                <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[0, 1, 2, 3].map((cluster) => (
                    <div key={cluster} className="rounded-xl border border-slate-200 p-3">
                      <p className="text-[10px] font-bold uppercase text-slate-400">Cluster {cluster}</p>
                      <p className="mt-1 text-xl font-bold text-slate-900">{batchResult.cluster_distribution[String(cluster)] ?? 0}</p>
                    </div>
                  ))}
                </div>

                {Object.keys(batchResult.invalid_reasons).length > 0 && (
                  <div className="mt-4 rounded-xl border border-amber-100 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    <span className="font-bold">Alasan invalid:</span> {Object.entries(batchResult.invalid_reasons).map(([reason, count]) => `${reason} (${count})`).join(" · ")}
                  </div>
                )}

                <div className="mt-4 max-h-[420px] overflow-auto rounded-xl border border-slate-200">
                  <table className="w-full min-w-[620px] text-left text-xs">
                    <thead className="sticky top-0 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-400">
                      <tr><th className="px-4 py-3 font-bold">Row</th><th className="px-4 py-3 font-bold">Cluster</th><th className="px-4 py-3 font-bold">Persona</th><th className="px-4 py-3 font-bold">Recommendation</th></tr>
                    </thead>
                    <tbody>
                      {batchResult.results.map((item) => (
                        <tr key={`${item.row}-${item.cluster_id}`} className="border-t border-slate-100">
                          <td className="px-4 py-3 font-semibold text-slate-500">#{item.row}</td>
                          <td className="px-4 py-3"><span className="rounded-full bg-indigo-50 px-2 py-1 font-bold text-indigo-700">C{item.cluster_id}</span></td>
                          <td className="px-4 py-3 font-bold text-slate-800">{item.persona_name}</td>
                          <td className="max-w-[330px] px-4 py-3 leading-5 text-slate-500">{item.recommendation}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {batchResult.results.length === 0 && <p className="p-8 text-center text-xs text-slate-400">Tidak ada baris valid untuk diprediksi.</p>}
                </div>
              </>
            )}
          </article>
        </div>
      )}
    </div>
  );
}

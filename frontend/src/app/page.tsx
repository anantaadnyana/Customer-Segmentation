"use client";

import {
  Boxes,
  Database,
  Gauge,
  Layers3,
  RefreshCw,
  Shuffle,
  Users,
  Wallet,
  Tag,
  Truck,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";
import {
  CategoricalComparisonChart,
  ClusterDistributionChart,
  ModelCandidatesChart,
  NumericComparisonChart,
} from "@/components/cluster-charts";
import {
  Badge,
  ErrorState,
  InlineError,
  KpiCard,
  LoadingState,
  SectionCard,
  StatTile,
} from "@/components/ui";
import {
  clusterColor,
  formatDate,
  formatNumber,
  formatPercent,
} from "@/lib/format";
import { useClusterSummary } from "@/lib/use-cluster-summary";

export default function Home() {
  const { data, error, loading, reload } = useClusterSummary();

  if (loading && !data) {
    return (
      <div className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
        <LoadingState label="Memuat ringkasan klaster dari backend…" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
        <ErrorState
          title="Ringkasan klaster gagal dimuat"
          message={error.message}
          onRetry={reload}
        />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
        <ErrorState
          title="Data tidak tersedia"
          message="Backend mengembalikan respons kosong untuk /api/clusters/summary."
          onRetry={reload}
        />
      </div>
    );
  }

  const { model, evaluation, selection, feature_schema: featureSchema } = data;
  const manual = evaluation.manual;
  const kpis = data.kpis?.overall;
  const totalCustomers =
    model.n_customers ||
    data.clusters.reduce((total, cluster) => total + cluster.size, 0);
  const totalRows =
    featureSchema.matrix_shape?.[0] ??
    (Object.values(data.cluster_distribution.counts).reduce(
      (total, count) => total + count,
      0,
    ) ||
      totalCustomers);

  return (
    <div className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-1 text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">
            Analytics overview
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            Customer Segmentation
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
            Ringkasan KPI, evaluasi model manual, dan karakteristik cluster dari
            artefak backend K-Prototypes.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="bg-indigo-50 text-indigo-700">
            {model.type} · k={model.k}
          </Badge>
          <Badge>{formatDate(data.generated_at)}</Badge>
          <button
            type="button"
            onClick={reload}
            disabled={loading}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw
              size={14}
              className={loading ? "animate-spin" : undefined}
            />
            Refresh
          </button>
        </div>
      </header>

      {error && (
        <div className="mb-5">
          <InlineError
            message={`Gagal memperbarui data (${error.message}). Menampilkan snapshot terakhir yang berhasil dimuat.`}
          />
        </div>
      )}

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total Customer Bersih"
          value={formatNumber(totalCustomers)}
          detail={`${formatNumber(totalRows)} baris data siap analisis`}
          icon={Users}
          tone="bg-indigo-50 text-indigo-600"
          badge="Dataset"
        />
        <KpiCard
          label="Cluster Optimal"
          value={`${selection.selected_k ?? model.k}`}
          detail={`${selection.selected_model} · ${model.input_format}`}
          icon={Boxes}
          tone="bg-amber-50 text-amber-600"
          badge="Model"
        />
        <KpiCard
          label="Skor Evaluasi Manual"
          value={manual.gower_silhouette.toFixed(4)}
          detail="Gower silhouette (precomputed)"
          icon={Gauge}
          tone="bg-emerald-50 text-emerald-600"
          badge="Quality"
        />
        <KpiCard
          label="ARI vs Segmen Lama"
          value={manual.adjusted_rand_index_vs_old_segment.toFixed(4)}
          detail="Mendekati 0 berarti cluster independen"
          icon={Shuffle}
          tone="bg-violet-50 text-violet-600"
          badge="Independence"
        />
      </section>

      <section className="mt-5">
        <SectionCard
          title="Rekomendasi Strategi Bisnis per Segmen"
          description="Matriks tindakan operasional dan target KPI untuk setiap klaster hasil model."
        >
          {data.clusters.some((cluster) => cluster.recommendation) ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {[...data.clusters]
                .sort((a, b) => a.cluster_label - b.cluster_label)
                .map((cluster) => {
                  const recommendation = cluster.recommendation;
                  if (!recommendation) return null;
                  return (
                    <article
                      key={cluster.cluster_label}
                      className="rounded-xl border border-slate-200 bg-white p-4"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{
                            backgroundColor: clusterColor(cluster.cluster_label),
                          }}
                        />
                        <p className="text-xs font-bold text-slate-700">
                          C{cluster.cluster_label} · {cluster.cluster_name}
                        </p>
                      </div>
                      <p className="mt-2 text-xs font-bold text-indigo-700">
                        {recommendation.title}
                      </p>
                      <p className="mt-1 text-xs leading-5 text-slate-600">
                        {recommendation.detail}
                      </p>
                      <p className="mt-2 border-t border-slate-100 pt-2 text-[10px] font-semibold leading-4 text-slate-500">
                        {recommendation.stakeholder_kpi}
                      </p>
                    </article>
                  );
                })}
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              Rekomendasi bisnis belum tersedia pada ringkasan klaster.
            </p>
          )}
        </SectionCard>
      </section>

      {kpis && (
        <section className="mt-5">
          <SectionCard
            title="Tujuh KPI Bisnis"
            description={`Dihitung dari ${formatNumber(kpis.sample_size)} baris data bersih. Nilai tingkat di atas ditampilkan dalam persen.`}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <KpiCard
                label="Total Nilai Penjualan (GMV)"
                value={`$${formatNumber(kpis.kpi_01_gmv.total, 2)}`}
                detail={`AOV: $${formatNumber(kpis.kpi_01_gmv.aov, 2)}`}
                icon={Wallet}
                tone="bg-emerald-50 text-emerald-600"
                badge="Penjualan"
              />
              <KpiCard
                label="Median Nilai Pesanan"
                value={`$${formatNumber(kpis.kpi_02_mov.median, 2)}`}
                detail={`IQR: $${formatNumber(kpis.kpi_02_mov.q1, 2)} – $${formatNumber(kpis.kpi_02_mov.q3, 2)}`}
                icon={Tag}
                tone="bg-blue-50 text-blue-600"
                badge="Median order"
              />
              <KpiCard
                label="Rata-rata Tingkat Diskon"
                value={formatPercent(kpis.kpi_03_discount_rate.mean)}
                detail={`Median: ${formatPercent(kpis.kpi_03_discount_rate.median)}`}
                icon={Tag}
                tone="bg-amber-50 text-amber-600"
                badge="Diskon"
              />
              <KpiCard
                label="Pengiriman Tepat Waktu"
                value={formatPercent(kpis.kpi_04_otdr)}
                detail="Pengiriman berstatus On Time"
                icon={Truck}
                tone="bg-cyan-50 text-cyan-600"
                badge="Ketepatan kirim"
              />
              <KpiCard
                label="Rata-rata Keterlambatan Kirim"
                value={`${formatNumber(kpis.kpi_05_avg_delay.mean, 2)} hari`}
                detail={`Median: ${formatNumber(kpis.kpi_05_avg_delay.median, 2)} hari`}
                icon={Truck}
                tone="bg-violet-50 text-violet-600"
                badge="Durasi"
              />
              <KpiCard
                label="Tingkat Pengembalian Pesanan"
                value={formatPercent(kpis.kpi_06_return_rate)}
                detail="Pesanan dengan produk dikembalikan"
                icon={RotateCcw}
                tone="bg-rose-50 text-rose-600"
                badge="Retur"
              />
              <KpiCard
                label="Tingkat Fraud Pesanan"
                value={formatPercent(kpis.kpi_07_fraud_rate.fraud_rate)}
                detail={`Pembayaran gagal: ${formatPercent(kpis.kpi_07_fraud_rate.payment_failure_rate)}`}
                icon={ShieldAlert}
                tone="bg-red-50 text-red-600"
                badge="Risiko"
              />
            </div>
          </SectionCard>
        </section>
      )}

      <section className="mt-5">
        <SectionCard
          title="Ringkasan Metrik Utama"
          description="Parameter model, objective, dan validitas artefak yang dilaporkan backend."
        >
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
            <StatTile
              label="Objective cost"
              value={formatNumber(manual.cost, 2)}
              hint={model.objective_name ?? "cost"}
            />
            <StatTile
              label="Rentang ukuran"
              value={`${formatPercent(manual.min_cluster_pct)} – ${formatPercent(manual.max_cluster_pct)}`}
              hint="Minimum – maksimum share"
            />
            <StatTile
              label="Fitur model"
              value={`${model.n_features} fitur`}
              hint={`${model.n_numeric_features} numerik · ${model.n_categorical_features} kategorikal`}
            />
            <StatTile
              label="Inisialisasi"
              value={model.init ?? "—"}
              hint={`n_init ${model.n_init ?? "—"} · max_iter ${model.max_iter ?? "—"}`}
            />
            <StatTile
              label="Sampel evaluasi"
              value={`${formatNumber(data.artifact_validation.n_samples_scored ?? 0)} baris`}
              hint={
                data.artifact_validation.predictions_match_exported_labels
                  ? "Prediksi cocok dengan label ekspor"
                  : "Perlu validasi ulang"
              }
            />
            <StatTile
              label="Random state"
              value={`${model.random_state ?? "—"}`}
              hint={`${data.clusters.length} profil cluster tersedia`}
            />
          </div>
        </SectionCard>
      </section>

      <section className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-[1.1fr_.9fr]">
        <SectionCard
          title="Distribusi Anggota per Cluster"
          description="Jumlah dan proporsi pelanggan pada setiap segmen hasil model."
          action={<Layers3 size={18} className="text-slate-400" />}
        >
          {data.clusters.length > 0 ? (
            <ClusterDistributionChart clusters={data.clusters} />
          ) : (
            <p className="text-xs text-slate-400">Tidak ada profil cluster.</p>
          )}
        </SectionCard>

        <SectionCard
          title="Evaluasi Pemilihan Model"
          description="Perbandingan Gower silhouette pada kandidat k; batang hijau adalah model terpilih."
        >
          <ModelCandidatesChart candidates={selection.candidates} />
          <div className="mt-3 grid grid-cols-2 gap-3">
            <StatTile
              label="Model terpilih"
              value={`${selection.selected_model} · k=${selection.selected_k}`}
              hint={selection.model_scope}
            />
            <StatTile
              label="Nilai objective"
              value={formatNumber(manual.cost, 2)}
              hint="Semakin rendah semakin baik"
            />
          </div>
        </SectionCard>
      </section>

      <section className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-2">
        <SectionCard
          title="Perbandingan Karakteristik Numerik"
          description="Pilih metrik untuk membandingkan rata-rata antar cluster. Label σ menunjukkan selisih terhadap rata-rata keseluruhan."
          action={<Database size={18} className="text-slate-400" />}
        >
          <NumericComparisonChart
            clusters={data.clusters}
            numericFeatures={featureSchema.features.num}
          />
        </SectionCard>

        <SectionCard
          title="Perbandingan Karakteristik Kategorikal"
          description="Komposisi kategori dominan pada setiap cluster dalam skala persentase."
        >
          <CategoricalComparisonChart
            clusters={data.clusters}
            categoricalFeatures={featureSchema.features.cat}
          />
        </SectionCard>
      </section>
    </div>
  );
}

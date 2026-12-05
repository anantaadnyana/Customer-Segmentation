"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Filter,
  RefreshCw,
  Table2,
} from "lucide-react";
import { getClusterData } from "@/lib/api";
import {
  Badge,
  EmptyState,
  ErrorState,
  InlineError,
  SectionCard,
} from "@/components/ui";
import {
  clusterColor,
  formatCurrency,
  formatDecimal,
  formatNumber,
  formatRate,
  shortClusterName,
} from "@/lib/format";
import { useClusterSummary } from "@/lib/use-cluster-summary";
import type { ClusterDataResponse } from "@/lib/types";

const PAGE_SIZES = [10, 25, 50, 100];

function SkeletonRows({ rows = 8, columns = 12 }: { rows?: number; columns?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <tr key={rowIndex} className="border-t border-slate-100">
          {Array.from({ length: columns }).map((__, columnIndex) => (
            <td key={columnIndex} className="px-4 py-3">
              <div className="h-3.5 animate-pulse rounded bg-slate-100" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export default function ClusterExplorerPage() {
  const summary = useClusterSummary();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [clusterFilter, setClusterFilter] = useState<number | "all">("all");
  const [data, setData] = useState<ClusterDataResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    getClusterData(
      {
        page,
        limit,
        clusterLabel: clusterFilter === "all" ? undefined : clusterFilter,
      },
      controller.signal,
    )
      .then((response) => {
        if (controller.signal.aborted) return;
        setData(response);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          cause instanceof Error
            ? cause
            : new Error("Gagal memuat data cluster."),
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [page, limit, clusterFilter, reloadKey]);

  function beginRequest() {
    setLoading(true);
    setError(null);
  }

  function refreshData() {
    beginRequest();
    setReloadKey((current) => current + 1);
  }

  function changePage(nextPage: number) {
    beginRequest();
    setPage(nextPage);
  }

  function changeFilter(value: number | "all") {
    beginRequest();
    setPage(1);
    setClusterFilter(value);
  }

  function changeLimit(value: number) {
    beginRequest();
    setPage(1);
    setLimit(value);
  }

  const clusters = useMemo(
    () =>
      [...(summary.data?.clusters ?? [])].sort(
        (a, b) => a.cluster_label - b.cluster_label,
      ),
    [summary.data],
  );

  const startRow =
    data && data.total > 0 ? (data.page - 1) * data.limit + 1 : 0;
  const endRow = data ? Math.min(data.page * data.limit, data.total) : 0;

  return (
    <div className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-1 text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">
            Cluster explorer
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            Data pelanggan terklasifikasi
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
            Jelajahi baris data dari{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">
              GET /api/clusters/data
            </code>{" "}
            dengan filter cluster dan pagination server-side.
          </p>
        </div>
        <Badge tone="bg-indigo-50 text-indigo-700">
          {data ? `${formatNumber(data.total)} baris` : "Memuat…"}
        </Badge>
      </header>

      <SectionCard
        className="mb-5"
        title="Filter data"
        description="Filter dan ukuran halaman dikirim langsung sebagai query parameter ke backend."
        action={
          <button
            type="button"
            onClick={refreshData}
            disabled={loading}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw
              size={14}
              className={loading ? "animate-spin" : undefined}
            />
            Refresh
          </button>
        }
      >
        <div className="flex flex-wrap items-end gap-4">
          <label className="block min-w-[240px] flex-1">
            <span className="mb-1.5 block text-[11px] font-bold text-slate-600">
              Cluster
            </span>
            <div className="relative">
              <Filter
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <select
                value={clusterFilter}
                onChange={(event) => {
                  changeFilter(
                    event.target.value === "all"
                      ? "all"
                      : Number(event.target.value),
                  );
                }}
                className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm font-semibold text-slate-700 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
              >
                <option value="all">Semua cluster</option>
                {clusters.map((cluster) => (
                  <option key={cluster.cluster_label} value={cluster.cluster_label}>
                    Cluster {cluster.cluster_label} ·{" "}
                    {shortClusterName(cluster.cluster_name, 34)} (
                    {formatNumber(cluster.size)})
                  </option>
                ))}
              </select>
            </div>
          </label>

          <label className="block w-[150px]">
            <span className="mb-1.5 block text-[11px] font-bold text-slate-600">
              Baris per halaman
            </span>
            <select
              value={limit}
              onChange={(event) => changeLimit(Number(event.target.value))}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
            >
              {PAGE_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size} baris
                </option>
              ))}
            </select>
          </label>

          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-500">
            {data
              ? `Menampilkan ${formatNumber(startRow)}–${formatNumber(endRow)} dari ${formatNumber(data.total)}`
              : "Memuat data…"}
          </div>
        </div>

        {summary.error && (
          <div className="mt-4">
            <InlineError
              message={`Daftar cluster tidak dapat dimuat (${summary.error.message}). Filter tetap bisa memakai opsi yang tersedia.`}
            />
          </div>
        )}
      </SectionCard>

      {error && !data ? (
        <ErrorState
          title="Data cluster gagal dimuat"
          message={error.message}
          onRetry={refreshData}
        />
      ) : (
        <SectionCard
          title="Tabel data cluster"
          description="Data pelanggan lengkap dengan label cluster hasil inferensi model."
          action={<Table2 size={18} className="text-slate-400" />}
          bodyClassName="p-0"
        >
          {error && (
            <div className="border-b border-rose-100 p-4">
              <InlineError
                message={`Gagal memperbarui tabel (${error.message}). Data terakhir tetap ditampilkan.`}
              />
            </div>
          )}

          <div className="overflow-x-auto" aria-busy={loading}>
            <table className="w-full min-w-[1180px] border-collapse text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="whitespace-nowrap px-4 py-3 font-bold">
                    Customer ID
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 font-bold">
                    Cluster
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-right font-bold">
                    Nilai pesanan
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-right font-bold">
                    Harga item
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-right font-bold">
                    Qty
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-right font-bold">
                    Ulasan
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-right font-bold">
                    Delay
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-right font-bold">
                    Jarak
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-right font-bold">
                    Berat
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 font-bold">
                    Lokasi
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 font-bold">
                    Kategori
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 font-bold">
                    Kurir
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 font-bold">
                    Pembayaran
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-right font-bold">
                    Return
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-right font-bold">
                    Fraud
                  </th>
                </tr>
              </thead>
              <tbody>
                {loading && !data ? (
                  <SkeletonRows rows={8} columns={15} />
                ) : data && data.items.length > 0 ? (
                  data.items.map((row) => (
                    <tr
                      key={row.customer_id}
                      className="border-t border-slate-100 transition-colors hover:bg-slate-50/70"
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-semibold text-slate-700">
                        {row.customer_id}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold text-white"
                          style={{
                            backgroundColor: clusterColor(row.cluster_label),
                          }}
                          title={row.cluster_name}
                        >
                          C{row.cluster_label}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-bold text-slate-800">
                        {formatCurrency(row.total_order_value_usd)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-slate-600">
                        {formatCurrency(row.item_price_usd)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-slate-600">
                        {formatDecimal(row.quantity)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-slate-600">
                        {formatDecimal(row.customer_review_score)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-slate-600">
                        {formatDecimal(row.delivery_delay_days)} h
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-slate-600">
                        {formatNumber(row.shipping_distance_km)} km
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-slate-600">
                        {formatDecimal(row.package_weight_kg)} kg
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                        {row.location_type}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                        {row.product_category}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                        {row.carrier_type}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                        {row.payment_status}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-rose-600">
                        {formatRate(row.return_rate)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-amber-600">
                        {formatRate(row.fraud_rate)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={15}>
                      <EmptyState
                        title="Tidak ada baris data"
                        message="Filter cluster ini tidak memiliki data atau backend mengembalikan halaman kosong."
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-4">
            <p className="text-xs font-semibold text-slate-500">
              {data
                ? `Halaman ${data.page} dari ${Math.max(data.total_pages, 1)}`
                : "Memuat halaman…"}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => changePage(Math.max(1, page - 1))}
                disabled={!data?.has_prev || loading}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft size={14} /> Sebelumnya
              </button>
              <button
                type="button"
                onClick={() => changePage(page + 1)}
                disabled={!data?.has_next || loading}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Berikutnya <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </SectionCard>
      )}
    </div>
  );
}

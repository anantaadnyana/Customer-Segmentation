"use client";

import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ClusterProfile, SelectionCandidate } from "@/lib/types";
import {
  CATEGORICAL_FEATURE_LABELS,
  clusterColor,
  clusterShortLabel,
  featureLabel,
  formatCompact,
  formatMetricValue,
  formatNumber,
  formatPercent,
} from "@/lib/format";

const CATEGORY_COLORS = [
  "#6366f1",
  "#f59e0b",
  "#10b981",
  "#f43f5e",
  "#8b5cf6",
  "#0ea5e9",
  "#84cc16",
  "#ec4899",
  "#14b8a6",
];

const TOOLTIP_STYLE = {
  borderRadius: 12,
  border: "1px solid #e2e8f0",
  boxShadow: "0 8px 24px rgba(15,23,42,.08)",
  fontSize: 12,
};

export function ClusterDistributionChart({
  clusters,
}: {
  clusters: ClusterProfile[];
}) {
  const data = clusters.map((cluster) => ({
    name: `C${cluster.cluster_label}`,
    fullName: cluster.cluster_name,
    size: cluster.size,
    percentage: cluster.percentage,
    fill: clusterColor(cluster.cluster_label),
  }));

  return (
    <div className="space-y-4">
      <div className="h-[290px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 12, right: 8, left: -18, bottom: 0 }}
          >
            <CartesianGrid
              stroke="#eef2f7"
              strokeDasharray="3 3"
              vertical={false}
            />
            <XAxis
              dataKey="name"
              axisLine={false}
              tickLine={false}
              tick={{ fill: "#64748b", fontSize: 12 }}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              tick={{ fill: "#94a3b8", fontSize: 11 }}
              tickFormatter={(value) => formatCompact(Number(value))}
            />
            <Tooltip
              cursor={{ fill: "#f8fafc" }}
              contentStyle={TOOLTIP_STYLE}
              formatter={(value) => [
                `${formatNumber(Number(value))} pelanggan`,
                "Ukuran",
              ]}
            />
            <Bar dataKey="size" radius={[8, 8, 0, 0]} maxBarSize={64}>
              {data.map((entry) => (
                <Cell key={entry.name} fill={entry.fill} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {data.map((entry) => (
          <div
            key={entry.name}
            className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2.5"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: entry.fill }}
              />
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-slate-700">
                  {entry.fullName}
                </p>
                <p className="text-[10px] font-semibold text-slate-400">
                  Cluster {entry.name.slice(1)}
                </p>
              </div>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-xs font-bold text-slate-800">
                {formatPercent(entry.percentage)}
              </p>
              <p className="text-[10px] text-slate-400">
                {formatNumber(entry.size)}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function NumericComparisonChart({
  clusters,
  numericFeatures,
}: {
  clusters: ClusterProfile[];
  numericFeatures: string[];
}) {
  const [metric, setMetric] = useState(
    numericFeatures.includes("total_order_value_usd")
      ? "total_order_value_usd"
      : (numericFeatures[0] ?? ""),
  );

  const data = clusters.map((cluster) => ({
    name: clusterShortLabel(cluster.cluster_label, cluster.cluster_name),
    fullName: cluster.cluster_name,
    value: cluster.numeric_means[metric] ?? 0,
    zscore: cluster.numeric_zscore_vs_overall[metric] ?? 0,
    fill: clusterColor(cluster.cluster_label),
  }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold text-slate-700">Metrik numerik</p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Rata-rata per klaster pada data pelanggan
          </p>
        </div>
        <select
          value={metric}
          onChange={(event) => setMetric(event.target.value)}
          className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
          aria-label="Pilih metrik numerik"
        >
          {numericFeatures.map((feature) => (
            <option key={feature} value={feature}>
              {featureLabel(feature)}
            </option>
          ))}
        </select>
      </div>

      <div className="h-[300px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            layout="vertical"
            margin={{ top: 4, right: 22, left: 8, bottom: 4 }}
          >
            <CartesianGrid
              stroke="#eef2f7"
              strokeDasharray="3 3"
              horizontal={false}
            />
            <XAxis
              type="number"
              axisLine={false}
              tickLine={false}
              tick={{ fill: "#94a3b8", fontSize: 10 }}
              tickFormatter={(value) =>
                formatMetricValue(metric, Number(value))
              }
            />
            <YAxis
              type="category"
              dataKey="name"
              width={112}
              axisLine={false}
              tickLine={false}
              tick={{ fill: "#64748b", fontSize: 11 }}
            />
            <Tooltip
              cursor={{ fill: "#f8fafc" }}
              contentStyle={TOOLTIP_STYLE}
              labelFormatter={(_label, payload) => String(payload?.[0]?.payload?.fullName ?? _label)}
              formatter={(value) => [
                formatMetricValue(metric, Number(value)),
                featureLabel(metric),
              ]}
            />
            <Bar dataKey="value" radius={[0, 7, 7, 0]} maxBarSize={26}>
              {data.map((entry) => (
                <Cell key={entry.fullName} fill={entry.fill} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="flex flex-wrap gap-2">
        {data.map((entry) => (
          <span
            key={entry.fullName}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-semibold text-slate-500"
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: entry.fill }}
            />
            {entry.name}
            <span
              className={
                entry.zscore >= 0
                  ? "font-bold text-emerald-600"
                  : "font-bold text-rose-500"
              }
            >
              {entry.zscore >= 0 ? "+" : ""}
              {entry.zscore.toFixed(2)}σ
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

export function CategoricalComparisonChart({
  clusters,
  categoricalFeatures,
}: {
  clusters: ClusterProfile[];
  categoricalFeatures: string[];
}) {
  const [feature, setFeature] = useState(
    categoricalFeatures.includes("product_category")
      ? "product_category"
      : (categoricalFeatures[0] ?? ""),
  );

  const categories = useMemo(() => {
    const totals = new Map<string, number>();

    for (const cluster of clusters) {
      const distribution = cluster.categorical_distribution[feature] ?? {};
      for (const [value, share] of Object.entries(distribution)) {
        totals.set(value, (totals.get(value) ?? 0) + share);
      }
    }

    return [...totals.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([value]) => value);
  }, [clusters, feature]);

  const data = clusters.map((cluster) => {
    const distribution = cluster.categorical_distribution[feature] ?? {};
    const row: Record<string, string | number> = {
      name: `C${cluster.cluster_label}`,
      fullName: cluster.cluster_name,
    };

    for (const value of categories) {
      row[value] = (distribution[value] ?? 0) * 100;
    }

    return row;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold text-slate-700">Metrik kategorikal</p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Komposisi 100% per klaster
          </p>
        </div>
        <select
          value={feature}
          onChange={(event) => setFeature(event.target.value)}
          className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
          aria-label="Pilih metrik kategorikal"
        >
          {categoricalFeatures.map((item) => (
            <option key={item} value={item}>
              {CATEGORICAL_FEATURE_LABELS[item] ?? item}
            </option>
          ))}
        </select>
      </div>

      <div className="h-[320px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
          >
            <CartesianGrid
              stroke="#eef2f7"
              strokeDasharray="3 3"
              vertical={false}
            />
            <XAxis
              dataKey="name"
              axisLine={false}
              tickLine={false}
              tick={{ fill: "#64748b", fontSize: 10 }}
              interval={0}
              height={58}
            />
            <YAxis
              domain={[0, 100]}
              axisLine={false}
              tickLine={false}
              tick={{ fill: "#94a3b8", fontSize: 10 }}
              tickFormatter={(value) => `${value}%`}
            />
            <Tooltip
              cursor={{ fill: "#f8fafc" }}
              contentStyle={TOOLTIP_STYLE}
              labelFormatter={(_label, payload) => String(payload?.[0]?.payload?.fullName ?? _label)}
              formatter={(value, name) => [
                formatPercent(Number(value)),
                String(name),
              ]}
            />
            <Legend
              iconType="circle"
              iconSize={8}
              wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
            />
            {categories.map((category, index) => (
              <Bar
                key={category}
                dataKey={category}
                name={category}
                stackId="share"
                fill={CATEGORY_COLORS[index % CATEGORY_COLORS.length]}
                maxBarSize={58}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function ModelCandidatesChart({
  candidates,
}: {
  candidates: SelectionCandidate[];
}) {
  const data = candidates.map((candidate) => ({
    k: `k=${candidate.k}`,
    silhouette: candidate.gower_silhouette,
    selected: candidate.selected,
    fill: candidate.selected ? "#10b981" : "#c7d2fe",
  }));

  return (
    <div className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          margin={{ top: 10, right: 8, left: -18, bottom: 0 }}
        >
          <CartesianGrid
            stroke="#eef2f7"
            strokeDasharray="3 3"
            vertical={false}
          />
          <XAxis
            dataKey="k"
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#64748b", fontSize: 11 }}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#94a3b8", fontSize: 11 }}
          />
          <Tooltip
            cursor={{ fill: "#f8fafc" }}
            contentStyle={TOOLTIP_STYLE}
            formatter={(value) => [
              Number(value).toFixed(4),
              "Gower silhouette",
            ]}
          />
          <Bar dataKey="silhouette" radius={[7, 7, 0, 0]} maxBarSize={42}>
            {data.map((entry) => (
              <Cell key={entry.k} fill={entry.fill} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

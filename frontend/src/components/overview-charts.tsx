"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const legacyAudit = [
  { segment: "Standard", discount: 8.2, aov: 510 },
  { segment: "Premium", discount: 20.4, aov: 920 },
  { segment: "VIP", discount: 31.6, aov: 1450 },
];

const modelComparison = [
  { k: 2, kmSilhouette: 0.11, kmStability: 0.62, kpSilhouette: 0.09, kpStability: 0.41 },
  { k: 3, kmSilhouette: 0.14, kmStability: 0.88, kpSilhouette: 0.12, kpStability: 0.48 },
  { k: 4, kmSilhouette: 0.16, kmStability: 0.97, kpSilhouette: 0.14, kpStability: 0.55 },
  { k: 5, kmSilhouette: 0.19, kmStability: 0.99, kpSilhouette: 0.17, kpStability: 0.69 },
  { k: 6, kmSilhouette: 0.18, kmStability: 0.98, kpSilhouette: 0.16, kpStability: 0.63 },
  { k: 7, kmSilhouette: 0.17, kmStability: 0.97, kpSilhouette: 0.15, kpStability: 0.58 },
  { k: 8, kmSilhouette: 0.16, kmStability: 0.96, kpSilhouette: 0.14, kpStability: 0.52 },
  { k: 9, kmSilhouette: 0.15, kmStability: 0.94, kpSilhouette: 0.13, kpStability: 0.47 },
  { k: 10, kmSilhouette: 0.14, kmStability: 0.92, kpSilhouette: 0.12, kpStability: 0.44 },
];

export function LegacyAuditChart() {
  return (
    <div className="h-[300px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={legacyAudit} margin={{ top: 12, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid stroke="#eef2f7" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="segment" axisLine={false} tickLine={false} tick={{ fill: "#64748b", fontSize: 12 }} />
          <YAxis yAxisId="discount" axisLine={false} tickLine={false} tick={{ fill: "#94a3b8", fontSize: 11 }} unit="%" />
          <YAxis yAxisId="aov" orientation="right" axisLine={false} tickLine={false} tick={{ fill: "#94a3b8", fontSize: 11 }} />
          <Tooltip
            cursor={{ fill: "#f8fafc" }}
            contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0", boxShadow: "0 8px 24px rgba(15,23,42,.08)" }}
          />
          <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 10 }} />
          <Bar yAxisId="discount" dataKey="discount" name="Avg. discount" fill="#6366f1" radius={[6, 6, 0, 0]} barSize={28} />
          <Bar yAxisId="aov" dataKey="aov" name="AOV (USD)" fill="#a5b4fc" radius={[6, 6, 0, 0]} barSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ModelComparisonChart() {
  return (
    <div className="h-[300px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={modelComparison} margin={{ top: 12, right: 8, left: -14, bottom: 0 }}>
          <CartesianGrid stroke="#eef2f7" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="k" axisLine={false} tickLine={false} tick={{ fill: "#64748b", fontSize: 12 }} />
          <YAxis domain={[0, 1]} axisLine={false} tickLine={false} tick={{ fill: "#94a3b8", fontSize: 11 }} />
          <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0", boxShadow: "0 8px 24px rgba(15,23,42,.08)" }} />
          <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 10 }} />
          <Line type="monotone" dataKey="kmSilhouette" name="K-Means Gower silhouette" stroke="#4f46e5" strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} />
          <Line type="monotone" dataKey="kmStability" name="K-Means stability ARI" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} />
          <Line type="monotone" dataKey="kpSilhouette" name="K-Prototypes silhouette" stroke="#94a3b8" strokeWidth={2} strokeDasharray="5 5" dot={false} />
          <Line type="monotone" dataKey="kpStability" name="K-Prototypes stability ARI" stroke="#f59e0b" strokeWidth={2} strokeDasharray="5 5" dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

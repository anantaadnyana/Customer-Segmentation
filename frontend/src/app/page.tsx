import { Activity, BadgeCheck, Database, Shuffle } from "lucide-react";
import { LegacyAuditChart, ModelComparisonChart } from "@/components/overview-charts";

const kpis = [
	{
		label: "Total Clean Customers",
		value: "24,550",
		detail: "Customer-level records",
		icon: Database,
		tone: "bg-indigo-50 text-indigo-600",
	},
	{
		label: "Invalid Filtered",
		value: "1.80%",
		detail: "450 of 25,000 rows",
		icon: Activity,
		tone: "bg-amber-50 text-amber-600",
	},
	{
		label: "Model Winner",
		value: "K-Means OHE",
		detail: "k-means++ · n_init 50",
		icon: BadgeCheck,
		tone: "bg-emerald-50 text-emerald-600",
	},
	{
		label: "ARI vs Legacy",
		value: "0.00",
		detail: "Independent behavioral clusters",
		icon: Shuffle,
		tone: "bg-violet-50 text-violet-600",
	},
];

export default function Home() {
	return (
		<div className="mx-auto max-w-[1500px] px-8 py-7">
			<header className="mb-7 flex items-end justify-between">
				<div>
					<p className="mb-1 text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">
						Analytics overview
					</p>
					<h1 className="text-3xl font-bold tracking-tight text-slate-950">
						Customer Segmentation
					</h1>
					<p className="mt-2 text-sm text-slate-500">
						Executive model audit and clustering performance
					</p>
				</div>
				<div className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-500">
					Dataset · 25,000 rows
				</div>
			</header>

			<section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
				{kpis.map((kpi) => {
					const Icon = kpi.icon;
					return (
						<article
							key={kpi.label}
							className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,.02)]"
						>
							<div className="mb-5 flex items-start justify-between">
								<div
									className={`flex h-10 w-10 items-center justify-center rounded-xl ${kpi.tone}`}
								>
									<Icon size={20} strokeWidth={2} />
								</div>
								<span className="rounded-full bg-slate-50 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">
									KPI
								</span>
							</div>
							<p className="text-xs font-semibold text-slate-500">
								{kpi.label}
							</p>
							<p className="mt-1 text-2xl font-bold tracking-tight text-slate-950">
								{kpi.value}
							</p>
							<p className="mt-1 text-xs text-slate-400">
								{kpi.detail}
							</p>
						</article>
					);
				})}
			</section>

			<section className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-2">
				<article className="rounded-2xl border border-slate-200 bg-white p-5">
					<div className="mb-2 flex items-start justify-between">
						<div>
							<h2 className="text-base font-bold text-slate-900">
								Legacy Segment Audit
							</h2>
							<p className="mt-1 text-xs text-slate-400">
								Average discount vs. average order value
							</p>
						</div>
						<span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-500">
							Legacy vs. behavioral
						</span>
					</div>
					<LegacyAuditChart />
				</article>

				<article className="rounded-2xl border border-slate-200 bg-white p-5">
					<div className="mb-2 flex items-start justify-between">
						<div>
							<h2 className="text-base font-bold text-slate-900">
								Clustering Model Comparison
							</h2>
							<p className="mt-1 text-xs text-slate-400">
								Gower silhouette &amp; subsample stability for k = 2–10
							</p>
						</div>
						<span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
							Winner · K-Means
						</span>
					</div>
					<ModelComparisonChart />
				</article>
			</section>
		</div>
	);
}

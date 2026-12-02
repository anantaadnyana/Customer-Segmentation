"use client";

import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  Boxes,
  PackageCheck,
  ShoppingCart,
  Star,
  Truck,
  WalletCards,
} from "lucide-react";

const personas = [
  {
    id: 0,
    name: "Budget & Smooth Everyday Shoppers",
    shortName: "Budget & Smooth",
    size: 37.97,
    color: "bg-indigo-500",
    softColor: "bg-indigo-50 text-indigo-700 border-indigo-100",
    icon: ShoppingCart,
    price: "$69.38",
    delay: "0.40 days",
    review: "4.69",
    returns: "Low",
    fraud: "Low",
    dominant: "Clothing · Toys",
  },
  {
    id: 1,
    name: "Bulk Grocery Buyers",
    shortName: "Bulk Grocery",
    size: 11.52,
    color: "bg-amber-500",
    softColor: "bg-amber-50 text-amber-700 border-amber-100",
    icon: PackageCheck,
    price: "$26.97",
    delay: "0.76 days",
    review: "4.57",
    returns: "Low",
    fraud: "Low",
    dominant: "Groceries",
  },
  {
    id: 2,
    name: "High-Value Electronics & Home Buyers",
    shortName: "High-Value",
    size: 30.44,
    color: "bg-violet-500",
    softColor: "bg-violet-50 text-violet-700 border-violet-100",
    icon: WalletCards,
    price: "$719.75",
    delay: "1.12 days",
    review: "4.41",
    returns: "Medium",
    fraud: "0.08",
    dominant: "Electronics · Home",
  },
  {
    id: 3,
    name: "At-Risk Rural & Delayed Orders",
    shortName: "At-Risk Rural",
    size: 20.07,
    color: "bg-rose-500",
    softColor: "bg-rose-50 text-rose-700 border-rose-100",
    icon: AlertTriangle,
    price: "$124.60",
    delay: "3.94 days",
    review: "3.27",
    returns: "0.27",
    fraud: "Medium",
    dominant: "Rural",
  },
];

const featureAssociations = [
  { feature: "Delivery delay", eta: 0.42, cramers: null },
  { feature: "Review score", eta: 0.38, cramers: null },
  { feature: "Item price", eta: 0.35, cramers: null },
  { feature: "Package weight", eta: 0.31, cramers: null },
  { feature: "Return rate", eta: 0.29, cramers: null },
  { feature: "Location type", eta: null, cramers: 0.38 },
  { feature: "Product category", eta: null, cramers: 0.35 },
  { feature: "Carrier type", eta: null, cramers: 0.21 },
  { feature: "Payment status", eta: null, cramers: 0.16 },
];

function heatColor(value: number | null) {
  if (value === null) return "bg-slate-50 text-slate-300";
  if (value >= 0.38) return "bg-indigo-600 text-white";
  if (value >= 0.30) return "bg-indigo-400 text-white";
  if (value >= 0.20) return "bg-indigo-200 text-indigo-950";
  return "bg-indigo-100 text-indigo-800";
}

export default function SegmentsPage() {
  return (
    <div className="mx-auto max-w-[1500px] px-8 py-7">
      <header className="mb-7 flex items-end justify-between">
        <div>
          <p className="mb-1 text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">Cluster analysis</p>
          <h1 className="text-3xl font-bold tracking-tight text-slate-950">Persona klaster</h1>
          <p className="mt-2 text-sm text-slate-500">Profil perilaku pelanggan dan aturan keputusan model</p>
        </div>
        <div className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-500">
          4 personas · 24,550 customers
        </div>
      </header>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {personas.map((persona) => {
          const Icon = persona.icon;
          return (
            <article key={persona.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,.02)]">
              <div className="h-1.5" style={{ backgroundColor: persona.id === 0 ? "#6366f1" : persona.id === 1 ? "#f59e0b" : persona.id === 2 ? "#8b5cf6" : "#f43f5e" }} />
              <div className="p-5">
                <div className="flex items-start justify-between">
                  <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${persona.softColor}`}>
                    <Icon size={20} strokeWidth={2} />
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600">
                    Cluster {persona.id}
                  </span>
                </div>
                <h2 className="mt-4 min-h-12 text-base font-bold leading-6 text-slate-900">{persona.name}</h2>
                <div className="mt-4 flex items-end gap-2">
                  <span className="text-3xl font-bold tracking-tight text-slate-950">{persona.size}%</span>
                  <span className="mb-1 text-xs font-medium text-slate-400">of customers</span>
                </div>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div className={`h-full rounded-full ${persona.color}`} style={{ width: `${persona.size}%` }} />
                </div>

                <dl className="mt-5 grid grid-cols-2 gap-x-3 gap-y-4 border-t border-slate-100 pt-4">
                  <div>
                    <dt className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Avg. price</dt>
                    <dd className="mt-1 text-sm font-bold text-slate-800">{persona.price}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Delivery delay</dt>
                    <dd className="mt-1 text-sm font-bold text-slate-800">{persona.delay}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Review score</dt>
                    <dd className="mt-1 flex items-center gap-1 text-sm font-bold text-slate-800"><Star size={13} className="fill-amber-400 text-amber-400" />{persona.review}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Return / fraud</dt>
                    <dd className="mt-1 text-sm font-bold text-slate-800">{persona.returns} / {persona.fraud}</dd>
                  </div>
                </dl>
                <div className="mt-4 rounded-xl bg-slate-50 px-3 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Dominant profile</p>
                  <p className="mt-1 text-xs font-bold text-slate-700">{persona.dominant}</p>
                </div>
              </div>
            </article>
          );
        })}
      </section>

      <section className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-[1.02fr_.98fr]">
        <article className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="mb-5 flex items-start justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Fitur utama pembeda klaster</h2>
              <p className="mt-1 text-xs text-slate-400">Heatmap asosiasi · eta² (numerik) &amp; Cramer's V (kategori)</p>
            </div>
            <Boxes size={18} className="text-slate-400" />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-wide text-slate-400">
                  <th className="pb-3 font-bold">Feature</th>
                  <th className="pb-3 text-center font-bold">eta²</th>
                  <th className="pb-3 text-center font-bold">Cramer's V</th>
                  <th className="pb-3 text-right font-bold">Strength</th>
                </tr>
              </thead>
              <tbody>
                {featureAssociations.map((item) => {
                  const value = item.eta ?? item.cramers ?? 0;
                  const label = value >= 0.38 ? "Strong" : value >= 0.25 ? "Medium" : "Moderate";
                  return (
                    <tr key={item.feature} className="border-t border-slate-100">
                      <td className="py-2.5 pr-3 font-semibold text-slate-700">{item.feature}</td>
                      <td className="p-1.5"><div className={`mx-auto flex h-8 w-16 items-center justify-center rounded-lg text-xs font-bold ${heatColor(item.eta)}`}>{item.eta?.toFixed(2) ?? "—"}</div></td>
                      <td className="p-1.5"><div className={`mx-auto flex h-8 w-16 items-center justify-center rounded-lg text-xs font-bold ${heatColor(item.cramers)}`}>{item.cramers?.toFixed(2) ?? "—"}</div></td>
                      <td className="py-2.5 text-right"><span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-500">{label}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </article>

        <article className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="mb-5 flex items-start justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Surrogate Decision Tree</h2>
              <p className="mt-1 text-xs text-slate-400">Visualisasi jalur aturan untuk menjelaskan klaster</p>
            </div>
            <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">Akurasi 90.3%</span>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="mx-auto flex w-fit items-center gap-2 rounded-xl border border-indigo-200 bg-white px-4 py-3 text-sm font-bold text-indigo-700 shadow-sm">
              <Truck size={17} /> Item price ≤ $196.18
            </div>
            <div className="mx-auto my-2 h-6 w-px bg-slate-300" />
            <div className="grid grid-cols-[1fr_1fr] gap-8">
              <div className="text-center">
                <div className="relative mx-auto flex w-fit items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-bold text-amber-800">
                  <ArrowDownRight size={15} /> Package weight ≤ 5.2 kg
                </div>
                <div className="mx-auto mt-2 h-5 w-px bg-slate-300" />
                <div className="rounded-lg border border-indigo-100 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700">Cluster 0<br/><span className="font-medium text-indigo-500">Budget &amp; Smooth</span></div>
              </div>
              <div className="text-center">
                <div className="mx-auto flex w-fit items-center gap-2 rounded-xl border border-violet-200 bg-violet-50 px-3 py-2.5 text-xs font-bold text-violet-800">
                  <ArrowRight size={15} /> Delivery delay ≤ 2.1 days
                </div>
                <div className="mx-auto mt-2 h-5 w-px bg-slate-300" />
                <div className="rounded-lg border border-violet-100 bg-violet-50 px-3 py-2 text-xs font-bold text-violet-700">Cluster 2<br/><span className="font-medium text-violet-500">High-Value</span></div>
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Next split</p>
              <p className="mt-1 text-xs font-bold text-slate-700">Location = Rural</p>
              <p className="mt-1 text-xs text-slate-500">→ Cluster 3 · At-Risk</p>
            </div>
            <div className="rounded-xl border border-slate-200 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Branch signature</p>
              <p className="mt-1 text-xs font-bold text-slate-700">Category = Groceries</p>
              <p className="mt-1 text-xs text-slate-500">→ Cluster 1 · Bulk Grocery</p>
            </div>
          </div>
        </article>
      </section>
    </div>
  );
}

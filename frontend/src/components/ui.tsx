"use client";

import type { ReactNode } from "react";
import {
  AlertTriangle,
  Inbox,
  LoaderCircle,
  RefreshCw,
  type LucideIcon,
} from "lucide-react";
import { getApiUrl } from "@/lib/api";

export function SectionCard({
  title,
  description,
  action,
  children,
  className = "",
  bodyClassName = "",
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section
      className={`rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,.03)] ${className}`}
    >
      {(title || description || action) && (
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            {title && (
              <h2 className="text-sm font-bold tracking-tight text-slate-900">
                {title}
              </h2>
            )}
            {description && (
              <p className="mt-1 text-xs leading-5 text-slate-400">
                {description}
              </p>
            )}
          </div>
          {action}
        </div>
      )}
      <div className={`p-5 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

export function KpiCard({
  label,
  value,
  detail,
  icon: Icon,
  tone = "bg-indigo-50 text-indigo-600",
  badge,
  status,
}: {
  label: string;
  value: string;
  detail: string;
  icon: LucideIcon;
  tone?: string;
  badge?: string;
  status?: { label: string; tone: string };
}) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,.03)]">
      <div className="flex items-start justify-between gap-3">
        <div
          className={`flex h-10 w-10 items-center justify-center rounded-xl ${tone}`}
        >
          <Icon size={19} strokeWidth={2.1} />
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className="rounded-full bg-slate-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">
            {badge ?? "KPI"}
          </span>
          {status && (
            <span className={`rounded-full px-2 py-0.5 text-[9px] font-extrabold tracking-wide ${status.tone}`}>
              {status.label}
            </span>
          )}
        </div>
      </div>
      <p className="mt-5 text-xs font-semibold text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-bold tracking-tight text-slate-950">
        {value}
      </p>
      <p className="mt-1 text-xs leading-5 text-slate-400">{detail}</p>
    </article>
  );
}

export function StatTile({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-3">
      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
        {label}
      </p>
      <p className="mt-1 text-sm font-bold text-slate-800">{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-slate-400">{hint}</p>}
    </div>
  );
}

export function LoadingState({
  label = "Memuat data dari backend…",
  className = "",
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div
      className={`flex min-h-[260px] flex-col items-center justify-center gap-3 text-center ${className}`}
      role="status"
      aria-live="polite"
    >
      <LoaderCircle size={28} className="animate-spin text-indigo-600" />
      <p className="text-sm font-semibold text-slate-600">{label}</p>
      <p className="max-w-sm text-xs leading-5 text-slate-400">
        Request sedang dikirim ke FastAPI. Jika server belum berjalan, proses ini
        akan berakhir dengan pesan error yang jelas.
      </p>
    </div>
  );
}

export function ErrorState({
  title = "Backend tidak dapat diakses",
  message,
  onRetry,
  className = "",
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div
      className={`flex min-h-[280px] flex-col items-center justify-center gap-3 rounded-2xl border border-rose-200 bg-rose-50/60 px-6 py-10 text-center ${className}`}
      role="alert"
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-rose-100 text-rose-600">
        <AlertTriangle size={21} />
      </div>
      <div>
        <p className="text-sm font-bold text-rose-900">{title}</p>
        <p className="mx-auto mt-1 max-w-xl text-xs leading-5 text-rose-700">
          {message}
        </p>
        <p className="mt-2 text-[11px] font-semibold text-rose-500">
          API base URL: {getApiUrl()}
        </p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-1 inline-flex h-9 items-center gap-2 rounded-lg bg-rose-600 px-3 text-xs font-bold text-white transition hover:bg-rose-700"
        >
          <RefreshCw size={14} /> Coba lagi
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  message,
  className = "",
}: {
  title: string;
  message: string;
  className?: string;
}) {
  return (
    <div
      className={`flex min-h-[220px] flex-col items-center justify-center gap-3 text-center ${className}`}
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
        <Inbox size={21} />
      </div>
      <div>
        <p className="text-sm font-bold text-slate-700">{title}</p>
        <p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-slate-400">
          {message}
        </p>
      </div>
    </div>
  );
}

export function InlineError({ message }: { message: string }) {
  return (
    <div
      className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-semibold leading-5 text-rose-700"
      role="alert"
    >
      <AlertTriangle size={15} className="mt-0.5 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

export function Badge({
  children,
  tone = "bg-slate-100 text-slate-600",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${tone}`}
    >
      {children}
    </span>
  );
}

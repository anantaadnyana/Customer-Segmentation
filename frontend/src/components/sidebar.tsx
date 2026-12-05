"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Boxes,
  LayoutDashboard,
  LogIn,
  LogOut,
  SlidersHorizontal,
  Table2,
  UserRound,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { getHealth } from "@/lib/api";
import type { HealthResponse } from "@/lib/types";

const navigation = [
  { name: "Overview", href: "/", icon: LayoutDashboard },
  { name: "Cluster Explorer", href: "/clusters", icon: Table2 },
  { name: "Simulator", href: "/simulator", icon: SlidersHorizontal },
];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

function useBackendHealth() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();

    getHealth(controller.signal)
      .then((response) => {
        if (!controller.signal.aborted) {
          setHealth(response);
          setOffline(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setHealth(null);
          setOffline(true);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, []);

  return { health, offline, loading };
}

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-3">
      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
        <Boxes size={20} strokeWidth={2.2} />
      </div>
      <div>
        <p className="text-sm font-bold tracking-tight text-slate-950">
          Segmentation
        </p>
        <p className="text-[11px] font-medium text-slate-400">
          Intelligence Console
        </p>
      </div>
    </Link>
  );
}

function AuthPanel() {
  const { configured, loading, user, signOut } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSignOut() {
    setError(null);
    setSigningOut(true);
    try {
      await signOut();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Gagal keluar dari akun.",
      );
    } finally {
      setSigningOut(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] font-semibold text-slate-400">
        Memeriksa sesi…
      </div>
    );
  }

  if (!configured) {
    return (
      <Link
        href="/login"
        className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] font-semibold leading-4 text-amber-800 transition hover:bg-amber-100"
      >
        <LogIn size={14} className="mt-0.5 shrink-0" />
        Auth belum dikonfigurasi
      </Link>
    );
  }

  if (!user) {
    return (
      <Link
        href="/login"
        className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-bold text-slate-700 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
      >
        <LogIn size={15} />
        Masuk untuk prediksi
      </Link>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="flex items-start gap-2">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-indigo-600">
          <UserRound size={14} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[11px] font-bold text-slate-700">
            {user.email ?? "Pengguna"}
          </p>
          <p className="mt-0.5 text-[10px] text-slate-400">Authenticated</p>
        </div>
      </div>
      <button
        type="button"
        onClick={handleSignOut}
        disabled={signingOut}
        className="mt-2.5 inline-flex h-7 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white text-[10px] font-bold text-slate-600 transition hover:bg-rose-50 hover:text-rose-700 disabled:opacity-60"
      >
        <LogOut size={12} />
        {signingOut ? "Keluar…" : "Keluar"}
      </button>
      {error && (
        <p className="mt-1.5 text-[10px] leading-4 text-rose-600">{error}</p>
      )}
    </div>
  );
}

function StatusPanel() {
  const { health, offline, loading } = useBackendHealth();

  const online = !loading && !offline && health?.status === "ok";
  const label = loading
    ? "Memeriksa backend…"
    : online
      ? `${health?.model_type ?? "Model"} · k=${health?.k ?? "?"}`
      : "Backend offline";

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
        Backend status
      </p>
      <div className="mt-2 flex items-start gap-2 text-xs font-semibold text-slate-700">
        {online ? (
          <Wifi size={14} className="mt-0.5 shrink-0 text-emerald-500" />
        ) : (
          <WifiOff size={14} className="mt-0.5 shrink-0 text-rose-500" />
        )}
        <span className="leading-4">{label}</span>
      </div>
      {online && typeof health?.n_rows === "number" && (
        <p className="mt-1.5 pl-[22px] text-[10px] text-slate-400">
          {new Intl.NumberFormat("id-ID").format(health.n_rows)} baris data
        </p>
      )}
    </div>
  );
}

export function Sidebar() {
  const pathname = usePathname();

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur lg:hidden">
        <div className="px-4 py-3">
          <Brand />
        </div>
        <nav
          className="flex gap-1 overflow-x-auto px-3 pb-3"
          aria-label="Main navigation"
        >
          {navigation.map((item) => {
            const active = isActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold transition ${
                  active
                    ? "bg-indigo-50 text-indigo-700"
                    : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                <Icon size={15} strokeWidth={active ? 2.4 : 1.8} />
                {item.name}
              </Link>
            );
          })}
        </nav>
        <div className="px-3 pb-3 lg:hidden">
          <AuthPanel />
        </div>
      </header>

      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[230px] flex-col border-r border-slate-200 bg-white px-4 py-5 lg:flex">
        <div className="mb-8 px-2">
          <Brand />
        </div>

        <nav className="space-y-1" aria-label="Main navigation">
          {navigation.map((item) => {
            const active = isActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors ${
                  active
                    ? "bg-indigo-50 text-indigo-700"
                    : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                <Icon size={18} strokeWidth={active ? 2.4 : 1.8} />
                {item.name}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto space-y-3">
          <AuthPanel />
          <StatusPanel />
        </div>
      </aside>
    </>
  );
}

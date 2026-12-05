"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  LoaderCircle,
  LockKeyhole,
  LogIn,
  Mail,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { InlineError } from "@/components/ui";

type Mode = "login" | "register";

export default function LoginPage() {
  const router = useRouter();
  const { configured, loading, user, signIn, signUp } = useAuth();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    setSubmitting(true);

    try {
      if (mode === "login") {
        await signIn(email.trim(), password);
        router.replace("/");
        return;
      }

      const result = await signUp(email.trim(), password, displayName.trim());
      if (result.needsEmailConfirmation) {
        setMessage(
          "Akun dibuat. Cek email untuk konfirmasi, lalu kembali ke halaman ini untuk masuk.",
        );
        setMode("login");
        setPassword("");
      } else {
        router.replace("/");
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Autentikasi gagal. Coba lagi.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-5xl items-center px-4 py-10 sm:px-6 lg:px-8">
      <div className="grid w-full grid-cols-1 gap-6 lg:grid-cols-[1fr_420px]">
        <section className="hidden flex-col justify-center lg:flex">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">
            Akses workspace
          </p>
          <h1 className="mt-2 max-w-md text-3xl font-bold tracking-tight text-slate-950">
            Masuk untuk menjalankan prediksi dan melihat riwayat.
          </h1>
          <p className="mt-3 max-w-md text-sm leading-6 text-slate-500">
            Dashboard dan eksplorasi cluster tetap terbuka. Hanya endpoint
            inferensi dan riwayat prediksi yang memerlukan akun terautentikasi.
          </p>
          <div className="mt-6 flex items-start gap-3 rounded-xl border border-indigo-100 bg-indigo-50/70 p-4 text-xs leading-5 text-indigo-800">
            <ShieldCheck size={18} className="mt-0.5 shrink-0" />
            <p>
              Email/password dikelola oleh Supabase Auth. Password tidak
              disimpan di database aplikasi.
            </p>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,.03)] sm:p-6">
          <div className="mb-5 flex items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Supabase Auth
              </p>
              <h2 className="mt-1 text-lg font-bold tracking-tight text-slate-950">
                {mode === "login" ? "Masuk ke akun" : "Buat akun baru"}
              </h2>
            </div>
            <Link
              href="/"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-[11px] font-bold text-slate-600 transition hover:bg-slate-50"
            >
              <ArrowLeft size={13} /> Dashboard
            </Link>
          </div>

          {!configured && (
            <div className="mb-4">
              <InlineError message="Supabase Auth belum dikonfigurasi. Isi NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY di frontend/.env.local, lalu restart dev server." />
            </div>
          )}

          {loading ? (
            <div className="flex min-h-[220px] items-center justify-center gap-2 text-xs font-semibold text-slate-400">
              <LoaderCircle size={16} className="animate-spin" />
              Memeriksa sesi…
            </div>
          ) : user ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs leading-5 text-emerald-800">
              <p className="font-bold">Sudah masuk sebagai {user.email}</p>
              <p className="mt-1">
                Lanjut ke dashboard untuk melihat overview dan menjalankan
                prediksi.
              </p>
              <Link
                href="/"
                className="mt-3 inline-flex h-9 items-center gap-2 rounded-lg bg-emerald-700 px-3 text-xs font-bold text-white transition hover:bg-emerald-800"
              >
                Buka dashboard
              </Link>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              {mode === "register" && (
                <label className="block">
                  <span className="mb-1.5 block text-[11px] font-bold text-slate-600">
                    Username / nama tampilan
                  </span>
                  <input
                    type="text"
                    autoComplete="nickname"
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    required
                    maxLength={80}
                    disabled={!configured || submitting}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-50"
                    placeholder="Nama tampilan"
                  />
                </label>
              )}
              <label className="block">
                <span className="mb-1.5 block text-[11px] font-bold text-slate-600">
                  Email
                </span>
                <span className="relative block">
                  <Mail
                    size={15}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                    disabled={!configured || submitting}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-50"
                    placeholder="nama@email.com"
                  />
                </span>
              </label>

              <label className="block">
                <span className="mb-1.5 block text-[11px] font-bold text-slate-600">
                  Password
                </span>
                <span className="relative block">
                  <LockKeyhole
                    size={15}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    type="password"
                    autoComplete={
                      mode === "login" ? "current-password" : "new-password"
                    }
                    minLength={6}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    disabled={!configured || submitting}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-50"
                    placeholder="Minimal 6 karakter"
                  />
                </span>
              </label>

              {error && <InlineError message={error} />}
              {message && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-semibold leading-5 text-emerald-800">
                  {message}
                </div>
              )}

              <button
                type="submit"
                disabled={!configured || submitting}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (
                  <LoaderCircle size={15} className="animate-spin" />
                ) : mode === "login" ? (
                  <LogIn size={15} />
                ) : (
                  <UserPlus size={15} />
                )}
                {submitting
                  ? "Memproses…"
                  : mode === "login"
                    ? "Masuk"
                    : "Daftar"}
              </button>

              <p className="text-center text-[11px] text-slate-400">
                {mode === "login" ? "Email terdaftar belum?" : "Sudah punya akun?"}{" "}
                <button
                  type="button"
                  onClick={() => {
                    setMode(mode === "login" ? "register" : "login");
                    setError(null);
                    setMessage(null);
                  }}
                  className="font-bold text-indigo-600 hover:text-indigo-700"
                >
                  {mode === "login" ? "Buat akun baru" : "Masuk"}
                </button>
              </p>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}

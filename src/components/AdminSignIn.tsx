"use client";

import { useState, type FormEvent } from "react";
import PasswordInput from "@/components/PasswordInput";
import SiteHeader, { JbnLogo } from "@/components/SiteHeader";
import { adminSessionFetch, readAdminSession, type AdminRole } from "@/lib/admin-session";

export default function AdminSignIn({ onSignIn, message }: {
  onSignIn: (role: AdminRole) => void;
  message: string | null;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const response = await adminSessionFetch({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (response.status === 401) {
        setFeedback("Invalid email or password.");
        return;
      }
      if (response.status === 503) {
        setFeedback("Admin sign-in is not configured.");
        return;
      }
      if (!response.ok) throw new Error("Could not sign in.");
      const role = await readAdminSession();
      if (!role) {
        setFeedback("Your browser did not establish the admin session. Allow cookies for this site and try again.");
        return;
      }
      onSignIn(role);
    } catch {
      setFeedback("Could not sign in. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <SiteHeader active="admin" />
      <main className="mx-auto max-w-md px-4 py-12 sm:py-20">
        <div className="rounded-3xl border border-jbn-100 bg-white p-6 shadow-sm sm:p-8">
          <JbnLogo />
          <h1 className="mt-5 text-2xl font-black text-jbn-950">Admin Access</h1>
          <form onSubmit={submit} className="mt-6 space-y-4">
            <label className="block text-sm font-bold text-slate-700">
              Admin email
              <input type="email" required maxLength={254} autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-1.5 block w-full rounded-xl border border-slate-300 px-4 py-3 font-normal" />
            </label>
            <div>
              <label htmlFor="admin-password" className="mb-1.5 block text-sm font-bold text-slate-700">Password</label>
              <PasswordInput id="admin-password" required value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" inputClassName="w-full rounded-xl border border-slate-300 bg-white py-3 pr-11 pl-4" />
            </div>
            {feedback || message ? <p role="status" className="rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-800">{feedback ?? message}</p> : null}
            <button type="submit" disabled={busy} className="w-full rounded-xl bg-jbn-800 px-4 py-3 font-extrabold text-white transition hover:bg-jbn-700 disabled:opacity-60">{busy ? "Signing in…" : "Sign in"}</button>
          </form>
        </div>
      </main>
    </div>
  );
}

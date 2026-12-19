"use client";

import { login, signup, requestPasswordRecovery, recoverPassword } from "@netlify/identity";
import { useState, type FormEvent } from "react";
import PasswordInput from "@/components/PasswordInput";
import SiteHeader, { JbnLogo } from "@/components/SiteHeader";

type Mode = "login" | "activate" | "forgot" | "recover";

export default function AdminSignIn({ onSignIn, message, recoveryToken }: {
  onSignIn: () => Promise<boolean>;
  message: string | null;
  recoveryToken: string | null;
}) {
  const [mode, setMode] = useState<Mode>(recoveryToken ? "recover" : "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  function switchMode(next: Mode) {
    setMode(next);
    setPassword("");
    setFeedback(null);
    if (mode === "recover") window.history.replaceState(null, "", window.location.pathname);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      if (mode === "activate") {
        await signup(email.trim(), password);
        setPassword("");
        setFeedback("Check your inbox to confirm your email, then sign in. Only assigned addresses get admin access.");
      } else if (mode === "forgot") {
        await requestPasswordRecovery(email.trim());
        setFeedback("If your login exists, check your inbox for a password reset link.");
      } else {
        if (mode === "recover" && recoveryToken) {
          await recoverPassword(recoveryToken, password);
          switchMode("login");
        } else {
          await login(email.trim(), password);
        }
        if (!await onSignIn()) setFeedback("This verified account does not have admin access.");
      }
    } catch {
      setFeedback(mode === "login" ? "Could not sign in. Check your email, password and email confirmation." : "Could not complete this request. Try again or contact the Super Admin.");
    } finally {
      setBusy(false);
    }
  }

  const heading = { login: "Admin Access", activate: "Activate Admin Login", forgot: "Reset Admin Password", recover: "Choose a New Password" }[mode];
  const button = { login: "Sign in", activate: "Send confirmation email", forgot: "Send reset link", recover: "Save password" }[mode];

  return (
    <div className="min-h-screen bg-slate-50">
      <SiteHeader active="admin" />
      <main className="mx-auto max-w-md px-4 py-12 sm:py-20">
        <div className="rounded-3xl border border-jbn-100 bg-white p-6 shadow-sm sm:p-8">
          <JbnLogo />
          <h1 className="mt-5 text-2xl font-black text-jbn-950">{heading}</h1>
          <p className="mt-2 text-sm text-slate-600">Use the email address assigned to you by the Super Admin.</p>
          <form onSubmit={submit} className="mt-6 space-y-4">
            {mode !== "recover" ? (
              <label className="block text-sm font-bold text-slate-700">
                Admin email
                <input type="email" required autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-1.5 block w-full rounded-xl border border-slate-300 px-4 py-3 font-normal" />
              </label>
            ) : null}
            {mode !== "forgot" ? (
              <div>
                <label htmlFor="admin-password" className="mb-1.5 block text-sm font-bold text-slate-700">{mode === "login" ? "Password" : "New password (at least 8 characters)"}</label>
                <PasswordInput id="admin-password" required minLength={mode === "login" ? undefined : 8} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} inputClassName="w-full rounded-xl border border-slate-300 bg-white py-3 pr-11 pl-4" />
              </div>
            ) : null}
            {feedback || message ? <p role="status" className="rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-800">{feedback ?? message}</p> : null}
            <button type="submit" disabled={busy} className="w-full rounded-xl bg-jbn-800 px-4 py-3 font-extrabold text-white transition hover:bg-jbn-700 disabled:opacity-60">{busy ? "Please wait…" : button}</button>
          </form>
          <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-sm font-semibold text-jbn-800">
            {mode === "login" ? <>
              <button type="button" onClick={() => switchMode("activate")} className="hover:underline">First-time admin? Activate your login</button>
              <button type="button" onClick={() => switchMode("forgot")} className="hover:underline">Forgot password?</button>
            </> : <button type="button" onClick={() => switchMode("login")} className="hover:underline">Back to sign in</button>}
          </div>
        </div>
      </main>
    </div>
  );
}

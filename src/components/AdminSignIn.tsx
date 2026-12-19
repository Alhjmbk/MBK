"use client";

import { AuthError, login, signup, requestPasswordRecovery, recoverPassword } from "@netlify/identity";
import { useEffect, useState, type FormEvent } from "react";
import PasswordInput from "@/components/PasswordInput";
import SiteHeader, { JbnLogo } from "@/components/SiteHeader";

type Mode = "login" | "activate" | "forgot" | "recover";
type Activation = { email?: string; alreadyActive?: boolean; error?: string };
const activationEndpoint = "/.netlify/functions/super-admin-activation";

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
  const [activation, setActivation] = useState<Activation | null>(null);
  const superAdminEmail = mode === "activate" ? activation?.email : undefined;
  const checkingActivation = mode === "activate" && !activation;
  const activationError = mode === "activate" ? activation?.error : undefined;

  useEffect(() => {
    if (mode !== "activate") return;
    const controller = new AbortController();
    fetch(activationEndpoint, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Activation check failed.");
        const result = await response.json() as Activation;
        if (controller.signal.aborted) return;
        if (result.alreadyActive && result.email) {
          setMode("login");
          setEmail(result.email);
          setFeedback("Your Super Admin account is already active. Sign in with your existing password.");
          return;
        }
        setActivation(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setActivation({ error: "Could not check activation. Try again in a moment." });
      });
    return () => controller.abort();
  }, [mode]);

  function switchMode(next: Mode) {
    setMode(next);
    setActivation(null);
    setPassword("");
    setFeedback(null);
    if (mode === "recover") window.history.replaceState(null, "", window.location.pathname);
  }

  async function openDashboard() {
    try {
      if (!await onSignIn()) setFeedback("This signed-in account does not have admin access.");
    } catch {
      setFeedback("Signed in, but the Admin Dashboard could not be loaded. Try again shortly.");
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (checkingActivation || activationError) return;
    setBusy(true);
    setFeedback(null);
    try {
      if (mode === "activate") {
        if (superAdminEmail) {
          const response = await fetch(activationEndpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ password }),
          });
          const result = await response.json() as Activation;
          if (!response.ok || !result.email) {
            if (response.status === 409) {
              setEmail(superAdminEmail);
              switchMode("login");
            }
            setFeedback(result.error ?? "Could not set your password. Try again shortly.");
            return;
          }
          setEmail(result.email);
          switchMode("login");
          try {
            await login(result.email, password);
          } catch {
            setFeedback("Your password is set. Sign in with your new password.");
            return;
          }
          await openDashboard();
        } else {
          await signup(email.trim(), password);
          setPassword("");
          setFeedback("Check your inbox or spam folder for a confirmation link, then sign in. Only assigned addresses get admin access.");
        }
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
        await openDashboard();
      }
    } catch (error) {
      if (error instanceof AuthError && error.status === 429) {
        setFeedback("Too many requests. Wait before trying again.");
      } else if (mode === "activate" && !superAdminEmail) {
        setFeedback("Could not request a confirmation email. If your account is already active, sign in or reset your password. Otherwise, try again later.");
      } else {
        setFeedback(mode === "login" ? "Could not sign in. Check your email, password and email confirmation." : "Could not complete this request. Try again shortly.");
      }
    } finally {
      setBusy(false);
    }
  }

  const heading = { login: "Admin Access", activate: "Activate Admin Login", forgot: "Reset Admin Password", recover: "Choose a New Password" }[mode];
  const button = { login: "Sign in", activate: superAdminEmail ? "Set password and sign in" : "Send confirmation email", forgot: "Send reset link", recover: "Save password" }[mode];

  return (
    <div className="min-h-screen bg-slate-50">
      <SiteHeader active="admin" />
      <main className="mx-auto max-w-md px-4 py-12 sm:py-20">
        <div className="rounded-3xl border border-jbn-100 bg-white p-6 shadow-sm sm:p-8">
          <JbnLogo />
          <h1 className="mt-5 text-2xl font-black text-jbn-950">{heading}</h1>
          <p className="mt-2 text-sm text-slate-600">{superAdminEmail ? "Your Netlify sign-in verified your Super Admin email. Set your password below; no confirmation email is needed." : "Use the email address assigned to you by the Super Admin."}</p>
          {checkingActivation ? <p role="status" className="mt-6 text-sm text-slate-600">Checking activation…</p> : activationError ? (
            <p role="status" className="mt-6 rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-800">{activationError}</p>
          ) : (
            <form onSubmit={submit} className="mt-6 space-y-4">
              {mode !== "recover" ? (
                <label className="block text-sm font-bold text-slate-700">
                  Admin email
                  <input type="email" required readOnly={Boolean(superAdminEmail)} autoComplete="username" value={superAdminEmail ?? email} onChange={(event) => setEmail(event.target.value)} className="mt-1.5 block w-full rounded-xl border border-slate-300 px-4 py-3 font-normal read-only:bg-slate-50" />
                </label>
              ) : null}
              {mode !== "forgot" ? (
                <div>
                  <label htmlFor="admin-password" className="mb-1.5 block text-sm font-bold text-slate-700">{mode === "login" ? "Password" : "New password (at least 8 characters)"}</label>
                  <PasswordInput id="admin-password" required minLength={mode === "login" ? undefined : 8} maxLength={superAdminEmail ? 72 : undefined} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} inputClassName="w-full rounded-xl border border-slate-300 bg-white py-3 pr-11 pl-4" />
                </div>
              ) : null}
              {feedback || message ? <p role="status" className="rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-800">{feedback ?? message}</p> : null}
              <button type="submit" disabled={busy} className="w-full rounded-xl bg-jbn-800 px-4 py-3 font-extrabold text-white transition hover:bg-jbn-700 disabled:opacity-60">{busy ? "Please wait…" : button}</button>
            </form>
          )}
          {mode === "activate" && activation && !superAdminEmail && !activationError ? (
            <p className="mt-4 text-sm text-slate-600">Super Admin? Open this page while signed into Netlify with your assigned email to set a password without a confirmation email.</p>
          ) : null}
          <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-sm font-semibold text-jbn-800">
            {mode === "login" ? <>
              <button type="button" disabled={busy} onClick={() => switchMode("activate")} className="hover:underline">First-time admin? Activate your login</button>
              <button type="button" disabled={busy} onClick={() => switchMode("forgot")} className="hover:underline">Forgot password?</button>
            </> : <button type="button" disabled={busy} onClick={() => switchMode("login")} className="hover:underline">Back to sign in</button>}
          </div>
        </div>
      </main>
    </div>
  );
}

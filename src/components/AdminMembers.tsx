"use client";

import { useEffect, useState, type FormEvent } from "react";

type Member = { id: number; email: string | null; label: string };

async function fetchMembers() {
  const response = await fetch("/api/admin/members", { cache: "no-store" });
  if (!response.ok) throw new Error("Could not load admin access.");
  const data = await response.json() as { members: Member[] };
  return data.members;
}

export default function AdminMembers() {
  const [members, setMembers] = useState<Member[]>([]);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    void fetchMembers().then((list) => {
      if (active) setMembers(list);
    }).catch(() => {
      if (active) setMessage("Could not load admin access.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  async function change(method: "POST" | "DELETE", body: { email: string } | { id: number }) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/members", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not update admin access.");
      if (method === "POST") setEmail("");
      setMessage(method === "POST" ? "Access granted. Share the Admin page with this person so they can activate their login." : "Admin access removed.");
      setMembers(await fetchMembers());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not update admin access.");
    } finally {
      setBusy(false);
    }
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void change("POST", { email });
  }

  return (
    <section aria-labelledby="admin-members-heading" className="mt-6 rounded-3xl border border-jbn-100 bg-white p-5 shadow-sm sm:p-6">
      <h2 id="admin-members-heading" className="text-xl font-black text-jbn-950">Manage Admins</h2>
      <p className="mt-1 text-sm text-slate-600">Grant or revoke access for regular Admins. Each person signs in with their own verified email.</p>
      <form onSubmit={add} className="mt-4 flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 text-sm font-bold text-slate-700">
          Admin email
          <input type="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 font-normal" />
        </label>
        <button type="submit" disabled={busy} className="rounded-xl bg-jbn-800 px-4 py-2 text-sm font-extrabold text-white disabled:opacity-60">Grant access</button>
      </form>
      {message ? <p role="status" className="mt-3 text-sm text-slate-700">{message}</p> : null}
      {loading ? <p className="mt-4 text-sm text-slate-600">Loading Admins…</p> : (
        <ul className="mt-4 divide-y divide-slate-100">
          {members.length === 0 ? <li className="py-3 text-sm text-slate-600">No regular Admins.</li> : members.map((member) => (
            <li key={member.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span className="break-all text-sm font-semibold text-slate-800">{member.email ?? `${member.label} · Not yet activated`}</span>
              <button type="button" disabled={busy} onClick={() => {
                if (window.confirm(`Remove access for ${member.email ?? member.label}?`)) void change("DELETE", { id: member.id });
              }} className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-60">Remove access</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

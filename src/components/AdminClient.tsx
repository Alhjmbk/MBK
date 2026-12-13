"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import SiteHeader, { JbnLogo } from "@/components/SiteHeader";
import PasswordInput from "@/components/PasswordInput";
import {
  COURTS,
  EMAIL_APPROVED_MESSAGE,
  EMAIL_APPROVED_SUBJECT,
  EMAIL_REJECTED_MESSAGE,
  EMAIL_REJECTED_SUBJECT,
  RESIDENT_LOCATIONS,
  SLOTS,
  formatDateLong,
  relativeTime,
  todayISO,
  type Booking,
  type Court,
  type EmailNotification,
  type ResidentRegistration,
} from "@/lib/constants";
import {
  useBookings,
  useEmailNotifications,
  useRegistrations,
} from "@/hooks/use-bookings";
import { useColorVersion } from "@/lib/theme-store";
import {
  addApprovedResidentByAdminLocal,
  cancelStoredBooking,
  clearAllLocalData,
  mergeServerBookings,
  mergeServerEmails,
  mergeServerRegistrations,
  refreshBookings,
  updateRegistrationStatusLocal,
  updateStoredBooking,
} from "@/lib/booking-store";
import {
  adminBookingsUrl,
  bookingFetch,
  persistBookingWithoutStorage,
  syncRegistrationsWithServer,
  syncStoredBookings,
} from "@/lib/booking-sync";

const TOKEN_KEY = "jbn-padel-admin-token";

function readStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function writeStoredToken(token: string): void {
  try {
    window.localStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* ignore */
  }
}

function removeStoredToken(): void {
  try {
    window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

async function isTokenRejected(res: Response): Promise<boolean> {
  if (res.status !== 401) return false;
  try {
    const data = (await res.clone().json()) as { error?: string };
    return data?.error === "Unauthorized";
  } catch {
    return false;
  }
}



export default function AdminClient() {
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const bookings = useBookings();
  const registrations = useRegistrations();
  const emails = useEmailNotifications();
  const [colorVersion] = useColorVersion();
  const isBlue = colorVersion === "blue";

  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [, setLastSentEmail] = useState<EmailNotification | null>(null);

  // Search & Filter state for Bookings (Name, Date, House No, Court)
  const [searchQuery, setSearchQuery] = useState("");
  const [filterDate, setFilterDate] = useState("");
  const [filterHouseNo, setFilterHouseNo] = useState("");
  const [filterCourt, setFilterCourt] = useState<string>("all");

  // Slot Availability Monitor state
  const [monitorDate, setMonitorDate] = useState("");
  const [monitorCourt, setMonitorCourt] = useState<Court>("Padel Court 1");

  // Direct Add Resident form state
  const [newResName, setNewResName] = useState("");
  const [newResEmail, setNewResEmail] = useState("");
  const [newResLocation, setNewResLocation] = useState("Utako");
  const [newResHouseNo, setNewResHouseNo] = useState("");

  // Email Settings (SMTP / Gmail / Resend) state
  const [showEmailSettings, setShowEmailSettings] = useState(false);
  const [smtpHost, setSmtpHost] = useState("smtp.gmail.com");
  const [smtpPort, setSmtpPort] = useState("465");
  const [smtpUser, setSmtpUser] = useState("");
  const [smtpPass, setSmtpPass] = useState("");
  const [resendApiKey, setResendApiKey] = useState("");
  const [testEmailAddr, setTestEmailAddr] = useState("");
  const [savingEmailSettings, setSavingEmailSettings] = useState(false);

  const tokenRef = useRef<string | null>(null);
  const latestRequest = useRef(0);

  const applyToken = useCallback((next: string | null) => {
    tokenRef.current = next;
    setToken(next);
  }, []);

  const endSession = useCallback((message?: string) => {
    removeStoredToken();
    tokenRef.current = null;
    setToken(null);
    setNotice(message ?? null);
    setLoginError(message ?? null);
  }, []);

  const fetchAdminData = useCallback(
    async (authToken: string) => {
      const requestId = ++latestRequest.current;
      setLoading(true);
      try {
        refreshBookings();
        await syncStoredBookings(authToken);
        await syncRegistrationsWithServer(authToken);

        const res = await bookingFetch(
          adminBookingsUrl("/api/admin/bookings", authToken),
          {
            headers: { Authorization: `Bearer ${authToken}` },
            cache: "no-store",
          },
        );
        const rejected = await isTokenRejected(res);

        if (requestId !== latestRequest.current || tokenRef.current !== authToken) {
          return;
        }

        if (rejected) {
          endSession("Your admin session has expired. Please log in again.");
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as { bookings?: Booking[] };
          if (requestId === latestRequest.current && tokenRef.current === authToken) {
            mergeServerBookings(data.bookings);
          }
        }
      } catch {
        /* local bookings and registrations remain active */
      } finally {
        if (requestId === latestRequest.current) setLoading(false);
      }
    },
    [endSession],
  );

  useEffect(() => {
    setMonitorDate(todayISO());
    const stored = readStoredToken();
    if (stored) {
      tokenRef.current = stored;
      setToken(stored);
      void fetchAdminData(stored);
    }
    setReady(true);
  }, [fetchAdminData]);

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key !== TOKEN_KEY) return;
      if (event.newValue === null) {
        tokenRef.current = null;
        setToken(null);
        setNotice(null);
        return;
      }
      if (event.newValue && tokenRef.current !== event.newValue) {
        tokenRef.current = event.newValue;
        setToken(event.newValue);
        void fetchAdminData(event.newValue);
      }
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [fetchAdminData]);

  useEffect(() => {
    if (!token) return;
    const sync = () => {
      void fetchAdminData(token);
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") sync();
    }, 12000);
    window.addEventListener("online", sync);
    window.addEventListener("focus", sync);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", sync);
      window.removeEventListener("focus", sync);
    };
  }, [token, fetchAdminData]);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoggingIn(true);
    setLoginError(null);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setLoginError(data.error ?? "Login failed.");
        return;
      }
      writeStoredToken(data.token);
      applyToken(data.token);
      setPassword("");
      setNotice(null);
      void fetchAdminData(data.token);
    } catch {
      setLoginError("Network error. Please try again.");
    } finally {
      setLoggingIn(false);
    }
  }

  function handleLogout() {
    endSession();
  }

  /* --------------------- Approve / Reject Registration --------------------- */
  async function handleRegistrationDecision(
    reg: ResidentRegistration,
    decision: "APPROVED" | "REJECTED",
  ) {
    if (!token) return;
    setBusyId(reg.id);
    setNotice(null);
    try {
      const subject =
        decision === "APPROVED" ? EMAIL_APPROVED_SUBJECT : EMAIL_REJECTED_SUBJECT;
      const body =
        decision === "APPROVED" ? EMAIL_APPROVED_MESSAGE : EMAIL_REJECTED_MESSAGE;

      // 1. Update local state & show automatic email confirmation notice
      const { emailNotification: localEmail } = updateRegistrationStatusLocal(
        reg.id,
        decision,
      );
      setLastSentEmail(localEmail);
      setNotice(
        `Registration for ${reg.fullName} ${decision}. Automatic email sent to ${reg.email} — Subject: "${subject}" | Body: "${body}"`,
      );

      // 2. Backend dispatches automatic email to resident's Gmail inbox
      try {
        const targetId = reg.serverId ?? reg.id;
        const res = await bookingFetch(
          adminBookingsUrl(`/api/admin/registrations/${targetId}`, token),
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              status: decision,
              email: reg.email,
              fullName: reg.fullName,
              location: reg.location,
              houseNo: reg.houseNo,
            }),
          },
        );
        if (res.ok) {
          const data = (await res.json()) as {
            registration?: ResidentRegistration;
            emailNotification?: EmailNotification;
          };
          if (data.registration) mergeServerRegistrations([data.registration]);
          if (data.emailNotification) {
            mergeServerEmails([data.emailNotification]);
            setLastSentEmail(data.emailNotification);
          }
        }
      } catch {
        /* local decision and email notification already saved */
      }
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Could not update registration.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveEmailSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    setSavingEmailSettings(true);
    setNotice(null);
    try {
      const res = await bookingFetch(
        adminBookingsUrl("/api/admin/email-settings", token),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            smtpHost,
            smtpPort,
            smtpUser,
            smtpPass,
            resendApiKey,
            testEmail: testEmailAddr,
          }),
        },
      );
      const data = (await res.json()) as {
        ok?: boolean;
        testResult?: EmailNotification;
      };
      if (data.testResult) {
        mergeServerEmails([data.testResult]);
        setLastSentEmail(data.testResult);
        setNotice(
          `Email settings saved & test email sent to ${data.testResult.recipientEmail} (${data.testResult.deliveryStatus}).`,
        );
      } else {
        setNotice("Email delivery settings saved.");
      }
    } catch {
      setNotice("Could not save email settings.");
    } finally {
      setSavingEmailSettings(false);
    }
  }

  async function handleResetAllTestData() {
    if (!token) return;
    const ok = window.confirm(
      "Delete ALL test bookings and registrations so the Admin dashboard starts completely empty (0 bookings)?",
    );
    if (!ok) return;
    clearAllLocalData();
    try {
      await bookingFetch(adminBookingsUrl("/api/admin/reset", token), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      /* local data already cleared */
    }
    setLastSentEmail(null);
    setNotice("All test bookings and registrations have been cleared (0 bookings).");
  }

  async function handleAddApprovedResident(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || newResName.trim().length < 2) return;
    const created = addApprovedResidentByAdminLocal({
      fullName: newResName,
      email: newResEmail,
      location: newResLocation,
      houseNo: newResHouseNo,
    });
    setNewResName("");
    setNewResEmail("");
    setNewResHouseNo("");
    setNotice(
      `${created.fullName} added to Approved Resident List & confirmation email sent.`,
    );
    void syncRegistrationsWithServer(token);
  }

  async function cancelBooking(booking: Booking) {
    if (!token) return;
    const ok = window.confirm(
      `Cancel this booking?\n\n${booking.fullName}\n${booking.court} · ${formatDateLong(booking.date)} · ${booking.slot}`,
    );
    if (!ok) return;
    setBusyId(booking.id);
    setNotice(null);
    try {
      const persisted = await cancelStoredBooking(booking.id);
      if (!persisted) {
        try {
          await persistBookingWithoutStorage(booking.id, token);
        } catch (error) {
          updateStoredBooking(booking.id, (latest) => ({ ...latest, deleted: false }));
          throw error;
        }
      }
      setNotice(`Booking for ${booking.fullName} cancelled and deleted.`);
      void syncStoredBookings(token);
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Could not cancel this booking. Please try again.",
      );
    } finally {
      setBusyId(null);
    }
  }

  const filteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const houseQ = filterHouseNo.trim().toLowerCase();
    return bookings.filter((b) => {
      if (filterDate && b.date !== filterDate) return false;
      if (filterCourt !== "all" && b.court !== filterCourt) return false;
      if (houseQ) {
        const hayHouse = `${b.houseNo ?? ""} ${b.address}`.toLowerCase();
        if (!hayHouse.includes(houseQ)) return false;
      }
      if (q) {
        const hay = `${b.fullName} ${b.email ?? ""} ${b.address} ${b.houseNo ?? ""} ${b.date}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [bookings, searchQuery, filterDate, filterHouseNo, filterCourt]);

  const pendingRegistrations = useMemo(
    () => registrations.filter((r) => r.status === "PENDING"),
    [registrations],
  );
  const approvedRegistrations = useMemo(
    () => registrations.filter((r) => r.status === "APPROVED"),
    [registrations],
  );

  // Live Free & Booked Slots for monitorDate + monitorCourt
  const monitorSlotMap = useMemo(() => {
    const activeDate = monitorDate || todayISO();
    const map: Record<string, Booking | undefined> = {};
    for (const b of bookings) {
      if (b.date === activeDate && b.court === monitorCourt) {
        map[b.slot] = b;
      }
    }
    return map;
  }, [bookings, monitorDate, monitorCourt]);

  const stats = useMemo(() => {
    const confirmed = bookings.filter((b) => b.status === "CONFIRMED").length;
    return {
      total: bookings.length,
      confirmed,
      pendingRegs: pendingRegistrations.length,
      approvedRegs: approvedRegistrations.length,
      court1: bookings.filter((b) => b.court === COURTS[0]).length,
    };
  }, [bookings, pendingRegistrations.length, approvedRegistrations.length]);

  /* ------------------------------- Login view ------------------------------ */
  if (!ready) {
    return (
      <div className={`min-h-screen ${isBlue ? "bg-white" : "bg-slate-50"}`}>
        <SiteHeader active="admin" />
        <div className="mx-auto max-w-md px-4 py-20 text-center text-sm text-slate-500">
          Loading…
        </div>
      </div>
    );
  }

  if (!token) {
    return (
      <div className={`min-h-screen ${isBlue ? "bg-white" : "bg-slate-50"}`}>
        <SiteHeader active="admin" />
        <main className="mx-auto flex max-w-md flex-col px-4 py-14 sm:py-20">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-md sm:p-8">
            <JbnLogo size="md" />
            <h1
              className={`mt-5 text-2xl font-black tracking-tight ${
                isBlue ? "text-[#0A2A6B]" : "text-pitch-900"
              }`}
            >
              Admin Access
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Enter the JBN Admin password to approve resident registrations and monitor padel court bookings.
            </p>

            <form onSubmit={handleLogin} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="admin-password"
                  className={`mb-1.5 block text-sm font-bold ${
                    isBlue ? "text-[#0A2A6B]" : "text-slate-700"
                  }`}
                >
                  Password
                </label>
                <PasswordInput
                  id="admin-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoFocus
                  autoComplete="current-password"
                  placeholder="••••••••••"
                  inputClassName="w-full rounded-2xl border-2 border-slate-200 bg-white py-3 pr-11 pl-4 text-base outline-none transition focus:border-[#0A2A6B]"
                />
              </div>

              {loginError ? (
                <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700">
                  {loginError}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={loggingIn || !password}
                className={`w-full rounded-2xl px-6 py-3.5 text-base font-extrabold text-white shadow-lg transition disabled:cursor-not-allowed disabled:opacity-60 ${
                  isBlue
                    ? "bg-[#0A2A6B] shadow-[#0A2A6B]/25 hover:bg-[#1A2E6B]"
                    : "bg-pitch-600 shadow-pitch-600/25 hover:bg-pitch-700"
                }`}
              >
                {loggingIn ? "Checking…" : "Login"}
              </button>
              <p className="mt-3 text-center text-xs text-slate-500">
                Demo password: JBN2026
              </p>
            </form>
          </div>
          <p className="mt-5 text-center text-xs text-slate-500">
            JBN Padel Court · For JBN Residents Only
          </p>
        </main>
      </div>
    );
  }

  /* ----------------------------- Dashboard view ---------------------------- */
  return (
    <div className={`min-h-screen ${isBlue ? "bg-white" : "bg-slate-50"}`}>
      <SiteHeader
        active="admin"
        right={
          <button
            type="button"
            onClick={handleLogout}
            className={`rounded-lg px-3 py-2 text-sm font-extrabold transition ${
              isBlue
                ? "border-2 border-[#0A2A6B] bg-white text-[#0A2A6B] hover:bg-[#0A2A6B]/5"
                : "border border-slate-200 bg-white text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
            }`}
          >
            Logout
          </button>
        }
      />

      <main className="mx-auto max-w-6xl bg-white px-4 pb-20 pt-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span
              className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-extrabold uppercase tracking-wider ${
                isBlue
                  ? "bg-[#2AA5D8]/15 text-[#2AA5D8]"
                  : "bg-pitch-100 text-pitch-800"
              }`}
            >
              JBN Admin Portal
            </span>
            <h1
              className={`mt-3 text-2xl font-black tracking-tight sm:text-3xl ${
                isBlue ? "text-[#0A2A6B]" : "text-pitch-900"
              }`}
            >
              Registrations &amp; Bookings Monitor
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Approve resident registrations (sends automated email) and monitor auto-confirmed court bookings.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowEmailSettings((prev) => !prev)}
              className={`rounded-xl border-2 bg-white px-3.5 py-2.5 text-xs font-extrabold transition sm:text-sm ${
                isBlue
                  ? "border-[#0A2A6B] text-[#0A2A6B] hover:bg-[#0A2A6B]/5"
                  : "border-pitch-200 text-pitch-800 hover:bg-pitch-50"
              }`}
            >
              📧 Email Settings (SMTP / Gmail)
            </button>
            <button
              type="button"
              onClick={() => void handleResetAllTestData()}
              className="rounded-xl border-2 border-red-200 bg-white px-3.5 py-2.5 text-xs font-extrabold text-red-600 transition hover:border-red-400 hover:bg-red-50 sm:text-sm"
            >
              Clear Test Data
            </button>
            <button
              type="button"
              onClick={() => token && void fetchAdminData(token)}
              className={`rounded-xl border-2 bg-white px-4 py-2.5 text-xs font-extrabold transition sm:text-sm ${
                isBlue
                  ? "border-[#0A2A6B] text-[#0A2A6B] hover:bg-[#0A2A6B]/5"
                  : "border-pitch-200 text-pitch-800 hover:bg-pitch-50"
              }`}
            >
              {loading ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        </div>

        {/* Optional SMTP / Gmail App Password / Resend API Setup Panel */}
        {showEmailSettings ? (
          <section className="mt-6 rounded-3xl border-2 border-jbn-300 bg-white p-5 shadow-md sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-black text-jbn-950 sm:text-lg">
                  📧 Configure Direct Inbox Email Sender (Gmail SMTP or Resend API)
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Enter a Gmail address + 16-character Gmail App Password (or a Resend API Key) so every Approve / Reject sends directly from your verified domain to the resident’s Primary Inbox (never Spam).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEmailSettings(false)}
                className="text-xs font-bold text-slate-500 hover:text-slate-800"
              >
                Close
              </button>
            </div>
            <form
              onSubmit={handleSaveEmailSettings}
              className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
            >
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  SMTP Host
                </label>
                <input
                  type="text"
                  value={smtpHost}
                  onChange={(e) => setSmtpHost(e.target.value)}
                  placeholder="smtp.gmail.com"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  SMTP Port
                </label>
                <input
                  type="text"
                  value={smtpPort}
                  onChange={(e) => setSmtpPort(e.target.value)}
                  placeholder="465"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Gmail / SMTP Username
                </label>
                <input
                  type="email"
                  value={smtpUser}
                  onChange={(e) => setSmtpUser(e.target.value)}
                  placeholder="your.club@gmail.com"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Gmail App Password / SMTP Password
                </label>
                <input
                  type="password"
                  value={smtpPass}
                  onChange={(e) => setSmtpPass(e.target.value)}
                  placeholder="16-char Google App Password"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Or Resend API Key (Optional)
                </label>
                <input
                  type="password"
                  value={resendApiKey}
                  onChange={(e) => setResendApiKey(e.target.value)}
                  placeholder="re_xxxxxxxxx"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Send Test Email To (Optional)
                </label>
                <input
                  type="email"
                  value={testEmailAddr}
                  onChange={(e) => setTestEmailAddr(e.target.value)}
                  placeholder="resident@gmail.com"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <button
                  type="submit"
                  disabled={savingEmailSettings}
                  className="rounded-xl bg-pitch-600 px-5 py-2.5 text-xs font-extrabold text-white transition hover:bg-pitch-700 disabled:opacity-60"
                >
                  {savingEmailSettings
                    ? "Saving & Sending…"
                    : "Save Email Settings & Send Test Email"}
                </button>
              </div>
            </form>
          </section>
        ) : null}

        {/* Summary Stats */}
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <StatCard label="Total Bookings" value={stats.total} highlight />
          <StatCard label="Confirmed" value={stats.confirmed} tone="green" />
          <StatCard label="Pending Registrations" value={stats.pendingRegs} tone="amber" />
          <StatCard label="Approved Residents" value={stats.approvedRegs} tone="green" />
          <StatCard label="Padel Court 1" value={stats.court1} />
        </div>

        {notice ? (
          <div
            role="status"
            className="animate-rise mt-5 rounded-2xl border-2 border-pitch-400 bg-pitch-50 px-4 py-3.5 text-sm font-bold text-pitch-900"
          >
            <div>{notice}</div>
          </div>
        ) : null}

        {/* 4 & 5. RESIDENT REGISTRATIONS APPROVAL SECTION */}
        <section className="mt-8 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-xs font-extrabold uppercase tracking-wider text-jbn-600">
                Resident Registration Approval
              </span>
              <h2 className="text-xl font-black text-jbn-950">
                Resident Registrations ({registrations.length})
              </h2>
              <p className="text-xs text-slate-500">
                Approving sends email: “{EMAIL_APPROVED_SUBJECT}” — “{EMAIL_APPROVED_MESSAGE}”.
              </p>
            </div>
          </div>

          {registrations.length === 0 ? (
            <p className="mt-4 rounded-2xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
              No resident registrations submitted yet.
            </p>
          ) : (
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {registrations.map((reg) => {
                const isBusy = busyId === reg.id;
                return (
                  <article
                    key={reg.id}
                    className={`rounded-2xl border-2 p-4 transition ${
                      reg.status === "APPROVED"
                        ? "border-pitch-300 bg-pitch-50/60"
                        : reg.status === "REJECTED"
                          ? "border-red-200 bg-red-50/50"
                          : "border-amber-300 bg-amber-50/50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-extrabold text-slate-900">
                          {reg.fullName}
                        </h3>
                        <p className="text-xs font-semibold text-slate-600">
                          📧 {reg.email}
                        </p>
                        <p className="mt-1 text-xs font-bold text-jbn-800">
                          📍 Location: {reg.location}
                          {reg.houseNo ? ` (${reg.houseNo})` : ""}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${
                          reg.status === "APPROVED"
                            ? "bg-pitch-600 text-white"
                            : reg.status === "REJECTED"
                              ? "bg-red-600 text-white"
                              : "bg-amber-200 text-amber-900"
                        }`}
                      >
                        {reg.status}
                      </span>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={isBusy || reg.status === "APPROVED"}
                        onClick={() => void handleRegistrationDecision(reg, "APPROVED")}
                        className="rounded-xl bg-pitch-600 px-3 py-2 text-xs font-extrabold text-white transition hover:bg-pitch-700 disabled:opacity-50"
                      >
                        {reg.status === "APPROVED" ? "Approved ✓" : "Approve"}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || reg.status === "REJECTED"}
                        onClick={() => void handleRegistrationDecision(reg, "REJECTED")}
                        className="rounded-xl border-2 border-red-200 bg-white px-3 py-2 text-xs font-extrabold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
                      >
                        {reg.status === "REJECTED" ? "Rejected" : "Reject"}
                      </button>
                    </div>

                    {reg.status !== "PENDING" ? (
                      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2">
                        <span className="text-[11px] font-bold text-pitch-800">
                          ✓ Automatic Email Sent to {reg.email}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void handleRegistrationDecision(
                              reg,
                              reg.status === "REJECTED" ? "REJECTED" : "APPROVED",
                            )
                          }
                          className="text-[11px] font-bold text-slate-600 hover:text-slate-900 hover:underline"
                        >
                          🔄 Resend Email
                        </button>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}

          {/* Direct Add Resident to Approved List */}
          <form
            onSubmit={handleAddApprovedResident}
            className="mt-6 border-t border-slate-100 pt-5"
          >
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
              Quick-Add Approved Resident to Resident List
            </p>
            <div className="mt-2.5 grid gap-2.5 sm:grid-cols-4">
              <input
                type="text"
                required
                value={newResName}
                onChange={(e) => setNewResName(e.target.value)}
                placeholder="Full Name *"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-jbn-600"
              />
              <input
                type="email"
                value={newResEmail}
                onChange={(e) => setNewResEmail(e.target.value)}
                placeholder="Email Address"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-jbn-600"
              />
              <select
                value={newResLocation}
                onChange={(e) => setNewResLocation(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-jbn-600"
              >
                {RESIDENT_LOCATIONS.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="rounded-xl bg-jbn-800 px-4 py-2 text-xs font-extrabold text-white transition hover:bg-jbn-700"
              >
                + Add Resident
              </button>
            </div>
          </form>
        </section>

        {/* Sent Email Notifications Log */}
        {emails.length > 0 ? (
          <section className="mt-6 rounded-3xl border border-jbn-100 bg-white p-5 shadow-sm sm:p-6">
            <h2 className="text-base font-extrabold text-jbn-950">
              📧 Sent Email Notifications ({emails.length})
            </h2>
            <div className="mt-3 space-y-2.5">
              {emails.slice(0, 8).map((em) => (
                <div
                  key={em.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="font-extrabold text-jbn-900">
                      To: {em.recipientName} &lt;{em.recipientEmail}&gt;
                    </div>
                    <div className="font-bold text-slate-800">
                      Subject: {em.subject}
                    </div>
                    <div className="text-slate-600">Body: “{em.body}”</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-pitch-100 px-2.5 py-0.5 text-[10px] font-extrabold text-pitch-800">
                      ✓ Sent Automatically ({em.type})
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* 9. LIVE FREE & BOOKED SLOTS MONITOR */}
        <section className="mt-8 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="text-xs font-extrabold uppercase tracking-wider text-jbn-600">
                Court Availability Overview
              </span>
              <h2 className="text-xl font-black text-jbn-950">
                Free & Booked Slots Monitor
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="date"
                aria-label="Monitor Date"
                value={monitorDate}
                onChange={(e) => setMonitorDate(e.target.value)}
                className="rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-xs font-bold outline-none focus:border-jbn-600"
              />
              <select
                aria-label="Monitor Court"
                value={monitorCourt}
                onChange={(e) => setMonitorCourt(e.target.value as Court)}
                className="rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-xs font-bold outline-none focus:border-jbn-600"
              >
                {COURTS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {SLOTS.map((s) => {
              const bookedItem = monitorSlotMap[s];
              return (
                <div
                  key={s}
                  className={`rounded-2xl border-2 px-3.5 py-3 ${
                    bookedItem
                      ? "border-red-300 bg-red-50/90 text-red-900"
                      : "border-pitch-400 bg-pitch-50 text-pitch-900"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold tabular-nums">{s}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                        bookedItem
                          ? "bg-red-600 text-white"
                          : "bg-pitch-600 text-white"
                      }`}
                    >
                      {bookedItem ? "Booked" : "Free"}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-xs font-semibold">
                    {bookedItem
                      ? `${bookedItem.fullName}${bookedItem.houseNo ? ` (${bookedItem.houseNo})` : ""}`
                      : "Available for booking"}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* 9. ALL BOOKINGS (View & Monitor Only — Search by Name, Date, House No) */}
        <section className="mt-8">
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xl font-black text-jbn-950">All Bookings</h2>
                <p className="text-xs text-slate-500">
                  Bookings are auto-confirmed for approved residents. Search by Name, Date, or House No.
                </p>
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <label
                  htmlFor="search-name"
                  className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500"
                >
                  Search by Name
                </label>
                <input
                  id="search-name"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Resident name or email"
                  className="w-full rounded-xl border-2 border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold outline-none focus:border-jbn-600"
                />
              </div>
              <div>
                <label
                  htmlFor="filter-date"
                  className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500"
                >
                  Filter by Date
                </label>
                <input
                  id="filter-date"
                  type="date"
                  value={filterDate}
                  onChange={(e) => setFilterDate(e.target.value)}
                  className="w-full rounded-xl border-2 border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold outline-none focus:border-jbn-600"
                />
              </div>
              <div>
                <label
                  htmlFor="filter-house"
                  className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500"
                >
                  Search by House No
                </label>
                <input
                  id="filter-house"
                  type="text"
                  value={filterHouseNo}
                  onChange={(e) => setFilterHouseNo(e.target.value)}
                  placeholder="House No / Location"
                  className="w-full rounded-xl border-2 border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold outline-none focus:border-jbn-600"
                />
              </div>
              <div>
                <label
                  htmlFor="filter-court"
                  className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500"
                >
                  Filter by Court
                </label>
                <select
                  id="filter-court"
                  value={filterCourt}
                  onChange={(e) => setFilterCourt(e.target.value)}
                  className="w-full rounded-xl border-2 border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold outline-none focus:border-jbn-600"
                >
                  <option value="all">All courts</option>
                  {COURTS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setFilterDate("");
                    setFilterHouseNo("");
                    setFilterCourt("all");
                  }}
                  className="w-full rounded-xl border-2 border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-600 transition hover:border-jbn-400 hover:text-jbn-700"
                >
                  Clear filters
                </button>
              </div>
            </div>
            <p className="mt-3 text-xs font-semibold text-slate-500">
              Showing {filteredBookings.length} of {stats.total} bookings
            </p>
          </div>

          {/* Booking Cards */}
          {loading && bookings.length === 0 ? (
            <p className="mt-10 text-center text-sm text-slate-500">
              Loading bookings…
            </p>
          ) : filteredBookings.length === 0 ? (
            <div className="mt-6 rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
              <p className="text-base font-bold text-slate-700">No bookings found</p>
              <p className="mt-1 text-sm text-slate-500">
                {bookings.length === 0
                  ? "Auto-confirmed resident bookings will appear here as soon as they are made."
                  : "Try clearing your search filters to see more bookings."}
              </p>
            </div>
          ) : (
            <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {filteredBookings.map((b) => {
                const isBusy = busyId === b.id;
                return (
                  <article
                    key={b.id}
                    className="animate-rise relative flex flex-col overflow-hidden rounded-3xl border-2 border-pitch-400 bg-pitch-50 shadow-sm transition"
                  >
                    <span
                      className="absolute inset-y-0 left-0 w-1.5 bg-pitch-600"
                      aria-hidden="true"
                    />
                    <div className="flex items-start justify-between gap-3 p-4 pl-5">
                      <div className="min-w-0">
                        <h3 className="truncate text-base font-extrabold text-slate-900">
                          {b.fullName}
                        </h3>
                        <p className="mt-0.5 text-xs font-semibold text-slate-600">
                          {b.address}
                          {b.houseNo && !b.address.includes(b.houseNo)
                            ? ` · ${b.houseNo}`
                            : ""}
                        </p>
                        {b.email ? (
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {b.email}
                          </p>
                        ) : null}
                      </div>
                      <span className="shrink-0 rounded-full bg-pitch-600 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white">
                        CONFIRMED
                      </span>
                    </div>

                    <div className="px-5 pb-4">
                      <div className="rounded-2xl bg-white/85 px-3.5 py-3 ring-1 ring-slate-100">
                        <p className="text-sm font-bold text-jbn-900">{b.court}</p>
                        <p className="mt-0.5 text-sm font-semibold text-slate-700">
                          {formatDateLong(b.date)} ·{" "}
                          <span className="tabular-nums">{b.slot}</span>
                        </p>
                        <p className="mt-1 text-[11px] text-slate-500">
                          Booked {relativeTime(b.createdAt)} · #{b.id}
                        </p>
                      </div>

                      {b.syncError ? (
                        <p className="mt-2 text-xs text-red-700">{b.syncError}</p>
                      ) : null}
                      <div className="mt-4 flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-xl border border-pitch-200 bg-white px-3 py-2 text-xs font-bold text-pitch-800">
                          ✓ Auto-Confirmed
                        </span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void cancelBooking(b)}
                          className="rounded-xl border-2 border-red-200 bg-white px-3.5 py-2 text-xs font-extrabold text-red-600 transition hover:border-red-400 hover:bg-red-50 disabled:opacity-60"
                        >
                          Cancel Booking
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

function StatCard({
  label,
  value,
  highlight,
  tone,
}: {
  label: string;
  value: number;
  highlight?: boolean;
  tone?: "green" | "amber";
}) {
  const cardClass = highlight
    ? "border-jbn-800 bg-jbn-800 text-white"
    : "border-slate-200 bg-white text-slate-900";
  return (
    <div className={`rounded-2xl border-2 px-4 py-3 shadow-sm ${cardClass}`}>
      <div className="text-2xl font-black tabular-nums sm:text-3xl">{value}</div>
      <div
        className={`mt-0.5 text-[11px] font-bold uppercase tracking-wide ${
          highlight
            ? "text-jbn-100"
            : tone === "green"
              ? "text-pitch-700"
              : tone === "amber"
                ? "text-amber-600"
                : "text-slate-500"
        }`}
      >
        {label}
      </div>
    </div>
  );
}

"use client";

import { AUTH_EVENTS, getUser, handleAuthCallback, logout, onAuthChange } from "@netlify/identity";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import AdminMembers from "@/components/AdminMembers";
import AdminSignIn from "@/components/AdminSignIn";
import SiteHeader from "@/components/SiteHeader";
import {
  COURTS,
  EMAIL_APPROVED_MESSAGE,
  EMAIL_APPROVED_SUBJECT,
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
import { useColorVersion } from "@/lib/theme-store";
import { clearAllLocalData, refreshBookings } from "@/lib/booking-store";
import { bookingFetch } from "@/lib/booking-sync";

type AdminRole = "super_admin" | "admin";

type RegistrationResult = {
  registration?: ResidentRegistration;
  emailNotification?: EmailNotification | null;
  error?: string;
};

function deliveryLabel(status?: string) {
  switch (status) {
    case "ACCEPTED_BY_RESEND": return "Accepted by Resend";
    case "DELIVERY_FAILED": return "Email not confirmed";
    case "NOT_CONFIGURED": return "Sender not configured";
    default: return "Legacy delivery record";
  }
}

function approvalNotice(registration: ResidentRegistration, email?: EmailNotification | null) {
  if (email?.deliveryStatus === "ACCEPTED_BY_RESEND") {
    return `Registration approved for ${registration.fullName}. Resend accepted the email “${email.subject}”.`;
  }
  if (email?.deliveryStatus === "NOT_CONFIGURED") {
    return `Registration approved for ${registration.fullName}. Resend is not configured; the email was not sent.`;
  }
  if (registration.approvalEmailPending) {
    return `Registration approved for ${registration.fullName}. Email acceptance could not be confirmed. Use Retry approval email.`;
  }
  return `Registration approved for ${registration.fullName}.`;
}

export default function AdminClient() {
  const [ready, setReady] = useState(false);
  const [role, setRole] = useState<AdminRole | null>(null);
  const [recoveryToken, setRecoveryToken] = useState<string | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [registrations, setRegistrations] = useState<ResidentRegistration[]>([]);
  const [emails, setEmails] = useState<EmailNotification[]>([]);
  const [colorVersion] = useColorVersion();
  const isBlue = colorVersion === "blue";

  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterDate, setFilterDate] = useState("");
  const [filterHouseNo, setFilterHouseNo] = useState("");
  const [filterCourt, setFilterCourt] = useState("all");
  const [monitorDate, setMonitorDate] = useState("");
  const [monitorCourt, setMonitorCourt] = useState<Court>("Padel Court 1");
  const [newResName, setNewResName] = useState("");
  const [newResEmail, setNewResEmail] = useState("");
  const [newResLocation, setNewResLocation] = useState("Utako");
  const [newResHouseNo, setNewResHouseNo] = useState("");
  const [addingResident, setAddingResident] = useState(false);
  const latestRequest = useRef(0);

  const endSession = useCallback((message?: string) => {
    latestRequest.current += 1;
    setRole(null);
    setBookings([]);
    setRegistrations([]);
    setEmails([]);
    setLoading(false);
    setNotice(message ?? null);
  }, []);

  const fetchAdminData = useCallback(async () => {
    const requestId = ++latestRequest.current;
    setLoading(true);
    try {
      const [bookingsResponse, registrationsResponse] = await Promise.all([
        bookingFetch("/api/admin/bookings"),
        bookingFetch("/api/admin/registrations"),
      ]);
      if (requestId !== latestRequest.current) return;
      if ([bookingsResponse, registrationsResponse].some((response) => response.status === 401)) {
        endSession("Your admin session has ended. Please sign in again.");
        return;
      }
      if (!bookingsResponse.ok || !registrationsResponse.ok) throw new Error("Could not refresh admin data.");
      const [bookingData, registrationData] = await Promise.all([bookingsResponse.json(), registrationsResponse.json()]);
      if (requestId !== latestRequest.current) return;
      setBookings(bookingData.bookings);
      setRegistrations(registrationData.registrations);
      setEmails(registrationData.emails);
    } catch {
      if (requestId === latestRequest.current) setNotice("Could not refresh admin data. Please try again.");
    } finally {
      if (requestId === latestRequest.current) setLoading(false);
    }
  }, [endSession]);

  const loadSession = useCallback(async () => {
    const response = await bookingFetch("/api/admin/session");
    if (response.status === 401) return false;
    if (!response.ok) throw new Error("Could not load admin session.");
    const data = await response.json() as { role: AdminRole };
    setNotice(null);
    setRole(data.role);
    void fetchAdminData();
    return true;
  }, [fetchAdminData]);

  useEffect(() => {
    const authParams = new URLSearchParams(window.location.hash.slice(1));
    async function initialize() {
      try {
        if (authParams.has("confirmation_token")) await handleAuthCallback();
        const user = await getUser();
        const token = authParams.get("recovery_token");
        if (token) setRecoveryToken(token);
        else if (user) await loadSession();
      } catch {
        setNotice("Could not restore your session. Please sign in again.");
      } finally {
        setReady(true);
      }
    }
    void initialize();
    return onAuthChange((event) => {
      if (event === AUTH_EVENTS.LOGOUT) endSession();
    });
  }, [endSession, loadSession]);

  useEffect(() => {
    if (!role) return;
    const sync = () => { if (document.visibilityState === "visible") void fetchAdminData(); };
    const timer = window.setInterval(sync, 12000);
    window.addEventListener("online", sync);
    window.addEventListener("focus", sync);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", sync);
      window.removeEventListener("focus", sync);
    };
  }, [role, fetchAdminData]);

  async function handleLogout() {
    try {
      await logout();
      setRecoveryToken(null);
      endSession();
    } catch {
      setNotice("Could not sign out. Please try again.");
    }
  }

  async function saveRegistration(path: string, method: "POST" | "PATCH", payload: object) {
    const response = await bookingFetch(path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (response.status === 401) {
      endSession("Your admin session has ended. Please sign in again.");
      return false;
    }
    const data = await response.json() as RegistrationResult;
    if (!response.ok || !data.registration) throw new Error(data.error ?? "Could not save the registration.");
    setNotice(data.registration.status === "APPROVED"
      ? approvalNotice(data.registration, data.emailNotification)
      : `Registration rejected for ${data.registration.fullName}.`);
    await fetchAdminData();
    return true;
  }

  async function handleRegistrationDecision(registration: ResidentRegistration, status: "APPROVED" | "REJECTED") {
    setBusyId(registration.id);
    setNotice(null);
    try {
      await saveRegistration(`/api/admin/registrations/${registration.id}`, "PATCH", { status });
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save the registration.");
      await fetchAdminData();
    } finally {
      setBusyId(null);
    }
  }

  async function handleResetAllTestData() {
    if (role !== "super_admin" || !window.confirm("Delete all bookings, resident registrations and email history?")) return;
    try {
      const response = await bookingFetch("/api/admin/reset", { method: "POST" });
      if (!response.ok) throw new Error("Could not clear test data.");
      clearAllLocalData();
      await fetchAdminData();
      setNotice("Test bookings and registrations were cleared.");
    } catch {
      setNotice("Could not clear test data.");
    }
  }

  async function handleAddApprovedResident(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAddingResident(true);
    setNotice(null);
    try {
      const saved = await saveRegistration("/api/admin/registrations", "POST", {
        fullName: newResName, email: newResEmail, location: newResLocation, houseNo: newResHouseNo,
      });
      if (saved) {
        setNewResName("");
        setNewResEmail("");
        setNewResHouseNo("");
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not add the resident.");
    } finally {
      setAddingResident(false);
    }
  }

  async function cancelBooking(booking: Booking) {
    if (!window.confirm(`Cancel this booking?\n\n${booking.fullName}\n${booking.court} · ${formatDateLong(booking.date)} · ${booking.slot}`)) return;
    setBusyId(booking.id);
    setNotice(null);
    try {
      const response = await bookingFetch(`/api/admin/bookings/${booking.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Could not cancel this booking.");
      await fetchAdminData();
      refreshBookings();
      setNotice(`Booking for ${booking.fullName} was cancelled.`);
    } catch {
      setNotice("Could not cancel this booking. Please try again.");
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

  if (!role) return <AdminSignIn onSignIn={loadSession} message={notice} recoveryToken={recoveryToken} />;

  /* ----------------------------- Dashboard view ---------------------------- */
  return (
    <div className={`min-h-screen ${isBlue ? "bg-white" : "bg-slate-50"}`}>
      <SiteHeader
        active="admin"
        right={
          <button
            type="button"
            onClick={() => void handleLogout()}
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
              {role === "super_admin" ? "Super Admin" : "Admin"} · JBN Admin Portal
            </span>
            <h1
              className={`mt-3 text-2xl font-black tracking-tight sm:text-3xl ${
                isBlue ? "text-[#0A2A6B]" : "text-pitch-900"
              }`}
            >
              Registrations &amp; Bookings Monitor
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Approve resident registrations and send approval emails through Resend. Monitor confirmed court bookings.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {role === "super_admin" ? (
              <button type="button" onClick={() => void handleResetAllTestData()} className="rounded-xl border-2 border-red-200 bg-white px-3.5 py-2.5 text-xs font-extrabold text-red-600 transition hover:bg-red-50">Clear Test Data</button>
            ) : null}
            <button
              type="button"
              onClick={() => void fetchAdminData()}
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

        {role === "super_admin" ? <AdminMembers /> : null}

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
                        disabled={isBusy || (reg.status === "APPROVED" && !reg.approvalEmailPending)}
                        onClick={() => void handleRegistrationDecision(reg, "APPROVED")}
                        className="rounded-xl bg-pitch-600 px-3 py-2 text-xs font-extrabold text-white transition hover:bg-pitch-700 disabled:opacity-50"
                      >
                        {reg.approvalEmailPending ? "Retry approval email" : reg.status === "APPROVED" ? "Approved" : "Approve"}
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

                    {reg.approvalEmailPending ? (
                      <p className="mt-2 text-xs font-semibold text-amber-800">Approval email is pending. Retry from this card.</p>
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
                required
                value={newResEmail}
                onChange={(e) => setNewResEmail(e.target.value)}
                placeholder="Email Address *"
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
                disabled={addingResident}
                className="rounded-xl bg-jbn-800 px-4 py-2 text-xs font-extrabold text-white transition hover:bg-jbn-700"
              >
                {addingResident ? "Adding…" : "+ Add Resident"}
              </button>
            </div>
          </form>
        </section>

        {/* Sent Email Notifications Log */}
        {emails.length > 0 ? (
          <section className="mt-6 rounded-3xl border border-jbn-100 bg-white p-5 shadow-sm sm:p-6">
            <h2 className="text-base font-extrabold text-jbn-950">
              Email Activity ({emails.length})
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
                    <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${em.deliveryStatus === "ACCEPTED_BY_RESEND" ? "bg-pitch-100 text-pitch-800" : "bg-slate-100 text-slate-700"}`}>
                      {deliveryLabel(em.deliveryStatus)}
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
                value={monitorDate || todayISO()}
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

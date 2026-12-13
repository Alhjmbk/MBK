"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import SiteHeader, { JbnLogo } from "@/components/SiteHeader";
import PasswordInput from "@/components/PasswordInput";
import {
  useBookings,
  useEmailNotifications,
  useRegistrations,
} from "@/hooks/use-bookings";
import {
  addPendingBooking,
  cancelStoredBooking,
  discardUnsavedBooking,
  getAllStoredBookings,
  getLoggedInResident,
  loginResidentLocal,
  mergeServerEmails,
  mergeServerRegistrations,
  registerResidentLocal,
  resetResidentPasswordLocal,
  setLoggedInResident,
} from "@/lib/booking-store";
import {
  bookingFetch,
  persistBookingWithoutStorage,
  refreshResidentBookings,
  syncStoredBookings,
} from "@/lib/booking-sync";
import {
  COURTS,
  EMAIL_APPROVED_MESSAGE,
  MAX_BOOKING_DAYS,
  REGISTRATION_SUBMITTED_MESSAGE,
  RESIDENT_LOCATIONS,
  SLOTS,
  SLOT_TAKEN_MESSAGE,
  addDaysISO,
  formatDateLong,
  slotHasPassed,
  todayISO,
  type Booking,
  type Court,
  type ResidentRegistration,
} from "@/lib/constants";
import {
  setColorVersion,
  useColorVersion,
  type ColorVersion,
} from "@/lib/theme-store";

const HERO_IMAGE = "/images/hero.jpg";

export type PortalView = "home" | "register" | "login" | "book" | "my-bookings" | "slots";
type Message = { type: "success" | "error" | "info"; text: string } | null;

export default function BookingClient({
  initialView = "home",
  initialTheme,
}: {
  initialView?: PortalView;
  initialTheme?: ColorVersion;
}) {
  const allBookings = useBookings();
  const allRegistrations = useRegistrations();
  const allEmails = useEmailNotifications();
  const [colorVersion] = useColorVersion(initialTheme);
  const isBlue = colorVersion === "blue";

  useEffect(() => {
    if (initialTheme) {
      setColorVersion(initialTheme);
    }
  }, [initialTheme]);

  const [view, setView] = useState<PortalView>(initialView);
  const [currentResident, setCurrentResident] = useState<ResidentRegistration | null>(null);

  // Booking state
  const [court, setCourt] = useState<Court>("Padel Court 1");
  const [date, setDate] = useState("");
  const [slot, setSlot] = useState<string | null>(null);
  const [houseNoInput, setHouseNoInput] = useState("");
  const [remoteBooked, setRemoteBooked] = useState<Record<string, boolean>>({});
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submittingBooking, setSubmittingBooking] = useState(false);
  const submittingRef = useRef(false);

  // Registration form state (No phone number)
  const [regName, setRegName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regLocation, setRegLocation] = useState("");
  const [regHouseNo, setRegHouseNo] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regConfirmPassword, setRegConfirmPassword] = useState("");
  const [submittingReg, setSubmittingReg] = useState(false);
  const [lastRegisteredEmail, setLastRegisteredEmail] = useState("");

  // Login & Forgot Password form state
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [submittingLogin, setSubmittingLogin] = useState(false);
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetNewPassword, setResetNewPassword] = useState("");
  const [resetConfirmPassword, setResetConfirmPassword] = useState("");
  const [resetStatus, setResetStatus] = useState<Message>(null);

  const [message, setMessage] = useState<Message>(null);

  const minDate = todayISO();
  const maxDate = addDaysISO(minDate, MAX_BOOKING_DAYS);

  // Sync current logged-in resident whenever registrations change
  useEffect(() => {
    setDate((prev) => prev || todayISO());
    const saved = getLoggedInResident();
    setCurrentResident(saved);
    if (saved?.houseNo) {
      setHouseNoInput((prev) => prev || saved.houseNo);
    }
    void syncStoredBookings();
  }, [allRegistrations]);

  // Periodically sync current resident's bookings & approval status from server
  useEffect(() => {
    const emailToCheck =
      currentResident?.email || lastRegisteredEmail || loginEmail.trim().toLowerCase();
    if (!emailToCheck) return;
    const sync = () => {
      void refreshResidentBookings(currentResident?.fullName ?? "", emailToCheck);
    };
    sync();
    const timer = window.setInterval(sync, 10000);
    window.addEventListener("focus", sync);
    window.addEventListener("online", sync);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", sync);
      window.removeEventListener("online", sync);
    };
  }, [currentResident?.email, currentResident?.fullName, lastRegisteredEmail, loginEmail]);

  useEffect(() => {
    setSlot(null);
  }, [court, date]);

  // Load slot availability for selected date
  useEffect(() => {
    if (!date) return;
    let cancelled = false;
    setLoadingSlots(true);
    setRemoteBooked({});
    bookingFetch(`/api/bookings?date=${date}`)
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as { booked?: Array<{ court: string; slot: string }> };
        if (cancelled || !Array.isArray(data.booked)) return;
        const next: Record<string, boolean> = {};
        for (const row of data.booked) {
          if (row && typeof row.court === "string" && typeof row.slot === "string") {
            next[`${row.court}|${row.slot}`] = true;
          }
        }
        setRemoteBooked(next);
      })
      .catch(() => {
        /* local availability remains usable offline */
      })
      .finally(() => {
        if (!cancelled) setLoadingSlots(false);
      });
    return () => {
      cancelled = true;
    };
  }, [date]);

  const booked = useMemo(() => {
    const next = { ...remoteBooked };
    for (const row of getAllStoredBookings()) {
      if (row.date === date && row.deleted) delete next[`${row.court}|${row.slot}`];
    }
    for (const row of allBookings) {
      if (row.date === date) next[`${row.court}|${row.slot}`] = true;
    }
    return next;
  }, [allBookings, remoteBooked, date]);

  const availability = useMemo(() => {
    const map: Record<string, "available" | "booked" | "passed"> = {};
    for (const s of SLOTS) {
      if (booked[`${court}|${s}`]) map[s] = "booked";
      else if (date && slotHasPassed(date, s)) map[s] = "passed";
      else map[s] = "available";
    }
    return map;
  }, [booked, court, date]);

  const freeCount = SLOTS.filter((s) => availability[s] === "available").length;

  const myBookings = useMemo(() => {
    if (!currentResident) return [];
    const targetEmail = currentResident.email.toLowerCase();
    const targetName = currentResident.fullName.toLowerCase();
    return allBookings
      .filter(
        (b) =>
          (b.email && b.email.toLowerCase() === targetEmail) ||
          b.fullName.toLowerCase() === targetName,
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [allBookings, currentResident]);

  const relevantEmails = useMemo(() => {
    const target = (
      currentResident?.email ||
      lastRegisteredEmail ||
      loginEmail ||
      regEmail
    )
      .trim()
      .toLowerCase();
    if (!target) return [];
    return allEmails.filter((e) => e.recipientEmail.toLowerCase() === target);
  }, [allEmails, currentResident?.email, lastRegisteredEmail, loginEmail, regEmail]);

  const navigateTo = useCallback((nextView: PortalView) => {
    setMessage(null);
    setView(nextView);
    if (nextView === "slots" || nextView === "book") {
      window.setTimeout(() => {
        document.getElementById("booking-section")?.scrollIntoView({ behavior: "smooth" });
      }, 50);
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, []);

  /* --------------------- Registration Handler --------------------- */
  async function handleRegisterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    setSubmittingReg(true);
    try {
      const { registration } = registerResidentLocal({
        fullName: regName,
        email: regEmail,
        location: regLocation,
        houseNo: regHouseNo,
        password: regPassword,
        confirmPassword: regConfirmPassword,
      });

      setLastRegisteredEmail(registration.email);
      setLoginEmail(registration.email);

      try {
        const res = await bookingFetch("/api/residents/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fullName: registration.fullName,
            email: registration.email,
            location: registration.location,
            houseNo: registration.houseNo,
            password: regPassword,
            confirmPassword: regConfirmPassword,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { registration?: ResidentRegistration };
          if (data.registration) {
            mergeServerRegistrations([
              { ...data.registration, password: regPassword },
            ]);
          }
        }
      } catch {
        /* local registration already saved */
      }

      setRegPassword("");
      setRegConfirmPassword("");
      setMessage({
        type: "info",
        text: REGISTRATION_SUBMITTED_MESSAGE,
      });
    } catch (error) {
      setMessage({
        type: "error",
        text: error instanceof Error ? error.message : "Could not submit registration.",
      });
    } finally {
      setSubmittingReg(false);
    }
  }

  /* --------------------- Login Handler --------------------- */
  async function handleLoginSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    setSubmittingLogin(true);
    const trimmedEmail = loginEmail.trim().toLowerCase();
    try {
      try {
        const res = await bookingFetch("/api/residents/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: trimmedEmail, password: loginPassword }),
        });
        const data = (await res.json()) as {
          registration?: ResidentRegistration;
          emails?: unknown;
          error?: string;
        };
        if (data.emails) {
          mergeServerEmails(data.emails);
        }
        if (data.registration) {
          mergeServerRegistrations([
            { ...data.registration, password: loginPassword },
          ]);
        }
      } catch {
        /* offline fallback uses local store */
      }

      const resident = loginResidentLocal({
        email: trimmedEmail,
        password: loginPassword,
      });
      setCurrentResident(resident);
      setHouseNoInput(resident.houseNo || "");
      setLoginPassword("");
      setView("book");
      setMessage({
        type: "success",
        text: `Welcome, ${resident.fullName}! ${EMAIL_APPROVED_MESSAGE}`,
      });
    } catch (error) {
      setMessage({
        type: "error",
        text: error instanceof Error ? error.message : "Login failed.",
      });
    } finally {
      setSubmittingLogin(false);
    }
  }

  /* --------------------- Forgot Password Handler --------------------- */
  async function handleForgotPasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResetStatus(null);
    try {
      const { emailNotification } = resetResidentPasswordLocal({
        email: resetEmail,
        newPassword: resetNewPassword,
        confirmPassword: resetConfirmPassword,
      });

      try {
        await bookingFetch("/api/residents/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: resetEmail.trim().toLowerCase(),
            newPassword: resetNewPassword,
            confirmPassword: resetConfirmPassword,
          }),
        });
      } catch {
        /* local password reset already applied */
      }

      setLoginEmail(resetEmail.trim().toLowerCase());
      setResetNewPassword("");
      setResetConfirmPassword("");
      setResetStatus({
        type: "success",
        text: `Password reset email sent to ${emailNotification.recipientEmail}! Your new password is now active — you can log in.`,
      });
    } catch (error) {
      setResetStatus({
        type: "error",
        text: error instanceof Error ? error.message : "Could not reset password.",
      });
    }
  }

  /* --------------------- Auto Booking Handler --------------------- */
  async function handleBookingSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current) return;
    setMessage(null);

    if (!currentResident || currentResident.status !== "APPROVED") {
      setMessage({
        type: "error",
        text: "Only Approved JBN Residents can book. Please login or register first.",
      });
      setView("login");
      return;
    }

    if (!date) {
      setMessage({ type: "error", text: "Please select a date." });
      return;
    }

    if (!slot) {
      setMessage({ type: "error", text: "Please select a 2-hour time slot first." });
      document.getElementById("slots")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    if (booked[`${court}|${slot}`]) {
      setMessage({
        type: "error",
        text: SLOT_TAKEN_MESSAGE,
      });
      return;
    }

    submittingRef.current = true;
    setSubmittingBooking(true);
    try {
      const fullAddress = houseNoInput.trim()
        ? `${currentResident.location} (${houseNoInput.trim()})`
        : currentResident.location;
      const { booking, persisted } = await addPendingBooking({
        residentId: currentResident.serverId ?? currentResident.id,
        fullName: currentResident.fullName,
        email: currentResident.email,
        address: fullAddress,
        houseNo: houseNoInput.trim() || currentResident.houseNo || "",
        court,
        date,
        slot,
      });

      if (!persisted) {
        try {
          await persistBookingWithoutStorage(booking.id);
        } catch (error) {
          discardUnsavedBooking(booking.id);
          throw error;
        }
      }

      setMessage({
        type: "success",
        text: `Booking Confirmed — ${booking.court} · ${formatDateLong(booking.date)} · ${booking.slot}`,
      });
      setSlot(null);
      void syncStoredBookings();
    } catch (error) {
      setMessage({
        type: "error",
        text: error instanceof Error ? error.message : SLOT_TAKEN_MESSAGE,
      });
    } finally {
      submittingRef.current = false;
      setSubmittingBooking(false);
    }
  }

  /* --------------------- Resident Cancel Own Booking --------------------- */
  async function handleCancelOwnBooking(booking: Booking) {
    setMessage(null);
    try {
      await cancelStoredBooking(booking.id);
      setMessage({
        type: "info",
        text: `Your booking for ${booking.court} on ${formatDateLong(booking.date)} (${booking.slot}) has been cancelled.`,
      });
      void syncStoredBookings();
    } catch (error) {
      setMessage({
        type: "error",
        text: error instanceof Error ? error.message : "Could not cancel booking.",
      });
    }
  }

  function handleResidentLogout() {
    setLoggedInResident(null);
    setCurrentResident(null);
    setMessage({ type: "info", text: "You have logged out." });
    setView("home");
  }

  function slotClasses(s: string) {
    const status = availability[s];
    if (status === "booked") {
      return "cursor-not-allowed border-red-300 bg-red-50/90 text-red-700 line-through decoration-red-400";
    }
    if (status === "passed") {
      return "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400";
    }
    if (slot === s) {
      return isBlue
        ? "border-[#0A2A6B] bg-[#0A2A6B] text-white shadow-md shadow-[#0A2A6B]/25 ring-2 ring-[#35B6E6]"
        : "border-sky-700 bg-sky-600 text-white shadow-md shadow-sky-600/25";
    }
    return isBlue
      ? "border-pitch-500 bg-pitch-50 text-pitch-900 hover:border-[#0A2A6B] hover:bg-[#0A2A6B] hover:text-white"
      : "border-pitch-500 bg-pitch-50 text-pitch-900 hover:border-pitch-600 hover:bg-pitch-600 hover:text-white";
  }

  const headingText = isBlue ? "text-[#0A2A6B]" : "text-pitch-900";
  const accentText = isBlue ? "text-[#2AA5D8]" : "text-pitch-600";
  const primaryBtn = isBlue
    ? "bg-[#0A2A6B] text-white shadow-lg shadow-[#0A2A6B]/25 hover:bg-[#1A2E6B]"
    : "bg-pitch-600 text-white shadow-lg shadow-pitch-600/25 hover:bg-pitch-700";
  const secondaryBtn = isBlue
    ? "border-2 border-[#0A2A6B] bg-white text-[#0A2A6B] hover:bg-[#0A2A6B]/5"
    : "border-2 border-pitch-600 bg-white text-pitch-800 hover:bg-pitch-50";

  return (
    <div className={`min-h-screen ${isBlue ? "bg-white" : "bg-slate-50"}`}>
      <SiteHeader
        active={view === "slots" ? "book" : view}
        onNavigate={navigateTo}
        forcedTheme={initialTheme}
        right={
          currentResident ? (
            <div className="flex items-center gap-1.5">
              <span
                className={`hidden rounded-full px-2.5 py-1 text-xs font-bold md:inline-block ${
                  isBlue
                    ? "bg-[#2AA5D8]/15 text-[#0A2A6B]"
                    : "bg-pitch-100 text-pitch-800"
                }`}
              >
                {currentResident.fullName}
              </span>
              <button
                type="button"
                onClick={handleResidentLogout}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                  isBlue
                    ? "border-2 border-[#0A2A6B] bg-white text-[#0A2A6B] hover:bg-[#0A2A6B]/5"
                    : "border border-slate-200 bg-white text-slate-700 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                }`}
              >
                Logout
              </button>
            </div>
          ) : null
        }
      />

      {/* 1. HOME PAGE HERO BANNER — 2 men playing Padel on green court with glass walls & trees + dark transparent overlay */}
      <section className={`relative w-full overflow-hidden ${isBlue ? "bg-[#0A2A6B]" : "bg-pitch-950"}`}>
        <img
          src={HERO_IMAGE}
          alt="Two men playing Padel with rackets, smiling on a green padel court with glass walls, net, and trees behind"
          width={1672}
          height={941}
          fetchPriority="high"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div
          className="absolute inset-0 bg-gradient-to-b from-black/45 via-black/15 to-black/60"
          aria-hidden="true"
        />
        <div className="relative flex min-h-[420px] items-center justify-center sm:min-h-[520px] lg:min-h-[620px]">
          <div className="w-full bg-black/60 px-4 py-7 text-center backdrop-blur-[2px] sm:py-10">
            <p
              className={`text-[11px] font-extrabold uppercase tracking-[0.3em] sm:text-xs ${
                isBlue ? "text-[#35B6E6]" : "text-pitch-200"
              }`}
            >
              JBN • RESIDENTS ONLY • FREE
            </p>
            <h1 className="mt-2.5 text-3xl font-black uppercase leading-tight tracking-tight text-white sm:text-5xl lg:text-6xl">
              PADEL COURT BOOKING
            </h1>
            <div
              className={`mx-auto mt-4 h-1 w-16 rounded-full ${
                isBlue ? "bg-[#35B6E6]" : "bg-pitch-400"
              }`}
            />
            <p className="mx-auto mt-4 max-w-xl text-sm text-white/90 sm:text-base">
              Two courts, two-hour slots, zero fees. Pick a court, choose your date and time,
              then book in seconds.
            </p>

            {/* Quick action buttons */}
            <div className="mx-auto mt-6 flex max-w-2xl flex-wrap items-center justify-center gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => navigateTo("register")}
                className={`rounded-xl px-4 py-2.5 text-xs font-extrabold text-white transition sm:px-5 sm:text-sm ${
                  isBlue
                    ? "bg-[#0A2A6B] shadow-lg shadow-[#0A2A6B]/40 ring-1 ring-[#35B6E6]/60 hover:bg-[#1A2E6B]"
                    : "bg-pitch-600 shadow-lg shadow-pitch-600/30 hover:bg-pitch-500"
                }`}
              >
                Register Now
              </button>
              <button
                type="button"
                onClick={() => navigateTo("login")}
                className={`rounded-xl px-4 py-2.5 text-xs font-extrabold transition sm:px-5 sm:text-sm ${
                  isBlue
                    ? "border-2 border-[#0A2A6B] bg-white text-[#0A2A6B] shadow-md hover:bg-slate-50"
                    : "border border-white/30 bg-white/15 text-white backdrop-blur-sm hover:bg-white/25"
                }`}
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => navigateTo("book")}
                className={`rounded-xl px-4 py-2.5 text-xs font-extrabold transition sm:px-5 sm:text-sm ${
                  isBlue
                    ? "bg-[#0A2A6B] text-white shadow-lg shadow-[#0A2A6B]/40 ring-1 ring-[#35B6E6]/60 hover:bg-[#1A2E6B]"
                    : "bg-white text-pitch-900 shadow-lg hover:bg-pitch-50"
                }`}
              >
                Book Now
              </button>
              <button
                type="button"
                onClick={() => navigateTo("slots")}
                className={`rounded-xl px-4 py-2.5 text-xs font-extrabold transition sm:px-5 sm:text-sm ${
                  isBlue
                    ? "border-2 border-[#0A2A6B] bg-white text-[#0A2A6B] shadow-md hover:bg-slate-50"
                    : "border border-white/30 bg-white/15 text-white backdrop-blur-sm hover:bg-white/25"
                }`}
              >
                View Available Slots
              </button>
              {currentResident ? (
                <button
                  type="button"
                  onClick={() => navigateTo("my-bookings")}
                  className={`rounded-xl px-4 py-2.5 text-xs font-extrabold transition sm:px-5 sm:text-sm ${
                    isBlue
                      ? "border border-[#35B6E6] bg-[#0A2A6B] text-white hover:bg-[#1A2E6B]"
                      : "border border-pitch-300/60 bg-pitch-900/80 text-pitch-100 hover:bg-pitch-800"
                  }`}
                >
                  My Bookings ({myBookings.length})
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      {/* Club highlights card overlapping bottom edge of hero */}
      <section className="relative z-10 mx-auto -mt-8 max-w-3xl px-4">
        <div
          className={`grid grid-cols-3 divide-x rounded-3xl border bg-white shadow-lg ${
            isBlue
              ? "divide-[#0A2A6B]/10 border-[#0A2A6B]/15 shadow-[#0A2A6B]/10"
              : "divide-pitch-100 border-pitch-100 shadow-pitch-950/10"
          }`}
        >
          {[
            { label: "Courts", value: "2" },
            { label: "Slots / day", value: String(SLOTS.length) },
            { label: "Price", value: "Free" },
          ].map((stat) => (
            <div key={stat.label} className="px-2 py-4 text-center sm:py-5">
              <div
                className={`text-xl font-black sm:text-3xl ${
                  isBlue ? "text-[#0A2A6B]" : "text-pitch-700"
                }`}
              >
                {stat.value}
              </div>
              <div
                className={`mt-0.5 text-[10px] font-extrabold uppercase tracking-wider sm:text-xs ${
                  isBlue ? "text-[#2AA5D8]" : "text-slate-500"
                }`}
              >
                {stat.label}
              </div>
            </div>
          ))}
        </div>
      </section>

      <main className="mx-auto max-w-6xl bg-white px-4 pb-20 pt-8">
        {/* Global Status / Alert Banner */}
        {message ? (
          <div
            role="status"
            className={`animate-rise mb-6 flex items-start gap-3 rounded-2xl border-2 px-4 py-3.5 text-sm font-bold shadow-sm ${
              message.type === "success"
                ? isBlue
                  ? "border-[#2AA5D8] bg-[#2AA5D8]/10 text-[#0A2A6B]"
                  : "border-pitch-400 bg-pitch-50 text-pitch-900"
                : message.type === "info"
                  ? "border-[#2AA5D8] bg-[#2AA5D8]/10 text-[#0A2A6B]"
                  : "border-red-300 bg-red-50 text-red-800"
            }`}
          >
            <span className="mt-0.5 text-base leading-none">
              {message.type === "success" ? "✅" : message.type === "info" ? "📩" : "⚠️"}
            </span>
            <span>{message.text}</span>
          </div>
        ) : null}

        {/* Email Notifications Received by this Resident */}
        {relevantEmails.length > 0 ? (
          <div
            className={`mb-6 rounded-2xl border-2 bg-white p-4 shadow-sm ${
              isBlue ? "border-[#2AA5D8]" : "border-pitch-300"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className={`text-xs font-extrabold uppercase tracking-wider ${headingText}`}>
                📧 Email Inbox Notification ({relevantEmails[0].recipientEmail})
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                  isBlue
                    ? "bg-[#2AA5D8]/15 text-[#0A2A6B]"
                    : "bg-pitch-100 text-pitch-900"
                }`}
              >
                Subject: {relevantEmails[0].subject}
              </span>
            </div>
            <p className="mt-1.5 text-sm font-bold text-slate-900">
              {relevantEmails[0].body}
            </p>
          </div>
        ) : null}

        {/* 2. REGISTRATION PAGE */}
        {view === "register" ? (
          <section className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-6 shadow-xl sm:p-8">
            <div className="flex items-center gap-3">
              <JbnLogo size="md" />
              <div>
                <span className={`text-xs font-extrabold uppercase tracking-wider ${accentText}`}>
                  Step 1 · Resident Self-Registration
                </span>
                <h2 className={`text-2xl font-black ${headingText}`}>
                  Create Your JBN Resident Account
                </h2>
              </div>
            </div>
            <p className="mt-2 text-sm text-slate-600">
              Register below to book the JBN Padel Court. Once submitted, Admin will review and approve your registration.
            </p>

            <form onSubmit={handleRegisterSubmit} className="mt-6 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="reg-fullname" className={`mb-1 block text-sm font-bold ${headingText}`}>
                    Full Name *
                  </label>
                  <input
                    id="reg-fullname"
                    type="text"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="Enter your full name"
                    className="w-full rounded-xl border-2 border-slate-200 bg-white px-4 py-3 text-base text-slate-900 outline-none transition focus:border-[#0A2A6B]"
                  />
                </div>
                <div>
                  <label htmlFor="reg-email" className={`mb-1 block text-sm font-bold ${headingText}`}>
                    Email *
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border-2 border-slate-200 bg-white px-4 py-3 text-base text-slate-900 outline-none transition focus:border-[#0A2A6B]"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="reg-location" className={`mb-1 block text-sm font-bold ${headingText}`}>
                    Resident Location *
                  </label>
                  <input
                    id="reg-location"
                    type="text"
                    required
                    value={regLocation}
                    onChange={(e) => setRegLocation(e.target.value)}
                    placeholder="Utako, Gwarimpa"
                    className="w-full rounded-xl border-2 border-slate-200 bg-white px-4 py-3 text-base text-slate-900 outline-none transition focus:border-[#0A2A6B]"
                  />
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {RESIDENT_LOCATIONS.map((loc) => (
                      <button
                        key={loc}
                        type="button"
                        onClick={() => setRegLocation(loc)}
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-bold transition ${
                          regLocation === loc
                            ? isBlue
                              ? "border-[#0A2A6B] bg-[#0A2A6B] text-white"
                              : "border-pitch-700 bg-pitch-700 text-white"
                            : "border-slate-200 bg-white text-slate-700 hover:border-[#0A2A6B]"
                        }`}
                      >
                        {loc}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label htmlFor="reg-house" className={`mb-1 block text-sm font-bold ${headingText}`}>
                    House / Flat No (Optional)
                  </label>
                  <input
                    id="reg-house"
                    type="text"
                    value={regHouseNo}
                    onChange={(e) => setRegHouseNo(e.target.value)}
                    placeholder="e.g. House 12, Block B"
                    className="w-full rounded-xl border-2 border-slate-200 bg-white px-4 py-3 text-base text-slate-900 outline-none transition focus:border-[#0A2A6B]"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="reg-password" className={`mb-1 block text-sm font-bold ${headingText}`}>
                    Create Password *
                  </label>
                  <PasswordInput
                    id="reg-password"
                    required
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Create password"
                  />
                </div>
                <div>
                  <label htmlFor="reg-confirm" className={`mb-1 block text-sm font-bold ${headingText}`}>
                    Confirm Password *
                  </label>
                  <PasswordInput
                    id="reg-confirm"
                    required
                    value={regConfirmPassword}
                    onChange={(e) => setRegConfirmPassword(e.target.value)}
                    placeholder="Confirm password"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submittingReg}
                className={`w-full rounded-xl px-6 py-4 text-base font-extrabold transition disabled:opacity-60 ${primaryBtn}`}
              >
                {submittingReg ? "Submitting…" : "Register Now"}
              </button>
            </form>

            <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-sm">
              <span className="text-slate-600">Already registered and approved?</span>
              <button
                type="button"
                onClick={() => navigateTo("login")}
                className={`font-extrabold hover:underline ${accentText}`}
              >
                Login Here →
              </button>
            </div>
          </section>
        ) : null}

        {/* 3. LOGIN PAGE */}
        {view === "login" ? (
          <section className="mx-auto max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-xl sm:p-8">
            <div className="flex items-center gap-3">
              <JbnLogo size="md" />
              <div>
                <span className={`text-xs font-extrabold uppercase tracking-wider ${accentText}`}>
                  JBN Resident Portal
                </span>
                <h2 className={`text-2xl font-black ${headingText}`}>Resident Login</h2>
              </div>
            </div>
            <p className="mt-2 text-sm text-slate-600">
              Sign in with your approved JBN Resident Email and Password to book a court.
            </p>

            <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
              <div>
                <label htmlFor="login-email" className={`mb-1 block text-sm font-bold ${headingText}`}>
                  Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border-2 border-slate-200 bg-white px-4 py-3 text-base text-slate-900 outline-none transition focus:border-[#0A2A6B]"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label htmlFor="login-password" className={`block text-sm font-bold ${headingText}`}>
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setResetEmail(loginEmail);
                      setResetStatus(null);
                      setShowForgotModal((prev) => !prev);
                    }}
                    className={`text-xs font-extrabold hover:underline ${accentText}`}
                  >
                    Forgot Password?
                  </button>
                </div>
                <PasswordInput
                  id="login-password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>

              <button
                type="submit"
                disabled={submittingLogin}
                className={`w-full rounded-xl px-6 py-3.5 text-base font-extrabold transition disabled:opacity-60 ${primaryBtn}`}
              >
                {submittingLogin ? "Signing in…" : "Login"}
              </button>
            </form>

            {/* Forgot Password Email Reset Panel */}
            {showForgotModal ? (
              <form
                onSubmit={handleForgotPasswordSubmit}
                className="mt-5 space-y-3 rounded-2xl border border-[#2AA5D8]/40 bg-white p-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className={`text-sm font-extrabold ${headingText}`}>
                    Reset Password via Email
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowForgotModal(false)}
                    className="text-xs font-bold text-slate-500 hover:text-slate-800"
                  >
                    Close
                  </button>
                </div>
                <div>
                  <label htmlFor="reset-email" className="mb-1 block text-xs font-bold text-slate-700">
                    Your Registered Email
                  </label>
                  <input
                    id="reset-email"
                    type="email"
                    required
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder="Enter your registered email"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#0A2A6B]"
                  />
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <label htmlFor="reset-new-pw" className="mb-1 block text-xs font-bold text-slate-700">
                      New Password
                    </label>
                    <PasswordInput
                      id="reset-new-pw"
                      required
                      value={resetNewPassword}
                      onChange={(e) => setResetNewPassword(e.target.value)}
                      placeholder="New password"
                      inputClassName="w-full rounded-xl border border-slate-300 bg-white py-2 pr-10 pl-3 text-sm outline-none focus:border-[#0A2A6B]"
                    />
                  </div>
                  <div>
                    <label htmlFor="reset-confirm-pw" className="mb-1 block text-xs font-bold text-slate-700">
                      Confirm Password
                    </label>
                    <PasswordInput
                      id="reset-confirm-pw"
                      required
                      value={resetConfirmPassword}
                      onChange={(e) => setResetConfirmPassword(e.target.value)}
                      placeholder="Confirm new password"
                      inputClassName="w-full rounded-xl border border-slate-300 bg-white py-2 pr-10 pl-3 text-sm outline-none focus:border-[#0A2A6B]"
                    />
                  </div>
                </div>
                {resetStatus ? (
                  <p
                    className={`rounded-xl px-3 py-2 text-xs font-bold ${
                      resetStatus.type === "success"
                        ? "bg-[#2AA5D8]/15 text-[#0A2A6B]"
                        : "bg-red-100 text-red-800"
                    }`}
                  >
                    {resetStatus.text}
                  </p>
                ) : null}
                <button
                  type="submit"
                  className={`w-full rounded-xl px-4 py-2.5 text-xs font-extrabold transition ${primaryBtn}`}
                >
                  Reset Password &amp; Send Confirmation Email
                </button>
              </form>
            ) : null}

            <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-sm">
              <span className="text-slate-600">New JBN resident?</span>
              <button
                type="button"
                onClick={() => navigateTo("register")}
                className={`font-extrabold hover:underline ${accentText}`}
              >
                Register Now →
              </button>
            </div>
          </section>
        ) : null}

        {/* 8. MY BOOKINGS PAGE */}
        {view === "my-bookings" ? (
          <section className="mx-auto max-w-3xl rounded-3xl border border-slate-200 bg-white p-6 shadow-md sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className={`text-xs font-extrabold uppercase tracking-wider ${accentText}`}>
                  JBN Resident Reservations
                </span>
                <h2 className={`text-2xl font-black ${headingText}`}>My Bookings</h2>
              </div>
              <button
                type="button"
                onClick={() => navigateTo("book")}
                className={`rounded-xl px-4 py-2.5 text-xs font-extrabold transition sm:text-sm ${primaryBtn}`}
              >
                + Book Another Slot
              </button>
            </div>

            {!currentResident ? (
              <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 text-center">
                <p className={`text-sm font-bold ${headingText}`}>
                  Please log in with your approved JBN Resident account to view and manage your bookings.
                </p>
                <div className="mt-4 flex justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigateTo("login")}
                    className={`rounded-xl px-5 py-2.5 text-sm font-extrabold ${primaryBtn}`}
                  >
                    Login
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateTo("register")}
                    className={`rounded-xl px-5 py-2.5 text-sm font-extrabold ${secondaryBtn}`}
                  >
                    Register Now
                  </button>
                </div>
              </div>
            ) : myBookings.length === 0 ? (
              <p className="mt-6 rounded-2xl border border-slate-100 bg-white px-4 py-10 text-center text-sm text-slate-500">
                You have no active bookings yet. Choose a date and 2-hour slot to book your game!
              </p>
            ) : (
              <ul className="mt-6 space-y-3">
                {myBookings.map((b) => (
                  <li
                    key={b.id}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 bg-white px-5 py-4 ${
                      isBlue ? "border-[#0A2A6B]/20" : "border-pitch-300"
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className={`text-base font-extrabold ${headingText}`}>
                          {b.court}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white ${
                            isBlue ? "bg-[#2AA5D8]" : "bg-pitch-600"
                          }`}
                        >
                          Booking Confirmed
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-semibold text-slate-700">
                        Date: {formatDateLong(b.date)} ({b.date}) · Time: {b.slot}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCancelOwnBooking(b)}
                      className="rounded-xl border-2 border-red-200 bg-white px-4 py-2 text-xs font-extrabold text-red-600 transition hover:border-red-400 hover:bg-red-50"
                    >
                      Cancel Booking
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}

        {/* 6 & 7. BOOKING PAGE & AVAILABLE SLOTS */}
        {view === "home" || view === "book" || view === "slots" ? (
          <div id="booking-section" className="grid gap-6 lg:grid-cols-[1.55fr_1fr]">
            <div className="space-y-6">
              {/* Approval / Login Gate Notice for Booking */}
              {!currentResident ? (
                <div
                  className={`rounded-3xl border-2 bg-white p-5 shadow-sm sm:p-6 ${
                    isBlue ? "border-[#0A2A6B]/15" : "border-pitch-100"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <span
                        className={`inline-block rounded-full px-3 py-1 text-xs font-extrabold uppercase tracking-wider ${
                          isBlue
                            ? "bg-[#2AA5D8]/15 text-[#2AA5D8]"
                            : "bg-pitch-100 text-pitch-800"
                        }`}
                      >
                        Approved JBN Residents Only
                      </span>
                      <h2 className={`mt-2 text-lg font-black ${headingText}`}>
                        Register &amp; Login to Book Your Slot
                      </h2>
                      <p className="mt-1 text-sm text-slate-600">
                        You can view available slots below. To book a slot, please register and log in once approved by Admin.
                      </p>
                    </div>
                    <div className="flex gap-2.5">
                      <button
                        type="button"
                        onClick={() => navigateTo("register")}
                        className={`rounded-xl px-4 py-2.5 text-sm font-extrabold transition ${primaryBtn}`}
                      >
                        Register Now
                      </button>
                      <button
                        type="button"
                        onClick={() => navigateTo("login")}
                        className={`rounded-xl px-4 py-2.5 text-sm font-extrabold transition ${secondaryBtn}`}
                      >
                        Login
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Step 1 — Select Court */}
              <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                <StepTitle
                  step={1}
                  title="Select Court"
                  hint="Padel Court 1 (2-Hour Slots, Closing 10:00 PM)"
                  isBlue={isBlue}
                />
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {COURTS.map((c) => {
                    const activeCourt = c === court;
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setCourt(c)}
                        aria-pressed={activeCourt}
                        className={`flex items-center justify-between gap-3 rounded-2xl border-2 px-4 py-4 text-left transition ${
                          activeCourt
                            ? isBlue
                              ? "border-[#0A2A6B] bg-[#0A2A6B] text-white shadow-md shadow-[#0A2A6B]/20"
                              : "border-pitch-600 bg-pitch-600 text-white shadow-md shadow-pitch-600/20"
                            : isBlue
                              ? "border-[#0A2A6B]/25 bg-white text-[#0A2A6B] hover:border-[#0A2A6B] hover:bg-[#0A2A6B]/5"
                              : "border-slate-200 bg-white text-slate-700 hover:border-pitch-400 hover:bg-pitch-50"
                        }`}
                      >
                        <span>
                          <span className="block text-sm font-bold sm:text-base">{c}</span>
                          <span
                            className={`block text-xs ${
                              activeCourt
                                ? isBlue
                                  ? "text-[#35B6E6]"
                                  : "text-pitch-100"
                                : "text-slate-500"
                            }`}
                          >
                            JBN Padel Court · 1 Hours Each
                          </span>
                        </span>
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${
                            activeCourt
                              ? isBlue
                                ? "border-[#35B6E6] bg-[#35B6E6] text-white"
                                : "border-white bg-white/20"
                              : "border-slate-300"
                          }`}
                        >
                          {activeCourt ? "✓" : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Step 2 — Select Date (Calendar) */}
              <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                <StepTitle
                  step={2}
                  title="Select Date (Calendar)"
                  hint={`Pick today or any date up to ${MAX_BOOKING_DAYS} days ahead.`}
                  isBlue={isBlue}
                />
                <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
                  <label className="sr-only" htmlFor="booking-date">
                    Select Date
                  </label>
                  <input
                    id="booking-date"
                    type="date"
                    value={date}
                    min={minDate}
                    max={maxDate}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full rounded-2xl border-2 border-slate-200 bg-white px-4 py-3 text-base font-semibold text-slate-900 outline-none transition focus:border-[#0A2A6B] sm:max-w-xs"
                  />
                  <div className="flex flex-wrap gap-2">
                    {[0, 1, 2].map((offset) => {
                      const iso = addDaysISO(minDate, offset);
                      const label =
                        offset === 0 ? "Today" : offset === 1 ? "Tomorrow" : formatDateLong(iso);
                      const activeDate = iso === date;
                      return (
                        <button
                          key={iso}
                          type="button"
                          onClick={() => setDate(iso)}
                          className={`rounded-full border-2 px-3.5 py-2 text-xs font-extrabold transition ${
                            activeDate
                              ? isBlue
                                ? "border-[#0A2A6B] bg-[#0A2A6B] text-white"
                                : "border-pitch-600 bg-pitch-600 text-white"
                              : isBlue
                                ? "border-[#0A2A6B] bg-white text-[#0A2A6B] hover:bg-[#0A2A6B]/5"
                                : "border-slate-200 bg-white text-slate-600 hover:border-pitch-400 hover:text-pitch-700"
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* Step 3 — Select Time Slot (2 Hours Each, 12-Hour Format) */}
              <section
                id="slots"
                className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
              >
                <StepTitle
                  step={3}
                  title="Select Time Slot (1 Hours Each)"
                  hint={
                    loadingSlots
                      ? "Checking availability…"
                      : `${freeCount} of ${SLOTS.length} slots free on ${court}`
                  }
                  isBlue={isBlue}
                />

                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {SLOTS.map((s) => {
                    const status = availability[s];
                    const selected = slot === s;
                    return (
                      <button
                        key={s}
                        type="button"
                        disabled={status === "passed"}
                        onClick={() => {
                          if (status === "booked") {
                            setMessage({
                              type: "error",
                              text: SLOT_TAKEN_MESSAGE,
                            });
                            return;
                          }
                          if (status !== "available") return;
                          setMessage(null);
                          setSlot(selected ? null : s);
                        }}
                        aria-pressed={selected}
                        className={`rounded-xl border-2 px-3 py-3.5 text-sm font-extrabold tabular-nums transition ${slotClasses(s)}`}
                      >
                        {s}
                        <span className="mt-0.5 block text-[10px] font-bold uppercase tracking-wide opacity-90">
                          {status === "booked"
                            ? "Booked"
                            : status === "passed"
                              ? "Passed"
                              : selected
                                ? "Selected"
                                : "Free"}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border border-slate-100 bg-white px-4 py-3 text-xs font-bold text-slate-600">
                  <Legend color="bg-pitch-500 ring-pitch-600" label="Free (Green)" />
                  <Legend
                    color={
                      isBlue
                        ? "bg-[#0A2A6B] ring-[#35B6E6]"
                        : "bg-sky-600 ring-sky-700"
                    }
                    label="Selected"
                  />
                  <Legend color="bg-red-400 ring-red-500" label="Booked (Red / Grey)" />
                </div>
              </section>

              {/* Step 4 — Confirm Booking */}
              <form
                onSubmit={handleBookingSubmit}
                className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
              >
                <StepTitle
                  step={4}
                  title="Confirm Your Booking"
                  hint="Instant Auto-Accept if slot is free."
                  isBlue={isBlue}
                />

                {currentResident ? (
                  <div className="mt-4 space-y-3">
                    <div
                      className={`rounded-2xl border bg-white px-4 py-3 text-sm ${
                        isBlue ? "border-[#2AA5D8]" : "border-pitch-200"
                      }`}
                    >
                      <p className={`font-extrabold ${headingText}`}>
                        Approved Resident: {currentResident.fullName}
                      </p>
                      <p className="text-xs font-semibold text-slate-600">
                        {currentResident.email} · {currentResident.location}
                      </p>
                    </div>
                    <div>
                      <label htmlFor="booking-house-no" className="mb-1 block text-xs font-bold text-slate-600">
                        House / Flat No (Optional)
                      </label>
                      <input
                        id="booking-house-no"
                        type="text"
                        value={houseNoInput}
                        onChange={(e) => setHouseNoInput(e.target.value)}
                        placeholder="e.g. House 12"
                        className="w-full rounded-xl border-2 border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#0A2A6B]"
                      />
                    </div>
                  </div>
                ) : (
                  <p className="mt-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-bold text-slate-600">
                    Please Register and Login as an Approved Resident before booking a slot.
                  </p>
                )}

                <div
                  className={`mt-4 rounded-2xl border border-dashed bg-white px-4 py-3 text-sm ${
                    isBlue
                      ? "border-[#2AA5D8] text-[#0A2A6B]"
                      : "border-pitch-300 text-pitch-900"
                  }`}
                >
                  <span className="font-bold">Selected Slot:</span>{" "}
                  {date && slot ? (
                    <>
                      {court} · {formatDateLong(date)} · {slot}
                    </>
                  ) : (
                    <span className={accentText}>choose a date and 2-hour slot above</span>
                  )}
                </div>

                {message ? (
                  <div
                    className={`animate-rise mt-4 flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-sm font-bold ${
                      message.type === "success"
                        ? isBlue
                          ? "border-[#2AA5D8] bg-[#2AA5D8]/10 text-[#0A2A6B]"
                          : "border-pitch-300 bg-pitch-50 text-pitch-900"
                        : message.type === "info"
                          ? "border-[#2AA5D8] bg-[#2AA5D8]/10 text-[#0A2A6B]"
                          : "border-red-200 bg-red-50 text-red-800"
                    }`}
                  >
                    <span className="mt-0.5 text-base leading-none">
                      {message.type === "success" ? "✅" : message.type === "info" ? "📩" : "⚠️"}
                    </span>
                    <span>{message.text}</span>
                  </div>
                ) : null}

                <button
                  type="submit"
                  disabled={submittingBooking}
                  className={`mt-5 w-full rounded-2xl px-6 py-4 text-base font-extrabold transition disabled:opacity-60 ${primaryBtn}`}
                >
                  {submittingBooking ? "Booking…" : "Book Selected Slot"}
                </button>
              </form>
            </div>

            {/* Sidebar: My Bookings + Club Info */}
            <aside className="space-y-6 lg:sticky lg:top-20 lg:self-start">
              <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                <div className="flex items-center justify-between gap-2">
                  <h2 className={`text-base font-extrabold ${headingText}`}>My Bookings</h2>
                  <button
                    type="button"
                    onClick={() => navigateTo("my-bookings")}
                    className={`rounded-full px-3 py-1 text-xs font-extrabold transition ${secondaryBtn}`}
                  >
                    Open Full View
                  </button>
                </div>

                {!currentResident ? (
                  <p className="mt-4 rounded-2xl border border-slate-100 bg-white px-4 py-6 text-center text-xs font-semibold text-slate-500">
                    Log in with your approved JBN Resident account to see and manage your bookings.
                  </p>
                ) : myBookings.length === 0 ? (
                  <p className="mt-4 rounded-2xl border border-slate-100 bg-white px-4 py-6 text-center text-xs font-semibold text-slate-500">
                    No bookings yet — select a green slot and book your court.
                  </p>
                ) : (
                  <ul className="mt-4 space-y-3">
                    {myBookings.map((b) => (
                      <li
                        key={b.id}
                        className={`rounded-2xl border-2 bg-white px-4 py-3 ${
                          isBlue ? "border-[#0A2A6B]/20" : "border-pitch-300"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className={`text-sm font-extrabold ${headingText}`}>
                              {b.court}
                            </div>
                            <div className="text-xs font-semibold text-slate-600">
                              {formatDateLong(b.date)} · {b.slot}
                            </div>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white ${
                              isBlue ? "bg-[#2AA5D8]" : "bg-pitch-600"
                            }`}
                          >
                            CONFIRMED
                          </span>
                        </div>
                        <div className="mt-2.5 flex justify-end">
                          <button
                            type="button"
                            onClick={() => void handleCancelOwnBooking(b)}
                            className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-extrabold text-red-600 hover:bg-red-50"
                          >
                            Cancel Booking
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section
                className={`rounded-3xl p-5 text-white shadow-sm sm:p-6 ${
                  isBlue ? "bg-[#0A2A6B]" : "bg-pitch-900"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <JbnLogo size="sm" />
                  <div>
                    <span className="block text-[10px] font-extrabold uppercase tracking-wider text-[#35B6E6]">
                      JBN PADEL
                    </span>
                    <h2 className="text-base font-extrabold text-white">JBN Padel Rules</h2>
                  </div>
                </div>
                <ul className="mt-3 space-y-2 text-xs text-white/90 sm:text-sm">
                  <li className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#35B6E6]" />
                    <span>Exclusively for registered &amp; approved JBN Residents.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#35B6E6]" />
                    <span>All sessions are 2-hour slots (8:00 AM – 10:00 PM).</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#35B6E6]" />
                    <span>Free slots auto-confirm immediately upon booking.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#35B6E6]" />
                    <span>Residents can cancel their own booking anytime.</span>
                  </li>
                </ul>
              </section>
            </aside>
          </div>
        ) : null}
      </main>

      <footer
        className={`border-t ${
          isBlue
            ? "border-[#0A2A6B] bg-[#0A2A6B] text-white"
            : "border-slate-200 bg-white text-slate-500"
        }`}
      >
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 py-6 text-center text-xs font-semibold sm:flex-row sm:text-left">
          <div className="flex items-center gap-2.5">
            <JbnLogo size="sm" />
            <span>
              © {new Date().getFullYear()} JBN Padel · Residents Club
            </span>
          </div>
          <span className={isBlue ? "text-[#35B6E6]" : "text-slate-500"}>
            Green = Free Slot · Red/Grey = Booked Slot
          </span>
        </div>
      </footer>
    </div>
  );
}

function StepTitle({
  step,
  title,
  hint,
  isBlue = true,
}: {
  step: number;
  title: string;
  hint?: string;
  isBlue?: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      <span
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-extrabold text-white ${
          isBlue ? "bg-[#0A2A6B] ring-2 ring-[#35B6E6]/40" : "bg-pitch-600"
        }`}
      >
        {step}
      </span>
      <div>
        <h2
          className={`text-base font-extrabold sm:text-lg ${
            isBlue ? "text-[#0A2A6B]" : "text-pitch-900"
          }`}
        >
          {title}
        </h2>
        {hint ? <p className="text-xs text-slate-500">{hint}</p> : null}
      </div>
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className={`h-3.5 w-3.5 rounded-md ring-2 ${color}`} />
      {label}
    </span>
  );
}

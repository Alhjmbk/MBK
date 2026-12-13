import {
  BOOKINGS_STORAGE_KEY,
  CURRENT_RESIDENT_STORAGE_KEY,
  DATE_REGEX,
  EMAILS_STORAGE_KEY,
  EMAIL_APPROVED_MESSAGE,
  EMAIL_APPROVED_SUBJECT,
  EMAIL_REJECTED_MESSAGE,
  EMAIL_REJECTED_SUBJECT,
  REGISTRATIONS_STORAGE_KEY,
  REGISTRATION_SUBMITTED_MESSAGE,
  RESIDENTS_STORAGE_KEY,
  SLOT_TAKEN_MESSAGE,
  isCourt,
  isSlot,
  type Booking,
  type EmailNotification,
  type RegistrationStatus,
  type ResidentRegistration,
} from "@/lib/constants";
import { validateBookingInput } from "@/lib/booking-validation";

/** The ONLY browser key containing booking records, used by both pages. */
export const BOOKINGS_KEY = BOOKINGS_STORAGE_KEY;
const CHANGE_EVENT = "jbn-bookings-changed";
const STORAGE_VERSION_KEY = "jbn_storage_schema_v5_clean";
const CURRENT_SCHEMA_VERSION = "v5_clean_2026_12_09";

export type StoredBooking = Booking & {
  serverId?: number;
  needsSync?: boolean;
  deleted?: boolean;
  syncError?: string;
};

const EMPTY_BOOKINGS: StoredBooking[] = [];
let allSnapshot: StoredBooking[] = EMPTY_BOOKINGS;
let activeSnapshot: StoredBooking[] = EMPTY_BOOKINGS;
let snapshotJSON = "[]";
let lastStorageText: string | null | undefined;

const EMPTY_REGISTRATIONS: ResidentRegistration[] = [];
let registrationsSnapshot: ResidentRegistration[] = EMPTY_REGISTRATIONS;
let registrationsJSON = "[]";
let lastRegistrationsText: string | null | undefined;

const EMPTY_EMAILS: EmailNotification[] = [];
let emailsSnapshot: EmailNotification[] = EMPTY_EMAILS;
let emailsJSON = "[]";
let lastEmailsText: string | null | undefined;

let versionChecked = false;
function ensureCleanStorageVersion() {
  if (versionChecked || typeof window === "undefined") return;
  versionChecked = true;
  try {
    const v = window.localStorage.getItem(STORAGE_VERSION_KEY);
    if (v !== CURRENT_SCHEMA_VERSION) {
      window.localStorage.setItem(BOOKINGS_KEY, "[]");
      window.localStorage.setItem(REGISTRATIONS_STORAGE_KEY, "[]");
      window.localStorage.setItem(EMAILS_STORAGE_KEY, "[]");
      window.localStorage.removeItem(CURRENT_RESIDENT_STORAGE_KEY);
      window.localStorage.removeItem(RESIDENTS_STORAGE_KEY);
      window.localStorage.setItem(STORAGE_VERSION_KEY, CURRENT_SCHEMA_VERSION);
    }
  } catch {
    /* ignore */
  }
}

export function clearAllLocalData() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BOOKINGS_KEY, "[]");
    window.localStorage.setItem(REGISTRATIONS_STORAGE_KEY, "[]");
    window.localStorage.setItem(EMAILS_STORAGE_KEY, "[]");
    window.localStorage.removeItem(CURRENT_RESIDENT_STORAGE_KEY);
    window.localStorage.removeItem(RESIDENTS_STORAGE_KEY);
    lastStorageText = "[]";
    lastRegistrationsText = "[]";
    lastEmailsText = "[]";
  } catch {
    /* ignore */
  }
  cacheBookings([]);
  cacheRegistrations([]);
  cacheEmails([]);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function normalizeBooking(value: unknown): StoredBooking | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const id = row.id;
  const fullName = typeof row.fullName === "string" ? row.fullName : row.name;
  const address = typeof row.address === "string" ? row.address : row.residentialAddress;
  const slot = typeof row.slot === "string" ? row.slot : row.timeSlot;
  if (
    !((typeof id === "number" && Number.isSafeInteger(id)) || (typeof id === "string" && id.length > 0)) ||
    typeof fullName !== "string" ||
    !fullName.trim() ||
    typeof address !== "string" ||
    !address.trim() ||
    !isCourt(row.court) ||
    !isSlot(slot) ||
    typeof row.date !== "string" ||
    !DATE_REGEX.test(row.date)
  ) {
    return null;
  }

  const legacyStatus = typeof row.status === "string" ? row.status.toUpperCase() : "";
  const serverId =
    typeof row.serverId === "number" && Number.isSafeInteger(row.serverId) && row.serverId > 0
      ? row.serverId
      : typeof id === "number" && id > 0 && id < 2147483647
        ? id
        : undefined;

  return {
    id,
    residentId:
      typeof row.residentId === "number" || typeof row.residentId === "string"
        ? row.residentId
        : undefined,
    fullName: fullName.trim(),
    email: typeof row.email === "string" ? row.email.trim().toLowerCase() : "",
    address: address.trim(),
    houseNo: typeof row.houseNo === "string" ? row.houseNo.trim() : "",
    court: row.court,
    date: row.date,
    slot,
    status: "CONFIRMED",
    verified: true,
    createdAt:
      typeof row.createdAt === "string" && Number.isFinite(Date.parse(row.createdAt))
        ? row.createdAt
        : `${row.date}T12:00:00.000Z`,
    serverId,
    needsSync: typeof row.needsSync === "boolean" ? row.needsSync : !serverId,
    deleted: row.deleted === true || legacyStatus === "CANCELLED",
    syncError: typeof row.syncError === "string" ? row.syncError : undefined,
  };
}

function parseBookingRows(text: string | null): StoredBooking[] {
  if (!text) return [];
  try {
    const parsed: unknown = JSON.parse(text);
    const rows = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === "object" && "bookings" in parsed && Array.isArray(parsed.bookings)
        ? parsed.bookings
        : [];
    const result = new Map<Booking["id"], StoredBooking>();
    for (const value of rows) {
      const row = normalizeBooking(value);
      if (row) result.set(row.id, row);
    }
    return [...result.values()];
  } catch {
    return [];
  }
}

function cacheBookings(rows: StoredBooking[]) {
  const text = JSON.stringify(rows);
  if (text === snapshotJSON) return;
  snapshotJSON = text;
  allSnapshot = rows;
  activeSnapshot = rows.filter((row) => !row.deleted);
}

export function getAllStoredBookings(): StoredBooking[] {
  if (typeof window === "undefined") return EMPTY_BOOKINGS;
  ensureCleanStorageVersion();
  try {
    const text = window.localStorage.getItem(BOOKINGS_KEY);
    if (text !== lastStorageText) {
      const rows = parseBookingRows(text);
      lastStorageText = text;
      cacheBookings(rows);
    }
  } catch {
    /* ignore */
  }
  return allSnapshot;
}

export function getBookingsSnapshot(): StoredBooking[] {
  getAllStoredBookings();
  return activeSnapshot;
}

export function getServerBookingsSnapshot(): StoredBooking[] {
  return EMPTY_BOOKINGS;
}

function commitBookings(rows: StoredBooking[]): boolean {
  const text = JSON.stringify(rows);
  let persisted = false;
  try {
    window.localStorage.setItem(BOOKINGS_KEY, text);
    lastStorageText = text;
    persisted = true;
  } catch {
    /* ignore */
  }
  cacheBookings(rows);
  window.dispatchEvent(new Event(CHANGE_EVENT));
  return persisted;
}

/* --------------------- Resident Registrations Store --------------------- */

function normalizeRegistration(value: unknown): ResidentRegistration | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const id = row.id;
  const fullName = typeof row.fullName === "string" ? row.fullName.trim() : "";
  const email = typeof row.email === "string" ? row.email.trim().toLowerCase() : "";
  const location = typeof row.location === "string" ? row.location.trim() : "";
  const houseNo = typeof row.houseNo === "string" ? row.houseNo.trim() : "";
  if (
    !((typeof id === "number" && Number.isSafeInteger(id)) || (typeof id === "string" && id.length > 0)) ||
    !fullName ||
    !email
  ) {
    return null;
  }
  const rawStatus = typeof row.status === "string" ? row.status.toUpperCase() : "PENDING";
  const status: RegistrationStatus =
    rawStatus === "APPROVED"
      ? "APPROVED"
      : rawStatus === "REJECTED"
        ? "REJECTED"
        : "PENDING";
  const serverId =
    typeof row.serverId === "number" && Number.isSafeInteger(row.serverId) && row.serverId > 0
      ? row.serverId
      : typeof id === "number" && id > 0 && id < 2147483647
        ? id
        : undefined;

  return {
    id,
    serverId,
    fullName,
    email,
    location: location || "Utako",
    houseNo,
    password: typeof row.password === "string" ? row.password : undefined,
    status,
    createdAt:
      typeof row.createdAt === "string" && Number.isFinite(Date.parse(row.createdAt))
        ? row.createdAt
        : new Date().toISOString(),
    needsSync: typeof row.needsSync === "boolean" ? row.needsSync : !serverId,
  };
}

function parseRegistrationRows(text: string | null): ResidentRegistration[] {
  if (!text) return [];
  try {
    const parsed: unknown = JSON.parse(text);
    const rows = Array.isArray(parsed) ? parsed : [];
    const byEmail = new Map<string, ResidentRegistration>();
    for (const item of rows) {
      const reg = normalizeRegistration(item);
      if (reg) byEmail.set(reg.email.toLowerCase(), reg);
    }
    return [...byEmail.values()];
  } catch {
    return [];
  }
}

function cacheRegistrations(rows: ResidentRegistration[]) {
  const text = JSON.stringify(rows);
  if (text === registrationsJSON) return;
  registrationsJSON = text;
  registrationsSnapshot = rows;
}

export function getStoredRegistrations(): ResidentRegistration[] {
  if (typeof window === "undefined") return EMPTY_REGISTRATIONS;
  ensureCleanStorageVersion();
  try {
    const text = window.localStorage.getItem(REGISTRATIONS_STORAGE_KEY);
    if (text !== lastRegistrationsText) {
      lastRegistrationsText = text;
      cacheRegistrations(parseRegistrationRows(text));
    }
  } catch {
    /* ignore */
  }
  return registrationsSnapshot;
}

export function getRegistrationsSnapshot(): ResidentRegistration[] {
  return getStoredRegistrations();
}

export function getServerRegistrationsSnapshot(): ResidentRegistration[] {
  return EMPTY_REGISTRATIONS;
}

function commitRegistrations(rows: ResidentRegistration[]): boolean {
  const text = JSON.stringify(rows);
  let persisted = false;
  try {
    window.localStorage.setItem(REGISTRATIONS_STORAGE_KEY, text);
    lastRegistrationsText = text;
    persisted = true;
  } catch {
    /* ignore */
  }
  cacheRegistrations(rows);
  window.dispatchEvent(new Event(CHANGE_EVENT));
  return persisted;
}

/* --------------------- Email Notifications Store --------------------- */

function normalizeEmail(value: unknown): EmailNotification | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const id = row.id;
  const recipientEmail =
    typeof row.recipientEmail === "string" ? row.recipientEmail.trim().toLowerCase() : "";
  const recipientName =
    typeof row.recipientName === "string" ? row.recipientName.trim() : "";
  const subject = typeof row.subject === "string" ? row.subject.trim() : "";
  const body = typeof row.body === "string" ? row.body.trim() : "";
  if (!id || !recipientEmail || !body) return null;
  const rawType = typeof row.type === "string" ? row.type.toUpperCase() : "REGISTRATION";
  const type: EmailNotification["type"] =
    rawType === "APPROVED" || rawType === "REJECTED" || rawType === "PASSWORD_RESET"
      ? rawType
      : "REGISTRATION";
  return {
    id: typeof id === "number" || typeof id === "string" ? id : String(Date.now()),
    recipientEmail,
    recipientName: recipientName || recipientEmail,
    subject: subject || EMAIL_APPROVED_SUBJECT,
    body,
    type,
    deliveryStatus:
      typeof row.deliveryStatus === "string" ? row.deliveryStatus : "SENT",
    previewUrl: typeof row.previewUrl === "string" ? row.previewUrl : "",
    createdAt:
      typeof row.createdAt === "string" && Number.isFinite(Date.parse(row.createdAt))
        ? row.createdAt
        : new Date().toISOString(),
  };
}

function parseEmailRows(text: string | null): EmailNotification[] {
  if (!text) return [];
  try {
    const parsed: unknown = JSON.parse(text);
    if (!Array.isArray(parsed)) return [];
    const list: EmailNotification[] = [];
    for (const item of parsed) {
      const normalized = normalizeEmail(item);
      if (normalized) list.push(normalized);
    }
    return list;
  } catch {
    return [];
  }
}

function cacheEmails(rows: EmailNotification[]) {
  const text = JSON.stringify(rows);
  if (text === emailsJSON) return;
  emailsJSON = text;
  emailsSnapshot = rows;
}

export function getStoredEmails(): EmailNotification[] {
  if (typeof window === "undefined") return EMPTY_EMAILS;
  ensureCleanStorageVersion();
  try {
    const text = window.localStorage.getItem(EMAILS_STORAGE_KEY);
    if (text !== lastEmailsText) {
      lastEmailsText = text;
      cacheEmails(parseEmailRows(text));
    }
  } catch {
    /* ignore */
  }
  return emailsSnapshot;
}

function commitEmails(rows: EmailNotification[]) {
  const text = JSON.stringify(rows);
  try {
    window.localStorage.setItem(EMAILS_STORAGE_KEY, text);
    lastEmailsText = text;
  } catch {
    /* ignore */
  }
  cacheEmails(rows);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function recordEmailNotification(input: {
  recipientEmail: string;
  recipientName: string;
  subject: string;
  body: string;
  type: EmailNotification["type"];
  deliveryStatus?: string;
  previewUrl?: string;
}): EmailNotification {
  const current = getStoredEmails();
  const item: EmailNotification = {
    id: `email_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    recipientEmail: input.recipientEmail.trim().toLowerCase(),
    recipientName: input.recipientName.trim(),
    subject: input.subject.trim(),
    body: input.body.trim(),
    type: input.type,
    deliveryStatus: input.deliveryStatus ?? "SENT",
    previewUrl: input.previewUrl ?? "",
    createdAt: new Date().toISOString(),
  };
  commitEmails([item, ...current]);
  return item;
}

export function mergeServerEmails(values: unknown) {
  if (!Array.isArray(values)) return;
  const current = [...getStoredEmails()];
  for (const val of values) {
    const remote = normalizeEmail(val);
    if (!remote) continue;
    const existingIdx = current.findIndex(
      (e) =>
        e.id === remote.id ||
        (e.recipientEmail === remote.recipientEmail &&
          e.body === remote.body &&
          Math.abs(Date.parse(e.createdAt) - Date.parse(remote.createdAt)) < 60000),
    );
    if (existingIdx < 0) {
      current.push(remote);
    } else {
      current[existingIdx] = {
        ...current[existingIdx],
        ...remote,
        previewUrl: remote.previewUrl || current[existingIdx].previewUrl,
        deliveryStatus: remote.deliveryStatus || current[existingIdx].deliveryStatus,
      };
    }
  }
  current.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  commitEmails(current);
}

/** Browser-side FormSubmit relay so real emails are also triggered directly from the client */
export async function dispatchBrowserEmailRelay(input: {
  recipientEmail: string;
  recipientName: string;
  subject: string;
  body: string;
}): Promise<{ ok: boolean; needsActivation?: boolean }> {
  if (typeof window === "undefined") return { ok: false };
  try {
    const res = await window.fetch(
      `https://formsubmit.co/ajax/${encodeURIComponent(input.recipientEmail.trim())}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          _subject: input.subject,
          Club: "JBN Padel Court Booking",
          Resident_Name: input.recipientName,
          Message: input.body,
          _captcha: "false",
          _template: "box",
        }),
      },
    );
    const data = (await res.json().catch(() => ({}))) as {
      success?: string | boolean;
      message?: string;
    };
    const needsActivation =
      typeof data.message === "string" &&
      data.message.toLowerCase().includes("activation");
    return {
      ok: data.success === "true" || data.success === true,
      needsActivation,
    };
  } catch {
    return { ok: false };
  }
}

/* --------------------- Current Logged-In Resident Session --------------------- */

export function getLoggedInResident(): ResidentRegistration | null {
  if (typeof window === "undefined") return null;
  ensureCleanStorageVersion();
  try {
    const raw = window.localStorage.getItem(CURRENT_RESIDENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = normalizeRegistration(JSON.parse(raw));
    if (!parsed) return null;
    const latest = getStoredRegistrations().find(
      (r) => r.email.toLowerCase() === parsed.email.toLowerCase(),
    );
    if (latest) {
      if (latest.status !== "APPROVED") {
        window.localStorage.removeItem(CURRENT_RESIDENT_STORAGE_KEY);
        return null;
      }
      return latest;
    }
    return parsed.status === "APPROVED" ? parsed : null;
  } catch {
    return null;
  }
}

export function setLoggedInResident(resident: ResidentRegistration | null) {
  if (typeof window === "undefined") return;
  try {
    if (!resident) {
      window.localStorage.removeItem(CURRENT_RESIDENT_STORAGE_KEY);
    } else {
      window.localStorage.setItem(CURRENT_RESIDENT_STORAGE_KEY, JSON.stringify(resident));
    }
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/* --------------------- Registration & Auth Operations --------------------- */

export function registerResidentLocal(input: {
  fullName: string;
  email: string;
  location: string;
  houseNo?: string;
  password: string;
  confirmPassword: string;
}): { registration: ResidentRegistration; message: string } {
  const fullName = input.fullName.trim();
  const email = input.email.trim().toLowerCase();
  const location = input.location.trim();
  const houseNo = (input.houseNo ?? "").trim();
  const password = input.password;
  const confirmPassword = input.confirmPassword;

  if (fullName.length < 2) {
    throw new Error("Please enter your Full Name.");
  }
  if (!email.includes("@") || email.length < 5) {
    throw new Error("Please enter a valid Email address.");
  }
  if (location.length < 2) {
    throw new Error(
      "Please enter your Resident Location (Utako, Gwarimpa).",
    );
  }
  if (!password || password.length < 4) {
    throw new Error("Please create a password (at least 4 characters).");
  }
  if (password !== confirmPassword) {
    throw new Error("Passwords do not match. Please confirm your password.");
  }

  const current = getStoredRegistrations();
  const existingIdx = current.findIndex((r) => r.email.toLowerCase() === email);
  if (existingIdx >= 0 && current[existingIdx].status === "APPROVED") {
    throw new Error("An approved account with this email already exists. Please login.");
  }

  const registration: ResidentRegistration = {
    id:
      existingIdx >= 0
        ? current[existingIdx].id
        : `reg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    serverId: existingIdx >= 0 ? current[existingIdx].serverId : undefined,
    fullName,
    email,
    location,
    houseNo,
    password,
    status: "PENDING",
    createdAt: new Date().toISOString(),
    needsSync: true,
  };

  const next =
    existingIdx >= 0
      ? current.map((item, idx) => (idx === existingIdx ? registration : item))
      : [registration, ...current];
  commitRegistrations(next);

  return {
    registration,
    message: REGISTRATION_SUBMITTED_MESSAGE,
  };
}

export function loginResidentLocal(input: {
  email: string;
  password: string;
}): ResidentRegistration {
  const email = input.email.trim().toLowerCase();
  const password = input.password;
  if (!email || !password) {
    throw new Error("Please enter your Email and Password.");
  }

  const found = getStoredRegistrations().find((r) => r.email.toLowerCase() === email);
  if (!found) {
    throw new Error("No registration found for this email. Please register first.");
  }
  if (found.password && found.password !== password) {
    throw new Error("Incorrect email or password.");
  }
  if (found.status === "PENDING") {
    throw new Error(REGISTRATION_SUBMITTED_MESSAGE);
  }
  if (found.status === "REJECTED") {
    throw new Error(EMAIL_REJECTED_MESSAGE);
  }

  setLoggedInResident(found);
  return found;
}

export function resetResidentPasswordLocal(input: {
  email: string;
  newPassword: string;
  confirmPassword?: string;
}): { registration: ResidentRegistration; emailNotification: EmailNotification } {
  const email = input.email.trim().toLowerCase();
  const newPassword = input.newPassword;
  if (!email || !email.includes("@")) {
    throw new Error("Please enter your registered Email address.");
  }
  if (!newPassword || newPassword.length < 4) {
    throw new Error("Please enter a new password (at least 4 characters).");
  }
  if (input.confirmPassword !== undefined && input.confirmPassword !== newPassword) {
    throw new Error("Passwords do not match.");
  }

  const current = getStoredRegistrations();
  const idx = current.findIndex((r) => r.email.toLowerCase() === email);
  if (idx < 0) {
    throw new Error("No resident account found with that email address.");
  }

  const updated: ResidentRegistration = {
    ...current[idx],
    password: newPassword,
    needsSync: false,
  };
  commitRegistrations(current.map((r, i) => (i === idx ? updated : r)));

  const emailNotification = recordEmailNotification({
    recipientEmail: updated.email,
    recipientName: updated.fullName,
    subject: "JBN Padel Court - Password Reset Confirmation",
    body: `Hello ${updated.fullName}, your JBN Padel Court password has been reset successfully. You can now log in with your new password.`,
    type: "PASSWORD_RESET",
  });

  return { registration: updated, emailNotification };
}

export function updateRegistrationStatusLocal(
  idOrEmail: string | number,
  status: "APPROVED" | "REJECTED",
): { registration: ResidentRegistration; emailNotification: EmailNotification } {
  const current = getStoredRegistrations();
  const idx = current.findIndex(
    (r) =>
      r.id === idOrEmail ||
      r.serverId === idOrEmail ||
      (typeof idOrEmail === "string" && r.email.toLowerCase() === idOrEmail.toLowerCase()),
  );
  if (idx < 0) {
    throw new Error("Registration not found.");
  }
  const updated: ResidentRegistration = {
    ...current[idx],
    status,
    needsSync: false,
  };
  commitRegistrations(current.map((r, i) => (i === idx ? updated : r)));

  const activeSession = getLoggedInResident();
  if (activeSession && activeSession.email.toLowerCase() === updated.email.toLowerCase()) {
    if (status === "APPROVED") {
      setLoggedInResident(updated);
    } else {
      setLoggedInResident(null);
    }
  }

  const emailNotification = recordEmailNotification({
    recipientEmail: updated.email,
    recipientName: updated.fullName,
    subject: status === "APPROVED" ? EMAIL_APPROVED_SUBJECT : EMAIL_REJECTED_SUBJECT,
    body: status === "APPROVED" ? EMAIL_APPROVED_MESSAGE : EMAIL_REJECTED_MESSAGE,
    type: status,
  });

  return { registration: updated, emailNotification };
}

export function addApprovedResidentByAdminLocal(input: {
  fullName: string;
  email: string;
  location: string;
  houseNo?: string;
  password?: string;
}): ResidentRegistration {
  const fullName = input.fullName.trim();
  const email =
    input.email.trim().toLowerCase() ||
    `${fullName.toLowerCase().replace(/[^a-z0-9]+/g, ".")}@jbn.local`;
  const location = input.location.trim() || "Utako";
  const houseNo = (input.houseNo ?? "").trim();
  const password = input.password || "JBN1234";

  const current = getStoredRegistrations();
  const existingIdx = current.findIndex((r) => r.email.toLowerCase() === email);
  const registration: ResidentRegistration = {
    id:
      existingIdx >= 0
        ? current[existingIdx].id
        : `reg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    serverId: existingIdx >= 0 ? current[existingIdx].serverId : undefined,
    fullName,
    email,
    location,
    houseNo,
    password,
    status: "APPROVED",
    createdAt: new Date().toISOString(),
    needsSync: true,
  };
  const next =
    existingIdx >= 0
      ? current.map((r, i) => (i === existingIdx ? registration : r))
      : [registration, ...current];
  commitRegistrations(next);

  recordEmailNotification({
    recipientEmail: registration.email,
    recipientName: registration.fullName,
    subject: EMAIL_APPROVED_SUBJECT,
    body: EMAIL_APPROVED_MESSAGE,
    type: "APPROVED",
  });

  return registration;
}

export function mergeServerRegistrations(values: unknown) {
  if (!Array.isArray(values)) return;
  const current = [...getStoredRegistrations()];
  for (const val of values) {
    const remote = normalizeRegistration(val);
    if (!remote) continue;
    const idx = current.findIndex(
      (r) =>
        r.email.toLowerCase() === remote.email.toLowerCase() ||
        (remote.serverId && (r.serverId === remote.serverId || r.id === remote.serverId)),
    );
    if (idx < 0) {
      current.push({ ...remote, needsSync: false });
    } else {
      const local = current[idx];
      current[idx] = {
        ...remote,
        id: local.id,
        serverId: remote.serverId ?? local.serverId,
        password: local.password,
        status: remote.status,
        needsSync: false,
      };
    }
  }
  commitRegistrations(current);
}

/* --------------------- Subscriptions & Booking Actions --------------------- */

export function refreshBookings() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function subscribeBookings(listener: () => void): () => void {
  function onStorage(event: StorageEvent) {
    if (
      event.key === BOOKINGS_KEY ||
      event.key === REGISTRATIONS_STORAGE_KEY ||
      event.key === EMAILS_STORAGE_KEY ||
      event.key === CURRENT_RESIDENT_STORAGE_KEY ||
      event.key === null
    ) {
      listener();
    }
  }
  function onVisible() {
    if (document.visibilityState === "visible") listener();
  }
  window.addEventListener(CHANGE_EVENT, listener);
  window.addEventListener("storage", onStorage);
  window.addEventListener("focus", listener);
  window.addEventListener("pageshow", listener);
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("focus", listener);
    window.removeEventListener("pageshow", listener);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

async function withWriteLock<T>(write: () => T): Promise<T> {
  let invoked = false;
  try {
    if (typeof navigator !== "undefined" && navigator.locks?.request) {
      return await navigator.locks.request(BOOKINGS_KEY, () => {
        invoked = true;
        return write();
      });
    }
  } catch (error) {
    if (invoked) throw error;
  }
  return write();
}

export async function addPendingBooking(input: unknown) {
  const validated = validateBookingInput(input);
  if (validated.error) throw new Error(validated.error);
  const data = validated.data!;
  return withWriteLock(() => {
    const rows = getAllStoredBookings();
    if (
      rows.some(
        (row) =>
          !row.deleted &&
          row.court === data.court &&
          row.date === data.date &&
          row.slot === data.slot,
      )
    ) {
      throw new Error(SLOT_TAKEN_MESSAGE);
    }
    let id: string;
    do {
      id = `jbn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    } while (rows.some((row) => row.id === id));
    const booking: StoredBooking = {
      ...data,
      id,
      status: "CONFIRMED",
      verified: true,
      createdAt: new Date().toISOString(),
      needsSync: true,
    };
    return { booking, persisted: commitBookings([...rows, booking]) };
  });
}

export async function cancelStoredBooking(id: Booking["id"]) {
  return withWriteLock(() => {
    const row = getAllStoredBookings().find((booking) => booking.id === id && !booking.deleted);
    if (!row) throw new Error("This booking has already been cancelled.");
    return commitBookings(
      getAllStoredBookings().map((item) =>
        item.id === id
          ? { ...item, deleted: true, needsSync: true, syncError: undefined }
          : item,
      ),
    );
  });
}

export function updateStoredBooking(
  id: Booking["id"],
  update: (row: StoredBooking) => StoredBooking,
) {
  const rows = getAllStoredBookings();
  if (!rows.some((row) => row.id === id)) return;
  commitBookings(rows.map((row) => (row.id === id ? update(row) : row)));
}

export function discardUnsavedBooking(id: Booking["id"]) {
  commitBookings(getAllStoredBookings().filter((row) => row.id !== id));
}

function sameReservation(a: Booking, b: Booking) {
  return (
    a.court === b.court &&
    a.date === b.date &&
    a.slot === b.slot &&
    a.fullName.trim().toLowerCase() === b.fullName.trim().toLowerCase()
  );
}

export function mergeServerBookings(values: unknown) {
  if (!Array.isArray(values)) return;
  const rows = [...getAllStoredBookings()];
  for (const value of values) {
    const remote = normalizeBooking(value);
    if (!remote || typeof remote.id !== "number") continue;
    const serverId = remote.id;
    let index = rows.findIndex((row) => row.serverId === serverId || row.id === serverId);
    if (index < 0) {
      index = rows.findIndex(
        (row) => !row.serverId && !row.deleted && sameReservation(row, remote),
      );
    }
    if (index < 0) {
      rows.push({
        ...remote,
        serverId,
        status: "CONFIRMED",
        verified: true,
        needsSync: false,
      });
      continue;
    }
    const local = rows[index];
    if (local.deleted) continue;
    rows[index] = {
      ...remote,
      id: local.id,
      serverId,
      status: "CONFIRMED",
      verified: true,
      needsSync: false,
      syncError: undefined,
    };
  }
  commitBookings(rows);
}

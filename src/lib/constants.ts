export const COURTS = ["Padel Court 1"] as const;
export type Court = (typeof COURTS)[number];

export const SLOTS = [
  "8:00 AM - 9:00 AM",
  "9:00 AM - 10:00 AM",
  "10:00 AM - 11:00 AM",
  "11:00 AM - 12:00 PM",
  "12:00 PM - 1:00 PM",
  "1:00 PM - 2:00 PM",
  "2:00 PM - 3:00 PM",
  "3:00 PM - 4:00 PM",
  "4:00 PM - 5:00 PM",
  "5:00 PM - 6:00 PM",
  "6:00 PM - 7:00 PM",
  "7:00 PM - 8:00 PM",
  "8:00 PM - 9:00 PM",
  "9:00 PM - 10:00 PM",
  "10:00 PM -11:00 PM",
] as const;
export type Slot = (typeof SLOTS)[number];

export const RESIDENT_LOCATIONS = ["Utako", "Gwarimpa"] as const;


export const REGISTRATION_SUBMITTED_MESSAGE =
  "Your registration has been submitted, waiting for Admin approval";

export const EMAIL_SENDER_NAME =
  "Julius Berger Nigeria / JBN Sports Club";

export const EMAIL_APPROVED_SUBJECT =
  "Your JBN Padel Registration Has Been Approved";

export const EMAIL_APPROVED_MESSAGE =
  "Your registration has been confirmed, you can now login and book the Padel Court";

export const EMAIL_APPROVAL_INTRO =
  "Good news! JBN Padel has approved your registration.";

export const EMAIL_REJECTED_SUBJECT =
  "Your JBN Registration Status Update";

export const EMAIL_REJECTED_MESSAGE =
  "Sorry, your registration was not approved";

export const SLOT_TAKEN_MESSAGE =
  "Sorry, this slot is already taken. Please choose another time.";

export const NOT_RESIDENT_ERROR =
  "Sorry, only residents can book. Your name is not on the residents list. Please contact admin.";

export const BOOKINGS_STORAGE_KEY = "jbn_bookings";
export const REGISTRATIONS_STORAGE_KEY = "jbn_registrations";
export const EMAILS_STORAGE_KEY = "jbn_emails";
export const CURRENT_RESIDENT_STORAGE_KEY = "jbn_current_resident";
export const RESIDENTS_STORAGE_KEY = "jbn_residents";

export const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const MAX_BOOKING_DAYS = 60;

export type RegistrationStatus = "PENDING" | "APPROVED" | "REJECTED";
export type BookingStatus = "PENDING" | "CONFIRMED";

export type ResidentRegistration = {
  id: number | string;
  fullName: string;
  email: string;
  location: string;
  houseNo: string;
  password?: string;
  status: RegistrationStatus;
  createdAt: string;
  serverId?: number;
  needsSync?: boolean;
  approvalEmailPending?: boolean;
};

export type EmailNotification = {
  id: number | string;
  recipientEmail: string;
  recipientName: string;
  subject: string;
  body: string;
  type: "APPROVED" | "REJECTED" | "PASSWORD_RESET" | "REGISTRATION";
  deliveryStatus?: string;
  previewUrl?: string;
  createdAt: string;
};

export type Booking = {
  id: number | string;
  residentId?: number | string;
  fullName: string;
  email?: string;
  address: string;
  houseNo?: string;
  court: string;
  date: string;
  slot: string;
  verified: boolean;
  status: BookingStatus;
  createdAt: string;
};

export function isCourt(value: unknown): value is Court {
  return typeof value === "string" && (COURTS as readonly string[]).includes(value);
}

export function isSlot(value: unknown): value is Slot {
  return typeof value === "string" && (SLOTS as readonly string[]).includes(value);
}

/** Local (browser/server timezone) calendar date as YYYY-MM-DD. */
export function todayISO(): string {
  const now = new Date();
  return toISODate(now);
}

export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = `${date.getMonth() + 1}`.padStart(2, "0");
  const d = `${date.getDate()}`.padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysISO(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + days);
  return toISODate(date);
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

/** "Sat, 14 Mar 2026" — locale-stable (no hydration mismatch). */
export function formatDateLong(iso: string): string {
  if (!DATE_REGEX.test(iso)) return iso;
  const date = parseISODate(iso);
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][date.getDay()];
  const month = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ][date.getMonth()];
  return `${weekday}, ${date.getDate()} ${month} ${date.getFullYear()}`;
}

export function relativeTime(isoTimestamp: string): string {
  const then = new Date(isoTimestamp).getTime();
  if (Number.isNaN(then)) return "";
  const diff = Date.now() - then;
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

function parseSlotPartTo24Hour(part: string): { hours: number; minutes: number } | null {
  const match = part.trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[3]?.toUpperCase();
  if (meridiem === "PM" && hours < 12) hours += 12;
  if (meridiem === "AM" && hours === 12) hours = 0;
  return { hours, minutes };
}

/** True when the slot end time has already passed on the given date. */
export function slotHasPassed(dateISO: string, slot: string): boolean {
  const parts = slot.split("-");
  const end = parts[1];
  if (!end) return false;
  const now = new Date();
  if (toISODate(now) !== dateISO) return toISODate(now) > dateISO;
  const parsed = parseSlotPartTo24Hour(end);
  if (!parsed) return false;
  const endTime = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    parsed.hours,
    parsed.minutes,
  );
  return now.getTime() >= endTime.getTime();
}

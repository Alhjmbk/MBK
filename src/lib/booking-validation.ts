import {
  DATE_REGEX,
  MAX_BOOKING_DAYS,
  addDaysISO,
  isCourt,
  isSlot,
  parseISODate,
  slotHasPassed,
  todayISO,
  toISODate,
  type Court,
  type Slot,
} from "@/lib/constants";

export type BookingInput = {
  residentId?: number | string;
  fullName: string;
  email: string;
  address: string;
  houseNo: string;
  court: Court;
  date: string;
  slot: Slot;
};

/** Shared validation for the local save and its database backup. */
export function validateBookingInput(
  value: unknown,
):
  | { data: BookingInput; error?: never }
  | { data?: never; error: string } {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const fullName = typeof raw.fullName === "string" ? raw.fullName.trim() : "";
  const email = typeof raw.email === "string" ? raw.email.trim().toLowerCase() : "";
  const rawAddress = typeof raw.address === "string" ? raw.address.trim() : "";
  const houseNo = typeof raw.houseNo === "string" ? raw.houseNo.trim() : "";
  const residentId =
    typeof raw.residentId === "number" || typeof raw.residentId === "string"
      ? raw.residentId
      : undefined;

  if (fullName.length < 2 || fullName.length > 120) {
    return { error: "Please log in as an approved JBN resident before booking." };
  }

  if (rawAddress.length > 240) {
    return { error: "Please enter a valid residential location." };
  }
  const address = rawAddress.length >= 2 ? rawAddress : "Utako";

  if (!isCourt(raw.court)) return { error: "Please choose a court." };
  if (
    typeof raw.date !== "string" ||
    !DATE_REGEX.test(raw.date) ||
    toISODate(parseISODate(raw.date)) !== raw.date
  ) {
    return { error: "Please choose a valid date." };
  }
  const today = todayISO();
  if (raw.date < today) return { error: "Please pick today or a future date." };
  if (raw.date > addDaysISO(today, MAX_BOOKING_DAYS)) {
    return { error: `Bookings open up to ${MAX_BOOKING_DAYS} days in advance.` };
  }
  if (!isSlot(raw.slot)) return { error: "Please choose a time slot." };
  if (slotHasPassed(raw.date, raw.slot)) {
    return { error: "That time slot has already passed. Please choose another one." };
  }
  return {
    data: {
      residentId,
      fullName,
      email,
      address,
      houseNo,
      court: raw.court,
      date: raw.date,
      slot: raw.slot,
    },
  };
}

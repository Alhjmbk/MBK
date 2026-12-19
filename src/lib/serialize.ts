import type { BookingRow, EmailNotificationRow, ResidentRow } from "@/db/schema";
import type {
  Booking,
  EmailNotification,
  RegistrationStatus,
  ResidentRegistration,
} from "@/lib/constants";

export function toBookingDTO(row: BookingRow): Booking {
  return {
    id: row.id,
    residentId: row.residentId,
    fullName: row.fullName,
    email: row.email,
    address: row.address,
    houseNo: row.houseNo,
    court: row.court,
    date: row.date,
    slot: row.slot,
    verified: true,
    status: "CONFIRMED",
    createdAt: row.createdAt.toISOString(),
  };
}

export function toResidentDTO(row: ResidentRow): ResidentRegistration {
  const rawStatus = row.status?.toUpperCase();
  const status: RegistrationStatus =
    rawStatus === "APPROVED"
      ? "APPROVED"
      : rawStatus === "REJECTED"
        ? "REJECTED"
        : "PENDING";
  return {
    id: row.id,
    serverId: row.id,
    fullName: row.fullName,
    email: row.email,
    location: row.location,
    houseNo: row.houseNo ?? "",
    status,
    approvalEmailPending: Boolean(row.approvalEmailKey),
    createdAt: row.createdAt.toISOString(),
  };
}

export function toEmailNotificationDTO(row: EmailNotificationRow): EmailNotification {
  const rawType = row.type?.toUpperCase();
  const type: EmailNotification["type"] =
    rawType === "APPROVED" || rawType === "REJECTED" || rawType === "PASSWORD_RESET"
      ? rawType
      : "REGISTRATION";
  return {
    id: row.id,
    recipientEmail: row.recipientEmail,
    recipientName: row.recipientName,
    subject: row.subject,
    body: row.body,
    type,
    deliveryStatus: row.deliveryStatus ?? "SENT",
    previewUrl: row.previewUrl ?? "",
    createdAt: row.createdAt.toISOString(),
  };
}

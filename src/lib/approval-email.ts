import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { emailNotifications, residents, type ResidentRow } from "@/db/schema";
import { EMAIL_APPROVED_MESSAGE, EMAIL_APPROVED_SUBJECT, EMAIL_SENDER_NAME } from "@/lib/constants";
import { toEmailNotificationDTO } from "@/lib/serialize";

export async function submitApprovalEmail(
  recipient: string,
  idempotencyKey: string,
  send: typeof fetch = fetch,
) {
  const apiKey = process.env.RESEND_APPROVAL_API_KEY;
  const from = process.env.RESEND_APPROVAL_FROM_EMAIL;
  if (!apiKey || !from) return "NOT_CONFIGURED";

  try {
    const response = await send("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `resident-approval/${idempotencyKey}`,
      },
      body: JSON.stringify({
        from: `${EMAIL_SENDER_NAME} <${from}>`,
        to: [recipient],
        subject: EMAIL_APPROVED_SUBJECT,
        text: `${EMAIL_APPROVED_MESSAGE}\n\nSign in to the JBN Padel Court Booking portal with your registered email and password. If an admin added your account and you have not set a password, choose Forgot password on the sign-in page.`,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return "DELIVERY_FAILED";

    const data = await response.json();
    return typeof data?.id === "string" && data.id ? "ACCEPTED_BY_RESEND" : "DELIVERY_FAILED";
  } catch {
    return "DELIVERY_FAILED";
  }
}

export async function sendPendingApproval(row: ResidentRow) {
  if (row.status !== "APPROVED" || !row.approvalEmailKey) {
    return { registration: row, emailNotification: null };
  }

  const approvalEmailKey = row.approvalEmailKey;
  const status = await submitApprovalEmail(row.email, approvalEmailKey);

  return getDb().transaction(async (transaction) => {
    let registration = row;
    if (status === "ACCEPTED_BY_RESEND") {
      const [updated] = await transaction.update(residents)
        .set({ approvalEmailKey: null })
        .where(and(eq(residents.id, row.id), eq(residents.approvalEmailKey, approvalEmailKey)))
        .returning();

      if (!updated) {
        const [current] = await transaction.select().from(residents).where(eq(residents.id, row.id));
        return { registration: current ?? row, emailNotification: null };
      }
      registration = updated;
    }

    const [notification] = await transaction.insert(emailNotifications).values({
      recipientEmail: row.email,
      recipientName: row.fullName,
      subject: EMAIL_APPROVED_SUBJECT,
      body: EMAIL_APPROVED_MESSAGE,
      type: "APPROVED",
      deliveryStatus: status,
    }).returning();

    return { registration, emailNotification: toEmailNotificationDTO(notification) };
  });
}

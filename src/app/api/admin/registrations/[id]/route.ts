import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { residents } from "@/db/schema";
import { ensureSchema } from "@/db/bootstrap";
import { rejectUnauthorizedAdmin } from "@/lib/auth";
import { toResidentDTO } from "@/lib/serialize";
import { EMAIL_REJECTED_MESSAGE, EMAIL_REJECTED_SUBJECT } from "@/lib/constants";
import { sendAndRecordResidentEmail } from "@/lib/email-service";
import { sendPendingApproval } from "@/lib/approval-email";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const denied = await rejectUnauthorizedAdmin(request);
  if (denied) return denied;

  const { id } = await context.params;
  const residentId = Number(id);
  const body = await request.json().catch(() => null);
  const status = body?.status;
  if (!/^\d+$/.test(id) || residentId < 1 || residentId > 2147483647) {
    return Response.json({ error: "Invalid resident ID." }, { status: 400 });
  }
  if (status !== "APPROVED" && status !== "REJECTED") {
    return Response.json({ error: "Status must be APPROVED or REJECTED." }, { status: 400 });
  }

  await ensureSchema();
  const [existing] = await getDb().select().from(residents).where(eq(residents.id, residentId));
  if (!existing) return Response.json({ error: "Registration not found." }, { status: 404 });

  let updated = existing;
  if (existing.status !== status) {
    const [changed] = await getDb().update(residents)
      .set({ status, approvalEmailKey: status === "APPROVED" ? randomUUID() : null })
      .where(and(eq(residents.id, residentId), eq(residents.status, existing.status)))
      .returning();
    if (!changed) {
      return Response.json({ error: "This registration changed. Refresh and try again." }, { status: 409 });
    }
    updated = changed;
  }

  if (status === "APPROVED") {
    const { registration, emailNotification } = await sendPendingApproval(updated);
    return Response.json({ registration: toResidentDTO(registration), emailNotification });
  }

  const emailNotification = existing.status === "REJECTED" ? null : await sendAndRecordResidentEmail({
    recipientEmail: updated.email,
    recipientName: updated.fullName,
    subject: EMAIL_REJECTED_SUBJECT,
    body: EMAIL_REJECTED_MESSAGE,
    type: "REJECTED",
  });

  return Response.json({ registration: toResidentDTO(updated), emailNotification });
}

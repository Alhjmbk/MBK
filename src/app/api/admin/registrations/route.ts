import { randomUUID } from "node:crypto";
import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { emailNotifications, residents } from "@/db/schema";
import { ensureSchema } from "@/db/bootstrap";
import { rejectUnauthorizedAdmin } from "@/lib/auth";
import { toEmailNotificationDTO, toResidentDTO } from "@/lib/serialize";
import { sendPendingApproval } from "@/lib/approval-email";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await rejectUnauthorizedAdmin(request);
  if (denied) return denied;
  await ensureSchema();

  const regRows = await getDb().select().from(residents).orderBy(desc(residents.createdAt));
  const emailRows = await getDb().select().from(emailNotifications).orderBy(desc(emailNotifications.createdAt));

  return Response.json({
    registrations: regRows.map(toResidentDTO),
    emails: emailRows.map(toEmailNotificationDTO),
  });
}

export async function POST(request: Request) {
  const denied = await rejectUnauthorizedAdmin(request);
  if (denied) return denied;

  const body = await request.json().catch(() => null);
  const fullName = typeof body?.fullName === "string" ? body.fullName.trim() : "";
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const location = typeof body?.location === "string" && body.location.trim() ? body.location.trim() : "Utako";
  const houseNo = typeof body?.houseNo === "string" ? body.houseNo.trim() : "";

  if (fullName.length < 2 || fullName.length > 120 || location.length > 160 || houseNo.length > 80) {
    return Response.json({ error: "Enter a valid resident name, location and house number." }, { status: 400 });
  }
  if (email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return Response.json({ error: "Enter the resident's email address." }, { status: 400 });
  }

  await ensureSchema();
  const [created] = await getDb().insert(residents).values({
    fullName,
    phone: "",
    email,
    location,
    houseNo,
    passwordHash: randomUUID(),
    status: "APPROVED",
    approvalEmailKey: randomUUID(),
  }).onConflictDoNothing().returning();

  if (!created) {
    return Response.json({ error: "This resident already has a registration. Use their existing record." }, { status: 409 });
  }

  const { registration, emailNotification } = await sendPendingApproval(created);
  return Response.json({ registration: toResidentDTO(registration), emailNotification }, { status: 201 });
}

import { NextResponse, type NextRequest } from "next/server";
import { desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { emailNotifications, residents } from "@/db/schema";
import { ensureSchema } from "@/db/bootstrap";
import { extractRequestToken, verifyAdminToken } from "@/lib/auth";
import { toEmailNotificationDTO, toResidentDTO } from "@/lib/serialize";
import {
  EMAIL_APPROVED_MESSAGE,
  EMAIL_APPROVED_SUBJECT,
} from "@/lib/constants";
import { sendAndRecordResidentEmail } from "@/lib/email-service";

export const dynamic = "force-dynamic";

function authorized(request: NextRequest): boolean {
  return verifyAdminToken(
    extractRequestToken(
      request.headers.get("authorization"),
      request.nextUrl.searchParams.get("token"),
    ),
  );
}

/** GET /api/admin/registrations — list all resident registrations and sent emails */
export async function GET(request: NextRequest) {
  await ensureSchema();

  if (!authorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const regRows = await getDb()
    .select()
    .from(residents)
    .orderBy(desc(residents.createdAt));

  const emailRows = await getDb()
    .select()
    .from(emailNotifications)
    .orderBy(desc(emailNotifications.createdAt));

  return NextResponse.json({
    registrations: regRows.map(toResidentDTO),
    emails: emailRows.map(toEmailNotificationDTO),
  });
}

/** POST /api/admin/registrations — admin adds an approved resident or syncs a registration */
export async function POST(request: NextRequest) {
  await ensureSchema();

  if (!authorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const body = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
  const email =
    typeof body.email === "string" && body.email.trim()
      ? body.email.trim().toLowerCase()
      : `${fullName.toLowerCase().replace(/[^a-z0-9]+/g, ".")}@jbn.local`;
  const location =
    typeof body.location === "string" && body.location.trim()
      ? body.location.trim()
      : "Utako";
  const houseNo = typeof body.houseNo === "string" ? body.houseNo.trim() : "";
  const password =
    typeof body.password === "string" && body.password ? body.password : "JBN1234";
  const status =
    typeof body.status === "string" &&
    (body.status.toUpperCase() === "APPROVED" ||
      body.status.toUpperCase() === "REJECTED" ||
      body.status.toUpperCase() === "PENDING")
      ? body.status.toUpperCase()
      : "APPROVED";

  if (fullName.length < 2) {
    return NextResponse.json(
      { error: "Please enter the resident's Full Name." },
      { status: 400 },
    );
  }

  const [existing] = await getDb()
    .select()
    .from(residents)
    .where(sql`lower(${residents.email}) = lower(${email})`)
    .limit(1);

  let savedRow;
  const previousStatus = existing?.status;
  if (existing) {
    const [updated] = await getDb()
      .update(residents)
      .set({
        fullName,
        phone: "",
        location,
        houseNo,
        status,
      })
      .where(eq(residents.id, existing.id))
      .returning();
    savedRow = updated;
  } else {
    const [created] = await getDb()
      .insert(residents)
      .values({
        fullName,
        phone: "",
        email,
        location,
        houseNo,
        passwordHash: password,
        status,
      })
      .returning();
    savedRow = created;
  }

  let emailNotification = null;
  if (status === "APPROVED" && previousStatus !== "APPROVED") {
    emailNotification = await sendAndRecordResidentEmail({
      recipientEmail: savedRow.email,
      recipientName: savedRow.fullName,
      subject: EMAIL_APPROVED_SUBJECT,
      body: EMAIL_APPROVED_MESSAGE,
      type: "APPROVED",
      originUrl: request.headers.get("origin") ?? undefined,
    });
  }

  return NextResponse.json(
    {
      registration: toResidentDTO(savedRow),
      emailNotification,
    },
    { status: 201 },
  );
}

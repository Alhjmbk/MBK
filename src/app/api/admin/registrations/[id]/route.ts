import { NextResponse, type NextRequest } from "next/server";
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { residents } from "@/db/schema";
import { ensureSchema } from "@/db/bootstrap";
import { extractRequestToken, verifyAdminToken } from "@/lib/auth";
import { toResidentDTO } from "@/lib/serialize";
import {
  EMAIL_APPROVED_MESSAGE,
  EMAIL_APPROVED_SUBJECT,
  EMAIL_REJECTED_MESSAGE,
  EMAIL_REJECTED_SUBJECT,
} from "@/lib/constants";
import { sendAndRecordResidentEmail } from "@/lib/email-service";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

function authorized(request: NextRequest): boolean {
  return verifyAdminToken(
    extractRequestToken(
      request.headers.get("authorization"),
      request.nextUrl.searchParams.get("token"),
    ),
  );
}

/** PATCH /api/admin/registrations/:id — Approve or Reject a resident registration & send email */
export async function PATCH(request: NextRequest, context: RouteContext) {
  await ensureSchema();

  if (!authorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const raw = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const rawStatus = typeof raw.status === "string" ? raw.status.toUpperCase() : "";
  if (rawStatus !== "APPROVED" && rawStatus !== "REJECTED") {
    return NextResponse.json(
      { error: "Status must be APPROVED or REJECTED." },
      { status: 400 },
    );
  }

  const numericId = Number.parseInt(id, 10);
  const emailParam = typeof raw.email === "string" ? raw.email.trim().toLowerCase() : "";

  let target;
  if (Number.isFinite(numericId) && numericId > 0) {
    const [row] = await getDb().select().from(residents).where(eq(residents.id, numericId)).limit(1);
    target = row;
  }
  if (!target && emailParam) {
    const [row] = await getDb()
      .select()
      .from(residents)
      .where(sql`lower(${residents.email}) = lower(${emailParam})`)
      .limit(1);
    target = row;
  }

  // If registration existed only in localStorage and wasn't in DB yet, create it now
  if (!target && emailParam) {
    const fullName =
      typeof raw.fullName === "string" && raw.fullName.trim()
        ? raw.fullName.trim()
        : emailParam.split("@")[0];
    const location =
      typeof raw.location === "string" && raw.location.trim()
        ? raw.location.trim()
        : "Utako";
    const houseNo = typeof raw.houseNo === "string" ? raw.houseNo.trim() : "";
    const password =
      typeof raw.password === "string" && raw.password ? raw.password : "JBN1234";
    const [created] = await getDb()
      .insert(residents)
      .values({
        fullName,
        phone: "",
        email: emailParam,
        location,
        houseNo,
        passwordHash: password,
        status: rawStatus,
      })
      .returning();
    target = created;
  }

  if (!target) {
    return NextResponse.json({ error: "Registration not found." }, { status: 404 });
  }

  const [updated] = await getDb()
    .update(residents)
    .set({ status: rawStatus })
    .where(eq(residents.id, target.id))
    .returning();

  const subject =
    rawStatus === "APPROVED" ? EMAIL_APPROVED_SUBJECT : EMAIL_REJECTED_SUBJECT;
  const emailBody =
    rawStatus === "APPROVED" ? EMAIL_APPROVED_MESSAGE : EMAIL_REJECTED_MESSAGE;

  const emailNotification = await sendAndRecordResidentEmail({
    recipientEmail: updated.email,
    recipientName: updated.fullName,
    subject,
    body: emailBody,
    type: rawStatus,
    originUrl: request.headers.get("origin") ?? undefined,
  });

  return NextResponse.json({
    registration: toResidentDTO(updated),
    emailNotification,
  });
}

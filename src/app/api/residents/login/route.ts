import { NextResponse, type NextRequest } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { emailNotifications, residents } from "@/db/schema";
import { ensureSchema } from "@/db/bootstrap";
import { toEmailNotificationDTO, toResidentDTO } from "@/lib/serialize";
import {
  EMAIL_REJECTED_MESSAGE,
  REGISTRATION_SUBMITTED_MESSAGE,
} from "@/lib/constants";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const body = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!email || !password) {
    return NextResponse.json(
      { error: "Please enter your Email and Password." },
      { status: 400 },
    );
  }

  try {
    await ensureSchema();
    const [row] = await getDb()
      .select()
      .from(residents)
      .where(sql`lower(${residents.email}) = lower(${email})`)
      .limit(1);

    if (!row) {
      return NextResponse.json(
        { error: "No registration found for this email. Please register first." },
        { status: 404 },
      );
    }

    if (row.passwordHash !== password) {
      return NextResponse.json(
        { error: "Incorrect email or password." },
        { status: 401 },
      );
    }

    const emails = await getDb()
      .select()
      .from(emailNotifications)
      .where(sql`lower(${emailNotifications.recipientEmail}) = lower(${email})`);

    if (row.status === "PENDING") {
      return NextResponse.json(
        {
          error: REGISTRATION_SUBMITTED_MESSAGE,
          registration: toResidentDTO(row),
          emails: emails.map(toEmailNotificationDTO),
        },
        { status: 403 },
      );
    }

    if (row.status === "REJECTED") {
      return NextResponse.json(
        {
          error: EMAIL_REJECTED_MESSAGE,
          registration: toResidentDTO(row),
          emails: emails.map(toEmailNotificationDTO),
        },
        { status: 403 },
      );
    }

    return NextResponse.json({
      registration: toResidentDTO(row),
      emails: emails.map(toEmailNotificationDTO),
    });
  } catch {
    return NextResponse.json(
      { error: "Server temporarily unavailable." },
      { status: 503 },
    );
  }
}

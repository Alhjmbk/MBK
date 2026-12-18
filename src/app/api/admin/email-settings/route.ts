import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { emailSettings } from "@/db/schema";
import { ensureSchema } from "@/db/bootstrap";
import { extractRequestToken, verifyAdminToken } from "@/lib/auth";
import {
  getActiveEmailSettings,
  sendAndRecordResidentEmail,
} from "@/lib/email-service";
import {
  EMAIL_APPROVED_MESSAGE,
  EMAIL_APPROVED_SUBJECT,
} from "@/lib/constants";

export const dynamic = "force-dynamic";

function authorized(request: NextRequest): boolean {
  return verifyAdminToken(
    extractRequestToken(
      request.headers.get("authorization"),
      request.nextUrl.searchParams.get("token"),
    ),
  );
}

export async function GET(request: NextRequest) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const cfg = await getActiveEmailSettings();
  return NextResponse.json({
    settings: {
      provider: cfg.provider,
      smtpHost: cfg.smtpHost,
      smtpPort: String(cfg.smtpPort),
      smtpUser: cfg.smtpUser,
      hasSmtpPass: Boolean(cfg.smtpPass),
      fromEmail: cfg.fromEmail,
      fromName: cfg.fromName,
      hasResendKey: Boolean(cfg.resendApiKey),
    },
  });
}

export async function POST(request: NextRequest) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  await ensureSchema();

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const body = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};

  const smtpHost =
    typeof body.smtpHost === "string" && body.smtpHost.trim()
      ? body.smtpHost.trim()
      : "smtp.gmail.com";
  const smtpPort =
    typeof body.smtpPort === "string" && body.smtpPort.trim()
      ? body.smtpPort.trim()
      : "465";
  const smtpUser = typeof body.smtpUser === "string" ? body.smtpUser.trim() : "";
  const smtpPass = typeof body.smtpPass === "string" ? body.smtpPass.trim() : "";
  const fromEmail =
    typeof body.fromEmail === "string" && body.fromEmail.trim()
      ? body.fromEmail.trim()
      : smtpUser;
  const fromName =
    typeof body.fromName === "string" && body.fromName.trim()
      ? body.fromName.trim()
      : "JBN Padel Court";
  const resendApiKey =
    typeof body.resendApiKey === "string" ? body.resendApiKey.trim() : "";
  const testEmail =
    typeof body.testEmail === "string" ? body.testEmail.trim().toLowerCase() : "";

  const current = await getActiveEmailSettings();
  await getDb().insert(emailSettings).values({
    provider: resendApiKey ? "resend" : "smtp",
    smtpHost,
    smtpPort,
    smtpUser,
    smtpPass: smtpPass || current.smtpPass,
    fromEmail,
    fromName,
    resendApiKey: resendApiKey || current.resendApiKey,
  });

  let testResult = null;
  if (testEmail && testEmail.includes("@")) {
    testResult = await sendAndRecordResidentEmail({
      recipientEmail: testEmail,
      recipientName: "JBN Resident",
      subject: EMAIL_APPROVED_SUBJECT,
      body: EMAIL_APPROVED_MESSAGE,
      type: "APPROVED",
      originUrl: request.headers.get("origin") ?? undefined,
    });
  }

  return NextResponse.json({
    ok: true,
    testResult,
  });
}

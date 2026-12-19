import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { emailSettings } from "@/db/schema";
import { ensureSchema } from "@/db/bootstrap";
import { rejectUnauthorizedAdmin } from "@/lib/auth";
import { getActiveEmailSettings } from "@/lib/email-service";
import { submitApprovalEmail } from "@/lib/approval-email";
import { randomUUID } from "node:crypto";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const denied = await rejectUnauthorizedAdmin(request, true);
  if (denied) return denied;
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
  const denied = await rejectUnauthorizedAdmin(request, true);
  if (denied) return denied;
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
    testResult = await submitApprovalEmail({ email: testEmail, fullName: "Resident" }, randomUUID());
  }

  return NextResponse.json({
    ok: true,
    testResult,
  });
}

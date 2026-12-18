import { NextResponse, type NextRequest } from "next/server";
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { residents } from "@/db/schema";
import { ensureSchema } from "@/db/bootstrap";
import { toResidentDTO } from "@/lib/serialize";
import { sendAndRecordResidentEmail } from "@/lib/email-service";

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
  const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
  const confirmPassword =
    typeof body.confirmPassword === "string" ? body.confirmPassword : newPassword;

  if (!email || !email.includes("@")) {
    return NextResponse.json(
      { error: "Please enter your registered Email address." },
      { status: 400 },
    );
  }
  if (!newPassword || newPassword.length < 4) {
    return NextResponse.json(
      { error: "Please enter a new password (at least 4 characters)." },
      { status: 400 },
    );
  }
  if (newPassword !== confirmPassword) {
    return NextResponse.json({ error: "Passwords do not match." }, { status: 400 });
  }

  try {
    await ensureSchema();
    const [existing] = await getDb()
      .select()
      .from(residents)
      .where(sql`lower(${residents.email}) = lower(${email})`)
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "No resident account found with that email address." },
        { status: 404 },
      );
    }

    const [updated] = await getDb()
      .update(residents)
      .set({ passwordHash: newPassword })
      .where(eq(residents.id, existing.id))
      .returning();

    const emailNotification = await sendAndRecordResidentEmail({
      recipientEmail: updated.email,
      recipientName: updated.fullName,
      subject: "JBN Padel Court - Password Reset Confirmation",
      body: `Hello ${updated.fullName}, your JBN Padel Court password has been reset successfully. You can now log in with your new password.`,
      type: "PASSWORD_RESET",
      originUrl: request.headers.get("origin") ?? undefined,
    });

    return NextResponse.json({
      registration: toResidentDTO(updated),
      emailNotification,
    });
  } catch {
    return NextResponse.json(
      { error: "Password reset saved locally." },
      { status: 503 },
    );
  }
}

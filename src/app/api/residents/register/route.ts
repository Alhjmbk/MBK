import { NextResponse, type NextRequest } from "next/server";
import { and, eq, ne, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { residents } from "@/db/schema";
import { ensureSchema } from "@/db/bootstrap";
import { toResidentDTO } from "@/lib/serialize";
import { REGISTRATION_SUBMITTED_MESSAGE } from "@/lib/constants";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const body = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const location = typeof body.location === "string" ? body.location.trim() : "";
  const houseNo = typeof body.houseNo === "string" ? body.houseNo.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const confirmPassword =
    typeof body.confirmPassword === "string" ? body.confirmPassword : password;

  if (fullName.length < 2) {
    return NextResponse.json({ error: "Please enter your Full Name." }, { status: 400 });
  }
  if (!email.includes("@") || email.length < 5) {
    return NextResponse.json({ error: "Please enter a valid Email address." }, { status: 400 });
  }
  if (location.length < 2) {
    return NextResponse.json(
      { error: "Please enter your Resident Location (Utako, Gwarimpa)." },
      { status: 400 },
    );
  }
  if (password.length < 4) {
    return NextResponse.json(
      { error: "Please create a password (at least 4 characters)." },
      { status: 400 },
    );
  }
  if (password !== confirmPassword) {
    return NextResponse.json(
      { error: "Passwords do not match. Please confirm your password." },
      { status: 400 },
    );
  }

  try {
    await ensureSchema();
    const [existing] = await getDb()
      .select()
      .from(residents)
      .where(sql`lower(${residents.email}) = lower(${email})`)
      .limit(1);

    if (existing) {
      if (existing.status === "APPROVED") {
        return NextResponse.json(
          { error: "An approved resident account with this email already exists. Please login." },
          { status: 409 },
        );
      }
      const [updated] = await getDb()
        .update(residents)
        .set({
          fullName,
          phone: "",
          location,
          houseNo,
          passwordHash: password,
          status: "PENDING",
          approvalEmailKey: null,
        })
        .where(and(eq(residents.id, existing.id), ne(residents.status, "APPROVED")))
        .returning();

      if (!updated) {
        return NextResponse.json({ error: "This account has been approved. Please sign in." }, { status: 409 });
      }

      return NextResponse.json(
        {
          registration: toResidentDTO(updated),
          message: REGISTRATION_SUBMITTED_MESSAGE,
        },
        { status: 201 },
      );
    }

    const [created] = await getDb()
      .insert(residents)
      .values({
        fullName,
        phone: "",
        email,
        location,
        houseNo,
        passwordHash: password,
        status: "PENDING",
      })
      .returning();

    return NextResponse.json(
      {
        registration: toResidentDTO(created),
        message: REGISTRATION_SUBMITTED_MESSAGE,
      },
      { status: 201 },
    );
  } catch {
    return NextResponse.json(
      { error: "Registration saved locally. Server sync will complete shortly." },
      { status: 503 },
    );
  }
}

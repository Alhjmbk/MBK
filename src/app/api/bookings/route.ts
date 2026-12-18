import { NextResponse, type NextRequest } from "next/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { bookings, emailNotifications, residents } from "@/db/schema";
import { ensureSchema } from "@/db/bootstrap";
import { toBookingDTO, toEmailNotificationDTO, toResidentDTO } from "@/lib/serialize";
import { DATE_REGEX, SLOT_TAKEN_MESSAGE } from "@/lib/constants";
import { validateBookingInput } from "@/lib/booking-validation";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const url = request.nextUrl;
    const fullName = url.searchParams.get("fullName")?.trim() ?? "";
    const email = url.searchParams.get("email")?.trim().toLowerCase() ?? "";
    const date = url.searchParams.get("date") ?? "";

    await ensureSchema();

    if (email) {
      const rows = await getDb()
        .select()
        .from(bookings)
        .where(sql`lower(${bookings.email}) = lower(${email})`)
        .orderBy(bookings.date, bookings.slot);
      const [regRow] = await getDb()
        .select()
        .from(residents)
        .where(sql`lower(${residents.email}) = lower(${email})`)
        .limit(1);
      const emailRows = await getDb()
        .select()
        .from(emailNotifications)
        .where(sql`lower(${emailNotifications.recipientEmail}) = lower(${email})`)
        .orderBy(desc(emailNotifications.createdAt));

      return NextResponse.json(
        {
          bookings: rows.map(toBookingDTO),
          registration: regRow ? toResidentDTO(regRow) : undefined,
          emails: emailRows.map(toEmailNotificationDTO),
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    if (fullName) {
      const rows = await getDb()
        .select()
        .from(bookings)
        .where(sql`lower(${bookings.fullName}) = lower(${fullName})`)
        .orderBy(bookings.date, bookings.slot);
      return NextResponse.json(
        { bookings: rows.map(toBookingDTO) },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    if (!DATE_REGEX.test(date)) {
      return NextResponse.json(
        { error: "A valid date (YYYY-MM-DD) is required." },
        { status: 400 },
      );
    }

    const rows = await getDb()
      .select({ court: bookings.court, slot: bookings.slot })
      .from(bookings)
      .where(eq(bookings.date, date));
    return NextResponse.json(
      { booked: rows },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { error: "Bookings could not be synced right now. Please try again shortly." },
      { status: 503 },
    );
  }
}

/** Local saves are backed up here. Replaying the same resident's reservation is
 * idempotent, and valid resident bookings are auto-accepted (verified = true). */
export async function POST(request: NextRequest) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const validated = validateBookingInput(raw);
  if (validated.error) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }
  const input = validated.data!;

  try {
    await ensureSchema();
    const numericResidentId =
      typeof input.residentId === "number" && Number.isFinite(input.residentId)
        ? input.residentId
        : 0;

    const [created] = await getDb()
      .insert(bookings)
      .values({
        residentId: numericResidentId,
        fullName: input.fullName,
        email: input.email,
        phone: "",
        address: input.address,
        houseNo: input.houseNo,
        court: input.court,
        date: input.date,
        slot: input.slot,
        verified: true,
      })
      .onConflictDoNothing({ target: [bookings.court, bookings.date, bookings.slot] })
      .returning();
    if (created) {
      return NextResponse.json({ booking: toBookingDTO(created) }, { status: 201 });
    }

    const [existing] = await getDb()
      .select()
      .from(bookings)
      .where(
        and(
          eq(bookings.court, input.court),
          eq(bookings.date, input.date),
          eq(bookings.slot, input.slot),
        ),
      )
      .limit(1);
    if (
      existing &&
      existing.fullName.toLowerCase() === input.fullName.toLowerCase()
    ) {
      return NextResponse.json({ booking: toBookingDTO(existing) });
    }
    return NextResponse.json(
      { error: SLOT_TAKEN_MESSAGE },
      { status: 409 },
    );
  } catch {
    return NextResponse.json(
      {
        error:
          "The database is temporarily unavailable. Your locally saved booking can be synced later.",
      },
      { status: 503 },
    );
  }
}

/** DELETE /api/bookings?id=123 — allows a resident to cancel their own booking */
export async function DELETE(request: NextRequest) {
  try {
    await ensureSchema();
    const idParam = request.nextUrl.searchParams.get("id") ?? "";
    const bookingId = Number.parseInt(idParam, 10);
    if (!Number.isFinite(bookingId)) {
      return NextResponse.json({ error: "Invalid booking id." }, { status: 400 });
    }
    await getDb().delete(bookings).where(eq(bookings.id, bookingId));
    return NextResponse.json({ ok: true, id: bookingId });
  } catch {
    return NextResponse.json({ error: "Could not delete booking on server." }, { status: 503 });
  }
}

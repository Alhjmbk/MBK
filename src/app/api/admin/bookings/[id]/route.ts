import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { bookings } from "@/db/schema";
import { ensureSchema } from "@/db/bootstrap";
import { rejectUnauthorizedAdmin } from "@/lib/auth";
import { toBookingDTO } from "@/lib/serialize";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/** PATCH /api/admin/bookings/:id — verify / unverify a resident. */
export async function PATCH(request: NextRequest, context: RouteContext) {
  const denied = await rejectUnauthorizedAdmin(request);
  if (denied) return denied;
  await ensureSchema();

  const { id } = await context.params;
  const bookingId = Number.parseInt(id, 10);
  if (!Number.isFinite(bookingId)) {
    return NextResponse.json({ error: "Invalid booking id." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const verified = (body as Record<string, unknown>)?.verified;
  if (typeof verified !== "boolean") {
    return NextResponse.json({ error: "`verified` must be a boolean." }, { status: 400 });
  }

  const [row] = await getDb()
    .update(bookings)
    .set({ verified })
    .where(eq(bookings.id, bookingId))
    .returning();

  if (!row) {
    return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  }

  return NextResponse.json({ booking: toBookingDTO(row) });
}

/** DELETE /api/admin/bookings/:id — cancel a booking. */
export async function DELETE(request: NextRequest, context: RouteContext) {
  const denied = await rejectUnauthorizedAdmin(request);
  if (denied) return denied;
  await ensureSchema();

  const { id } = await context.params;
  const bookingId = Number.parseInt(id, 10);
  if (!Number.isFinite(bookingId)) {
    return NextResponse.json({ error: "Invalid booking id." }, { status: 400 });
  }

  const [row] = await getDb()
    .delete(bookings)
    .where(eq(bookings.id, bookingId))
    .returning({ id: bookings.id });

  if (!row) {
    return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  }

  return NextResponse.json({ ok: true, id: row.id });
}

import { NextResponse, type NextRequest } from "next/server";
import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { bookings } from "@/db/schema";
import { ensureSchema } from "@/db/bootstrap";
import { rejectUnauthorizedAdmin } from "@/lib/auth";
import { toBookingDTO } from "@/lib/serialize";

export const dynamic = "force-dynamic";

/** GET /api/admin/bookings — all bookings (admin only). */
export async function GET(request: NextRequest) {
  const denied = await rejectUnauthorizedAdmin(request);
  if (denied) return denied;
  await ensureSchema();

  const rows = await getDb()
    .select()
    .from(bookings)
    .orderBy(desc(bookings.date), bookings.court, bookings.slot);

  return NextResponse.json({ bookings: rows.map(toBookingDTO) });
}

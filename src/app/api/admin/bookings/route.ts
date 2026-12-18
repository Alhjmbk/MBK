import { NextResponse, type NextRequest } from "next/server";
import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { bookings } from "@/db/schema";
import { ensureSchema } from "@/db/bootstrap";
import { extractRequestToken, verifyAdminToken } from "@/lib/auth";
import { toBookingDTO } from "@/lib/serialize";

export const dynamic = "force-dynamic";

/** GET /api/admin/bookings — all bookings (admin only). */
export async function GET(request: NextRequest) {
  await ensureSchema();

  const token = extractRequestToken(
    request.headers.get("authorization"),
    request.nextUrl.searchParams.get("token"),
  );
  if (!verifyAdminToken(token)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rows = await getDb()
    .select()
    .from(bookings)
    .orderBy(desc(bookings.date), bookings.court, bookings.slot);

  return NextResponse.json({ bookings: rows.map(toBookingDTO) });
}

import { NextResponse, type NextRequest } from "next/server";
import { getPool } from "@/db";
import { ensureSchema } from "@/db/bootstrap";
import { rejectUnauthorizedAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const denied = await rejectUnauthorizedAdmin(request, true);
  if (denied) return denied;
  await ensureSchema();

  const client = await getPool().connect();
  try {
    await client.query("TRUNCATE TABLE bookings RESTART IDENTITY;");
    await client.query("TRUNCATE TABLE residents RESTART IDENTITY;");
    await client.query("TRUNCATE TABLE email_notifications RESTART IDENTITY;");
  } finally {
    client.release();
  }

  return NextResponse.json({ ok: true });
}

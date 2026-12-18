import { NextResponse, type NextRequest } from "next/server";
import { getPool } from "@/db";
import { ensureSchema } from "@/db/bootstrap";
import { extractRequestToken, verifyAdminToken } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  await ensureSchema();
  const isAuth = verifyAdminToken(
    extractRequestToken(
      request.headers.get("authorization"),
      request.nextUrl.searchParams.get("token"),
    ),
  );
  if (!isAuth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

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

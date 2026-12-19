import { NextResponse } from "next/server";
import {
  adminSessionCookie,
  adminSessionLifetime,
  endAdminSession,
  getAdminMember,
  rejectInvalidAdminOrigin,
  startAdminSession,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store" };
const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict",
  path: "/api/admin",
} as const;

export async function GET() {
  const member = await getAdminMember();
  if (!member) return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  return Response.json({ role: member.role }, { headers });
}

export async function POST(request: Request) {
  const denied = rejectInvalidAdminOrigin(request);
  if (denied) return denied;

  const body = await request.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = body?.password;
  if (!email || email.length > 254 || typeof password !== "string" || !password || password.length > 1024) {
    return Response.json({ error: "Invalid email or password." }, { status: 401, headers });
  }

  const session = await startAdminSession(email, password);
  if (session.status === "NOT_CONFIGURED") {
    return Response.json({ error: "Admin sign-in is not configured." }, { status: 503, headers });
  }
  if (session.status === "INVALID") {
    return Response.json({ error: "Invalid email or password." }, { status: 401, headers });
  }

  const response = NextResponse.json({ role: session.role }, { headers });
  response.cookies.set(adminSessionCookie, session.token, { ...cookieOptions, maxAge: adminSessionLifetime });
  return response;
}

export async function DELETE(request: Request) {
  const denied = rejectInvalidAdminOrigin(request);
  if (denied) return denied;

  await endAdminSession();
  const response = NextResponse.json({ ok: true }, { headers });
  response.cookies.set(adminSessionCookie, "", { ...cookieOptions, maxAge: 0 });
  return response;
}

import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { adminMembers } from "@/db/schema";
import { getRosterEntry, regularAdminKeys, rejectUnauthorizedAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await rejectUnauthorizedAdmin(request, true);
  if (denied) return denied;

  const members = await getDb().select({
    id: adminMembers.id,
    label: adminMembers.label,
    email: adminMembers.email,
  }).from(adminMembers)
    .where(and(eq(adminMembers.role, "admin"), inArray(adminMembers.emailKey, regularAdminKeys)))
    .orderBy(adminMembers.id);

  return Response.json({ members }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const denied = await rejectUnauthorizedAdmin(request, true);
  if (denied) return denied;

  const body = await request.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return Response.json({ error: "Enter a valid email address." }, { status: 400 });
  }

  const entry = getRosterEntry(email);
  if (!entry || entry.role !== "admin") {
    return Response.json({ error: "Only the two designated Admin addresses can be granted access." }, { status: 400 });
  }

  const [member] = await getDb().insert(adminMembers)
    .values({ ...entry, email })
    .onConflictDoNothing({ target: adminMembers.emailKey })
    .returning({ id: adminMembers.id });

  if (!member) return Response.json({ error: "This address already has access." }, { status: 409 });
  return Response.json({ ok: true }, { status: 201 });
}

export async function DELETE(request: Request) {
  const denied = await rejectUnauthorizedAdmin(request, true);
  if (denied) return denied;

  const body = await request.json().catch(() => null);
  const id = body?.id;
  if (typeof id !== "number" || !Number.isInteger(id) || id < 1 || id > 2147483647) {
    return Response.json({ error: "Invalid admin ID." }, { status: 400 });
  }

  const [removed] = await getDb().delete(adminMembers)
    .where(and(eq(adminMembers.id, id), eq(adminMembers.role, "admin")))
    .returning({ id: adminMembers.id });

  if (!removed) return Response.json({ error: "Admin not found." }, { status: 404 });
  return Response.json({ ok: true });
}

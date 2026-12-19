import { createHash } from "node:crypto";
import { getUser, verifyRequestOrigin } from "@netlify/identity";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { adminMembers } from "@/db/schema";

export function adminEmailKey(email: string) {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}

export async function findAdminMember(email: string) {
  const [member] = await getDb()
    .select()
    .from(adminMembers)
    .where(eq(adminMembers.emailKey, adminEmailKey(email)))
    .limit(1);
  return member ?? null;
}

export async function getAdminMember() {
  const user = await getUser();
  if (!user?.email || !user.confirmedAt) return null;

  const email = user.email.trim().toLowerCase();
  const member = await findAdminMember(email);

  if (member && !member.email) {
    await getDb().update(adminMembers).set({ email }).where(eq(adminMembers.id, member.id));
  }

  return member;
}

export async function rejectUnauthorizedAdmin(request: Request, superOnly = false) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    try {
      verifyRequestOrigin(request);
    } catch {
      return Response.json({ error: "Request origin not allowed." }, { status: 403 });
    }
  }

  const member = await getAdminMember();
  if (!member) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (superOnly && member.role !== "super_admin") {
    return Response.json({ error: "Super Admin access is required." }, { status: 403 });
  }

  return null;
}

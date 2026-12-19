import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { verifyRequestOrigin } from "@netlify/identity";
import { and, eq, gt, lte } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb } from "@/db";
import { adminMembers, adminSessions } from "@/db/schema";

export const adminSessionCookie = "jbn-admin-dashboard-session";
export const adminSessionLifetime = 8 * 60 * 60;

const adminRoster = new Map<string, { label: string; role: "super_admin" | "admin" }>([
  ["fd75a99d6517453019d00a831b003fb39c742d9927bbc0020d38e11c695238f4", { label: "Super Admin", role: "super_admin" }],
  ["348cde0114f8b90d7d6dc5b1e6aba63e96f3d76497af0f848b4d0f66f57d4230", { label: "Admin 1", role: "admin" }],
  ["3699fba995b0e870947ec0f4b77ebacc308e92cefa0f1a1bbcf85ee1bd476dd8", { label: "Admin 2", role: "admin" }],
]);

export const regularAdminKeys = [...adminRoster].filter(([, entry]) => entry.role === "admin").map(([key]) => key);

function adminEmailKey(email: string) {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}

export function getRosterEntry(email: string) {
  const emailKey = adminEmailKey(email);
  const entry = adminRoster.get(emailKey);
  return entry ? { ...entry, emailKey } : null;
}

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

function sessionHash(token: string, password: string) {
  return digest(`${token}:${password}`).toString("hex");
}

async function currentTokenHash() {
  const token = (await cookies()).get(adminSessionCookie)?.value;
  const password = process.env.ADMIN_SHARED_PASSWORD;
  return token && /^[a-f0-9]{64}$/.test(token) && password ? sessionHash(token, password) : null;
}

export async function startAdminSession(email: string, password: string) {
  const expected = process.env.ADMIN_SHARED_PASSWORD;
  if (!expected) return { status: "NOT_CONFIGURED" } as const;
  if (!timingSafeEqual(digest(password), digest(expected))) return { status: "INVALID" } as const;
  const entry = getRosterEntry(email);
  if (!entry) return { status: "INVALID" } as const;

  const database = getDb();
  const [member] = await database.select().from(adminMembers)
    .where(and(eq(adminMembers.emailKey, entry.emailKey), eq(adminMembers.role, entry.role)));
  if (!member) return { status: "INVALID" } as const;

  const previousHash = await currentTokenHash();
  const token = randomBytes(32).toString("hex");
  const now = new Date();

  await database.transaction(async (transaction) => {
    if (!member.email) {
      await transaction.update(adminMembers).set({ email }).where(eq(adminMembers.id, member.id));
    }
    await transaction.delete(adminSessions).where(lte(adminSessions.expiresAt, now));
    if (previousHash) await transaction.delete(adminSessions).where(eq(adminSessions.tokenHash, previousHash));
    await transaction.insert(adminSessions).values({
      tokenHash: sessionHash(token, expected),
      memberId: member.id,
      expiresAt: new Date(now.getTime() + adminSessionLifetime * 1000),
    });
  });

  return { status: "SIGNED_IN", role: member.role, token } as const;
}

export async function endAdminSession() {
  const tokenHash = await currentTokenHash();
  if (tokenHash) await getDb().delete(adminSessions).where(eq(adminSessions.tokenHash, tokenHash));
}

export async function getAdminMember() {
  const tokenHash = await currentTokenHash();
  if (!tokenHash) return null;

  const [session] = await getDb().select({ member: adminMembers }).from(adminSessions)
    .innerJoin(adminMembers, eq(adminSessions.memberId, adminMembers.id))
    .where(and(eq(adminSessions.tokenHash, tokenHash), gt(adminSessions.expiresAt, new Date())));
  const member = session?.member;
  return member && adminRoster.get(member.emailKey)?.role === member.role ? member : null;
}

export function rejectInvalidAdminOrigin(request: Request) {
  try {
    const url = new URL(request.url);
    const host = request.headers.get("host");
    const protocol = process.env.NODE_ENV === "production" ? "https:" : url.protocol;
    verifyRequestOrigin(request, { allowedOrigins: [host ? `${protocol}//${host}` : url.origin] });
  } catch {
    return Response.json({ error: "Request origin not allowed." }, { status: 403 });
  }
  return null;
}

export async function rejectUnauthorizedAdmin(request: Request, superOnly = false) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    const denied = rejectInvalidAdminOrigin(request);
    if (denied) return denied;
  }

  const member = await getAdminMember();
  if (!member) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (superOnly && member.role !== "super_admin") {
    return Response.json({ error: "Super Admin access is required." }, { status: 403 });
  }

  return null;
}

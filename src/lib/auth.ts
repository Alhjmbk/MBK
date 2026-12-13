import { createHmac, timingSafeEqual } from "node:crypto";

const SECRET =
  process.env.ADMIN_SESSION_SECRET ?? "life-camp-padel-admin-secret-2026";
// Long-lived on purpose: the admin stays logged in until they press Logout.
const SESSION_TTL_MS = 365 * 24 * 60 * 60 * 1000; // 1 year

function signature(payload: string): string {
  return createHmac("sha256", SECRET).update(payload).digest("base64url");
}

export function createAdminToken(): string {
  const payload = Buffer.from(
    JSON.stringify({ sub: "life-camp-admin", exp: Date.now() + SESSION_TTL_MS }),
  ).toString("base64url");
  return `${payload}.${signature(payload)}`;
}

export function verifyAdminToken(token: string | null | undefined): boolean {
  if (!token) return false;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return false;

  const expected = Buffer.from(signature(payload));
  const received = Buffer.from(sig);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    return false;
  }

  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      exp?: number;
    };
    return typeof data.exp === "number" && data.exp > Date.now();
  } catch {
    return false;
  }
}

export function extractBearerToken(header: string | null): string | null {
  if (!header) return null;
  return header.startsWith("Bearer ") ? header.slice(7) : header;
}

/**
 * Reads the admin token from the Authorization header, falling back to the
 * `token` query parameter so the session still works if a proxy strips custom
 * headers.
 */
export function extractRequestToken(
  header: string | null,
  queryToken: string | null,
): string | null {
  const bearer = extractBearerToken(header);
  if (bearer) return bearer;
  return queryToken && queryToken.length > 0 ? queryToken : null;
}

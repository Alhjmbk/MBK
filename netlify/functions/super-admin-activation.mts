import { admin, AuthError, verifyRequestOrigin } from "@netlify/identity";
import { findAdminMember } from "../../src/lib/auth";

function reply(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

async function findIdentityUser(email: string) {
  const perPage = 100;
  for (let page = 1; ; page += 1) {
    const users = await admin.listUsers({ page, perPage });
    const match = users.find((user) => user.email?.trim().toLowerCase() === email);
    if (match || users.length < perPage) return match;
  }
}

export default async function activateSuperAdmin(
  request: Request,
  context: { user?: { email?: string } },
) {
  if (request.method !== "GET" && request.method !== "POST") {
    return reply({ error: "Method not allowed." }, 405);
  }
  if (request.method === "POST") {
    try {
      verifyRequestOrigin(request);
    } catch {
      return reply({ error: "Request origin not allowed." }, 403);
    }
  }

  try {
    const email = context.user?.email?.trim().toLowerCase();
    if (!email || (await findAdminMember(email))?.role !== "super_admin") {
      if (request.method === "GET") return reply({});
      return reply({ error: "Sign into Netlify with your assigned Super Admin email to continue." }, 403);
    }
    if (request.method === "GET") {
      const existing = await findIdentityUser(email);
      return reply({ email, alreadyActive: Boolean(existing?.confirmedAt) });
    }

    const body = await request.json().catch(() => null);
    const password = body?.password;
    if (typeof password !== "string" || password.length < 8 || Buffer.byteLength(password) > 72) {
      return reply({ error: "Choose a password of at least 8 characters and at most 72 bytes." }, 400);
    }

    const existing = await findIdentityUser(email);
    if (existing?.confirmedAt) {
      return reply({ error: "Your account is already active. Sign in or reset your password." }, 409);
    }
    const activated = existing
      ? await admin.updateUser(existing.id, { password, confirm: true })
      : await admin.createUser({ email, password });
    if (!activated.confirmedAt) throw new Error("Identity did not confirm the account.");
    return reply({ email });
  } catch (error) {
    const status = error instanceof AuthError ? error.status : undefined;
    console.error("Super Admin activation failed.", { identityStatus: status });
    return reply({ error: "Super Admin activation is temporarily unavailable. Try again shortly." }, 503);
  }
}

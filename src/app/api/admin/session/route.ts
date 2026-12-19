import { getAdminMember } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const member = await getAdminMember();
  if (!member) return Response.json({ error: "Unauthorized" }, { status: 401 });
  return Response.json({ role: member.role }, { headers: { "Cache-Control": "no-store" } });
}

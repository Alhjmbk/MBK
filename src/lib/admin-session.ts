import { bookingFetch } from "@/lib/booking-sync";

export type AdminRole = "super_admin" | "admin";

export function adminSessionFetch(init?: RequestInit) {
  return bookingFetch("/api/admin/session", {
    ...init,
    credentials: "same-origin",
    redirect: "error",
  });
}

export async function readAdminSession(): Promise<AdminRole | null> {
  const response = await adminSessionFetch();
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Could not verify admin session.");

  const { role } = await response.json();
  if (role !== "super_admin" && role !== "admin") throw new Error("Invalid admin session response.");
  return role;
}

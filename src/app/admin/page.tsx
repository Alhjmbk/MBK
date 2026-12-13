import type { Metadata } from "next";
import AdminClient from "@/components/AdminClient";

export const metadata: Metadata = {
  title: "Admin — Padel Court Booking · JBN Padel",
  description: "Manage, verify and cancel JBN Padel court bookings.",
};

export default function AdminPage() {
  return <AdminClient />;
}

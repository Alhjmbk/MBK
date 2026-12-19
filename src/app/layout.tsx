import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import AdminAuthRedirect from "@/components/AdminAuthRedirect";
import "./globals.css";

export const metadata: Metadata = {
  title: "JBN Padel Court Booking",
  description:
    "Book your Padel Court - For JBN Residents Only. Register, login, view available 2-hour slots, and book Padel Court 1.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0A2A6B",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-white text-slate-900 antialiased">
        <AdminAuthRedirect />
        {children}
      </body>
    </html>
  );
}

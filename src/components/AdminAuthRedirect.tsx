"use client";

import { useEffect } from "react";

export default function AdminAuthRedirect() {
  useEffect(() => {
    const { pathname, hash } = window.location;
    if (pathname === "/admin" || pathname === "/admin/") return;
    const params = new URLSearchParams(hash.slice(1));
    if (params.has("confirmation_token") || params.has("recovery_token")) {
      window.location.replace(`/admin${hash}`);
    }
  }, []);

  return null;
}

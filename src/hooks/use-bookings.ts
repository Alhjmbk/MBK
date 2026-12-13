"use client";

import { useSyncExternalStore } from "react";
import {
  getBookingsSnapshot,
  getRegistrationsSnapshot,
  getServerBookingsSnapshot,
  getServerRegistrationsSnapshot,
  getStoredEmails,
  subscribeBookings,
} from "@/lib/booking-store";
import type { EmailNotification } from "@/lib/constants";

const EMPTY_EMAILS: EmailNotification[] = [];

/** Both resident and admin screens render from the same jbn_bookings snapshot. */
export function useBookings() {
  return useSyncExternalStore(
    subscribeBookings,
    getBookingsSnapshot,
    getServerBookingsSnapshot,
  );
}

export function useRegistrations() {
  return useSyncExternalStore(
    subscribeBookings,
    getRegistrationsSnapshot,
    getServerRegistrationsSnapshot,
  );
}

export function useEmailNotifications() {
  return useSyncExternalStore(
    subscribeBookings,
    getStoredEmails,
    () => EMPTY_EMAILS,
  );
}

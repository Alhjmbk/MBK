import type { Booking } from "@/lib/constants";
import {
  getAllStoredBookings,
  getStoredRegistrations,
  mergeServerBookings,
  mergeServerEmails,
  mergeServerRegistrations,
  updateStoredBooking,
} from "@/lib/booking-store";

export function adminBookingsUrl(path: string, token: string) {
  return `${path}${path.includes("?") ? "&" : "?"}token=${encodeURIComponent(token)}`;
}

/** No dependency on newer AbortSignal.timeout browser APIs. */
export async function bookingFetch(url: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 10000);
  try {
    return await fetch(url, { ...init, cache: "no-store", signal: controller.signal });
  } finally {
    window.clearTimeout(timeout);
  }
}

async function responseBody(res: Response): Promise<{ booking?: Booking; error?: string }> {
  try {
    return await res.json();
  } catch {
    throw new Error("The server is temporarily unavailable. Your local booking is still saved.");
  }
}

async function syncOneBooking(id: Booking["id"], token?: string): Promise<void> {
  let current = getAllStoredBookings().find((row) => row.id === id);
  if (!current || (!current.needsSync && current.serverId)) return;
  if (current.deleted && !current.serverId) return;

  if (!current.serverId) {
    const res = await bookingFetch("/api/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        residentId: current.residentId,
        fullName: current.fullName,
        email: current.email ?? "",
        address: current.address,
        houseNo: current.houseNo ?? "",
        court: current.court,
        date: current.date,
        slot: current.slot,
      }),
    });
    const data = await responseBody(res);
    if (!res.ok || !data.booking || typeof data.booking.id !== "number") {
      const message = data.error ?? "Could not sync this booking yet.";
      if (res.status === 400 || res.status === 409) {
        updateStoredBooking(id, (latest) => ({ ...latest, syncError: message }));
      }
      throw new Error(message);
    }
    const remote = data.booking;
    const serverId = remote.id as number;
    updateStoredBooking(id, (latest) => ({
      ...latest,
      serverId,
      status: "CONFIRMED",
      verified: true,
      needsSync: latest.deleted === true,
      syncError: undefined,
    }));
  }

  current = getAllStoredBookings().find((row) => row.id === id);
  if (!current || !current.serverId || !current.needsSync) return;
  const deleting = current.deleted === true;
  if (!deleting) {
    updateStoredBooking(id, (latest) => ({ ...latest, needsSync: false, syncError: undefined }));
    return;
  }

  // Either Admin or Resident can cancel a booking
  const deleteUrl = token
    ? adminBookingsUrl(`/api/admin/bookings/${current.serverId}`, token)
    : `/api/bookings?id=${current.serverId}`;
  const res = await bookingFetch(deleteUrl, {
    method: "DELETE",
    headers: token
      ? { "Content-Type": "application/json", Authorization: `Bearer ${token}` }
      : { "Content-Type": "application/json" },
  });
  if (!res.ok && res.status !== 404) {
    const data = await responseBody(res);
    throw new Error(data.error ?? "Could not sync this cancellation yet.");
  }
  updateStoredBooking(id, (latest) => ({
    ...latest,
    needsSync: false,
    syncError: undefined,
  }));
}

let queued: Promise<void> = Promise.resolve();

/** LocalStorage is updated first. The database backup is independent of the
 * UI save, retried on page visits, focus, coming online and dashboard refresh. */
export function syncStoredBookings(token?: string): Promise<void> {
  queued = queued.catch(() => {}).then(async () => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    for (const row of getAllStoredBookings()) {
      if (!row.needsSync || row.syncError || (row.deleted && !row.serverId)) continue;
      try {
        await syncOneBooking(row.id, token);
      } catch {
        break;
      }
    }
  });
  return queued;
}

/** Sync local registrations with PostgreSQL (without re-triggering approval emails in a loop) */
export async function syncRegistrationsWithServer(token: string): Promise<void> {
  try {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    const localRegs = getStoredRegistrations();
    for (const reg of localRegs) {
      if (!reg.needsSync) continue;
      if (!reg.serverId) {
        const res = await bookingFetch(
          adminBookingsUrl("/api/admin/registrations", token),
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify(reg),
          },
        );
        if (res.ok) {
          const data = (await res.json()) as { registration?: unknown };
          if (data.registration) {
            mergeServerRegistrations([data.registration]);
          }
        }
      }
    }
    const res = await bookingFetch(
      adminBookingsUrl("/api/admin/registrations", token),
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    if (res.ok) {
      const data = (await res.json()) as {
        registrations?: unknown;
        emails?: unknown;
      };
      mergeServerRegistrations(data.registrations);
      mergeServerEmails(data.emails);
    }
  } catch {
    /* local registrations and emails remain available */
  }
}

export async function persistBookingWithoutStorage(id: Booking["id"], token?: string) {
  await syncStoredBookings(token);
  const row = getAllStoredBookings().find((booking) => booking.id === id);
  if (!row?.serverId || row.needsSync) {
    throw new Error(
      "This browser is blocking saved data and the server could not be reached. Enable site storage or reconnect, then try again.",
    );
  }
}

export async function refreshResidentBookings(fullName: string, email?: string) {
  try {
    await syncStoredBookings();
    const query = new URLSearchParams();
    if (email && email.trim()) {
      query.set("email", email.trim().toLowerCase());
    } else if (fullName.trim()) {
      query.set("fullName", fullName.trim());
    } else {
      return;
    }
    const res = await bookingFetch(`/api/bookings?${query}`);
    if (res.ok) {
      const data = (await res.json()) as {
        bookings?: unknown;
        registration?: unknown;
        emails?: unknown;
      };
      mergeServerBookings(data.bookings);
      if (data.registration) {
        mergeServerRegistrations([data.registration]);
      }
      if (data.emails) {
        mergeServerEmails(data.emails);
      }
    }
  } catch {
    // jbn_bookings remains usable even when the API/network is unavailable.
  }
}

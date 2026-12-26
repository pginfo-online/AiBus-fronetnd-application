import type { z } from "zod";
import { ensureRefreshedSession } from "@/src/api/client";
import type { booking, cancellationPolicyItem } from "@/src/api/contracts";
import { durationMinutes, shiftDate } from "@/src/features/journey";

export type Trip = z.infer<typeof booking>;

export const BOOKING_FILTERS = [
  ["ALL", "All", "सभी"],
  ["UPCOMING", "Upcoming", "आगामी"],
  ["PAST_TRIPS", "Past trips", "पिछली यात्राएँ"],
  ["CANCELLED", "Cancelled", "रद्द"],
] as const;

export type TripFilter = (typeof BOOKING_FILTERS)[number][0];
export type PastStatusFilter = "ALL" | "COMPLETED" | "CANCELLED" | "FAILED";
export type TimeframeFilter = "ALL" | "30D" | "6M";

export const FAILED_BOOKING_STATUSES = new Set([
  "HOLD_EXPIRED",
  "HOLD_FAILED",
  "PAYMENT_FAILED",
  "BOOKING_FAILED",
  "CANCELLATION_FAILED",
]);

export const ACTIONABLE_BOOKING_STATUSES = new Set([
  "INITIATED",
  "HOLD_REQUESTED",
  "HELD",
  "PAYMENT_PENDING",
]);

export function statusLabel(status: string) {
  return status.replace(/_/g, " ").toLowerCase();
}

export function statusTone(
  status: string,
): "success" | "danger" | "warning" | "info" | "neutral" {
  if (status === "CONFIRMED" || status === "COMPLETED") return "success";
  if (
    status === "CANCELLED" ||
    status === "FAILED" ||
    FAILED_BOOKING_STATUSES.has(status)
  ) {
    return "danger";
  }
  if (
    status === "PAYMENT_PENDING" ||
    status === "HELD" ||
    status === "INITIATED" ||
    status === "HOLD_REQUESTED" ||
    status === "BOOKING_UNKNOWN" ||
    status === "CANCELLATION_REQUESTED" ||
    status === "REFUND_PENDING" ||
    status === "PENDING" ||
    status === "PROCESSING"
  ) {
    return "warning";
  }
  if (
    status === "PAYMENT_SUCCESS" ||
    status === "BOOKING_REQUESTED" ||
    status === "REFUNDED"
  ) {
    return "info";
  }
  return "neutral";
}

export function classifyPastStatus(
  trip: Trip,
): Exclude<PastStatusFilter, "ALL"> {
  if (trip.cancelledAt || trip.status === "CANCELLED") return "CANCELLED";
  if (FAILED_BOOKING_STATUSES.has(trip.status)) return "FAILED";
  return "COMPLETED";
}

/**
 * Parses GDS / backend wall-clock strings ("YYYY-MM-DD HH:mm:ss", ISO, or "HH:mm" / "hh:mm AM")
 * deterministically in IST (+05:30), never mixing browser-local timezones with UTC.
 */
export function parseIstTimestamp(
  value?: string | null,
  fallbackDate?: string | null,
): number {
  const raw = value?.trim();
  if (!raw) {
    if (!fallbackDate) return 0;
    const ms = Date.parse(`${fallbackDate.slice(0, 10)}T00:00:00+05:30`);
    return Number.isFinite(ms) ? ms : 0;
  }
  const isoCandidate = raw.replace(" ", "T");
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(isoCandidate)) {
    const ms = Date.parse(`${isoCandidate}+05:30`);
    return Number.isFinite(ms) ? ms : 0;
  }
  if (
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(
      isoCandidate,
    )
  ) {
    const ms = Date.parse(isoCandidate);
    return Number.isFinite(ms) ? ms : 0;
  }
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i.exec(raw);
  if (m && fallbackDate) {
    let h = Number(m[1]);
    const min = Number(m[2]);
    const ap = m[3]?.toUpperCase();
    if (ap === "PM" && h < 12) h += 12;
    if (ap === "AM" && h === 12) h = 0;
    const hh = String(h).padStart(2, "0");
    const mm = String(min).padStart(2, "0");
    const ms = Date.parse(`${fallbackDate.slice(0, 10)}T${hh}:${mm}:00+05:30`);
    return Number.isFinite(ms) ? ms : 0;
  }
  const direct = Date.parse(raw);
  return Number.isFinite(direct) ? direct : 0;
}

export function sortableTripMs(
  journeyDate: string,
  pickupTime?: string | null,
): number {
  return parseIstTimestamp(pickupTime, journeyDate);
}

function parseMinutesOfDay(value?: string | null): number | null {
  if (!value) return null;
  const m =
    /(?:^|[T ])([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?(?:\s?(AM|PM))?(?:$|[.+Z-])/i.exec(
      value.trim(),
    );
  if (!m) return null;
  let hr = Number(m[1]);
  const min = Number(m[2]);
  const ap = m[3]?.toUpperCase();
  if (ap === "PM" && hr < 12) hr += 12;
  if (ap === "AM" && hr === 12) hr = 0;
  return hr * 60 + min;
}

/**
 * Computes human-readable journey duration (e.g. "8h 00m") for both full ISO/SQL
 * datetimes and time-only strings across midnight.
 */
export function computeTripDuration(
  pickupTime?: string | null,
  dropoffTime?: string | null,
  journeyDate?: string | null,
): string {
  if (!pickupTime || !dropoffTime) return "";
  const explicitMins = durationMinutes(pickupTime, dropoffTime);
  if (explicitMins !== null && explicitMins > 0) {
    const h = Math.floor(explicitMins / 60);
    const m = explicitMins % 60;
    return `${h}h ${String(m).padStart(2, "0")}m`;
  }
  if (journeyDate) {
    const start = parseIstTimestamp(pickupTime, journeyDate);
    let end = parseIstTimestamp(dropoffTime, journeyDate);
    if (start > 0 && end > 0) {
      if (end <= start) {
        end = parseIstTimestamp(dropoffTime, shiftDate(journeyDate, 1));
      }
      const mins = Math.round((end - start) / 60_000);
      if (mins > 0 && mins <= 48 * 60) {
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        return `${h}h ${String(m).padStart(2, "0")}m`;
      }
    }
  }
  const pMin = parseMinutesOfDay(pickupTime);
  const dMin = parseMinutesOfDay(dropoffTime);
  if (pMin !== null && dMin !== null) {
    const diff = dMin > pMin ? dMin - pMin : 24 * 60 - pMin + dMin;
    if (diff > 0) {
      return `${Math.floor(diff / 60)}h ${String(diff % 60).padStart(2, "0")}m`;
    }
  }
  return "";
}

/**
 * Resolves the arrival calendar day when dropoffTime lacks an explicit YYYY-MM-DD prefix.
 */
export function resolveDropoffDate(
  journeyDate: string,
  pickupTime?: string | null,
  dropoffTime?: string | null,
): string {
  if (dropoffTime && /^\d{4}-\d{2}-\d{2}/.test(dropoffTime.trim())) {
    return dropoffTime.trim().slice(0, 10);
  }
  const pMin = parseMinutesOfDay(pickupTime);
  const dMin = parseMinutesOfDay(dropoffTime);
  if (pMin !== null && dMin !== null && dMin < pMin) {
    return shiftDate(journeyDate, 1);
  }
  return journeyDate;
}

export function formatReportingTime(pickupTime?: string | null): string {
  const mins = parseMinutesOfDay(pickupTime);
  if (mins === null) return "";
  const rep = (mins - 15 + 1440) % 1440;
  const hh = String(Math.floor(rep / 60)).padStart(2, "0");
  const mm = String(rep % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function formatCancellationWindow(
  item: z.infer<typeof cancellationPolicyItem>,
  t: (en: string, hi: string) => string,
) {
  const mins = item.Mins ?? 0;
  if (mins <= 0) return t("At departure", "प्रस्थान समय पर");
  if (mins >= 1440 && mins % 1440 === 0) {
    const days = mins / 1440;
    return days === 1
      ? t("> 1 day before departure", "प्रस्थान से > 1 दिन पहले")
      : t(`> ${days} days before departure`, `प्रस्थान से > ${days} दिन पहले`);
  }
  if (mins >= 60) {
    const hrs = Math.round((mins / 60) * 10) / 10;
    return t(`> ${hrs} hrs before departure`, `प्रस्थान से > ${hrs} घंटे पहले`);
  }
  return t(`> ${mins} mins before departure`, `प्रस्थान से > ${mins} मिनट पहले`);
}

export function formatBusType(busType: string) {
  return busType
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/\b[a-z]/g, (c) => c.toUpperCase())
    .replace(/\bAc\b/g, "AC");
}

export function formatTimestamp(iso?: string | null) {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(ms));
}

export async function downloadTicketPdf(bookingId: string) {
  let response = await fetch(`/api/aibus/tickets/booking/${bookingId}/pdf`, {
    credentials: "same-origin",
  });
  if (response.status === 401) {
    const refreshed = await ensureRefreshedSession().catch(() => false);
    if (refreshed) {
      response = await fetch(`/api/aibus/tickets/booking/${bookingId}/pdf`, {
        credentials: "same-origin",
      });
    }
  }
  if (response.status === 401) {
    throw new Error("401: Please sign in again to download your ticket PDF.");
  }
  if (!response.ok) throw new Error("Ticket PDF is not ready yet.");
  const file = await response.blob();
  const disposition = response.headers.get("content-disposition") ?? "";
  const match = /filename="?([^";\n]+)"?/i.exec(disposition);
  const filename = match?.[1] || `aibus-ticket-${bookingId.slice(0, 8)}.pdf`;
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

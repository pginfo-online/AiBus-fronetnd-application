import type { z } from "zod";
import type { booking } from "@/src/api/contracts";

type Trip = z.infer<typeof booking>;

export function needsUpdates(trip: Trip) {
  return (
    [
      "HELD",
      "PAYMENT_PENDING",
      "PAYMENT_SUCCESS",
      "BOOKING_REQUESTED",
      "BOOKING_UNKNOWN",
      "CANCELLATION_REQUESTED",
      "REFUND_PENDING",
    ].includes(trip.status) ||
    (trip.status === "CONFIRMED" &&
      (!(trip.ticket?.ticketNumber || trip.providerTicketNo) ||
        !(trip.ticket?.pnrNumber || trip.providerPnrNo))) ||
    !!trip.refunds?.some((r) => ["PENDING", "PROCESSING"].includes(r.status))
  );
}

// Supplier times are local to India. Never interpret them in the browser's zone.
export function tripCalendar(trip: Trip, now = new Date()) {
  function instant(value?: string | null) {
    const local = value?.trim().replace(" ", "T");
    if (
      !local ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)?$/.test(
        local,
      )
    )
      return NaN;
    return Date.parse(
      /(Z|[+-]\d\d:\d\d)$/.test(local) ? local : local + "+05:30",
    );
  }
  const start = instant(trip.pickupTime),
    end = instant(trip.dropoffTime);
  if (trip.status !== "CONFIRMED" || !(end > start && start > now.getTime()))
    return;
  const stamp = (date: Date) =>
    date
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d{3}/, "");
  const escape = (text: string) =>
    text.replace(/([\\;,])/g, "\\$1").replace(/\r\n?|\n/g, "\\n");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//AiBus//Travel//EN",
    "BEGIN:VEVENT",
    "UID:" + trip.id + "@aibus.store",
    "DTSTAMP:" + stamp(now),
    "DTSTART:" + stamp(new Date(start)),
    "DTEND:" + stamp(new Date(end)),
    "SUMMARY:" + escape(trip.fromCityName + " → " + trip.toCityName),
    "LOCATION:" + escape(trip.pickupLocation || trip.fromCityName),
    "DESCRIPTION:" + escape(trip.operatorName),
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

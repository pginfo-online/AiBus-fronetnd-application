import { z } from "zod";
import type { Seat } from "@/src/api/contracts";

export const sortOptions = [
  "fare_asc",
  "fare_desc",
  "departure_asc",
  "departure_desc",
  "duration_asc",
] as const;

export const INDIAN_STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Andaman and Nicobar Islands",
  "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Jammu and Kashmir",
  "Ladakh",
  "Lakshadweep",
  "Puducherry",
] as const;

export const journey = z
  .object({
    fromCityId: z.coerce.number().int().positive(),
    toCityId: z.coerce.number().int().positive(),
    from: z.string().trim().min(1).max(100),
    to: z.string().trim().min(1).max(100),
    journeyDate: z.iso.date(),
  })
  .refine(
    ({ fromCityId, toCityId }) => fromCityId !== toCityId,
    "Choose different cities.",
  );
export type Journey = z.infer<typeof journey>;

export function journeyQuery({ fromCityId, toCityId, journeyDate }: Journey) {
  return { fromCityId, toCityId, journeyDate };
}

export function daysAhead(days: number, now = new Date()) {
  const date = new Date(now.getTime() + days * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function shiftDate(dateStr: string, deltaDays: number) {
  const base = new Date(dateStr.slice(0, 10) + "T00:00:00Z");
  if (!Number.isFinite(base.getTime())) return daysAhead(0);
  base.setUTCDate(base.getUTCDate() + deltaDays);
  return base.toISOString().slice(0, 10);
}

export function dateLabel(date: string, lang = "en") {
  return new Intl.DateTimeFormat(lang === "hi" ? "hi-IN" : "en-IN", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(date.slice(0, 10) + "T00:00:00Z"));
}

export function shortDateLabel(date: string, lang = "en") {
  return new Intl.DateTimeFormat(lang === "hi" ? "hi-IN" : "en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(date.slice(0, 10) + "T00:00:00Z"));
}

export function departureTime(value: string) {
  const match =
    /(?:^|[T ])([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?(?:\s?(AM|PM))?(?:$|[.+Z-])/i.exec(
      value.trim(),
    );
  if (!match) return value;
  return (
    match[1].padStart(2, "0") +
    ":" +
    match[2] +
    (match[3] ? " " + match[3].toUpperCase() : "")
  );
}

export function timeHour(value: string): number | null {
  const formatted = departureTime(value);
  const match = /^(\d{2}):(\d{2})(?:\s?(AM|PM))?$/i.exec(formatted);
  if (!match) return null;
  let hr = Number(match[1]);
  const mer = match[3]?.toUpperCase();
  if (mer === "PM" && hr < 12) hr += 12;
  if (mer === "AM" && hr === 12) hr = 0;
  return hr;
}

export type TimeBucket = "NIGHT" | "MORNING" | "AFTERNOON" | "EVENING";

export function timeBucket(value: string): TimeBucket | null {
  const hr = timeHour(value);
  if (hr === null) return null;
  if (hr < 6) return "NIGHT";
  if (hr < 12) return "MORNING";
  if (hr < 18) return "AFTERNOON";
  return "EVENING";
}

export function travelDay(value: string) {
  return z.iso.date().safeParse(value.slice(0, 10)).data;
}

export function durationMinutes(
  departure: string,
  arrival: string,
  provided?: string | null,
): number | null {
  if (provided) {
    const m = /(\d+)\s*h(?:\s*(\d+)\s*m)?/i.exec(provided);
    if (m) return Number(m[1]) * 60 + Number(m[2] || 0);
  }
  const d1 = new Date(departure.replace(" ", "T"));
  const d2 = new Date(arrival.replace(" ", "T"));
  if (
    Number.isFinite(d1.getTime()) &&
    Number.isFinite(d2.getTime()) &&
    d2 > d1
  ) {
    return Math.round((d2.getTime() - d1.getTime()) / 60_000);
  }
  return null;
}

export function formatDuration(
  departure: string,
  arrival: string,
  provided?: string | null,
) {
  if (provided?.trim()) return provided.trim();
  const mins = durationMinutes(departure, arrival);
  if (mins === null) return "";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

export const fare = (value: string | number) =>
  new Intl.NumberFormat("en-IN", {
    currency: "INR",
    style: "currency",
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  }).format(Number(value));

export const sumFares = (values: number[]) =>
  values.reduce((sum, value) => sum + Math.round(value * 100), 0) / 100;

/**
 * Returns the tax-excluded fare for Search Results & Seat Selection,
 * matching RedBus so taxes appear only on the final Payments screen.
 */
export function displayBusFare(bus: {
  BaseFare?: number;
  TotalFare: number;
}): number {
  return typeof bus.BaseFare === "number" && bus.BaseFare > 0
    ? bus.BaseFare
    : bus.TotalFare;
}

export function displaySeatFare(seat: {
  base_fare?: number;
  total_fare: number;
}): number {
  return typeof seat.base_fare === "number" && seat.base_fare > 0
    ? seat.base_fare
    : seat.total_fare;
}

export const available = (seat: Seat) =>
  Boolean(seat.seat_no) && [1, 2, 3].includes(seat.seat_status);

import { expect, test } from "vitest";
import { needsUpdates, tripCalendar } from "../src/features/trip-tools";

const trip = {
  id: "test",
  status: "CONFIRMED",
  bookingNumber: "T1",
  operatorName: "Coach",
  fromCityName: "Pune",
  toCityName: "Mumbai",
  totalFare: 100,
  busType: "AC",
  journeyDate: "2030-01-01",
  pickupLocation: "Station, Pune\nGate 2",
  pickupTime: "2030-01-01 23:20:00",
  dropoffTime: "2030-01-02 07:20:00",
  providerPnrNo: "ABC",
  providerTicketNo: "123",
};

test("calendar uses India time across midnight and escapes supplier text", () => {
  const now = new Date("2029-01-01Z");
  const event = tripCalendar(trip, now);
  expect(event).toContain("DTSTART:20300101T175000Z");
  expect(event).toContain("DTEND:20300102T015000Z");
  expect(event).toContain("LOCATION:Station\\, Pune\\nGate 2");
  expect(tripCalendar({ ...trip, status: "CANCELLED" }, now)).toBeUndefined();
  expect(
    tripCalendar({ ...trip, dropoffTime: "invalid" }, now),
  ).toBeUndefined();
  expect(tripCalendar(trip, new Date("2031-01-01Z"))).toBeUndefined();
});

test("wait for issued identifiers and unfinished refunds", () => {
  expect(needsUpdates(trip)).toBe(false);
  expect(needsUpdates({ ...trip, providerPnrNo: null })).toBe(true);
  expect(needsUpdates({ ...trip, status: "BOOKING_UNKNOWN" })).toBe(true);
  const refund = {
    id: "r",
    amount: 100,
    destination: "WALLET",
    status: "PROCESSING",
  };
  expect(
    needsUpdates({ ...trip, status: "CANCELLED", refunds: [refund] }),
  ).toBe(true);
  expect(
    needsUpdates({
      ...trip,
      status: "CANCELLED",
      refunds: [{ ...refund, status: "COMPLETED" }],
    }),
  ).toBe(false);
});

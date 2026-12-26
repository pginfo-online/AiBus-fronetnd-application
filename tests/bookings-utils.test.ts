import { describe, expect, it } from "vitest";
import {
  classifyPastStatus,
  computeTripDuration,
  formatBusType,
  formatReportingTime,
  parseIstTimestamp,
  resolveDropoffDate,
  sortableTripMs,
  statusTone,
  type Trip,
} from "../src/features/bookings/utils";

const baseTrip: Trip = {
  id: "11111111-1111-4111-8111-111111111111",
  bookingNumber: "AIB-20261226-0001",
  status: "CONFIRMED",
  fromCityName: "Pune",
  toCityName: "Udgir",
  journeyDate: "2026-11-11",
  operatorName: "Ashwamedh Tours And Travels",
  busType: "AC_SLEEPER",
  totalFare: "627.00",
  pickupLocation: "Patas toll naka",
  pickupTime: "23:20",
  dropoffLocation: "Bus stand",
  dropoffTime: "07:20",
};

describe("bookings utils", () => {
  it("computes overnight duration and dropoff date from time-only schedules", () => {
    expect(computeTripDuration("23:20", "07:20", "2026-11-11")).toBe("8h 00m");
    expect(resolveDropoffDate("2026-11-11", "23:20", "07:20")).toBe(
      "2026-11-12",
    );
    expect(resolveDropoffDate("2026-11-11", "08:00", "13:30")).toBe(
      "2026-11-11",
    );
    expect(formatReportingTime("23:20")).toBe("23:05");
    expect(formatReportingTime("00:05")).toBe("23:50");
  });

  it("parses IST wall-clock and full timestamps consistently", () => {
    const a = parseIstTimestamp("2026-11-11 23:20:00", "2026-11-11");
    const b = sortableTripMs("2026-11-11", "23:20");
    expect(a).toBe(b);
    expect(a).toBe(Date.parse("2026-11-11T23:20:00+05:30"));
  });

  it("classifies past statuses and semantic tones across all booking states", () => {
    expect(classifyPastStatus(baseTrip)).toBe("COMPLETED");
    expect(classifyPastStatus({ ...baseTrip, status: "CANCELLED" })).toBe(
      "CANCELLED",
    );
    expect(classifyPastStatus({ ...baseTrip, status: "PAYMENT_FAILED" })).toBe(
      "FAILED",
    );
    expect(classifyPastStatus({ ...baseTrip, status: "HOLD_EXPIRED" })).toBe(
      "FAILED",
    );

    expect(statusTone("CONFIRMED")).toBe("success");
    expect(statusTone("PAYMENT_FAILED")).toBe("danger");
    expect(statusTone("PAYMENT_PENDING")).toBe("warning");
    expect(statusTone("CANCELLATION_REQUESTED")).toBe("warning");
    expect(statusTone("REFUNDED")).toBe("info");
    expect(formatBusType("AC_SLEEPER")).toBe("AC Sleeper");
  });
});

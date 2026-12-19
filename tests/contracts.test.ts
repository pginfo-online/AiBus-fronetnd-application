import { describe, expect, it } from "vitest";
import { backendUrl, operation } from "@/src/api/operations";
import { checkout, hold } from "@/src/api/contracts";
import {
  daysAhead,
  departureTime,
  travelDay,
  journey,
  journeyQuery,
  sumFares,
} from "@/src/features/journey";

describe("API trust boundary", () => {
  it("allows verified operations only on their registered methods", () => {
    expect(operation("GET", "buses/104/chart")).toBe("public");
    expect(operation("POST", "auth/otp/verify")).toBe("session");
    expect(operation("POST", "bookings/checkout-session")).toBe("private");
    expect(operation("GET", "users/wallet")).toBe("private");
    expect(operation("POST", "coupons/validate")).toBe("optional");
    expect(
      operation(
        "DELETE",
        "users/passengers/4cd236a9-501d-4b7a-b0df-ec92af0159a2",
      ),
    ).toBe("private");
    for (const path of [
      "admin",
      "agents/profile",
      "buses/../chart",
      "payments/webhook/razorpay",
      "bookings/123",
    ]) {
      expect(operation("GET", path)).toBeNull();
      expect(operation("POST", path)).toBeNull();
    }
  });
  it("requires a trusted versioned API base", () => {
    expect(backendUrl("https://backend.example/api/v1/")).toBe(
      "https://backend.example/api/v1",
    );
    expect(backendUrl("http://127.0.0.1:3100/api/v1")).toBe(
      "http://127.0.0.1:3100/api/v1",
    );
    for (const input of [
      undefined,
      "http://backend.example/api/v1",
      "https://user:password@backend.example/api/v1",
      "https://backend.example/api/v1?key=a",
    ]) {
      expect(() => backendUrl(input)).toThrow();
    }
  });
  it("rejects provider hold numbers in the local authenticated hold ID slot", () => {
    expect(
      hold.safeParse({
        id: "27122",
        expiresAt: "2026-11-24T10:00:00Z",
        totalFare: 400,
      }).success,
    ).toBe(false);
  });
  it("rejects non-minor-unit or non-INR payment payloads", () => {
    const booking = {
      id: "4cd236a9-501d-4b7a-b0df-ec92af0159a2",
      bookingNumber: "B-100",
      status: "HELD",
    };
    const payment = {
      gateway: "RAZORPAY",
      merchantTxnId: "tx-123",
      gatewayOrderId: "order_123",
      sdkPayload: {
        key: "rzp_test_1234",
        amount: 29900,
        name: "AiBus",
        order_id: "order_123",
        currency: "INR",
      },
    };
    expect(
      checkout.safeParse({ booking, paymentIntent: payment }).success,
    ).toBe(true);
    expect(
      checkout.safeParse({
        booking,
        paymentIntent: {
          ...payment,
          sdkPayload: { ...payment.sdkPayload, amount: 299.95 },
        },
      }).success,
    ).toBe(false);
  });
});
describe("journey helpers", () => {
  it("uses an Indian calendar date across UTC midnight", () => {
    expect(daysAhead(0, new Date("2026-11-23T19:00:00Z"))).toBe("2026-11-24");
  });
  it("validates selected city IDs and strips display fields from API queries", () => {
    const input = {
      fromCityId: "101",
      toCityId: "103",
      from: "Pune",
      to: "Mumbai",
      journeyDate: "2026-11-26",
    };
    expect(journeyQuery(journey.parse(input))).toEqual({
      fromCityId: 101,
      toCityId: 103,
      journeyDate: "2026-11-26",
    });
    expect(journey.safeParse({ ...input, toCityId: "101" }).success).toBe(
      false,
    );
    expect(
      journey.safeParse({ ...input, journeyDate: "2026-02-30" }).success,
    ).toBe(false);
  });
  it("formats provider-local times and keeps overnight dates", () => {
    expect(departureTime("2026-11-27 08:15:00")).toBe("08:15");
    expect(travelDay("2026-11-27 08:15:00")).toBe("2026-11-27");
    expect(departureTime("9:30 PM")).toBe("09:30 PM");
  });
  it("adds individual fares in paise", () => {
    expect(sumFares([0.1, 0.2, 499.99])).toBe(500.29);
  });
});

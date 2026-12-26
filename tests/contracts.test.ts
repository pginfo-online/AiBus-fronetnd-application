import { afterEach, describe, expect, it, vi } from "vitest";
import nextConfig from "../next.config";
import { backendUrl, operation } from "@/src/api/operations";
import {
  checkout,
  dynamicQrResponse,
  hold,
  walletTopupIntent,
} from "@/src/api/contracts";
import {
  CashfreeError,
  clearPendingPayment,
  listRecentPendingPayments,
  readPendingPayment,
  requestDynamicUpiQr,
  resolveHostedCheckoutUrl,
  savePendingPayment,
  verifyBookingPayment,
} from "@/src/features/cashfree";
import {
  daysAhead,
  departureTime,
  displayBusFare,
  displaySeatFare,
  travelDay,
  journey,
  journeyQuery,
  sumFares,
} from "@/src/features/journey";

describe("API trust boundary", () => {
  it("allows verified operations only on their registered methods", () => {
    expect(operation("GET", "buses/104/chart")).toBe("public");
    expect(operation("GET", "payments/options")).toBe("optional");
    expect(operation("GET", "search/bus")).toBe("public");
    expect(operation("GET", "offers/SAVE20")).toBe("public");
    expect(operation("POST", "auth/otp/verify")).toBe("session");
    expect(operation("POST", "auth/login")).toBe("session");
    expect(operation("POST", "auth/register")).toBe("session");
    expect(operation("POST", "bookings/checkout-session")).toBe("private");
    expect(operation("POST", "payments/resume")).toBe("private");
    expect(operation("POST", "payments/qr")).toBe("private");
    expect(operation("GET", "payments/qr/static")).toBe("optional");
    expect(operation("GET", "users/wallet")).toBe("private");
    expect(
      operation(
        "GET",
        "tickets/booking/4cd236a9-501d-4b7a-b0df-ec92af0159a2/pdf",
      ),
    ).toBe("optional");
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
      "payments/webhook/cashfree",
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

  it("validates Cashfree INR payment and wallet payloads and rejects legacy gateways", () => {
    const booking = {
      id: "4cd236a9-501d-4b7a-b0df-ec92af0159a2",
      bookingNumber: "B-100",
      status: "PAYMENT_PENDING",
    };
    const payment = {
      gateway: "CASHFREE" as const,
      merchantTxnId: "AIB_tx_123",
      gatewayOrderId: "cf_order_123",
      amount: 299.5,
      currency: "INR" as const,
      sdkPayload: {
        orderId: "AIB_tx_123",
        paymentSessionId: "session_test_token_123",
        environment: "sandbox" as const,
      },
    };
    expect(
      checkout.safeParse({ booking, paymentIntent: payment }).success,
    ).toBe(true);
    expect(
      checkout.safeParse({
        booking,
        confirmed: true,
        paymentIntent: null,
      }).success,
    ).toBe(true);
    expect(
      checkout.safeParse({
        booking,
        paymentIntent: {
          ...payment,
          gateway: "RAZORPAY",
        },
      }).success,
    ).toBe(false);
    expect(
      checkout.safeParse({
        booking,
        paymentIntent: {
          ...payment,
          amount: 0,
        },
      }).success,
    ).toBe(false);
    expect(
      walletTopupIntent.safeParse({
        merchantTxnId: "CFW_1234",
        gatewayOrderId: "CFW_1234",
        amount: 250,
        currency: "INR",
        gateway: "CASHFREE",
        sdkPayload: {
          orderId: "CFW_1234",
          paymentSessionId: "session_wallet_123",
          environment: "sandbox",
        },
      }).success,
    ).toBe(true);
    expect(
      walletTopupIntent.safeParse({
        merchantTxnId: "WTOPUP-550e8400-e29b-41d4-a716-446655440000",
        gatewayOrderId: "WTOPUP-550e8400-e29b-41d4-a716-446655440000",
        amount: 500,
        currency: "INR",
        gateway: "CASHFREE",
        sdkPayload: {
          orderId: "WTOPUP-550e8400-e29b-41d4-a716-446655440000",
          paymentSessionId: "session_wallet_prod",
          environment: "production",
        },
      }).success,
    ).toBe(true);
  });
});

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

describe("Cashfree helpers and CSP", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("persists pending Cashfree context across session/local storage and enforces TTL", () => {
    const sessionStorage = memoryStorage();
    const localStorage = memoryStorage();
    vi.stubGlobal("window", { sessionStorage, localStorage });

    const now = Date.now();
    savePendingPayment({
      kind: "wallet",
      merchantTxnId: "WTOPUP-1234",
      gatewayOrderId: "WTOPUP-1234",
      amount: 500,
      createdAt: now,
    });
    sessionStorage.clear();

    expect(readPendingPayment("WTOPUP-1234")).toMatchObject({
      kind: "wallet",
      merchantTxnId: "WTOPUP-1234",
      amount: 500,
    });

    vi.spyOn(Date, "now").mockReturnValue(now + 2 * 60 * 60 * 1000 + 1);
    expect(readPendingPayment("WTOPUP-1234")).toBeNull();

    vi.restoreAllMocks();
    clearPendingPayment("WTOPUP-1234");
    expect(readPendingPayment()).toBeNull();
    expect(listRecentPendingPayments()).toEqual([]);
    expect(new CashfreeError("Payment cancelled").name).toBe("CashfreeError");
  });

  it("retries verifyBookingPayment on transient 502/network errors before succeeding", async () => {
    const sessionStorage = memoryStorage();
    const localStorage = memoryStorage();
    vi.stubGlobal("window", { sessionStorage, localStorage });

    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("network down"))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ success: false, error: { code: "BAD_GATEWAY" } }),
          {
            status: 502,
            headers: { "Content-Type": "application/json" },
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              status: "SUCCESS",
              booking: { id: "b1", status: "CONFIRMED" },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    const res = await verifyBookingPayment(
      { bookingId: "b1", merchantTxnId: "txn-1", gatewayOrderId: "ord-1" },
      { maxAttempts: 4, intervalMs: 1 },
    );
    expect(res.status).toBe("SUCCESS");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("allows HTTPS bank 3DS form redirects in Content-Security-Policy", async () => {
    const headerGroups = await nextConfig.headers?.();
    const csp = headerGroups?.[0]?.headers.find(
      (h) => h.key === "Content-Security-Policy",
    )?.value;
    expect(csp).toContain("form-action 'self' https:");
    expect(csp).toContain("https://sdk.cashfree.com");
    expect(csp).toContain(
      "font-src 'self' https://sdk.cashfree.com https://*.cashfree.com data:",
    );
  });

  it("rewrites backend relative Cashfree checkout URLs to the Next BFF route", () => {
    expect(resolveHostedCheckoutUrl("/api/v1/payments/checkout/ord_123")).toBe(
      "/api/aibus/payments/checkout/ord_123",
    );
    expect(
      resolveHostedCheckoutUrl("https://evil.example.com"),
    ).toBeUndefined();
  });

  it("validates and tracks dynamic Cashfree UPI QR responses", async () => {
    vi.stubGlobal("window", {
      sessionStorage: memoryStorage(),
      localStorage: memoryStorage(),
    });
    const sampleQr = {
      kind: "booking",
      gateway: "CASHFREE",
      bookingId: "b1",
      merchantTxnId: "ord_qr_1",
      gatewayOrderId: "ord_qr_1",
      cfPaymentId: "cf_1",
      qrCode: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAY=",
      channel: "qrcode",
      amount: 499.5,
      currency: "INR",
    };
    expect(dynamicQrResponse.safeParse(sampleQr).success).toBe(true);

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ success: true, data: sampleQr }), {
          status: 201,
          headers: { "content-type": "application/json" },
        }),
      ),
    );
    const qr = await requestDynamicUpiQr({
      kind: "booking",
      bookingId: "b1",
      merchantTxnId: "ord_qr_1",
      gatewayOrderId: "ord_qr_1",
    });
    expect(qr.qrCode).toContain("data:image/png;base64,");
    expect(readPendingPayment("ord_qr_1")?.merchantTxnId).toBe("ord_qr_1");
    clearPendingPayment("ord_qr_1");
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
  it("returns tax-excluded base fares for display on SRP and seat maps", () => {
    expect(displayBusFare({ BaseFare: 475, TotalFare: 499.5 })).toBe(475);
    expect(displayBusFare({ BaseFare: 0, TotalFare: 599 })).toBe(599);
    expect(displaySeatFare({ base_fare: 475, total_fare: 499.5 })).toBe(475);
    expect(displaySeatFare({ base_fare: 0, total_fare: 520 })).toBe(520);
  });
});

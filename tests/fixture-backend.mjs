import { createServer } from "node:http";

const accountId = "4cd236a9-501d-4b7a-b0df-ec92af0159a2";
const bookingId = "faf4ac93-5c0e-4545-b1ec-3ec4d41dcb1d";
const holdId = "34340f57-8d03-474f-8df2-bbdb4a5d9396";
const sampleDate = "2030-01-01";
const cities = [
  { providerCityId: 101, name: "Pune" },
  { providerCityId: 103, name: "Mumbai" },
];
const boarding = [
  {
    PickupCode: "44",
    PickupName: "Railway Station",
    PickupTime: "09:00",
    Address: "Platform Road",
  },
];
const dropping = [
  { DropoffCode: "29", DropoffName: "Dadar", DropoffTime: "13:00" },
];
const bus = {
  RouteBusId: 87,
  CompanyName: "Fixture Coach",
  BusTypeName: "AC Seater",
  TripId: "trip-87",
  DepartureTime: "09:00",
  ArrivalTime: "13:00",
  AvailableSeats: 2,
  TotalFare: 499.5,
  IsAC: true,
  IsSleeper: false,
  BoardingPoints: boarding,
  DroppingPoints: dropping,
};
const seat = {
  seat_no: "A1",
  seat_type: 1,
  deck: 1,
  row: 0,
  column: 0,
  width: 1,
  length: 1,
  seat_status: 1,
  total_fare: 499.5,
  base_fare: 475,
  service_tax: 24.5,
};
const sourceBooking = {
  id: bookingId,
  status: "CONFIRMED",
  bookingNumber: "FIX-123",
  fromCityName: "Pune",
  toCityName: "Mumbai",
  journeyDate: sampleDate,
  pickupTime: "2030-01-01 23:20:00", dropoffTime: "2030-01-02 07:20:00",
  pickupLocation: "Main stand", dropoffLocation: "Bus stand",
  operatorName: bus.CompanyName,
  busType: bus.BusTypeName,
  totalFare: "499.50",
  ticket: { ticketNumber: "123", pnrNumber: "ABC", status: "ISSUED" },
  seats: [{ seatNo: "A1" }],
};
const saved = { id: holdId, name: "Asha Rao", age: 30, gender: "F" };

createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const path = url.pathname.replace("/api/v1", "");
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : {};
  const reply = (data, status = 200) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ success: true, data }));
  };
  const fail = (status, code) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        success: false,
        error: { code, message: "Unfiltered fixture detail" },
      }),
    );
  };
  if (path === "/health") return reply(null);
  if (path === "/cities")
    return reply(
      cities.filter((city) =>
        city.name
          .toLowerCase()
          .startsWith((url.searchParams.get("q") ?? "").toLowerCase()),
      ),
    );
  if (path === "/offers") return reply([]);
  if (path === "/search")
    return reply(
      url.searchParams.get("isAC") === "false"
        ? { total: 0, results: [] }
        : { total: 1, results: [bus] },
    );
  if (path === "/buses/87/chart")
    return reply({
      BoardingPoints: boarding,
      DroppingPoints: dropping,
      Layout: [
        seat,
        { ...seat, seat_no: "A2", column: 2, seat_status: 3 },
        { ...seat, seat_no: "A3", column: 3, seat_status: 0 },
      ],
    });
  if (path === "/auth/otp/send")
    return body.phone === "9876543210"
      ? reply({ expiresInSeconds: 300 })
      : fail(400, "VALIDATION_ERROR");
  if (path === "/auth/otp/verify" || path === "/auth/refresh") {
    if (path.endsWith("/verify") && body.otp !== "123456")
      return fail(401, "INVALID_OTP");
    if (path.endsWith("/refresh") && body.refreshToken !== "fixture-refresh")
      return fail(401, "SESSION_REQUIRED");
    const tokens = {
      accessToken: "fixture-access",
      refreshToken: "fixture-refresh",
      expiresIn: 900,
    };
    return reply(
      path.endsWith("/verify") ? { user: { id: accountId }, tokens } : tokens,
    );
  }
  if (path === "/auth/logout") return reply(null);
  if (path === "/coupons/validate") {
    return body.code === "PRIMODAY"
      ? reply({
          valid: true,
          coupon: {
            code: "PRIMODAY",
            title: "Save 10%",
            subtitle: "Min ₹300",
            discountBadge: "10% OFF",
            formattedExpiry: "Valid till Dec 2027",
            description: "10% off",
            termsAndConditions: ["Valid on all routes"],
          },
          discountAmount: 50,
          originalFare: body.totalFare,
          finalPayableAmount: Math.max(1, body.totalFare - 50),
        })
      : fail(400, "COUPON_INVALID");
  }
  if (path === "/bookings/lookup") {
    return body.identifier === "FIX-123" && body.contact === "9876543210"
      ? reply(sourceBooking)
      : fail(404, "NOT_FOUND");
  }
  if (path === "/support/tickets" && req.method === "POST") {
    return reply(
      {
        id: "74340f57-8d03-474f-8df2-bbdb4a5d9399",
        ticketNumber: "SUP-20300101-FIX1",
        subject: body.subject,
        description: body.description,
        category: body.category || "OTHER",
        status: "OPEN",
        priority: "MEDIUM",
        createdAt: new Date().toISOString(),
      },
      201,
    );
  }
  if (req.headers.authorization !== "Bearer fixture-access")
    return fail(401, "SESSION_REQUIRED");
  if (path === "/users/profile")
    return reply({
      id: accountId,
      role: "CUSTOMER",
      status: "ACTIVE",
      firstName: "Asha",
      lastName: "Rao",
      phone: "9876543210",
      contactEmail: "asha@example.invalid",
      walletBalance: 150,
    });
  if (path === "/users/wallet")
    return reply({
      walletBalance: 150,
      transactions: [
        {
          id: "tx-1",
          type: "CREDIT",
          amount: 150,
          balanceAfter: 150,
          description: "Welcome wallet credit",
          createdAt: new Date().toISOString(),
        },
      ],
    });
  if (path === "/users/passengers") return reply([saved]);
  if (path === "/support/tickets" && req.method === "GET") return reply([]);
  if (path === "/holds") {
    if (
      body.passengers?.[0]?.seatNo !== "A1" ||
      body.passengers[0].name !== "Asha Rao" ||
      body.pickupId !== "44" ||
      body.dropoffId !== "29"
    )
      return fail(400, "INVALID_HOLD");
    return reply(
      {
        id: holdId,
        expiresAt: new Date(Date.now() + 600000).toISOString(),
        totalFare: 499.5,
      },
      201,
    );
  }
  if (path === "/bookings/checkout-session") {
    if (body.holdId !== holdId || body.gateway !== "RAZORPAY")
      return fail(400, "INVALID_CHECKOUT");
    return reply(
      {
        booking: { ...sourceBooking, status: "PAYMENT_PENDING" },
        paymentIntent: {
          gateway: "RAZORPAY",
          merchantTxnId: "fixture-txn",
          gatewayOrderId: "order_fixture",
          sdkPayload: {
            key: "rzp_test_fixture",
            amount: 49950,
            currency: "INR",
            name: "AiBus",
            order_id: "order_fixture",
          },
        },
      },
      201,
    );
  }
  if (path === "/payments/verify")
    return body.gatewaySignature === "fixture-signature" &&
      body.bookingId === bookingId
      ? reply({ status: "SUCCESS" })
      : fail(400, "INVALID_RECEIPT");
  if (path === "/bookings/my-bookings")
    return reply({
      items:
        [null, "UPCOMING"].includes(url.searchParams.get("filter")) ? [sourceBooking] : [],
      nextCursor: null,
    });
  const liveBookingId = "22222222-3333-4444-8555-666666666666";
  if (path === "/bookings/" + bookingId + "/events") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    });
    res.write(
      `event: status\ndata: ${JSON.stringify({ bookingId, status: "CONFIRMED", ticketNumber: "T123", pnrNumber: "PNR ABC" })}\n\n`,
    );
    return res.end();
  }
  if (path === "/bookings/" + liveBookingId + "/events") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    });
    res.write(
      `event: status\ndata: ${JSON.stringify({ bookingId: liveBookingId, status: "PAYMENT_SUCCESS", paymentStatus: "SUCCESS" })}\n\n`,
    );
    const timer = setTimeout(() => {
      if (!res.writableEnded) {
        globalThis.__liveConfirmed = true;
        res.write(
          `event: status\ndata: ${JSON.stringify({ bookingId: liveBookingId, status: "CONFIRMED", paymentStatus: "SUCCESS", ticketNumber: "LIVE-T99", pnrNumber: "LIVE-PNR" })}\n\n`,
        );
        res.end();
      }
    }, 600);
    req.on("close", () => clearTimeout(timer));
    return;
  }
  if (path === "/bookings/" + liveBookingId) {
    const confirmed = Boolean(globalThis.__liveConfirmed);
    return reply({
      ...sourceBooking,
      id: liveBookingId,
      bookingNumber: "AIB-LIVE-1",
      status: confirmed ? "CONFIRMED" : "PAYMENT_SUCCESS",
      providerTicketNo: confirmed ? "LIVE-T99" : null,
      providerPnrNo: confirmed ? "LIVE-PNR" : null,
      ticket: confirmed
        ? { ticketNumber: "LIVE-T99", pnrNumber: "LIVE-PNR", status: "ISSUED" }
        : null,
    });
  }
  if (path === "/bookings/" + bookingId) return reply(sourceBooking);
  if (path === "/tickets/booking/" + bookingId + "/pdf") {
    res.writeHead(200, { "Content-Type": "application/pdf" });
    return res.end("%PDF-1.4 fixture");
  }
  if (path === "/cancellations/" + bookingId + "/check")
    return reply({
      IsCancellable: true,
      RefundAmount: 449.5,
      CancellationCharge: 50,
    });
  if (path === "/cancellations/" + bookingId && req.method === "POST")
    return reply({ cancellation: { status: "COMPLETED" } });
  fail(404, "NOT_FOUND");
}).listen(4181, "127.0.0.1");

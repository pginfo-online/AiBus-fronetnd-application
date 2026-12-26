import { z } from "zod";
import { api, ApiError } from "@/src/api/client";
import {
  cashfreePaymentIntent,
  checkout,
  hold,
  paymentOptionsCatalog,
  type Bus,
  type Seat,
  type dropoff,
  type pickup,
} from "@/src/api/contracts";
import { verifyBookingPayment } from "./cashfree";
import { journeyQuery, sumFares, type Journey } from "./journey";
import type { ContactData } from "./checkout-form";

export type HoldReservation = z.infer<typeof hold>;
export type Order = z.infer<typeof checkout> & { expiresAt: string };
export type PaymentMode =
  "UPI" | "CARD" | "NETBANKING" | "WALLET" | "PAY_LATER" | "EMI" | "ALL";

export async function holdSelectedSeats(
  trip: Journey,
  bus: Bus,
  boarding: z.infer<typeof pickup>,
  dropping: z.infer<typeof dropoff>,
  seats: Seat[],
  people: ContactData,
  options?: { holdKey?: string },
): Promise<HoldReservation> {
  const route = { ...journeyQuery(trip), busId: bus.RouteBusId };
  const passengers = seats.map((seat, i) => ({
    ...people.passengers[i],
    seatNo: seat.seat_no,
    seatTypeId: seat.seat_type,
    fare: seat.total_fare,
    isAcSeat: bus.IsAC,
  }));
  const holdKey =
    options?.holdKey ??
    (typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : undefined);

  return api("holds", hold, {
    method: "POST",
    session: true,
    key: holdKey,
    body: {
      ...route,
      pickupId: boarding.PickupCode,
      dropoffId: dropping.DropoffCode,
      passengers,
      contactInfo: {
        customerName: people.name,
        email: people.email,
        phone: people.phone,
        mobile: people.phone,
        ...(people.state ? { state: people.state } : {}),
      },
      ...(people.hasGst && people.gstin && people.gstCompany
        ? {
            gstDetails: {
              gstin: people.gstin.trim().toUpperCase(),
              gstCompany: people.gstCompany.trim(),
            },
          }
        : {}),
    },
  });
}

export async function createCheckoutSessionForHold(
  reserved: HoldReservation,
  trip: Journey,
  bus: Bus,
  boarding: z.infer<typeof pickup>,
  dropping: z.infer<typeof dropoff>,
  seats: Seat[],
  people: ContactData,
  options?: {
    expectedPayable?: number;
    sessionKey?: string;
    redirectUrl?: string;
    paymentMode?: PaymentMode;
    couponCode?: string;
    useWallet?: boolean;
  },
): Promise<Order> {
  const route = { ...journeyQuery(trip), busId: bus.RouteBusId };
  const passengers = seats.map((seat, i) => ({
    ...people.passengers[i],
    seatNo: seat.seat_no,
    seatTypeId: seat.seat_type,
    fare: seat.total_fare,
    isAcSeat: bus.IsAC,
  }));
  const sessionKey =
    options?.sessionKey ??
    (typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : undefined);
  const redirectUrl =
    options?.redirectUrl ??
    (typeof window !== "undefined" && window.location?.origin
      ? `${window.location.origin}/payment/complete?order_id={order_id}`
      : undefined);

  const effectiveCoupon = (options?.couponCode ?? people.couponCode ?? "")
    .trim()
    .toUpperCase();
  const effectiveWallet =
    options?.useWallet !== undefined
      ? options.useWallet
      : Boolean(people.useWallet);

  const session = await api("bookings/checkout-session", checkout, {
    method: "POST",
    session: true,
    key: sessionKey,
    body: {
      ...route,
      holdId: reserved.id,
      fromCityName: trip.from,
      toCityName: trip.to,
      tripId: bus.TripId,
      pickupCode: boarding.PickupCode,
      pickupLocation: boarding.PickupName,
      pickupTime: boarding.PickupTime,
      dropoffCode: dropping.DropoffCode,
      dropoffLocation: dropping.DropoffName,
      dropoffTime: dropping.DropoffTime,
      operatorName: bus.CompanyName,
      busType: bus.BusTypeName,
      totalFare: reserved.totalFare,
      baseFare:
        reserved.baseFare ?? sumFares(seats.map((seat) => seat.base_fare)),
      serviceTax:
        reserved.serviceTax ?? sumFares(seats.map((seat) => seat.service_tax)),
      contactName: people.name,
      contactEmail: people.email,
      contactPhone: people.phone,
      passengers,
      ...(bus.CancellationPolicy?.length
        ? { cancellationPolicy: bus.CancellationPolicy }
        : {}),
      pickupSnapshot: {
        code: boarding.PickupCode,
        name: boarding.PickupName,
        time: boarding.PickupTime,
        address: boarding.Address ?? null,
        landmark: boarding.Landmark ?? null,
        contact: boarding.Contact ?? null,
      },
      dropoffSnapshot: {
        code: dropping.DropoffCode,
        name: dropping.DropoffName,
        time: dropping.DropoffTime,
        address: dropping.Address ?? null,
        landmark: dropping.Landmark ?? null,
        contact: dropping.Contact ?? null,
      },
      couponCode: effectiveCoupon || undefined,
      ...(options?.expectedPayable !== undefined
        ? { expectedPayable: options.expectedPayable }
        : {}),
      gateway: "CASHFREE",
      ...(options?.paymentMode && options.paymentMode !== "ALL"
        ? { paymentMode: options.paymentMode }
        : {}),
      useWallet: effectiveWallet,
      ...(redirectUrl ? { redirectUrl } : {}),
    },
  });

  return { ...session, expiresAt: reserved.expiresAt };
}

export async function createOrder(
  trip: Journey,
  bus: Bus,
  boarding: z.infer<typeof pickup>,
  dropping: z.infer<typeof dropoff>,
  seats: Seat[],
  people: ContactData,
  options?: {
    expectedPayable?: number;
    holdKey?: string;
    sessionKey?: string;
    redirectUrl?: string;
    paymentMode?: PaymentMode;
  },
): Promise<Order> {
  const reserved = await holdSelectedSeats(
    trip,
    bus,
    boarding,
    dropping,
    seats,
    people,
    { holdKey: options?.holdKey },
  );
  return createCheckoutSessionForHold(
    reserved,
    trip,
    bus,
    boarding,
    dropping,
    seats,
    people,
    options,
  );
}

export async function fetchPaymentOptions(
  query: {
    amount?: number;
    bookingId?: string;
    paymentSessionId?: string;
  },
  signal?: AbortSignal,
) {
  return api("payments/options", paymentOptionsCatalog, {
    signal,
    query: {
      amount: query.amount,
      bookingId: query.bookingId,
      paymentSessionId: query.paymentSessionId,
    },
  });
}

export async function verifyOrderPayment(
  order: Order,
  options?: { maxAttempts?: number; intervalMs?: number; signal?: AbortSignal },
) {
  if (!order.paymentIntent) {
    throw new ApiError(409, "ORDER_MISMATCH");
  }
  return verifyBookingPayment(
    {
      bookingId: order.booking.id,
      merchantTxnId: order.paymentIntent.merchantTxnId,
      gatewayOrderId: order.paymentIntent.gatewayOrderId,
    },
    options,
  );
}

export async function createBookingPaymentIntent(bookingId: string) {
  return api("payments/intent", cashfreePaymentIntent, {
    method: "POST",
    session: true,
    key:
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : undefined,
    body: { bookingId, gateway: "CASHFREE" },
  });
}

export async function resumePaymentIntent(input: {
  bookingId: string;
  merchantTxnId: string;
  gatewayOrderId: string;
}) {
  return api("payments/resume", cashfreePaymentIntent, {
    method: "POST",
    session: true,
    body: input,
  });
}

import { z } from "zod";
import { api, ApiError } from "@/src/api/client";
import {
  cashfreePaymentIntent,
  checkout,
  hold,
  type Bus,
  type Seat,
  type dropoff,
  type pickup,
} from "@/src/api/contracts";
import { verifyBookingPayment } from "./cashfree";
import { journeyQuery, sumFares, type Journey } from "./journey";
import type { ContactData } from "./checkout-form";

export type Order = z.infer<typeof checkout> & { expiresAt: string };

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
  const holdKey =
    options?.holdKey ??
    (typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : undefined);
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

  const reserved = await api("holds", hold, {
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
      baseFare: sumFares(seats.map((seat) => seat.base_fare)),
      serviceTax: sumFares(seats.map((seat) => seat.service_tax)),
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
      couponCode: people.couponCode?.trim().toUpperCase() || undefined,
      ...(options?.expectedPayable !== undefined
        ? { expectedPayable: options.expectedPayable }
        : {}),
      gateway: "CASHFREE",
      useWallet: Boolean(people.useWallet),
      ...(redirectUrl ? { redirectUrl } : {}),
    },
  });

  return { ...session, expiresAt: reserved.expiresAt };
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

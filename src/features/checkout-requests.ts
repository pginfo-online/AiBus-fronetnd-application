import { z } from "zod";
import { api, ApiError } from "@/src/api/client";
import {
  checkout,
  hold,
  type Bus,
  type Seat,
  type dropoff,
  type pickup,
} from "@/src/api/contracts";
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
  options?: { expectedPayable?: number },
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
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : undefined;
  const sessionKey =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : undefined;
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
      couponCode: people.couponCode?.trim().toUpperCase() || undefined,
      ...(options?.expectedPayable !== undefined
        ? { expectedPayable: options.expectedPayable }
        : {}),
      gateway: "RAZORPAY",
      useWallet: Boolean(people.useWallet),
    },
  });
  return { ...session, expiresAt: reserved.expiresAt };
}

const verifyResultSchema = z.object({
  status: z.string(),
  payment: z
    .object({
      id: z.string(),
      status: z.string(),
      gateway: z.string(),
      amount: z.number(),
      gatewayPaymentId: z.string().nullable().optional(),
    })
    .optional(),
  booking: z
    .object({
      id: z.string(),
      status: z.string(),
      bookingNumber: z.string().optional(),
      providerTicketNo: z.string().nullable().optional(),
      providerPnrNo: z.string().nullable().optional(),
    })
    .optional(),
});

export type VerifyResult = z.infer<typeof verifyResultSchema>;

export async function verifyReceipt(
  order: Order,
  receipt: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  },
): Promise<VerifyResult> {
  if (
    !order.paymentIntent ||
    receipt.razorpay_order_id !== order.paymentIntent.gatewayOrderId
  )
    throw new ApiError(409, "ORDER_MISMATCH");
  return api("payments/verify", verifyResultSchema, {
    method: "POST",
    session: true,
    key:
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : undefined,
    body: {
      bookingId: order.booking.id,
      merchantTxnId: order.paymentIntent.merchantTxnId,
      gatewayOrderId: receipt.razorpay_order_id,
      gatewayPaymentId: receipt.razorpay_payment_id,
      gatewaySignature: receipt.razorpay_signature,
    },
  });
}

export async function resumePaymentIntent(input: {
  bookingId: string;
  merchantTxnId: string;
  gatewayOrderId: string;
}) {
  return api("payments/resume", checkout.shape.paymentIntent.unwrap(), {
    method: "POST",
    session: true,
    body: input,
  });
}

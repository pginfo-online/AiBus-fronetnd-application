import { z } from "zod";

const money = z.number().nonnegative();
const decimal = z.union([money, z.string().regex(/^\d+(?:\.\d+)?$/)]);
const nullableText = z.string().nullish();
const label = z.string().min(1);
const code = z.union([label, z.number()]).transform(String);
const count = z.number().int().nonnegative();
export const gender = z.enum(["M", "F", "O"]);

export const city = z.object({
  providerCityId: z.number().int().positive(),
  name: label,
  State: nullableText,
});
export type City = z.infer<typeof city>;

export const pickup = z.object({
  PickupCode: code,
  PickupName: label,
  PickupTime: z.string(),
  Address: nullableText,
  Landmark: nullableText,
  Contact: nullableText,
});

export const dropoff = z.object({
  DropoffCode: code,
  DropoffName: label,
  DropoffTime: z.string(),
  Address: nullableText,
  Landmark: nullableText,
  Contact: nullableText,
});

export const cancellationPolicyItem = z.object({
  Amt: z.number().optional(),
  Pct: z.number().optional(),
  Mins: z.number().optional(),
});

export const bus = z.object({
  RouteBusId: z.number().int().positive(),
  CompanyName: label,
  BusTypeName: z.string(),
  TripId: code,
  DepartureTime: z.string(),
  ArrivalTime: z.string(),
  Duration: nullableText,
  TotalSeats: count.optional(),
  AvailableSeats: count,
  BaseFare: money.optional(),
  ServiceTax: money.optional(),
  TotalFare: money,
  IsAC: z.boolean(),
  IsSleeper: z.boolean(),
  Amenities: z.array(z.string()).optional(),
  SuretyScore: z.number().optional(),
  IsGPS: z.boolean().optional(),
  IsPremium: z.boolean().optional(),
  IsFlexi: z.boolean().optional(),
  MTicket: z.boolean().optional(),
  NonRefundable: z.boolean().optional(),
  HasDiscount: z.boolean().optional(),
  DiscountPct: z.number().optional(),
  DiscountAmt: z.number().optional(),
  BookingValidTill: nullableText,
  IsBookingOpen: z.boolean().optional(),
  CancellationPolicy: z.array(cancellationPolicyItem).optional(),
  BoardingPoints: z.array(pickup),
  DroppingPoints: z.array(dropoff),
});
export type Bus = z.infer<typeof bus>;

export const results = z.object({ results: z.array(bus), total: count });

export const seat = z.object({
  seat_no: z.string(),
  deck: count,
  row: count,
  column: count,
  length: count,
  width: count,
  seat_type: count,
  seat_status: z.number().int(),
  total_fare: money,
  base_fare: money,
  service_tax: money,
});
export type Seat = z.infer<typeof seat>;

export const chart = z.object({
  Layout: z.array(seat),
  BoardingPoints: z.array(pickup),
  DroppingPoints: z.array(dropoff),
  CancellationPolicy: z.array(cancellationPolicyItem).optional(),
  NonRefundable: z.boolean().optional(),
  MaxAllowedSeats: z.number().int().positive().optional(),
  UniqFares: z.array(money).optional(),
  GstEnabled: z.boolean().optional(),
  SuretyScore: z.number().optional(),
});

export const profile = z.object({
  id: z.uuid(),
  email: nullableText,
  firstName: nullableText,
  lastName: nullableText,
  phone: nullableText,
  personalPhone: nullableText,
  contactEmail: nullableText,
  dateOfBirth: nullableText,
  gender: gender.nullish(),
  state: nullableText,
  walletBalance: decimal.optional(),
  role: z.string().optional(),
});

export const passenger = z.object({
  id: z.uuid(),
  name: label,
  age: count.nullish(),
  dateOfBirth: nullableText,
  gender,
  mobile: nullableText,
});

export const offer = z.object({
  code: label,
  category: nullableText,
  title: label,
  subtitle: z.string(),
  type: z.string().optional(),
  value: z.number().optional(),
  maxDiscount: z.number().nullish(),
  minOrderValue: z.number().nullish(),
  discountBadge: label,
  formattedExpiry: z.string(),
  description: z.string(),
  termsAndConditions: z.array(z.string()),
});

export const couponValidation = z.object({
  valid: z.boolean(),
  coupon: offer,
  discountAmount: money,
  originalFare: money,
  finalPayableAmount: money,
});

export const otpSent = z.object({
  expiresInSeconds: count,
  resendCooldownSeconds: count.optional(),
});

export const hold = z.object({
  id: z.uuid(),
  expiresAt: z.iso.datetime(),
  totalFare: money,
  baseFare: money.optional(),
  serviceTax: money.optional(),
  ttlSeconds: count.optional(),
});

const stopSnapshot = z
  .object({
    code: z.union([z.string(), z.number()]).transform(String).optional(),
    name: nullableText,
    time: nullableText,
    address: nullableText,
    landmark: nullableText,
    contact: nullableText,
    departureDateTime: nullableText,
    arrivalDateTime: nullableText,
  })
  .passthrough()
  .nullish()
  .catch(undefined);

export const booking = z.object({
  id: z.uuid(),
  bookingNumber: label,
  status: label,
  fromCityName: label,
  toCityName: label,
  journeyDate: label,
  operatorName: label,
  busType: z.string(),
  totalFare: decimal,
  baseFare: decimal.optional(),
  serviceTax: decimal.optional(),
  operatorGst: decimal.optional(),
  convenienceFee: decimal.optional(),
  discountAmount: decimal.optional(),
  walletAmount: decimal.optional(),
  confirmedAt: nullableText,
  cancelledAt: nullableText,
  createdAt: nullableText,
  updatedAt: nullableText,
  providerTicketNo: nullableText,
  providerPnrNo: nullableText,
  contactName: nullableText,
  contactEmail: nullableText,
  contactPhone: nullableText,
  cancellationPolicy: z
    .array(cancellationPolicyItem)
    .nullish()
    .catch(undefined),
  pickupSnapshot: stopSnapshot,
  dropoffSnapshot: stopSnapshot,
  pickupLocation: nullableText,
  dropoffLocation: nullableText,
  pickupTime: nullableText,
  dropoffTime: nullableText,
  ticket: z
    .object({
      ticketNumber: nullableText,
      pnrNumber: nullableText,
      status: label,
    })
    .nullish(),
  seats: z
    .array(
      z.object({
        seatNo: label,
        fareTotal: decimal.optional(),
        fareBase: decimal.optional(),
        fareTax: decimal.optional(),
        cancelledAt: nullableText,
      }),
    )
    .optional(),
  passengers: z
    .array(
      z.object({
        name: label,
        age: count,
        gender: z.string(),
        seatNo: label,
        fare: decimal.optional(),
      }),
    )
    .optional(),
  cancellations: z
    .array(
      z.object({
        id: label,
        status: label,
        seatNos: z.array(z.string()),
        refundAmount: decimal,
        chargeAmt: decimal.optional(),
        chargePct: decimal.optional(),
        createdAt: nullableText,
        lastError: nullableText,
      }),
    )
    .optional(),
  refunds: z
    .array(
      z.object({
        id: label,
        amount: decimal,
        status: label,
        destination: label,
        gatewayRefundId: nullableText,
        completedAt: nullableText,
        reason: nullableText,
      }),
    )
    .optional(),
  payments: z
    .array(
      z.object({
        id: label,
        merchantTxnId: label,
        gateway: label,
        paymentMethod: nullableText,
        gatewayOrderId: nullableText,
        gatewayPaymentId: nullableText,
        amount: decimal,
        status: label,
        webhookVerified: z.boolean().optional(),
        createdAt: nullableText,
        updatedAt: nullableText,
      }),
    )
    .optional(),
});

export const bookingPage = z.object({
  items: z.array(booking),
  nextCursor: z.uuid().nullable(),
});

export const cashfreeSdkPayload = z.object({
  orderId: z.string().regex(/^[a-zA-Z0-9_-]{3,45}$/),
  paymentSessionId: z.string().min(1),
  environment: z.enum(["sandbox", "production"]),
});

export const paymentOptionChoice = z.object({
  category: z.enum(["UPI", "CARD", "NETBANKING", "WALLET", "PAY_LATER", "EMI"]),
  code: z.string(),
  displayName: z.string(),
  nick: z.string().optional(),
  group: z.string().optional(),
});

export const paymentOptionsCatalog = z.object({
  gateway: z.literal("CASHFREE"),
  environment: z.enum(["sandbox", "production"]),
  source: z.string().optional(),
  enabledModes: z.array(z.string()),
  upi: z.array(paymentOptionChoice).default([]),
  cards: z.array(paymentOptionChoice).default([]),
  netbanking: z.array(paymentOptionChoice).default([]),
  wallets: z.array(paymentOptionChoice).default([]),
  payLater: z.array(paymentOptionChoice).default([]),
  emi: z.array(paymentOptionChoice).default([]),
});

export const cashfreePaymentIntent = z.object({
  paymentId: z.string().optional(),
  gateway: z.literal("CASHFREE"),
  merchantTxnId: z.string().regex(/^[a-zA-Z0-9_-]{3,45}$/),
  gatewayOrderId: z.string().regex(/^[a-zA-Z0-9_-]{3,45}$/),
  amount: money.refine((n) => n >= 1, "Minimum Cashfree amount is ₹1"),
  currency: z.literal("INR"),
  paymentUrl: z.string().optional(),
  expiresAt: z.string().optional(),
  sdkPayload: cashfreeSdkPayload,
  paymentOptions: paymentOptionsCatalog.optional(),
});

export const dynamicQrResponse = z.object({
  kind: z.enum(["booking", "wallet"]).default("booking"),
  gateway: z.literal("CASHFREE"),
  bookingId: z.string().optional(),
  paymentId: z.string().optional(),
  merchantTxnId: z.string().regex(/^[a-zA-Z0-9_-]{3,80}$/),
  gatewayOrderId: z.string().regex(/^[a-zA-Z0-9_-]{3,80}$/),
  cfPaymentId: z.string().optional(),
  qrCode: z.string().min(10),
  channel: z.enum(["qrcode", "terminal_qr"]).default("qrcode"),
  paymentUrl: z.string().optional(),
  amount: money.refine((n) => n >= 1, "Minimum QR amount is ₹1"),
  currency: z.literal("INR"),
  expiresAt: z.string().optional(),
});

export const checkout = z.object({
  confirmed: z.boolean().optional(),
  booking: booking.pick({ id: true, bookingNumber: true, status: true }),
  paymentIntent: cashfreePaymentIntent.nullish(),
});

export const walletTransaction = z.object({
  id: label,
  type: label,
  amount: decimal,
  balanceAfter: decimal,
  referenceType: nullableText,
  referenceId: nullableText,
  description: nullableText,
  createdAt: z.string(),
});

export const walletSummary = z.object({
  walletBalance: decimal,
  transactions: z.array(walletTransaction),
});

export const walletTopupIntent = z.object({
  merchantTxnId: z.string().regex(/^[a-zA-Z0-9_-]{3,45}$/),
  gatewayOrderId: z.string().regex(/^[a-zA-Z0-9_-]{3,45}$/),
  amount: money.refine((n) => n >= 10, "Minimum top-up is ₹10"),
  currency: z.literal("INR"),
  gateway: z.literal("CASHFREE"),
  sdkPayload: cashfreeSdkPayload,
});

export const verifyPaymentResult = z.object({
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

export const cancellationQuote = z.object({
  IsCancellable: z.boolean(),
  RefundAmount: money.optional(),
  CancellationCharge: money.optional(),
  ChargePct: z.number().optional(),
  Message: nullableText,
});

export const cancellationResult = z.object({
  cancellation: z.object({
    id: z.string().optional(),
    status: label,
    refundAmount: decimal.optional(),
    chargeAmt: decimal.optional(),
  }),
  walletCredited: z.boolean().optional(),
  refund: z
    .object({
      id: z.string(),
      amount: decimal,
      status: label,
      destination: label,
    })
    .nullish(),
});

export const resendTicketResult = z.object({
  sent: z.boolean(),
  skipped: z.boolean(),
  recipient: z.string(),
});

export const supportTicket = z.object({
  id: z.uuid(),
  ticketNumber: label,
  subject: label,
  description: z.string(),
  category: label,
  status: label,
  priority: label,
  createdAt: z.string(),
  _count: z.object({ replies: count }).optional(),
});

export const supportTicketReply = z.object({
  id: z.uuid(),
  authorType: label,
  message: label,
  createdAt: z.string(),
});

export const supportTicketDetail = supportTicket.extend({
  replies: z.array(supportTicketReply),
});

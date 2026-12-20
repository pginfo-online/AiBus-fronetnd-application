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
});

export const profile = z.object({
  id: z.uuid(),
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
});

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
  discountAmount: decimal.optional(),
  walletAmount: decimal.optional(),
  cancelledAt: nullableText,
  providerTicketNo: nullableText,
  providerPnrNo: nullableText,
  contactName: nullableText,
  contactEmail: nullableText,
  contactPhone: nullableText,
  pickupSnapshot: z.object({
    address: nullableText,
    landmark: nullableText,
  }).nullish().catch(undefined),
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
      }),
    )
    .optional(),
  payments: z
    .array(
      z.object({
        id: label,
        merchantTxnId: label,
        gateway: label,
        gatewayOrderId: nullableText,
        gatewayPaymentId: nullableText,
        amount: decimal,
        status: label,
        createdAt: z.string().optional(),
      }),
    )
    .optional(),
});

export const bookingPage = z.object({
  items: z.array(booking),
  nextCursor: z.uuid().nullable(),
});

export const checkout = z.object({
  confirmed: z.boolean().optional(),
  booking: booking.pick({ id: true, bookingNumber: true, status: true }),
  paymentIntent: z
    .object({
      gateway: z.literal("RAZORPAY"),
      merchantTxnId: label,
      gatewayOrderId: z.string().regex(/^order_[a-zA-Z0-9]+$/),
      sdkPayload: z.object({
        key: z.string().regex(/^rzp_(test|live)_[A-Za-z0-9]+$/),
        amount: z.number().int().positive(),
        currency: z.literal("INR"),
        name: label,
        order_id: label,
      }),
    })
    .nullish(),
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
  merchantTxnId: label,
  gatewayOrderId: z.string().regex(/^order_[a-zA-Z0-9]+$/),
  amount: money,
  currency: z.literal("INR"),
  gateway: z.literal("RAZORPAY"),
  sdkPayload: z.object({
    key: z.string().regex(/^rzp_(test|live)_[A-Za-z0-9]+$/),
    amount: z.number().int().positive(),
    currency: z.literal("INR"),
    name: label,
    order_id: label,
  }),
});

export const cancellationQuote = z.object({
  IsCancellable: z.boolean(),
  RefundAmount: money.optional(),
  CancellationCharge: money.optional(),
});

export const cancellationResult = z.object({
  cancellation: z.object({ status: label }),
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

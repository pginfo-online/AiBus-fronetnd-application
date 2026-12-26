"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Info,
  MapPin,
  Navigation,
  Receipt,
  Route,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Ticket,
  Wifi,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "@/src/api/client";
import {
  booking as bookingContract,
  chart,
  type Bus,
  type Seat,
} from "@/src/api/contracts";
import { useText } from "@/src/components/providers";
import {
  Empty,
  Problem,
  SeatChartSkeleton,
  Skeleton,
} from "@/src/components/state";
import {
  available,
  dateLabel,
  departureTime,
  displaySeatFare,
  fare,
  formatDuration,
  journeyQuery,
  shortDateLabel,
  sumFares,
  travelDay,
  type Journey,
} from "./journey";
import { isSignedOut, SignIn, useProfile } from "./auth";
import {
  cleanupCashfreeOverlays,
  clearPendingPayment,
  openCashfreeCheckout,
  preloadCashfreeSdk,
  requestDynamicUpiQr,
} from "./cashfree";
import { UpiQrPaymentModal, type UpiQrTarget } from "./upi-qr-modal";
import { CheckoutForm, type ContactData } from "./checkout-form";
import {
  createCheckoutSessionForHold,
  holdSelectedSeats,
  verifyOrderPayment,
  type HoldReservation,
  type Order,
  type PaymentMode,
} from "./checkout-requests";
import { PaymentScreen, type PaymentPhase } from "./payment-screen";
import { SeatMap } from "./seat-map";

function isHoldExpired(expiresAt: string): boolean {
  return Date.parse(expiresAt) <= Date.now();
}

type InfoTab =
  "highlights" | "route" | "boarding" | "dropping" | "amenities" | "cancel";

export default function SeatDialog({
  bus,
  journey: trip,
  onClose,
}: {
  bus: Bus;
  journey: Journey;
  onClose: () => void;
}) {
  const t = useText();
  const [step, setStep] = useState<0 | 1 | 2 | 3>(0);
  const [selected, setSelected] = useState<Seat[]>([]);
  const [boarding, setBoarding] = useState("");
  const [dropping, setDropping] = useState("");
  const [stopFilter, setStopFilter] = useState("");
  const [seatMessage, setSeatMessage] = useState("");
  const [infoTab, setInfoTab] = useState<InfoTab>("highlights");
  const [showAllBoarding, setShowAllBoarding] = useState(false);
  const [showAllDropping, setShowAllDropping] = useState(false);
  const [mobileBusSheetOpen, setMobileBusSheetOpen] = useState(false);
  const [mobileStopPanel, setMobileStopPanel] = useState<
    "boarding" | "dropping" | "both"
  >("boarding");
  const [mobileTripOpen, setMobileTripOpen] = useState(false);
  const [priceBreakupOpen, setPriceBreakupOpen] = useState(false);

  const [contactData, setContactData] = useState<ContactData | null>(null);
  const [hold, setHold] = useState<HoldReservation | null>(null);
  const [holdBusy, setHoldBusy] = useState(false);
  const [order, setOrder] = useState<Order>();
  const [qrTarget, setQrTarget] = useState<UpiQrTarget | null>(null);
  const [payment, setPayment] = useState<PaymentPhase>("idle");
  const [paymentFailureReason, setPaymentFailureReason] = useState<string>("");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [error, setError] = useState<unknown>();
  const [uncertain, setUncertain] = useState(false);

  const active = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const infoScrollRef = useRef<HTMLDivElement>(null);
  const mobileInfoScrollRef = useRef<HTMLDivElement>(null);
  const scrollLockRef = useRef(false);
  const scrollLockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attemptKeys = useRef<{
    signature: string;
    holdKey: string;
    sessionKey: string;
  } | null>(null);
  const client = useQueryClient();

  useEffect(() => {
    preloadCashfreeSdk();
    return () => cleanupCashfreeOverlays();
  }, []);
  const router = useRouter();
  const tripQuery = journeyQuery(trip);

  const seatQuery = useQuery({
    queryKey: ["chart", bus.RouteBusId, tripQuery],
    queryFn: ({ signal }) =>
      api("buses/" + bus.RouteBusId + "/chart", chart, {
        signal,
        query: tripQuery,
      }),
    staleTime: 15_000,
    refetchOnWindowFocus: false,
  });

  const session = useProfile();

  const pick = seatQuery.data?.BoardingPoints.length
    ? seatQuery.data.BoardingPoints
    : bus.BoardingPoints;
  const drop = seatQuery.data?.DroppingPoints.length
    ? seatQuery.data.DroppingPoints
    : bus.DroppingPoints;

  const filteredPick = pick.filter(
    (p) =>
      p.PickupName.toLowerCase().includes(stopFilter.toLowerCase()) ||
      (p.Address ?? "").toLowerCase().includes(stopFilter.toLowerCase()) ||
      (p.Landmark ?? "").toLowerCase().includes(stopFilter.toLowerCase()),
  );
  const filteredDrop = drop.filter(
    (d) =>
      d.DropoffName.toLowerCase().includes(stopFilter.toLowerCase()) ||
      (d.Address ?? "").toLowerCase().includes(stopFilter.toLowerCase()) ||
      (d.Landmark ?? "").toLowerCase().includes(stopFilter.toLowerCase()),
  );

  const effectiveBoarding =
    boarding || (pick.length === 1 ? pick[0].PickupCode : "");
  const effectiveDropping =
    dropping || (drop.length === 1 ? drop[0].DropoffCode : "");
  const pickup = pick.find((point) => point.PickupCode === effectiveBoarding);
  const dropoff = drop.find((point) => point.DropoffCode === effectiveDropping);
  const busy = holdBusy || payment === "starting" || payment === "verifying";

  // Tax-excluded base fare sum — used across Seat Selection, Board/Drop, and Passenger Info!
  const baseSum = sumFares(selected.map((seat) => displaySeatFare(seat)));
  const policy = seatQuery.data?.CancellationPolicy?.length
    ? seatQuery.data.CancellationPolicy
    : bus.CancellationPolicy;

  const maxAllowedSeats = Math.min(6, seatQuery.data?.MaxAllowedSeats ?? 6);
  const expiresSource = order?.expiresAt ?? hold?.expiresAt;
  const holdSecondsLeft =
    expiresSource && Number.isFinite(Date.parse(expiresSource))
      ? Math.max(0, Math.floor((Date.parse(expiresSource) - nowMs) / 1000))
      : null;
  const effectivePayment: PaymentPhase =
    holdSecondsLeft === 0 && hold && payment === "idle" ? "expired" : payment;

  const rating =
    bus.SuretyScore && bus.SuretyScore > 0
      ? Math.min(5, Math.max(3.6, bus.SuretyScore / 20)).toFixed(1)
      : null;

  const depDay = travelDay(bus.DepartureTime);

  useEffect(() => {
    if (!expiresSource) return;
    const id = setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (Date.parse(expiresSource) <= now) {
        setPayment((prev) => (prev === "idle" ? "expired" : prev));
      }
    }, 1000);
    return () => clearInterval(id);
  }, [expiresSource]);

  // Auto-reconcile if webhook confirms behind the scenes while sitting on verify_failed/dismissed/failed.
  useEffect(() => {
    if (
      !order ||
      (payment !== "verify_failed" &&
        payment !== "dismissed" &&
        payment !== "failed")
    ) {
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;

    async function check(id: string) {
      if (!document.hidden) {
        try {
          const latest = await api("bookings/" + id, bookingContract, {
            session: true,
            signal,
          });
          if (signal.aborted) return;
          if (latest.status === "HOLD_EXPIRED") {
            clearPendingPayment(order?.paymentIntent?.merchantTxnId);
            setPayment("expired");
            return;
          }
          if (
            [
              "PAYMENT_SUCCESS",
              "BOOKING_REQUESTED",
              "BOOKING_UNKNOWN",
              "BOOKING_FAILED",
              "REFUND_PENDING",
              "REFUNDED",
              "CONFIRMED",
            ].includes(latest.status)
          ) {
            clearPendingPayment(order?.paymentIntent?.merchantTxnId);
            void client.invalidateQueries({ queryKey: ["session"] });
            setPayment("check");
            router.push("/bookings/" + id + "?live=1");
            return;
          }
        } catch {}
        attempts++;
      }
      if (!signal.aborted) {
        timer = setTimeout(() => void check(id), attempts < 5 ? 3000 : 15000);
      }
    }
    timer = setTimeout(() => void check(order.booking.id), 3000);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [order, payment, client, router]);

  function select(seat: Seat) {
    const exists = selected.some((item) => item.seat_no === seat.seat_no);
    if (!exists && selected.length >= maxAllowedSeats) {
      setSeatMessage(
        `You can choose up to ${maxAllowedSeats} seats per booking.`,
      );
      return;
    }
    setSeatMessage("");
    setHold(null);
    setSelected(
      exists
        ? selected.filter((item) => item.seat_no !== seat.seat_no)
        : [...selected, seat],
    );
  }

  function move(next: 0 | 1 | 2 | 3) {
    setPriceBreakupOpen(false);
    setError(undefined);
    if (next === 1) {
      setMobileStopPanel(
        !effectiveBoarding
          ? "boarding"
          : !effectiveDropping
            ? "dropping"
            : "both",
      );
    }
    setStep(next);
    requestAnimationFrame(() => heading.current?.focus());
  }

  function scrollToInfoSection(tab: InfoTab, mobile = false) {
    setInfoTab(tab);
    const container = mobile
      ? mobileInfoScrollRef.current
      : infoScrollRef.current;
    const target = container?.querySelector<HTMLElement>(
      `[data-info-section="${tab}"]`,
    );
    if (!container || !target) return;

    scrollLockRef.current = true;
    if (scrollLockTimerRef.current) clearTimeout(scrollLockTimerRef.current);
    scrollLockTimerRef.current = setTimeout(() => {
      scrollLockRef.current = false;
    }, 520);

    if (container.scrollHeight > container.clientHeight + 16) {
      container.scrollTo({
        top: Math.max(0, target.offsetTop - 8),
        behavior: "smooth",
      });
    } else {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function handleInfoScroll(mobile = false) {
    if (scrollLockRef.current) return;
    const container = mobile
      ? mobileInfoScrollRef.current
      : infoScrollRef.current;
    if (!container) return;
    const top = container.scrollTop + 36;
    const orderTabs: InfoTab[] = [
      "highlights",
      "route",
      "boarding",
      "dropping",
      "amenities",
      "cancel",
    ];

    let current: InfoTab = "highlights";
    for (const key of orderTabs) {
      const el = container.querySelector<HTMLElement>(
        `[data-info-section="${key}"]`,
      );
      if (el && el.offsetTop <= top) {
        current = key;
      }
    }
    if (current !== infoTab) {
      setInfoTab(current);
    }
  }

  async function verifyOrder(
    current: Order,
    quickCheck = false,
  ): Promise<"confirmed" | "expired" | "failed" | "unresolved"> {
    setPayment("verifying");
    setError(undefined);
    try {
      const result = await verifyOrderPayment(current, {
        maxAttempts: quickCheck ? 2 : 14,
        intervalMs: quickCheck ? 1500 : 2500,
      });
      void client.invalidateQueries({ queryKey: ["session"] });
      if (
        result.status === "SUCCESS" ||
        result.status === "BOOKING_UNKNOWN" ||
        result.status === "BOOKING_FAILED" ||
        result.booking?.status === "PAYMENT_SUCCESS" ||
        result.booking?.status === "BOOKING_REQUESTED" ||
        result.booking?.status === "REFUND_PENDING" ||
        result.booking?.status === "REFUNDED" ||
        result.booking?.status === "CONFIRMED"
      ) {
        clearPendingPayment(current.paymentIntent?.merchantTxnId);
        setPayment("check");
        router.push("/bookings/" + current.booking.id + "?live=1");
        return "confirmed";
      }
      if (result.booking?.status === "HOLD_EXPIRED") {
        clearPendingPayment(current.paymentIntent?.merchantTxnId);
        setPayment("expired");
        return "expired";
      }
      if (result.status === "FAILED") {
        clearPendingPayment(current.paymentIntent?.merchantTxnId);
        setPaymentFailureReason(
          "Payment was declined or expired. Check before retrying.",
        );
        setPayment("failed");
        return "failed";
      }
      setPayment(quickCheck ? "dismissed" : "verify_failed");
      return "unresolved";
    } catch (err) {
      setError(err);
      setPayment("verify_failed");
      return "unresolved";
    }
  }

  async function launch(
    current: Order,
    redirectTarget: "_modal" | "_self" = "_modal",
  ) {
    if (!current.paymentIntent) {
      void client.invalidateQueries({ queryKey: ["session"] });
      setPayment("check");
      router.push("/bookings/" + current.booking.id + "?live=1");
      return;
    }
    if (isHoldExpired(current.expiresAt)) {
      clearPendingPayment(current.paymentIntent.merchantTxnId);
      setPayment("expired");
      setError(
        new Error(
          "The seat hold has expired. Please start a new seat selection.",
        ),
      );
      return;
    }

    setPaymentFailureReason("");
    setPayment("gateway");
    try {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
      const outcome = await openCashfreeCheckout(
        current.paymentIntent,
        {
          kind: "booking",
          bookingId: current.booking.id,
        },
        { redirectTarget },
      );

      if (outcome.outcome === "redirected") {
        await verifyOrder(current, false);
        return;
      }
      if (outcome.outcome === "completed") {
        await verifyOrder(current, false);
        return;
      }
      if (outcome.outcome === "error") {
        const status = await verifyOrder(current, true);
        if (status === "confirmed" || status === "expired") {
          return;
        }
        setPaymentFailureReason(
          outcome.message ||
            "Payment did not complete. Check booking status before retrying.",
        );
        setPayment("failed");
        return;
      }
      await verifyOrder(current, true);
    } catch (err) {
      setError(err);
      setPaymentFailureReason(
        err instanceof Error && err.message
          ? err.message
          : "Could not open Cashfree checkout. Check your connection and retry.",
      );
      setPayment("failed");
    }
  }

  async function launchQr(current: Order) {
    if (!current.paymentIntent) {
      await launch(current, "_modal");
      return;
    }
    if (isHoldExpired(current.expiresAt)) {
      clearPendingPayment(current.paymentIntent.merchantTxnId);
      setPayment("expired");
      setError(
        new Error(
          "The seat hold has expired. Please start a new seat selection.",
        ),
      );
      return;
    }
    setPaymentFailureReason("");
    setPayment("starting");
    setError(undefined);
    try {
      const qr = await requestDynamicUpiQr({
        kind: "booking",
        bookingId: current.booking.id,
        merchantTxnId: current.paymentIntent.merchantTxnId,
        gatewayOrderId: current.paymentIntent.gatewayOrderId,
      });
      setQrTarget({
        kind: "booking",
        title: t("Scan & Pay via UPI QR", "UPI QR से स्कैन और भुगतान करें"),
        subtitle: `${trip.from} → ${trip.to} · ${bus.CompanyName}`,
        qrCode: qr.qrCode,
        amount: qr.amount,
        merchantTxnId: qr.merchantTxnId,
        gatewayOrderId: qr.gatewayOrderId,
        bookingId: current.booking.id,
        expiresAt: qr.expiresAt ?? current.expiresAt,
      });
      setPayment("gateway");
    } catch (err) {
      setError(err);
      setPaymentFailureReason(
        err instanceof Error && err.message
          ? err.message
          : "Could not generate UPI QR code. Try Cashfree checkout instead.",
      );
      setPayment("failed");
    }
  }

  // Step 2 ("Continue booking") -> POST /holds -> opens Step 3 (Payments Screen)
  async function reserveAndProceedToPayment(data: ContactData) {
    if (
      active.current ||
      !pickup ||
      !dropoff ||
      !selected.length ||
      uncertain
    ) {
      return;
    }
    active.current = true;
    setHoldBusy(true);
    setError(undefined);
    setContactData(data);

    try {
      const signature = [
        bus.RouteBusId,
        trip.journeyDate,
        pickup.PickupCode,
        dropoff.DropoffCode,
        selected
          .map((s) => s.seat_no)
          .sort()
          .join(","),
        data.phone,
        data.email,
        data.passengers.map((p) => `${p.name}:${p.age}:${p.gender}`).join(","),
      ].join("|");

      const uuid = () =>
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

      if (!attemptKeys.current || attemptKeys.current.signature !== signature) {
        attemptKeys.current = {
          signature,
          holdKey: uuid(),
          sessionKey: uuid(),
        };
      }

      const reserved =
        hold &&
        !isHoldExpired(hold.expiresAt) &&
        attemptKeys.current.signature === signature
          ? hold
          : await holdSelectedSeats(
              trip,
              bus,
              pickup,
              dropoff,
              selected,
              data,
              { holdKey: attemptKeys.current.holdKey },
            );

      setHold(reserved);
      setPayment("idle");
      setStep(3);
    } catch (err) {
      const unknown = err instanceof ApiError && err.uncertain;
      if (err instanceof ApiError && err.status === 401) {
        void session.refetch();
      } else if (!(err instanceof ApiError && err.retryable)) {
        attemptKeys.current = null;
      }
      setUncertain(unknown);
      setError(err);
      if (unknown) {
        void client.invalidateQueries({ queryKey: ["session", "bookings"] });
      }
    } finally {
      setHoldBusy(false);
      active.current = false;
    }
  }

  // Step 3 (Payments Screen "Pay ₹...") -> POST /bookings/checkout-session -> Cashfree
  async function executePaymentCheckout(opts: {
    paymentMode: PaymentMode;
    upiFlow?: "intent" | "collect" | "qr";
    couponCode: string;
    useWallet: boolean;
    expectedPayable: number;
  }) {
    if (
      active.current ||
      !hold ||
      !contactData ||
      !pickup ||
      !dropoff ||
      !selected.length ||
      uncertain
    ) {
      return;
    }
    if (order) {
      if (opts.upiFlow === "qr") {
        await launchQr(order);
        return;
      }
      await launch(order, "_modal");
      return;
    }
    if (isHoldExpired(hold.expiresAt)) {
      setPayment("expired");
      return;
    }
    active.current = true;
    setPayment("starting");
    setError(undefined);

    try {
      const uuid = () =>
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

      const sessionKey = attemptKeys.current?.sessionKey || uuid();
      const updatedContact: ContactData = {
        ...contactData,
        couponCode: opts.couponCode,
        useWallet: opts.useWallet,
      };
      setContactData(updatedContact);

      const current = await createCheckoutSessionForHold(
        hold,
        trip,
        bus,
        pickup,
        dropoff,
        selected,
        updatedContact,
        {
          expectedPayable: opts.expectedPayable,
          sessionKey,
          paymentMode: opts.paymentMode,
          couponCode: opts.couponCode,
          useWallet: opts.useWallet,
        },
      );
      setOrder(current);
      if (opts.upiFlow === "qr" && opts.expectedPayable > 0 && current.paymentIntent) {
        await launchQr(current);
      } else {
        await launch(current, "_modal");
      }
    } catch (err) {
      const unknown = err instanceof ApiError && err.uncertain;
      if (err instanceof ApiError && err.status === 401) {
        void session.refetch();
      }
      setUncertain(unknown);
      setError(err);
      setPayment("idle");
      if (unknown) {
        void client.invalidateQueries({ queryKey: ["session", "bookings"] });
      }
    } finally {
      active.current = false;
    }
  }

  function resetExpiredSeatSelection() {
    setOrder(undefined);
    setQrTarget(null);
    setHold(null);
    setPayment("idle");
    setError(undefined);
    setSelected([]);
    setStep(0);
    void seatQuery.refetch();
  }

  function renderInfoSections() {
    return (
      <>
        <section data-info-section="highlights" className="rb-info-section">
          <h4 className="rb-info-sec-title">
            {t("Why book this bus?", "यह बस क्यों चुनें?")}
          </h4>
          <div className="rb-why-grid">
            {bus.IsGPS && (
              <div className="rb-why-card">
                <Navigation size={16} aria-hidden />
                <div>
                  <strong>{t("Live tracking", "लाइव ट्रैकिंग")}</strong>
                  <small>{t("GPS enabled coach", "GPS बस लोकेशन")}</small>
                </div>
              </div>
            )}
            <div className="rb-why-card">
              <ShieldCheck size={16} aria-hidden />
              <div>
                <strong>
                  {bus.NonRefundable
                    ? t("Verified fare", "सत्यापित किराया")
                    : t("Cancellable fare", "रद्दीकरण योग्य")}
                </strong>
                <small>{t("Instant PDF & SMS ticket", "तुरंत ई-टिकट")}</small>
              </div>
            </div>
            <div className="rb-why-card">
              <Sparkles size={16} aria-hidden />
              <div>
                <strong>
                  {bus.IsAC
                    ? t("Air conditioned", "एसी कोच")
                    : t("Comfortable seating", "आरामदायक सीट")}
                </strong>
                <small>{bus.BusTypeName}</small>
              </div>
            </div>
            {bus.IsFlexi && (
              <div className="rb-why-card">
                <Clock size={16} aria-hidden />
                <div>
                  <strong>{t("Flexi ticket", "फ्लेक्सी टिकट")}</strong>
                  <small>{t("Schedule support", "आसान बदलाव")}</small>
                </div>
              </div>
            )}
          </div>
        </section>

        <section data-info-section="route" className="rb-info-section">
          <h4 className="rb-info-sec-title">
            <Route size={15} aria-hidden /> {t("Bus route", "बस रूट")}
          </h4>
          <div className="rb-route-card-inner">
            <div className="rb-route-stops-pill">
              <strong>
                {trip.from} ({departureTime(bus.DepartureTime)})
              </strong>
              <span className="rb-route-line" aria-hidden />
              <small className="muted">
                {formatDuration(
                  bus.DepartureTime,
                  bus.ArrivalTime,
                  bus.Duration,
                )}
              </small>
              <span className="rb-route-line" aria-hidden />
              <strong>
                {trip.to} ({departureTime(bus.ArrivalTime)})
              </strong>
            </div>
            <p className="muted rb-route-sub">
              {pick.length} {t("boarding points", "बोर्डिंग पॉइंट")} ·{" "}
              {drop.length} {t("dropping points", "ड्रॉपिंग पॉइंट")}
            </p>
            {(() => {
              const rawScore = seatQuery.data?.SuretyScore ?? bus.SuretyScore;
              if (!rawScore || rawScore <= 0) return null;
              const pct = Math.min(
                100,
                Math.max(
                  0,
                  Math.round(rawScore <= 5 ? rawScore * 20 : rawScore),
                ),
              );
              const r = 24;
              const circ = 2 * Math.PI * r;
              const offset = circ - (pct / 100) * circ;
              return (
                <div className="rb-gauge-row">
                  <svg
                    width="60"
                    height="60"
                    viewBox="0 0 60 60"
                    className="rb-gauge-svg"
                    aria-hidden
                  >
                    <circle
                      cx="30"
                      cy="30"
                      r={r}
                      fill="none"
                      stroke="var(--border)"
                      strokeWidth="5"
                    />
                    <circle
                      cx="30"
                      cy="30"
                      r={r}
                      fill="none"
                      stroke="#12995d"
                      strokeWidth="5"
                      strokeLinecap="round"
                      strokeDasharray={circ}
                      strokeDashoffset={offset}
                      transform="rotate(-90 30 30)"
                    />
                    <text
                      x="30"
                      y="34"
                      textAnchor="middle"
                      fontSize="12"
                      fontWeight="800"
                      fill="currentColor"
                    >
                      {pct}%
                    </text>
                  </svg>
                  <div>
                    <strong>
                      {t("Service reliability score", "सेवा विश्वसनीयता")}
                    </strong>
                    <small className="muted">
                      {t(
                        "Live operator rating from supplier telemetry",
                        "ऑपरेटर प्रदर्शन स्कोर",
                      )}
                    </small>
                  </div>
                </div>
              );
            })()}
          </div>
        </section>

        <section data-info-section="boarding" className="rb-info-section">
          <div className="rb-info-sec-head">
            <h4 className="rb-info-sec-title">
              <MapPin size={15} aria-hidden />{" "}
              {t("Boarding point", "बोर्डिंग पॉइंट")} ({pick.length})
            </h4>
          </div>
          <ul className="rb-stop-timeline">
            {(showAllBoarding ? pick : pick.slice(0, 3)).map((p) => (
              <li key={p.PickupCode}>
                <strong className="rb-tl-time">
                  {departureTime(p.PickupTime)}
                </strong>
                <span className="rb-tl-dot" aria-hidden />
                <div>
                  <strong>{p.PickupName}</strong>
                  {(p.Address || p.Landmark) && (
                    <small className="muted">{p.Address || p.Landmark}</small>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {pick.length > 3 && (
            <button
              type="button"
              className="rb-view-all-link"
              aria-expanded={showAllBoarding}
              onClick={() => setShowAllBoarding((v) => !v)}
            >
              {showAllBoarding ? (
                <>
                  <span>{t("Show fewer boarding points", "कम दिखाएँ")}</span>
                  <ChevronUp size={15} aria-hidden />
                </>
              ) : (
                <>
                  <span>
                    {t(
                      `View all ${pick.length} boarding points`,
                      `सभी ${pick.length} बोर्डिंग पॉइंट देखें`,
                    )}
                  </span>
                  <ChevronDown size={15} aria-hidden />
                </>
              )}
            </button>
          )}
        </section>

        <section data-info-section="dropping" className="rb-info-section">
          <div className="rb-info-sec-head">
            <h4 className="rb-info-sec-title">
              <MapPin size={15} aria-hidden />{" "}
              {t("Dropping point", "ड्रॉपिंग पॉइंट")} ({drop.length})
            </h4>
          </div>
          <ul className="rb-stop-timeline">
            {(showAllDropping ? drop : drop.slice(0, 3)).map((d) => (
              <li key={d.DropoffCode}>
                <strong className="rb-tl-time">
                  {departureTime(d.DropoffTime)}
                </strong>
                <span className="rb-tl-dot rb-tl-dot-drop" aria-hidden />
                <div>
                  <strong>{d.DropoffName}</strong>
                  {(d.Address || d.Landmark) && (
                    <small className="muted">{d.Address || d.Landmark}</small>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {drop.length > 3 && (
            <button
              type="button"
              className="rb-view-all-link"
              aria-expanded={showAllDropping}
              onClick={() => setShowAllDropping((v) => !v)}
            >
              {showAllDropping ? (
                <>
                  <span>{t("Show fewer dropping points", "कम दिखाएँ")}</span>
                  <ChevronUp size={15} aria-hidden />
                </>
              ) : (
                <>
                  <span>
                    {t(
                      `View all ${drop.length} dropping points`,
                      `सभी ${drop.length} ड्रॉपिंग पॉइंट देखें`,
                    )}
                  </span>
                  <ChevronDown size={15} aria-hidden />
                </>
              )}
            </button>
          )}
        </section>

        <section data-info-section="amenities" className="rb-info-section">
          <h4 className="rb-info-sec-title">
            <Wifi size={15} aria-hidden /> {t("Amenities", "सुविधाएँ")}
          </h4>
          {bus.Amenities?.length ? (
            <div className="rb-chip-wrap">
              {bus.Amenities.map((a) => (
                <span key={a} className="rb-mini-chip">
                  <Wifi size={11} aria-hidden /> {a}
                </span>
              ))}
            </div>
          ) : (
            <p className="muted">
              {t("Standard coach facilities.", "मानक बस सुविधाएँ।")}
            </p>
          )}
        </section>

        <section data-info-section="cancel" className="rb-info-section">
          <h4 className="rb-info-sec-title">
            <ShieldCheck size={15} aria-hidden />{" "}
            {t("Cancellation policy", "रद्दीकरण नीति")}
          </h4>
          {seatQuery.data?.NonRefundable || bus.NonRefundable ? (
            <p className="muted">
              {t("Non-refundable bus ticket.", "यह टिकट नॉन-रिफंडेबल है।")}
            </p>
          ) : policy?.length ? (
            <table className="rb-policy-table">
              <thead>
                <tr>
                  <th>{t("Cancellation time", "समय सीमा")}</th>
                  <th>{t("Deduction", "शुल्क")}</th>
                </tr>
              </thead>
              <tbody>
                {policy.map((slab, idx) => (
                  <tr key={idx}>
                    <td>
                      {slab.Mins !== undefined && slab.Mins > 0
                        ? `${Math.round(slab.Mins / 60)}h+ before departure`
                        : "Before departure"}
                    </td>
                    <td>
                      <strong>
                        {slab.Pct !== undefined
                          ? `${slab.Pct}%`
                          : slab.Amt !== undefined
                            ? fare(slab.Amt)
                            : "—"}
                      </strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted">
              {t(
                "Operator refund slabs are verified live at cancellation time.",
                "रद्दीकरण के समय लाइव रिफंड लागू होता है।",
              )}
            </p>
          )}
        </section>
      </>
    );
  }

  return (
    <Dialog.Root
      open
      modal={payment !== "gateway"}
      onOpenChange={(open) => {
        if (open || busy || payment === "gateway") return;
        if (
          order &&
          (payment === "verify_failed" ||
            payment === "dismissed" ||
            payment === "failed") &&
          typeof window !== "undefined" &&
          !window.confirm(
            t(
              "Your payment checkout is still active. Close anyway? You can always check status in Bookings.",
              "आपका भुगतान अभी सक्रिय है। क्या आप वाकई बंद करना चाहते हैं?",
            ),
          )
        ) {
          return;
        }
        cleanupCashfreeOverlays();
        onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay
          className="dialog-overlay"
          hidden={payment === "gateway"}
        />
        <Dialog.Content
          className={step === 3 ? "seat-dialog rbp-mode" : "seat-dialog"}
          onEscapeKeyDown={(event) => {
            if (busy || payment === "gateway") event.preventDefault();
          }}
          onInteractOutside={(event) => event.preventDefault()}
        >
          {step < 3 && (
            <>
              <div className="dialog-header">
                <div className="rb-drawer-title-left">
                  <Dialog.Close asChild>
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={busy}
                      aria-label="Close seat selection"
                    >
                      <X aria-hidden size={20} />
                    </button>
                  </Dialog.Close>
                  <div className="dialog-title-wrap">
                    <Dialog.Title>
                      {trip.from} <span className="route-dash">→</span>{" "}
                      {trip.to}
                    </Dialog.Title>
                    <Dialog.Description>
                      {bus.CompanyName} · {dateLabel(trip.journeyDate)} ·{" "}
                      {departureTime(bus.DepartureTime)} (
                      {formatDuration(
                        bus.DepartureTime,
                        bus.ArrivalTime,
                        bus.Duration,
                      )}
                      )
                    </Dialog.Description>
                  </div>
                </div>
                {bus.IsPremium && (
                  <span className="rb-badge primo">
                    <Sparkles size={12} aria-hidden /> Primo
                  </span>
                )}
              </div>

              <ol className="checkout-steps">
                {[
                  t("1. Select seats", "1. सीटें चुनें"),
                  t("2. Board/Drop point", "2. चढ़ना और उतरना"),
                  t("3. Passenger Info", "3. यात्री जानकारी"),
                ].map((label, index) => {
                  const completed = step > index;
                  const reachable = index < step && !order && !busy;
                  return (
                    <li
                      key={label}
                      aria-current={step === index ? "step" : undefined}
                      data-completed={completed ? "true" : undefined}
                    >
                      {reachable ? (
                        <button
                          type="button"
                          className="rb-step-btn"
                          onClick={() => move(index as 0 | 1 | 2)}
                        >
                          {completed && (
                            <span className="rb-step-check" aria-hidden>
                              <Check size={12} />
                            </span>
                          )}
                          <span>{label}</span>
                        </button>
                      ) : (
                        <span className="rb-step-label">
                          {completed && (
                            <span className="rb-step-check" aria-hidden>
                              <Check size={12} />
                            </span>
                          )}
                          <span>{label}</span>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>
            </>
          )}

          {step === 3 &&
          hold &&
          contactData &&
          pickup &&
          dropoff &&
          session.data ? (
            <>
              <Dialog.Title className="sr-only">
                {t("Payments", "भुगतान")} · {trip.from} to {trip.to}
              </Dialog.Title>
              <Dialog.Description className="sr-only">
                {t(
                  "Review final fare including taxes and complete payment.",
                  "कर सहित अंतिम किराया देखें और भुगतान पूरा करें।",
                )}
              </Dialog.Description>
              <PaymentScreen
                bus={bus}
                trip={trip}
                seats={selected}
                pickup={pickup}
                dropoff={dropoff}
                contactData={contactData}
                hold={hold}
                account={session.data}
                order={order}
                payment={effectivePayment}
                paymentFailureReason={paymentFailureReason}
                error={error}
                uncertain={uncertain}
                holdSecondsLeft={holdSecondsLeft}
                onBackToPassengers={() => move(2)}
                onPayWithMode={executePaymentCheckout}
                onStartQr={order ? () => launchQr(order) : undefined}
                onRetryOrder={(target = "_modal") => {
                  if (!order) return Promise.resolve();
                  setError(undefined);
                  return launch(order, target);
                }}
                onVerifyOrder={() =>
                  order ? verifyOrder(order, false) : Promise.resolve()
                }
                onResetExpired={resetExpiredSeatSelection}
              />
              <UpiQrPaymentModal
                target={qrTarget}
                onClose={() => {
                  setQrTarget(null);
                  if (order) {
                    void verifyOrder(order, true);
                  }
                }}
                onVerified={() => {
                  clearPendingPayment(order?.paymentIntent?.merchantTxnId);
                  setQrTarget(null);
                  setPayment("check");
                  if (order) {
                    router.push("/bookings/" + order.booking.id + "?live=1");
                  }
                }}
                onFallbackCheckout={
                  order
                    ? () => {
                        setQrTarget(null);
                        void launch(order, "_modal");
                      }
                    : undefined
                }
                onExpired={() => {
                  clearPendingPayment(order?.paymentIntent?.merchantTxnId);
                  setQrTarget(null);
                  setPayment("expired");
                }}
              />
            </>
          ) : (
            <div className="dialog-body">
              {step === 0 && (
                <div className="rb-seat-step-grid">
                  <div className="rb-seat-left stack">
                    <div className="rb-seat-intro">
                      <h2 ref={heading} tabIndex={-1}>
                        {t("Choose your seats", "अपनी सीटें चुनें")}
                      </h2>
                      <p className="muted">
                        {t(
                          "Select up to six seats. Seat colours show available and gender-specific berths.",
                          "अधिकतम छह सीटें चुनें।",
                        )}
                      </p>
                    </div>
                    {seatQuery.isPending && (
                      <SeatChartSkeleton label="Loading seat chart" />
                    )}
                    {seatQuery.isError && (
                      <Problem
                        error={seatQuery.error}
                        retry={() => void seatQuery.refetch()}
                      />
                    )}
                    {seatQuery.data &&
                      !seatQuery.data.Layout.some(available) && (
                        <Empty title="No seats available">
                          Choose another bus to continue.
                        </Empty>
                      )}
                    {seatQuery.data && (
                      <>
                        <SeatMap
                          seats={seatQuery.data.Layout}
                          selected={selected}
                          toggle={select}
                        />
                        <div className="rb-seat-legend-table">
                          <h4>{t("Know your seat types", "सीट प्रकार जानें")}</h4>
                          <div className="seat-legend">
                            <span data-legend="available">
                              {t("Available", "उपलब्ध")}
                            </span>
                            <span data-legend="selected">
                              {t("Selected", "चयनित")}
                            </span>
                            <span data-legend="women">
                              {t("Women only", "केवल महिला")}
                            </span>
                            <span data-legend="men">
                              {t("Men only", "केवल पुरुष")}
                            </span>
                            <span data-legend="sold">
                              {t("Sold", "बिक चुकी")}
                            </span>
                          </div>
                        </div>
                      </>
                    )}
                    {seatMessage && (
                      <p role="status" className="field-error">
                        {seatMessage}
                      </p>
                    )}

                    {/* Mobile Bus Details Peek Card (RedBus mobile drawer experience) */}
                    <div className="rb-mobile-bus-peek">
                      <button
                        type="button"
                        className="rb-peek-drag-btn"
                        onClick={() => {
                          setInfoTab("highlights");
                          setMobileBusSheetOpen(true);
                        }}
                      >
                        <span className="rb-peek-handle" aria-hidden />
                        <div className="rb-peek-head">
                          <div className="rb-peek-title">
                            {bus.IsPremium && (
                              <span className="rb-badge primo">
                                <Sparkles size={10} aria-hidden /> Primo
                              </span>
                            )}
                            <strong>{bus.CompanyName}</strong>
                            <small className="muted">
                              {departureTime(bus.DepartureTime)} –{" "}
                              {departureTime(bus.ArrivalTime)} ·{" "}
                              {dateLabel(trip.journeyDate)}
                            </small>
                          </div>
                          {rating && (
                            <span className="rb-rating-badge-dual">
                              <span className="rb-rating-top">
                                <Star
                                  size={11}
                                  fill="currentColor"
                                  aria-hidden
                                />
                                {rating}
                              </span>
                              <span className="rb-rating-sub">
                                {Math.round(bus.SuretyScore!)}%
                              </span>
                            </span>
                          )}
                        </div>
                      </button>
                      <div className="rb-peek-pills">
                        {(
                          [
                            [
                              "cancel",
                              t("Cancellation policy", "रद्दीकरण नीति"),
                            ],
                            ["route", t("Bus route", "बस रूट")],
                            ["boarding", t("Boarding points", "बोर्डिंग पॉइंट")],
                            ["dropping", t("Dropping points", "ड्रॉपिंग पॉइंट")],
                            ["amenities", t("Amenities", "सुविधाएँ")],
                          ] as const
                        ).map(([tabKey, label]) => (
                          <button
                            key={tabKey}
                            type="button"
                            className="rb-peek-pill"
                            onClick={() => {
                              setInfoTab(tabKey);
                              setMobileBusSheetOpen(true);
                              requestAnimationFrame(() =>
                                scrollToInfoSection(tabKey, true),
                              );
                            }}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Desktop Right Sticky ScrollSpy Bus Details */}
                  <aside className="rb-seat-right">
                    <div className="rb-seat-info-card">
                      <div className="rb-seat-info-head">
                        <div>
                          <div className="rb-chip-wrap">
                            {bus.IsPremium && (
                              <span className="rb-badge primo">
                                <Sparkles size={11} aria-hidden /> Primo
                              </span>
                            )}
                            {bus.MTicket && (
                              <span className="rb-badge muted-badge">
                                <Ticket size={11} aria-hidden /> M-Ticket
                              </span>
                            )}
                          </div>
                          <h3>{bus.CompanyName}</h3>
                          <p className="muted">
                            {departureTime(bus.DepartureTime)} –{" "}
                            {departureTime(bus.ArrivalTime)} ·{" "}
                            {dateLabel(trip.journeyDate)} · {bus.BusTypeName}
                          </p>
                        </div>
                      </div>

                      <div className="rb-info-tabs" role="tablist">
                        {(
                          [
                            ["highlights", t("Why book?", "मुख्य बातें")],
                            ["route", t("Bus route", "बस रूट")],
                            ["boarding", t("Boarding point", "बोर्डिंग")],
                            ["dropping", t("Dropping point", "ड्रॉपिंग")],
                            ["amenities", t("Amenities", "सुविधाएँ")],
                            ["cancel", t("Cancellation", "रद्दीकरण")],
                          ] as const
                        ).map(([tabKey, label]) => (
                          <button
                            key={tabKey}
                            type="button"
                            role="tab"
                            aria-label={label}
                            aria-selected={infoTab === tabKey}
                            className={
                              infoTab === tabKey
                                ? "rb-info-tab active"
                                : "rb-info-tab"
                            }
                            onClick={() => scrollToInfoSection(tabKey, false)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      <div
                        ref={infoScrollRef}
                        onScroll={() => handleInfoScroll(false)}
                        className="rb-seat-info-scroll"
                      >
                        {renderInfoSections()}
                      </div>
                    </div>
                  </aside>
                </div>
              )}

              {step === 1 && (
                <div className="stack">
                  <div className="rb-stops-head">
                    <div>
                      <h2 ref={heading} tabIndex={-1}>
                        {t("Choose your stops", "अपने स्टॉप चुनें")}
                      </h2>
                      {(!pickup || !dropoff) && (
                        <p className="muted">
                          {t(
                            "Select both a boarding point and a dropping point to proceed.",
                            "आगे बढ़ने के लिए बोर्डिंग और ड्रॉपिंग पॉइंट चुनें।",
                          )}
                        </p>
                      )}
                    </div>
                    <div className="rb-stop-search">
                      <Search size={15} aria-hidden />
                      <input
                        value={stopFilter}
                        onChange={(e) => setStopFilter(e.target.value)}
                        placeholder={t(
                          "Search boarding or dropping point…",
                          "बोर्डिंग या ड्रॉपिंग स्टॉप खोजें…",
                        )}
                      />
                    </div>
                  </div>
                  <div className="two-cols stops">
                    <fieldset className="rb-stop-acc">
                      <legend className="sr-only">
                        {t("Boarding point", "चढ़ने का स्थान")}
                      </legend>
                      <button
                        type="button"
                        className="rb-stop-acc-trigger"
                        aria-expanded={mobileStopPanel !== "dropping"}
                        onClick={() =>
                          setMobileStopPanel((curr) =>
                            curr === "boarding" ? "both" : "boarding",
                          )
                        }
                      >
                        <div>
                          <strong>{t("Boarding point", "चढ़ने का स्थान")}</strong>
                          <small className="muted">
                            {pickup
                              ? `${departureTime(pickup.PickupTime)} · ${pickup.PickupName}`
                              : t("Select boarding point", "बोर्डिंग पॉइंट चुनें")}
                          </small>
                        </div>
                        <ChevronDown
                          size={16}
                          aria-hidden
                          className={
                            mobileStopPanel !== "dropping"
                              ? "rotated"
                              : undefined
                          }
                        />
                      </button>
                      <div
                        className={
                          mobileStopPanel === "dropping"
                            ? "rb-stop-acc-body collapsed"
                            : "rb-stop-acc-body"
                        }
                      >
                        {filteredPick.length ? (
                          filteredPick.map((point) => {
                            const pDay = travelDay(point.PickupTime);
                            const isNextDay = Boolean(
                              pDay && depDay && pDay !== depDay,
                            );
                            return (
                              <label
                                className={
                                  effectiveBoarding === point.PickupCode
                                    ? "stop active"
                                    : "stop"
                                }
                                key={point.PickupCode}
                              >
                                <div className="stop-time-col">
                                  <strong>
                                    {departureTime(point.PickupTime)}
                                  </strong>
                                  {isNextDay && pDay && (
                                    <small className="stop-next-day">
                                      {shortDateLabel(pDay)}
                                    </small>
                                  )}
                                </div>
                                <span className="stop-info-col">
                                  <strong>{point.PickupName}</strong>
                                  <small>
                                    {[
                                      point.Address,
                                      point.Landmark,
                                      point.Contact,
                                    ]
                                      .filter(Boolean)
                                      .join(" · ") ||
                                      t("Main stop", "मुख्य स्टॉप")}
                                  </small>
                                </span>
                                <input
                                  type="radio"
                                  name="boarding"
                                  checked={
                                    effectiveBoarding === point.PickupCode
                                  }
                                  onChange={() => {
                                    setHold(null);
                                    setBoarding(point.PickupCode);
                                    if (!effectiveDropping) {
                                      setMobileStopPanel("dropping");
                                    }
                                  }}
                                />
                              </label>
                            );
                          })
                        ) : (
                          <p className="muted">
                            {t(
                              "No matching boarding points.",
                              "कोई बोर्डिंग पॉइंट नहीं मिला।",
                            )}
                          </p>
                        )}
                      </div>
                    </fieldset>
                    <fieldset className="rb-stop-acc">
                      <legend className="sr-only">
                        {t("Dropping point", "उतरने का स्थान")}
                      </legend>
                      <button
                        type="button"
                        className="rb-stop-acc-trigger"
                        aria-expanded={mobileStopPanel !== "boarding"}
                        onClick={() =>
                          setMobileStopPanel((curr) =>
                            curr === "dropping" ? "both" : "dropping",
                          )
                        }
                      >
                        <div>
                          <strong>{t("Dropping point", "उतरने का स्थान")}</strong>
                          <small className="muted">
                            {dropoff
                              ? `${departureTime(dropoff.DropoffTime)} · ${dropoff.DropoffName}`
                              : t("Select dropping point", "ड्रॉपिंग पॉइंट चुनें")}
                          </small>
                        </div>
                        <ChevronDown
                          size={16}
                          aria-hidden
                          className={
                            mobileStopPanel !== "boarding"
                              ? "rotated"
                              : undefined
                          }
                        />
                      </button>
                      <div
                        className={
                          mobileStopPanel === "boarding"
                            ? "rb-stop-acc-body collapsed"
                            : "rb-stop-acc-body"
                        }
                      >
                        {filteredDrop.length ? (
                          filteredDrop.map((point) => {
                            const dDay = travelDay(point.DropoffTime);
                            const isNextDay = Boolean(
                              dDay && depDay && dDay !== depDay,
                            );
                            return (
                              <label
                                className={
                                  effectiveDropping === point.DropoffCode
                                    ? "stop active"
                                    : "stop"
                                }
                                key={point.DropoffCode}
                              >
                                <div className="stop-time-col">
                                  <strong>
                                    {departureTime(point.DropoffTime)}
                                  </strong>
                                  {isNextDay && dDay && (
                                    <small className="stop-next-day">
                                      {shortDateLabel(dDay)}
                                    </small>
                                  )}
                                </div>
                                <span className="stop-info-col">
                                  <strong>{point.DropoffName}</strong>
                                  <small>
                                    {[
                                      point.Address,
                                      point.Landmark,
                                      point.Contact,
                                    ]
                                      .filter(Boolean)
                                      .join(" · ") ||
                                      t("Main stop", "मुख्य स्टॉप")}
                                  </small>
                                </span>
                                <input
                                  type="radio"
                                  name="dropping"
                                  checked={
                                    effectiveDropping === point.DropoffCode
                                  }
                                  onChange={() => {
                                    setHold(null);
                                    setDropping(point.DropoffCode);
                                  }}
                                />
                              </label>
                            );
                          })
                        ) : (
                          <p className="muted">
                            {t(
                              "No matching dropping points.",
                              "कोई ड्रॉपिंग पॉइंट नहीं मिला।",
                            )}
                          </p>
                        )}
                      </div>
                    </fieldset>
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="rb-checkout-step-grid">
                  <div className="stack">
                    <h2 ref={heading} tabIndex={-1}>
                      {t("Passenger information", "यात्री जानकारी")}
                    </h2>

                    <div className="rb-mobile-trip-summary">
                      <div className="rb-mobile-trip-top">
                        <div>
                          <strong>{bus.CompanyName}</strong>
                          <small className="muted">
                            {pickup
                              ? departureTime(pickup.PickupTime)
                              : departureTime(bus.DepartureTime)}{" "}
                            {pickup?.PickupName || trip.from} →{" "}
                            {dropoff
                              ? departureTime(dropoff.DropoffTime)
                              : departureTime(bus.ArrivalTime)}{" "}
                            {dropoff?.DropoffName || trip.to}
                          </small>
                        </div>
                        <button
                          type="button"
                          className="rb-link-cta"
                          onClick={() => setMobileTripOpen((v) => !v)}
                        >
                          {mobileTripOpen
                            ? t("Hide", "छुपाएँ")
                            : t("View details", "विवरण")}
                        </button>
                      </div>
                      {mobileTripOpen && (
                        <div className="rb-mobile-trip-extra">
                          <span>
                            {selected.length}{" "}
                            {selected.length === 1 ? "seat" : "seats"} (
                            {selected.map((s) => s.seat_no).join(", ")})
                          </span>
                          <span>{bus.BusTypeName}</span>
                        </div>
                      )}
                    </div>

                    {session.isPending && (
                      <Skeleton label="Checking your session" rows={1} />
                    )}
                    {session.isError &&
                      (isSignedOut(session.error) ? (
                        <SignIn />
                      ) : (
                        <Problem
                          error={session.error}
                          retry={() => void session.refetch()}
                        />
                      ))}
                    {session.data && (
                      <CheckoutForm
                        bus={bus}
                        seats={selected}
                        account={session.data}
                        initialValues={contactData}
                        submit={reserveAndProceedToPayment}
                        disabled={busy || uncertain}
                      />
                    )}
                    {holdBusy && (
                      <p role="status" className="notice">
                        {t(
                          "Reserving your seats and calculating final fare…",
                          "आपकी सीटें आरक्षित की जा रही हैं और अंतिम किराया तैयार हो रहा है…",
                        )}
                      </p>
                    )}
                    {Boolean(error) && <Problem error={error} />}
                  </div>

                  {/* Desktop Right Sticky Trip Summary Card — Tax Excluded until next step */}
                  <aside className="rb-trip-summary">
                    <div className="rb-trip-card">
                      <h3>{bus.CompanyName}</h3>
                      <p className="muted">
                        {selected.length}{" "}
                        {selected.length === 1 ? "seat" : "seats"} ·{" "}
                        {bus.BusTypeName}
                      </p>
                      <div className="rb-trip-timeline">
                        <div>
                          <strong>
                            {pickup
                              ? departureTime(pickup.PickupTime)
                              : departureTime(bus.DepartureTime)}
                          </strong>
                          <span>{pickup?.PickupName || trip.from}</span>
                        </div>
                        <small className="muted">
                          {formatDuration(
                            bus.DepartureTime,
                            bus.ArrivalTime,
                            bus.Duration,
                          )}
                        </small>
                        <div>
                          <strong>
                            {dropoff
                              ? departureTime(dropoff.DropoffTime)
                              : departureTime(bus.ArrivalTime)}
                          </strong>
                          <span>{dropoff?.DropoffName || trip.to}</span>
                        </div>
                      </div>
                      <div className="rb-seat-details-box">
                        <small className="muted">
                          {t("Seat details", "सीट विवरण")}
                        </small>
                        <div className="rb-seat-details-list">
                          {selected.map((s) => (
                            <div
                              key={s.seat_no}
                              className="rb-seat-detail-item"
                            >
                              <span>
                                Seat <strong>{s.seat_no}</strong> ·{" "}
                                {s.deck === 2
                                  ? t("Upper", "ऊपर")
                                  : t("Lower", "नीचे")}{" "}
                                {s.seat_type === 2
                                  ? t("Sleeper", "स्लीपर")
                                  : t("Seater", "सीटर")}
                              </span>
                              <strong>{fare(displaySeatFare(s))}</strong>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="rb-fare-breakup-mini">
                        <div className="rb-fare-total-line">
                          <div>
                            <strong>{t("Amount", "राशि")}</strong>
                            <small className="muted rb-tax-excl-sub">
                              {t("(Tax excluded)", "(कर रहित)")}
                            </small>
                          </div>
                          <strong>{fare(baseSum)}</strong>
                        </div>
                      </div>
                    </div>
                  </aside>
                </div>
              )}
            </div>
          )}

          {/* Price Breakup Modal for Steps 0, 1, 2 (Tax Excluded!) */}
          {step < 3 && selected.length > 0 && priceBreakupOpen && (
            <div
              className="rb-price-breakup-backdrop"
              onClick={() => setPriceBreakupOpen(false)}
            >
              <div
                className="rb-price-breakup-card"
                role="dialog"
                aria-modal="false"
                aria-label={t("Price breakup", "कीमत विवरण")}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="rb-price-breakup-head">
                  <div>
                    <h3>
                      <Receipt size={16} aria-hidden />{" "}
                      {t("Price breakup", "कीमत विवरण")}
                    </h3>
                    <small className="muted">
                      {t("Tax Excluded", "कर रहित")} · {selected.length}{" "}
                      {selected.length === 1
                        ? t("seat", "सीट")
                        : t("seats", "सीटें")}{" "}
                      ({selected.map((s) => s.seat_no).join(", ")})
                    </small>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Close price breakup"
                    onClick={() => setPriceBreakupOpen(false)}
                  >
                    <X size={16} aria-hidden />
                  </button>
                </div>
                {step === 2 && (
                  <div className="rb-tax-notice-pill">
                    {t(
                      "Taxes will be added in the next step",
                      "कर अगले चरण में जोड़े जाएंगे",
                    )}
                  </div>
                )}
                <div className="rb-price-breakup-rows">
                  {selected.map((s) => (
                    <div key={s.seat_no}>
                      <span>
                        Seat {s.seat_no}{" "}
                        <small className="muted">
                          ({s.deck === 2 ? "Upper" : "Lower"})
                        </small>
                      </span>
                      <span>{fare(displaySeatFare(s))}</span>
                    </div>
                  ))}
                  <div className="rb-price-breakup-total">
                    <div>
                      <strong>{t("Amount", "राशि")}</strong>
                      <small className="muted rb-tax-excl-sub">
                        {t("(Tax excluded)", "(कर रहित)")}
                      </small>
                    </div>
                    <strong>{fare(baseSum)}</strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Sticky Checkout Footer for Steps 0, 1, 2 (Tax Excluded!) */}
          {step < 3 && selected.length > 0 && (
            <div className="checkout-footer">
              {step === 2 && (
                <div className="rb-tax-notice-bar">
                  {t(
                    "Taxes will be added in the next step",
                    "कर अगले चरण में जोड़े जाएंगे",
                  )}
                </div>
              )}
              <div className="rb-floating-checkout-inner">
                {step > 0 && (
                  <button
                    type="button"
                    className="button secondary pill-btn rb-footer-back"
                    disabled={busy || uncertain}
                    onClick={() => move(step === 2 ? 1 : 0)}
                  >
                    <ArrowLeft size={15} aria-hidden />
                    <span>{t("Back", "वापस")}</span>
                  </button>
                )}
                <div aria-live="polite" className="rb-footer-fare">
                  <small>
                    {step === 2
                      ? t("Amount (Tax excluded)", "राशि (कर रहित)")
                      : `${selected.length} ${
                          selected.length === 1
                            ? t("seat", "सीट")
                            : t("seats", "सीटें")
                        } · ${selected.map((s) => s.seat_no).join(", ")}`}
                  </small>
                  <div className="rb-footer-amount-row">
                    <strong>{fare(baseSum)}</strong>
                    <button
                      type="button"
                      className="rb-breakup-trigger"
                      aria-expanded={priceBreakupOpen}
                      onClick={() => setPriceBreakupOpen((v) => !v)}
                    >
                      <Info size={13} aria-hidden />
                      <span>{t("Price breakup", "विवरण")}</span>
                      {priceBreakupOpen ? (
                        <ChevronDown size={13} aria-hidden />
                      ) : (
                        <ChevronUp size={13} aria-hidden />
                      )}
                    </button>
                  </div>
                </div>
                {step === 0 && (
                  <button
                    type="button"
                    className="button primary pill-btn rb-footer-next"
                    onClick={() => move(1)}
                  >
                    <span>
                      {t(
                        "Select boarding & dropping points",
                        "बोर्डिंग व ड्रॉपिंग पॉइंट चुनें",
                      )}
                    </span>
                    <ArrowRight size={15} aria-hidden />
                  </button>
                )}
                {step === 1 && (
                  <button
                    type="button"
                    className="button primary pill-btn rb-footer-next"
                    disabled={!pickup || !dropoff}
                    onClick={() => move(2)}
                  >
                    <span>{t("Continue", "आगे बढ़ें")}</span>
                    <ArrowRight size={15} aria-hidden />
                  </button>
                )}
                {step === 2 && session.data && (
                  <button
                    form="checkout-form"
                    type="submit"
                    className="button primary pill-btn rb-footer-next"
                    disabled={busy || uncertain}
                  >
                    <span>
                      {holdBusy
                        ? t("Reserving seats…", "सीटें आरक्षित…")
                        : t("Continue booking", "बुकिंग जारी रखें")}
                    </span>
                    <ArrowRight size={15} aria-hidden />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Mobile Bus Details Full Bottom Sheet */}
          <Dialog.Root
            open={mobileBusSheetOpen}
            onOpenChange={setMobileBusSheetOpen}
          >
            <Dialog.Portal>
              <Dialog.Overlay className="dialog-overlay" />
              <Dialog.Content
                className="rb-bottom-sheet rb-mobile-bus-sheet"
                aria-label={t("Bus details", "बस विवरण")}
              >
                <div className="rb-sheet-head">
                  <Dialog.Title>{bus.CompanyName}</Dialog.Title>
                  <Dialog.Close asChild>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={t("Close", "बंद करें")}
                    >
                      <X size={18} aria-hidden />
                    </button>
                  </Dialog.Close>
                </div>
                <div
                  className="rb-info-tabs rb-mobile-info-tabs"
                  role="tablist"
                >
                  {(
                    [
                      ["cancel", t("Cancellation", "रद्दीकरण")],
                      ["route", t("Bus route", "बस रूट")],
                      ["boarding", t("Boarding", "बोर्डिंग")],
                      ["dropping", t("Dropping", "ड्रॉपिंग")],
                      ["amenities", t("Amenities", "सुविधाएँ")],
                      ["highlights", t("Why book?", "मुख्य बातें")],
                    ] as const
                  ).map(([tabKey, label]) => (
                    <button
                      key={tabKey}
                      type="button"
                      role="tab"
                      aria-selected={infoTab === tabKey}
                      className={
                        infoTab === tabKey
                          ? "rb-info-tab active"
                          : "rb-info-tab"
                      }
                      onClick={() => scrollToInfoSection(tabKey, true)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div
                  ref={mobileInfoScrollRef}
                  onScroll={() => handleInfoScroll(true)}
                  className="rb-mobile-bus-sheet-body"
                >
                  {renderInfoSections()}
                </div>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

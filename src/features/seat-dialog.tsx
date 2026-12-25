"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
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
  Ticket,
  Wifi,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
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
  fare,
  formatDuration,
  journeyQuery,
  sumFares,
  type Journey,
} from "./journey";
import { isSignedOut, SignIn, useProfile } from "./auth";
import {
  cleanupCashfreeOverlays,
  clearPendingPayment,
  openCashfreeCheckout,
  preloadCashfreeSdk,
  resolveHostedCheckoutUrl,
} from "./cashfree";
import { CheckoutForm, type ContactData } from "./checkout-form";
import {
  createOrder,
  verifyOrderPayment,
  type Order,
} from "./checkout-requests";
import { SeatMap } from "./seat-map";

function isHoldExpired(expiresAt: string): boolean {
  return Date.parse(expiresAt) <= Date.now();
}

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
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [selected, setSelected] = useState<Seat[]>([]);
  const [boarding, setBoarding] = useState("");
  const [dropping, setDropping] = useState("");
  const [stopFilter, setStopFilter] = useState("");
  const [seatMessage, setSeatMessage] = useState("");
  const [infoTab, setInfoTab] = useState<
    "highlights" | "route" | "boarding" | "dropping" | "amenities" | "cancel"
  >("highlights");
  const [showAllBoarding, setShowAllBoarding] = useState(false);
  const [showAllDropping, setShowAllDropping] = useState(false);
  const [mobileStopPanel, setMobileStopPanel] = useState<
    "boarding" | "dropping" | "both"
  >("boarding");
  const [mobileTripOpen, setMobileTripOpen] = useState(false);
  const [priceBreakupOpen, setPriceBreakupOpen] = useState(false);
  const [pricing, setPricing] = useState<{
    totalFare: number;
    discount: number;
    walletUsed: number;
    payable: number;
  } | null>(null);
  const [order, setOrder] = useState<Order>();
  const [payment, setPayment] = useState<
    | "idle"
    | "starting"
    | "gateway"
    | "verifying"
    | "check"
    | "verify_failed"
    | "dismissed"
    | "failed"
    | "expired"
  >("idle");
  const [paymentFailureReason, setPaymentFailureReason] = useState<string>("");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [error, setError] = useState<unknown>();
  const [uncertain, setUncertain] = useState(false);
  const active = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const infoScrollRef = useRef<HTMLDivElement>(null);
  const secRefs = useRef<
    Partial<
      Record<
        | "highlights"
        | "route"
        | "boarding"
        | "dropping"
        | "amenities"
        | "cancel",
        HTMLElement | null
      >
    >
  >({});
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
  const busy = payment === "starting" || payment === "verifying";
  const cancelled = payment === "dismissed";
  const finished = payment === "check";
  const baseSum = sumFares(selected.map((seat) => seat.base_fare));
  const taxSum = sumFares(selected.map((seat) => seat.service_tax));
  const totalSum = sumFares(selected.map((seat) => seat.total_fare));
  const policy = seatQuery.data?.CancellationPolicy?.length
    ? seatQuery.data.CancellationPolicy
    : bus.CancellationPolicy;

  const maxAllowedSeats = Math.min(6, seatQuery.data?.MaxAllowedSeats ?? 6);
  const holdSecondsLeft =
    order?.expiresAt && Number.isFinite(Date.parse(order.expiresAt))
      ? Math.max(0, Math.floor((Date.parse(order.expiresAt) - nowMs) / 1000))
      : null;

  useEffect(() => {
    if (!order?.expiresAt) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [order?.expiresAt]);

  // Auto-reconcile if webhook confirms behind the scenes while modal sits on verify_failed/dismissed/failed.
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
    setSelected(
      exists
        ? selected.filter((item) => item.seat_no !== seat.seat_no)
        : [...selected, seat],
    );
  }

  function move(next: 0 | 1 | 2) {
    setPriceBreakupOpen(false);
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

  function scrollToInfoSection(
    tab:
      "highlights" | "route" | "boarding" | "dropping" | "amenities" | "cancel",
  ) {
    setInfoTab(tab);
    const target = secRefs.current[tab];
    const container = infoScrollRef.current;
    if (!target) return;

    scrollLockRef.current = true;
    if (scrollLockTimerRef.current) clearTimeout(scrollLockTimerRef.current);
    scrollLockTimerRef.current = setTimeout(() => {
      scrollLockRef.current = false;
    }, 520);

    if (container && container.scrollHeight > container.clientHeight + 16) {
      container.scrollTo({
        top: Math.max(0, target.offsetTop - 8),
        behavior: "smooth",
      });
    } else {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function handleInfoScroll() {
    if (scrollLockRef.current) return;
    const container = infoScrollRef.current;
    if (!container) return;
    const top = container.scrollTop + 36;
    const orderTabs: Array<
      "highlights" | "route" | "boarding" | "dropping" | "amenities" | "cancel"
    > = ["highlights", "route", "boarding", "dropping", "amenities", "cancel"];

    let current:
      | "highlights"
      | "route"
      | "boarding"
      | "dropping"
      | "amenities"
      | "cancel" = "highlights";
    for (const key of orderTabs) {
      const el = secRefs.current[key];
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
      // Modal dismissed — run quick status check in case payment was captured just before close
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

  async function continueToPayment(data: ContactData, expectedPayable: number) {
    if (
      active.current ||
      !pickup ||
      !dropoff ||
      !selected.length ||
      uncertain ||
      order
    ) {
      return;
    }
    active.current = true;
    setPayment("starting");
    setError(undefined);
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
        expectedPayable,
        data.useWallet ? 1 : 0,
        data.couponCode?.trim().toUpperCase() || "",
      ].join("|");
      if (!attemptKeys.current || attemptKeys.current.signature !== signature) {
        const uuid = () =>
          typeof crypto !== "undefined" && crypto.randomUUID
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        attemptKeys.current = {
          signature,
          holdKey: uuid(),
          sessionKey: uuid(),
        };
      }
      const current = await createOrder(
        trip,
        bus,
        pickup,
        dropoff,
        selected,
        data,
        {
          expectedPayable,
          holdKey: attemptKeys.current.holdKey,
          sessionKey: attemptKeys.current.sessionKey,
        },
      );
      setOrder(current);
      await launch(current);
    } catch (err) {
      const unknown = err instanceof ApiError && err.uncertain;
      if (err instanceof ApiError && err.status === 401) {
        void session.refetch();
      } else if (!(err instanceof ApiError && err.retryable)) {
        attemptKeys.current = null;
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
    setPayment("idle");
    setError(undefined);
    setSelected([]);
    setStep(0);
    void seatQuery.refetch();
  }

  const payableFooter =
    step === 2 && pricing
      ? Math.max(
          0,
          Math.round((pricing.payable - pricing.walletUsed) * 100) / 100,
        )
      : totalSum;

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
          className="seat-dialog"
          onEscapeKeyDown={(event) => {
            if (busy || payment === "gateway") event.preventDefault();
          }}
          onInteractOutside={(event) => event.preventDefault()}
        >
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
                  {trip.from} <span className="route-dash">→</span> {trip.to}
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
                  {seatQuery.data && !seatQuery.data.Layout.some(available) && (
                    <Empty title="No seats available">
                      Choose another bus to continue.
                    </Empty>
                  )}
                  {seatQuery.data && (
                    <>
                      <SeatMap
                        seats={seatQuery.data.Layout}
                        selected={selected}
                        uniqFares={seatQuery.data.UniqFares}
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
                          <span data-legend="sold">{t("Sold", "बिक चुकी")}</span>
                        </div>
                      </div>
                    </>
                  )}
                  {seatMessage && (
                    <p role="status" className="field-error">
                      {seatMessage}
                    </p>
                  )}
                </div>

                {/* Right Column: Sticky Scrollspy Bus Details, Route, Boarding/Dropping Points, Amenities & Policy */}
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
                      <button
                        type="button"
                        role="tab"
                        aria-selected={infoTab === "highlights"}
                        className={
                          infoTab === "highlights"
                            ? "rb-info-tab active"
                            : "rb-info-tab"
                        }
                        onClick={() => scrollToInfoSection("highlights")}
                      >
                        {t("Why book?", "मुख्य बातें")}
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={infoTab === "route"}
                        className={
                          infoTab === "route"
                            ? "rb-info-tab active"
                            : "rb-info-tab"
                        }
                        onClick={() => scrollToInfoSection("route")}
                      >
                        {t("Bus route", "बस रूट")}
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-label="Boarding point"
                        aria-selected={infoTab === "boarding"}
                        className={
                          infoTab === "boarding"
                            ? "rb-info-tab active"
                            : "rb-info-tab"
                        }
                        onClick={() => scrollToInfoSection("boarding")}
                      >
                        {t("Boarding", "बोर्डिंग")}
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-label="Dropping point"
                        aria-selected={infoTab === "dropping"}
                        className={
                          infoTab === "dropping"
                            ? "rb-info-tab active"
                            : "rb-info-tab"
                        }
                        onClick={() => scrollToInfoSection("dropping")}
                      >
                        {t("Dropping", "ड्रॉपिंग")}
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={infoTab === "amenities"}
                        className={
                          infoTab === "amenities"
                            ? "rb-info-tab active"
                            : "rb-info-tab"
                        }
                        onClick={() => scrollToInfoSection("amenities")}
                      >
                        {t("Amenities", "सुविधाएँ")}
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={infoTab === "cancel"}
                        className={
                          infoTab === "cancel"
                            ? "rb-info-tab active"
                            : "rb-info-tab"
                        }
                        onClick={() => scrollToInfoSection("cancel")}
                      >
                        {t("Cancellation", "रद्दीकरण")}
                      </button>
                    </div>

                    <div
                      ref={infoScrollRef}
                      onScroll={handleInfoScroll}
                      className="rb-seat-info-scroll"
                    >
                      {/* Section 1: Highlights / Why book this bus? */}
                      <section
                        ref={(el) => {
                          secRefs.current.highlights = el;
                        }}
                        className="rb-info-section"
                      >
                        <h4 className="rb-info-sec-title">
                          {t("Why book this bus?", "यह बस क्यों चुनें?")}
                        </h4>
                        <div className="rb-why-grid">
                          {bus.IsGPS && (
                            <div className="rb-why-card">
                              <Navigation size={16} aria-hidden />
                              <div>
                                <strong>
                                  {t("Live tracking", "लाइव ट्रैकिंग")}
                                </strong>
                                <small>
                                  {t("GPS enabled coach", "GPS बस लोकेशन")}
                                </small>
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
                              <small>
                                {t("Instant PDF & SMS ticket", "तुरंत ई-टिकट")}
                              </small>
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
                                <strong>
                                  {t("Flexi ticket", "फ्लेक्सी टिकट")}
                                </strong>
                                <small>
                                  {t("Schedule support", "आसान बदलाव")}
                                </small>
                              </div>
                            </div>
                          )}
                        </div>
                      </section>

                      {/* Section 2: Bus Route + Surety / On-time Gauge */}
                      <section
                        ref={(el) => {
                          secRefs.current.route = el;
                        }}
                        className="rb-info-section"
                      >
                        <h4 className="rb-info-sec-title">
                          <Route size={15} aria-hidden />{" "}
                          {t("Bus route", "बस रूट")}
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
                            {pick.length} {t("boarding points", "बोर्डिंग पॉइंट")}{" "}
                            · {drop.length}{" "}
                            {t("dropping points", "ड्रॉपिंग पॉइंट")}
                          </p>
                          {(() => {
                            const rawScore =
                              seatQuery.data?.SuretyScore ?? bus.SuretyScore;
                            if (!rawScore || rawScore <= 0) return null;
                            const pct = Math.min(
                              100,
                              Math.max(
                                0,
                                Math.round(
                                  rawScore <= 5 ? rawScore * 20 : rawScore,
                                ),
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
                                    {t(
                                      "Service reliability score",
                                      "सेवा विश्वसनीयता",
                                    )}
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

                      {/* Section 3: Boarding Points */}
                      <section
                        ref={(el) => {
                          secRefs.current.boarding = el;
                        }}
                        className="rb-info-section"
                      >
                        <div className="rb-info-sec-head">
                          <h4 className="rb-info-sec-title">
                            <MapPin size={15} aria-hidden />{" "}
                            {t("Boarding point", "बोर्डिंग पॉइंट")} ({pick.length})
                          </h4>
                        </div>
                        <ul className="rb-stop-timeline">
                          {(showAllBoarding ? pick : pick.slice(0, 3)).map(
                            (p) => (
                              <li key={p.PickupCode}>
                                <strong className="rb-tl-time">
                                  {departureTime(p.PickupTime)}
                                </strong>
                                <span className="rb-tl-dot" aria-hidden />
                                <div>
                                  <strong>{p.PickupName}</strong>
                                  {(p.Address || p.Landmark) && (
                                    <small className="muted">
                                      {p.Address || p.Landmark}
                                    </small>
                                  )}
                                </div>
                              </li>
                            ),
                          )}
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
                                <span>
                                  {t("Show fewer boarding points", "कम दिखाएँ")}
                                </span>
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

                      {/* Section 4: Dropping Points */}
                      <section
                        ref={(el) => {
                          secRefs.current.dropping = el;
                        }}
                        className="rb-info-section"
                      >
                        <div className="rb-info-sec-head">
                          <h4 className="rb-info-sec-title">
                            <MapPin size={15} aria-hidden />{" "}
                            {t("Dropping point", "ड्रॉपिंग पॉइंट")} ({drop.length})
                          </h4>
                        </div>
                        <ul className="rb-stop-timeline">
                          {(showAllDropping ? drop : drop.slice(0, 3)).map(
                            (d) => (
                              <li key={d.DropoffCode}>
                                <strong className="rb-tl-time">
                                  {departureTime(d.DropoffTime)}
                                </strong>
                                <span
                                  className="rb-tl-dot rb-tl-dot-drop"
                                  aria-hidden
                                />
                                <div>
                                  <strong>{d.DropoffName}</strong>
                                  {(d.Address || d.Landmark) && (
                                    <small className="muted">
                                      {d.Address || d.Landmark}
                                    </small>
                                  )}
                                </div>
                              </li>
                            ),
                          )}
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
                                <span>
                                  {t("Show fewer dropping points", "कम दिखाएँ")}
                                </span>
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

                      {/* Section 5: Amenities */}
                      <section
                        ref={(el) => {
                          secRefs.current.amenities = el;
                        }}
                        className="rb-info-section"
                      >
                        <h4 className="rb-info-sec-title">
                          <Wifi size={15} aria-hidden />{" "}
                          {t("Amenities", "सुविधाएँ")}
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

                      {/* Section 6: Cancellation Policy */}
                      <section
                        ref={(el) => {
                          secRefs.current.cancel = el;
                        }}
                        className="rb-info-section"
                      >
                        <h4 className="rb-info-sec-title">
                          <ShieldCheck size={15} aria-hidden />{" "}
                          {t("Cancellation policy", "रद्दीकरण नीति")}
                        </h4>
                        {seatQuery.data?.NonRefundable || bus.NonRefundable ? (
                          <p className="muted">
                            {t(
                              "Non-refundable bus ticket.",
                              "यह टिकट नॉन-रिफंडेबल है।",
                            )}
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
                          mobileStopPanel !== "dropping" ? "rotated" : undefined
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
                        filteredPick.map((point) => (
                          <label
                            className={
                              effectiveBoarding === point.PickupCode
                                ? "stop active"
                                : "stop"
                            }
                            key={point.PickupCode}
                          >
                            <input
                              type="radio"
                              name="boarding"
                              checked={effectiveBoarding === point.PickupCode}
                              onChange={() => {
                                setBoarding(point.PickupCode);
                                if (!effectiveDropping) {
                                  setMobileStopPanel("dropping");
                                }
                              }}
                            />
                            <span>
                              <strong>
                                {departureTime(point.PickupTime)} ·{" "}
                                {point.PickupName}
                              </strong>
                              <small>
                                {[point.Address, point.Landmark, point.Contact]
                                  .filter(Boolean)
                                  .join(" · ") || t("Main stop", "मुख्य स्टॉप")}
                              </small>
                            </span>
                          </label>
                        ))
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
                          mobileStopPanel !== "boarding" ? "rotated" : undefined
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
                        filteredDrop.map((point) => (
                          <label
                            className={
                              effectiveDropping === point.DropoffCode
                                ? "stop active"
                                : "stop"
                            }
                            key={point.DropoffCode}
                          >
                            <input
                              type="radio"
                              name="dropping"
                              checked={effectiveDropping === point.DropoffCode}
                              onChange={() => setDropping(point.DropoffCode)}
                            />
                            <span>
                              <strong>
                                {departureTime(point.DropoffTime)} ·{" "}
                                {point.DropoffName}
                              </strong>
                              <small>
                                {[point.Address, point.Landmark, point.Contact]
                                  .filter(Boolean)
                                  .join(" · ") || t("Main stop", "मुख्य स्टॉप")}
                              </small>
                            </span>
                          </label>
                        ))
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
                    {order
                      ? t("Payment and booking status", "भुगतान और बुकिंग स्थिति")
                      : t("Passenger information", "यात्री जानकारी")}
                  </h2>
                  {!order && (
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
                  )}
                  {session.isPending && (
                    <Skeleton label="Checking your session" rows={1} />
                  )}
                  {!order &&
                    session.isError &&
                    (isSignedOut(session.error) ? (
                      <SignIn />
                    ) : (
                      <Problem
                        error={session.error}
                        retry={() => void session.refetch()}
                      />
                    ))}
                  {session.data && !order && (
                    <CheckoutForm
                      bus={bus}
                      trip={trip}
                      seats={selected}
                      account={session.data}
                      submit={continueToPayment}
                      disabled={busy || uncertain}
                      onPricingChange={setPricing}
                    />
                  )}
                  {busy && (
                    <p role="status" className="notice">
                      {payment === "verifying"
                        ? t(
                            "Verifying payment with Cashfree… This can take a few seconds.",
                            "Cashfree से भुगतान सत्यापित किया जा रहा है…",
                          )
                        : t(
                            "Holding seats and preparing Cashfree checkout…",
                            "सीटें होल्ड की जा रही हैं और Cashfree चेकआउट तैयार हो रहा है…",
                          )}
                    </p>
                  )}
                  {Boolean(error) && <Problem error={error} />}
                  {uncertain && (
                    <div className="notice" role="status">
                      {t(
                        "The request may have reached AiBus. Check Bookings before attempting another checkout.",
                        "अनुरोध AiBus तक पहुँच गया हो सकता है। पुनः प्रयास से पहले बुकिंग जांचें।",
                      )}{" "}
                      <Link href="/bookings">
                        {t("Open Bookings", "बुकिंग खोलें")}
                      </Link>
                    </div>
                  )}
                  {order && (
                    <div className="panel padded stack">
                      <p>
                        <strong>Booking {order.booking.bookingNumber}</strong>
                        {order.paymentIntent && (
                          <> · {fare(order.paymentIntent.amount)}</>
                        )}
                        {holdSecondsLeft !== null && !finished && (
                          <span className="muted">
                            {" "}
                            ·{" "}
                            {holdSecondsLeft > 0
                              ? t(
                                  `Hold expires in ${Math.floor(holdSecondsLeft / 60)}:${String(holdSecondsLeft % 60).padStart(2, "0")}`,
                                  `होल्ड समाप्त: ${Math.floor(holdSecondsLeft / 60)}:${String(holdSecondsLeft % 60).padStart(2, "0")}`,
                                )
                              : t("Seat hold expired", "सीट होल्ड समाप्त")}
                          </span>
                        )}
                      </p>

                      {payment === "gateway" && (
                        <div className="stack">
                          <p className="notice" role="status">
                            <ShieldCheck size={18} aria-hidden />
                            {t(
                              "Cashfree secure payment window is open. Complete payment there or switch to full-page checkout.",
                              "Cashfree सुरक्षित भुगतान विंडो खुली है। भुगतान पूरा करें या फुल-पेज पर जाएँ।",
                            )}
                          </p>
                          <div className="ab-resume-actions">
                            <button
                              type="button"
                              className="button secondary pill-btn"
                              disabled={holdSecondsLeft === 0}
                              onClick={() => void launch(order, "_self")}
                            >
                              {t(
                                "Switch to full-page checkout",
                                "फुल-पेज चेकआउट खोलें",
                              )}
                            </button>
                            {(() => {
                              const hosted = resolveHostedCheckoutUrl(
                                order.paymentIntent?.paymentUrl,
                              );
                              return hosted ? (
                                <a
                                  className="button secondary pill-btn"
                                  href={hosted}
                                >
                                  {t("Hosted Cashfree page", "होस्टेड भुगतान पेज")}
                                </a>
                              ) : null;
                            })()}
                            <button
                              type="button"
                              className="button secondary pill-btn"
                              onClick={() => void verifyOrder(order, false)}
                            >
                              {t("Check payment status", "भुगतान स्थिति जांचें")}
                            </button>
                          </div>
                        </div>
                      )}

                      {payment === "verify_failed" && (
                        <div className="stack">
                          <p className="muted">
                            {t(
                              "Your Cashfree payment is still confirming or pending verification.",
                              "आपका Cashfree भुगतान अभी सत्यापन के लिए लंबित है।",
                            )}
                          </p>
                          <button
                            type="button"
                            className="button secondary pill-btn"
                            onClick={() => void verifyOrder(order, false)}
                          >
                            {t("Check payment status", "भुगतान स्थिति जांचें")}
                          </button>
                        </div>
                      )}

                      {payment === "failed" && (
                        <div className="stack">
                          <p className="field-error" role="alert">
                            {paymentFailureReason ||
                              t(
                                "Payment failed. If debited, check the original order before retrying.",
                                "भुगतान विफल हुआ। दोबारा भुगतान से पहले स्थिति जाँचें।",
                              )}
                          </p>
                          <button
                            type="button"
                            className="button primary pill-btn"
                            disabled={holdSecondsLeft === 0}
                            onClick={() => {
                              setError(undefined);
                              void launch(order);
                            }}
                          >
                            {t(
                              "Retry Cashfree payment",
                              "Cashfree भुगतान पुनः प्रयास करें",
                            )}
                          </button>
                        </div>
                      )}

                      {payment === "expired" && (
                        <div className="stack">
                          <p className="field-error" role="alert">
                            {t(
                              "Your seat hold expired before payment completed.",
                              "भुगतान पूरा होने से पहले आपका सीट होल्ड समाप्त हो गया।",
                            )}
                          </p>
                          <button
                            type="button"
                            className="button primary pill-btn"
                            onClick={resetExpiredSeatSelection}
                          >
                            {t("Select seats again", "फिर से सीट चुनें")}
                          </button>
                        </div>
                      )}

                      {finished && (
                        <p className="notice">
                          <CheckCircle2 size={18} aria-hidden />
                          {order.confirmed
                            ? t(
                                "Your booking is confirmed and ticket is issued! Opening your ticket…",
                                "आपकी बुकिंग कन्फर्म हो गई है और टिकट जारी कर दिया गया है!",
                              )
                            : t(
                                "Opening your live booking status…",
                                "लाइव बुकिंग स्थिति खुल रही है…",
                              )}
                        </p>
                      )}

                      {cancelled && (
                        <>
                          <p className="muted">
                            {t(
                              "Cashfree checkout closed before completion. You can reopen the same order before the seat hold expires.",
                              "Cashfree चेकआउट बंद हो गया। सीट होल्ड समाप्त होने से पहले आप इसे फिर खोल सकते हैं।",
                            )}
                          </p>
                          <button
                            type="button"
                            className="button secondary pill-btn"
                            disabled={holdSecondsLeft === 0}
                            onClick={() => {
                              setError(undefined);
                              void launch(order);
                            }}
                          >
                            {t(
                              "Reopen Cashfree checkout",
                              "Cashfree चेकआउट फिर से खोलें",
                            )}
                          </button>
                        </>
                      )}

                      <Link
                        className="button primary pill-btn"
                        href={"/bookings/" + order.booking.id}
                      >
                        {t("View booking status", "बुकिंग स्थिति देखें")}
                      </Link>
                    </div>
                  )}
                </div>

                {/* Right Sticky Trip Summary Card */}
                {!order && (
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
                              <strong>{fare(s.total_fare)}</strong>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="rb-fare-breakup-mini">
                        <div>
                          <span>{t("Base fare", "मूल किराया")}</span>
                          <span>{fare(baseSum)}</span>
                        </div>
                        {taxSum > 0 && (
                          <div>
                            <span>{t("GST & Taxes", "जीएसटी और कर")}</span>
                            <span>{fare(taxSum)}</span>
                          </div>
                        )}
                        {pricing && pricing.discount > 0 && (
                          <div className="rb-fare-saving">
                            <span>{t("Coupon discount", "कूपन छूट")}</span>
                            <span>−{fare(pricing.discount)}</span>
                          </div>
                        )}
                        {pricing && pricing.walletUsed > 0 && (
                          <div className="rb-fare-saving">
                            <span>{t("Wallet credit", "वॉलेट उपयोग")}</span>
                            <span>−{fare(pricing.walletUsed)}</span>
                          </div>
                        )}
                        <div className="rb-fare-total-line">
                          <strong>{t("Payable now", "देय राशि")}</strong>
                          <strong>{fare(payableFooter)}</strong>
                        </div>
                      </div>
                    </div>
                  </aside>
                )}
              </div>
            )}
          </div>

          {selected.length > 0 && !order && priceBreakupOpen && (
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
                      {selected.length}{" "}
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
                <div className="rb-price-breakup-rows">
                  {selected.map((s) => (
                    <div key={s.seat_no}>
                      <span>
                        Seat {s.seat_no}{" "}
                        <small className="muted">
                          ({s.deck === 2 ? "Upper" : "Lower"})
                        </small>
                      </span>
                      <span>{fare(s.base_fare)}</span>
                    </div>
                  ))}
                  {taxSum > 0 && (
                    <div>
                      <span>
                        {t("Operator GST & service taxes", "कर एवं शुल्क")}
                      </span>
                      <span>{fare(taxSum)}</span>
                    </div>
                  )}
                  {step === 2 && pricing && pricing.discount > 0 && (
                    <div className="rb-fare-saving">
                      <span>{t("Coupon savings", "कूपन बचत")}</span>
                      <span>−{fare(pricing.discount)}</span>
                    </div>
                  )}
                  {step === 2 && pricing && pricing.walletUsed > 0 && (
                    <div className="rb-fare-saving">
                      <span>{t("AiBus wallet applied", "वॉलेट क्रेडिट")}</span>
                      <span>−{fare(pricing.walletUsed)}</span>
                    </div>
                  )}
                  <div className="rb-price-breakup-total">
                    <strong>{t("Total amount", "कुल राशि")}</strong>
                    <strong>{fare(payableFooter)}</strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          {selected.length > 0 && !order && (
            <div className="checkout-footer">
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
                    {selected.length}{" "}
                    {selected.length === 1
                      ? t("seat", "सीट")
                      : t("seats", "सीटें")}{" "}
                    · {selected.map((s) => s.seat_no).join(", ")}
                  </small>
                  <div className="rb-footer-amount-row">
                    <strong>{fare(payableFooter)}</strong>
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
                      {payableFooter === 0
                        ? t("Complete booking", "बुकिंग पूरी करें")
                        : t("Continue to payment", "भुगतान के लिए आगे बढ़ें")}
                    </span>
                    <ArrowRight size={15} aria-hidden />
                  </button>
                )}
              </div>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

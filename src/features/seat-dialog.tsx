"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Armchair,
  Check,
  CheckCircle2,
  Clock,
  Disc,
  MapPin,
  Search,
  ShieldCheck,
  Sparkles,
  Wifi,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api, ApiError } from "@/src/api/client";
import { booking as bookingContract, chart, type Bus, type Seat } from "@/src/api/contracts";
import { useText } from "@/src/components/providers";
import { Empty, Problem, Skeleton } from "@/src/components/state";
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
import { useProfile, SignIn, isSignedOut } from "./auth";
import { CheckoutForm, type ContactData } from "./checkout-form";
import { createOrder, verifyReceipt, type Order } from "./checkout-requests";
import { openCheckout } from "./razorpay";

function SeatMap({
  seats,
  selected,
  toggle,
}: {
  seats: Seat[];
  selected: Seat[];
  toggle: (seat: Seat) => void;
}) {
  const t = useText();
  const decks = [...new Set(seats.map((seat) => seat.deck))].sort(
    (a, b) => a - b,
  );
  const [mobileDeck, setMobileDeck] = useState(decks[0] ?? 1);
  return (
    <div className="rb-seat-decks-wrap">
      {decks.length > 1 && (
        <div className="rb-mobile-deck-tabs" role="tablist" aria-label={t("Bus decks", "बस डेक")}>
          {decks.map((d) => (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={mobileDeck === d}
              className={mobileDeck === d ? "rb-deck-tab active" : "rb-deck-tab"}
              onClick={() => setMobileDeck(d)}
            >
              {d === 2 ? t("Upper deck", "ऊपरी डेक") : t("Lower deck", "निचला डेक")}
            </button>
          ))}
        </div>
      )}
      <div className="seat-decks">
        {decks.map((deck) => {
          const places = seats
            .filter((seat) => seat.deck === deck && seat.seat_no)
            .sort((a, b) => a.row - b.row || a.column - b.column);
          if (!places.length) return null;
          const minRow = Math.min(...places.map((seat) => seat.row));
          const minColumn = Math.min(...places.map((seat) => seat.column));
          const hiddenOnMobile = decks.length > 1 && mobileDeck !== deck;
          return (
            <section
              key={deck}
              className={hiddenOnMobile ? "coach mobile-hidden" : "coach"}
              aria-label={deck === 2 ? "Upper deck" : "Lower deck"}
            >
              <div className="coach-head">
                <h3>
                  {deck === 2
                    ? t("Upper deck", "ऊपरी डेक")
                    : t("Lower deck", "निचला डेक")}
                </h3>
                {deck !== 2 && (
                  <span
                    className="coach-wheel"
                    title={t("Driver front", "ड्राइवर")}
                  >
                    <Disc size={18} aria-hidden />
                  </span>
                )}
              </div>
              <div className="seat-grid">
                {places.map((seat) => {
                  const active = selected.some(
                    (item) => item.seat_no === seat.seat_no,
                  );
                  const status =
                    seat.seat_status === 3
                      ? "Women only"
                      : seat.seat_status === 2
                        ? "Men only"
                        : "Available";
                  const berth = seat.seat_type === 2;
                  return (
                    <button
                      key={seat.seat_no}
                      type="button"
                      className={berth ? "seat seat-berth" : "seat seat-chair"}
                      data-status={seat.seat_status}
                      data-berth={berth}
                      aria-pressed={active}
                      disabled={!available(seat)}
                      style={{
                        gridRow:
                          seat.row -
                          minRow +
                          1 +
                          " / span " +
                          Math.max(1, Math.min(2, seat.length)),
                        gridColumn:
                          seat.column -
                          minColumn +
                          1 +
                          " / span " +
                          Math.max(1, Math.min(2, seat.width)),
                      }}
                      onClick={() => toggle(seat)}
                    >
                      <span className="seat-shape" aria-hidden>
                        {berth ? (
                          <>
                            <span className="seat-label-in">
                              {active ? (
                                <>
                                  <Check size={11} aria-hidden />
                                  <span>{seat.seat_no}</span>
                                </>
                              ) : (
                                seat.seat_no
                              )}
                            </span>
                            <span className="seat-pillow" />
                          </>
                        ) : (
                          <>
                            {active ? (
                              <Check size={14} />
                            ) : (
                              <Armchair size={16} />
                            )}
                            <span className="seat-code-sm">{seat.seat_no}</span>
                          </>
                        )}
                      </span>
                      <small className="seat-fare-tag">
                        {available(seat) ? fare(seat.total_fare) : t("Sold", "बिक")}
                      </small>
                      <span className="sr-only">
                        {seat.seat_no}{" "}
                        {available(seat) ? status : "Unavailable"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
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
    "highlights" | "boarding" | "dropping" | "cancel" | "amenities"
  >("highlights");
  const [pricing, setPricing] = useState<{
    totalFare: number;
    discount: number;
    walletUsed: number;
    payable: number;
  } | null>(null);
  const [order, setOrder] = useState<Order>();
  const [lastReceipt, setLastReceipt] = useState<{
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }>();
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
  const client = useQueryClient();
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
      (p.Address ?? "").toLowerCase().includes(stopFilter.toLowerCase()),
  );
  const filteredDrop = drop.filter(
    (d) =>
      d.DropoffName.toLowerCase().includes(stopFilter.toLowerCase()) ||
      (d.Address ?? "").toLowerCase().includes(stopFilter.toLowerCase()),
  );

  const effectiveBoarding = boarding || (pick.length === 1 ? pick[0].PickupCode : "");
  const effectiveDropping = dropping || (drop.length === 1 ? drop[0].DropoffCode : "");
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
      (payment !== "verify_failed" && payment !== "dismissed" && payment !== "failed")
    ) {
      return;
    }
    let stopped = false;
    const timer = setInterval(async () => {
      try {
        const latest = await api("bookings/" + order.booking.id, bookingContract, {
          session: true,
        });
        if (stopped) return;
        if (
          ["PAYMENT_SUCCESS", "BOOKING_REQUESTED", "CONFIRMED"].includes(latest.status)
        ) {
          await client.invalidateQueries({ queryKey: ["session"] });
          setPayment("check");
          router.push("/bookings/" + order.booking.id + "?live=1");
        }
      } catch {
        // Ignore transient polling errors; manual retry stays available.
      }
    }, 3000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [order, payment, client, router]);

  function select(seat: Seat) {
    const exists = selected.some((item) => item.seat_no === seat.seat_no);
    if (!exists && selected.length >= maxAllowedSeats) {
      setSeatMessage(`You can choose up to ${maxAllowedSeats} seats per booking.`);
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
    setStep(next);
    requestAnimationFrame(() => heading.current?.focus());
  }

  async function retryVerification(current: Order, receipt: NonNullable<typeof lastReceipt>) {
    setPayment("verifying");
    setError(undefined);
    try {
      const result = await verifyReceipt(current, receipt);
      await client.invalidateQueries({ queryKey: ["session"] });
      setPayment("check");
      if (result.status !== "FAILED") {
        router.push("/bookings/" + current.booking.id + "?live=1");
      }
    } catch (err) {
      setError(err);
      setPayment("verify_failed");
    }
  }

  async function launch(current: Order) {
    if (!current.paymentIntent) {
      await client.invalidateQueries({ queryKey: ["session"] });
      setPayment("check");
      router.push("/bookings/" + current.booking.id + "?live=1");
      return;
    }
    if (Date.parse(current.expiresAt) <= Date.now()) {
      setPayment("expired");
      setError(new Error("The seat hold has expired. Please start a new seat selection."));
      return;
    }
    setPaymentFailureReason("");
    setPayment("gateway");
    try {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      await openCheckout(
        current.paymentIntent,
        async (receipt) => {
          setLastReceipt(receipt);
          setPayment("verifying");
          setError(undefined);
          try {
            const result = await verifyReceipt(current, receipt);
            await client.invalidateQueries({ queryKey: ["session"] });
            setPayment("check");
            // Immediately navigate to the live booking status & boarding pass page
            // so the user watches real-time operator confirmation with zero manual refresh.
            if (result.status !== "FAILED") {
              router.push("/bookings/" + current.booking.id + "?live=1");
            } else {
              setPayment("failed");
              setPaymentFailureReason("Payment could not be captured. You can retry before the hold expires.");
            }
          } catch (error) {
            setError(error);
            setPayment("verify_failed");
          }
        },
        () =>
          setPayment((state) => (state === "gateway" ? "dismissed" : state)),
        (failure) => {
          setPaymentFailureReason(
            failure.description ||
              failure.reason ||
              "Payment failed at the bank or UPI app. Please retry.",
          );
          setPayment("failed");
        },
      );
    } catch (error) {
      setError(error);
      setPayment("dismissed");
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
    )
      return;
    active.current = true;
    setPayment("starting");
    setError(undefined);
    try {
      const current = await createOrder(
        trip,
        bus,
        pickup,
        dropoff,
        selected,
        data,
        { expectedPayable },
      );
      setOrder(current);
      await launch(current);
    } catch (error) {
      const unknown = error instanceof ApiError && error.uncertain;
      if (error instanceof ApiError && error.status === 401)
        void session.refetch();
      setUncertain(unknown);
      setError(error);
      setPayment("idle");
      if (unknown)
        void client.invalidateQueries({ queryKey: ["session", "bookings"] });
    } finally {
      active.current = false;
    }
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
      open={payment !== "gateway"}
      onOpenChange={(open) => {
        if (open || busy || payment === "gateway") return;
        if (
          order &&
          (payment === "verify_failed" || payment === "dismissed" || payment === "failed") &&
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
        onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className="seat-dialog"
          onCloseAutoFocus={(event) => {
            if (payment === "gateway") event.preventDefault();
          }}
          onEscapeKeyDown={(event) => {
            if (busy) event.preventDefault();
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
                      {completed && <Check size={14} aria-hidden />}
                      <span>{label}</span>
                    </button>
                  ) : (
                    <span className="rb-step-label">
                      {completed && <Check size={14} aria-hidden />}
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
                    <Skeleton label="Loading seat chart" />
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
                        toggle={select}
                      />
                      <div className="rb-seat-legend-table">
                        <h4>{t("Know your seat types", "सीट प्रकार जानें")}</h4>
                        <div className="seat-legend">
                          <span data-legend="available">
                            {t("Available", "उपलब्ध")}
                          </span>
                          <span data-legend="selected">{t("Selected", "चयनित")}</span>
                          <span data-legend="women">
                            {t("Women only", "केवल महिला")}
                          </span>
                          <span data-legend="men">{t("Men only", "केवल पुरुष")}</span>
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

                {/* Right Column: Bus Details, Boarding/Dropping Timelines, Cancellation Policy, Amenities */}
                <aside className="rb-seat-right">
                  <div className="rb-seat-info-card">
                    <div className="rb-seat-info-head">
                      <div>
                        {bus.IsPremium && (
                          <span className="rb-badge primo">
                            <Sparkles size={11} aria-hidden /> Primo
                          </span>
                        )}
                        <h3>{bus.CompanyName}</h3>
                        <p className="muted">
                          {departureTime(bus.DepartureTime)} – {departureTime(bus.ArrivalTime)} · {dateLabel(trip.journeyDate)} · {bus.BusTypeName}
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
                        onClick={() => setInfoTab("highlights")}
                      >
                        {t("Highlights", "मुख्य बातें")}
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
                        onClick={() => setInfoTab("boarding")}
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
                        onClick={() => setInfoTab("dropping")}
                      >
                        {t("Dropping", "ड्रॉपिंग")}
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
                        onClick={() => setInfoTab("cancel")}
                      >
                        {t("Cancellation", "रद्दीकरण")}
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
                        onClick={() => setInfoTab("amenities")}
                      >
                        {t("Amenities", "सुविधाएँ")}
                      </button>
                    </div>

                    {infoTab === "highlights" && (
                      <div className="rb-info-pane stack">
                        <div className="rb-info-row">
                          <Clock size={16} aria-hidden />
                          <div>
                            <strong>
                              {departureTime(bus.DepartureTime)} →{" "}
                              {departureTime(bus.ArrivalTime)}
                            </strong>
                            <small className="muted">
                              {formatDuration(
                                bus.DepartureTime,
                                bus.ArrivalTime,
                                bus.Duration,
                              )}
                            </small>
                          </div>
                        </div>
                        <div className="rb-info-row">
                          <MapPin size={16} aria-hidden />
                          <div>
                            <strong>
                              {pick.length} {t("Boarding", "बोर्डिंग")} ·{" "}
                              {drop.length} {t("Dropping", "ड्रॉपिंग")}
                            </strong>
                            <small className="muted">
                              {pick[0]?.PickupName} → {drop[0]?.DropoffName}
                            </small>
                          </div>
                        </div>
                        <div className="rb-info-row">
                          <ShieldCheck size={16} aria-hidden />
                          <div>
                            <strong>
                              {bus.NonRefundable
                                ? t("Non-refundable fare", "नॉन-रिफंडेबल")
                                : t(
                                    "Cancellable before departure",
                                    "रद्दीकरण योग्य",
                                  )}
                            </strong>
                            <small className="muted">
                              {t(
                                "GST invoice & instant PDF ticket included",
                                "तुरंत पीडीएफ टिकट शामिल",
                              )}
                            </small>
                          </div>
                        </div>
                      </div>
                    )}

                    {infoTab === "boarding" && (
                      <div className="rb-info-pane">
                        <ul className="rb-stop-timeline">
                          {pick.map((p) => (
                            <li key={p.PickupCode}>
                              <strong className="rb-tl-time">{departureTime(p.PickupTime)}</strong>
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
                      </div>
                    )}

                    {infoTab === "dropping" && (
                      <div className="rb-info-pane">
                        <ul className="rb-stop-timeline">
                          {drop.map((d) => (
                            <li key={d.DropoffCode}>
                              <strong className="rb-tl-time">{departureTime(d.DropoffTime)}</strong>
                              <span className="rb-tl-dot" aria-hidden />
                              <div>
                                <strong>{d.DropoffName}</strong>
                                {(d.Address || d.Landmark) && (
                                  <small className="muted">{d.Address || d.Landmark}</small>
                                )}
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {infoTab === "cancel" && (
                      <div className="rb-info-pane">
                        {seatQuery.data?.NonRefundable || bus.NonRefundable ? (
                          <p className="muted">
                            {t(
                              "Non-refundable bus ticket.",
                              "यह टिकट नॉन-रिफंडेबल है।",
                            )}
                          </p>
                        ) : policy?.length ? (
                          <ul className="rb-policy-list">
                            {policy.map((slab, idx) => (
                              <li key={idx}>
                                <span>
                                  {slab.Mins !== undefined && slab.Mins > 0
                                    ? `${Math.round(slab.Mins / 60)}h+ before departure`
                                    : "Before departure"}
                                </span>
                                <strong>
                                  {slab.Pct !== undefined
                                    ? `${slab.Pct}% charge`
                                    : slab.Amt !== undefined
                                      ? fare(slab.Amt)
                                      : "—"}
                                </strong>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="muted">
                            {t(
                              "Operator refund slabs are verified live at cancellation time.",
                              "रद्दीकरण के समय लाइव रिफंड लागू होता है।",
                            )}
                          </p>
                        )}
                      </div>
                    )}

                    {infoTab === "amenities" && (
                      <div className="rb-info-pane">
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
                      </div>
                    )}
                  </div>
                </aside>
              </div>
            )}

            {step === 1 && (
              <div className="stack">
                <div className="rb-stops-head">
                  <h2 ref={heading} tabIndex={-1}>
                    {t("Choose your stops", "अपने स्टॉप चुनें")}
                  </h2>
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
                  <fieldset>
                    <legend>{t("Boarding point", "चढ़ने का स्थान")}</legend>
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
                            onChange={() => setBoarding(point.PickupCode)}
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
                  </fieldset>
                  <fieldset>
                    <legend>{t("Dropping point", "उतरने का स्थान")}</legend>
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
                            "Verifying your payment…",
                            "भुगतान सत्यापित किया जा रहा है…",
                          )
                        : t(
                            "Holding seats and creating your booking…",
                            "सीटें होल्ड की जा रही हैं…",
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
                          <>
                            {" "}
                            ·{" "}
                            {fare(order.paymentIntent.sdkPayload.amount / 100)}
                          </>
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
                      {payment === "verify_failed" && lastReceipt && (
                        <div className="stack">
                          <p className="muted">
                            {t(
                              "Your payment may have completed, but confirmation could not be verified yet.",
                              "भुगतान पूरा हो सकता है, लेकिन अभी तक पुष्टि नहीं हो सकी।",
                            )}
                          </p>
                          <button
                            type="button"
                            className="button secondary pill-btn"
                            onClick={() => void retryVerification(order, lastReceipt)}
                          >
                            {t("Retry verification", "सत्यापन पुनः प्रयास करें")}
                          </button>
                        </div>
                      )}
                      {payment === "failed" && (
                        <div className="stack">
                          <p className="field-error" role="alert">
                            {paymentFailureReason ||
                              t(
                                "Payment failed. No money was captured.",
                                "भुगतान विफल हुआ। कोई राशि नहीं काटी गई।",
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
                            {t("Retry payment", "भुगतान पुनः प्रयास करें")}
                          </button>
                        </div>
                      )}
                      {payment === "expired" && (
                        <p className="field-error" role="alert">
                          {t(
                            "Your seat hold expired before payment completed. Please close and select seats again.",
                            "भुगतान पूरा होने से पहले आपका सीट होल्ड समाप्त हो गया।",
                          )}
                        </p>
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
                                "Payment received! Confirming with operator and opening your live booking status…",
                                "भुगतान प्राप्त! लाइव बुकिंग स्थिति खुल रही है…",
                              )}
                        </p>
                      )}
                      {cancelled && (
                        <>
                          <p className="muted">
                            {t(
                              "Checkout closed or could not open. You can reopen the same order before the seat hold expires.",
                              "चेकआउट बंद हो गया। सीट होल्ड समाप्त होने से पहले आप इसे फिर खोल सकते हैं।",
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
                            {t("Reopen payment checkout", "भुगतान फिर से खोलें")}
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

                {/* Right Sticky Trip Summary Card (RedBus paymentDetails style) */}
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
                      <div className="rb-chip-wrap">
                        {selected.map((s) => (
                          <span key={s.seat_no} className="rb-seat-chip">
                            Seat {s.seat_no} · {fare(s.total_fare)}
                          </span>
                        ))}
                      </div>
                    </div>
                  </aside>
                )}
              </div>
            )}
          </div>

          {selected.length > 0 && !order && (
            <div className="checkout-footer">
              <div aria-live="polite" className="rb-footer-fare">
                <small>
                  {selected.length}{" "}
                  {selected.length === 1 ? t("seat", "सीट") : t("seats", "सीटें")}{" "}
                  · {selected.map((s) => s.seat_no).join(", ")}
                  {taxSum > 0 &&
                    ` (Base ${fare(baseSum)} + Tax ${fare(taxSum)})`}
                </small>
                <strong>{fare(payableFooter)}</strong>
              </div>
              <div className="rb-footer-btns">
                {step > 0 && (
                  <button
                    type="button"
                    className="button secondary pill-btn"
                    disabled={busy || uncertain}
                    onClick={() => move(step === 2 ? 1 : 0)}
                  >
                    {t("Back", "वापस")}
                  </button>
                )}
                {step < 2 && (
                  <button
                    type="button"
                    className="button primary pill-btn"
                    disabled={step === 1 && (!pickup || !dropoff)}
                    onClick={() => move(step === 0 ? 1 : 2)}
                  >
                    {t("Continue", "आगे बढ़ें")}
                  </button>
                )}
                {step === 2 && session.data && (
                  <button
                    form="checkout-form"
                    type="submit"
                    className="button primary pill-btn"
                    disabled={busy || uncertain}
                  >
                    {payableFooter === 0
                      ? t("Complete booking", "बुकिंग पूरी करें")
                      : t("Continue to payment", "भुगतान के लिए आगे बढ़ें")}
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

"use client";
import { useState, useEffect } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  BusFront,
  Check,
  MapPin,
  Copy,
  Download,
  Headphones,
  Users,
  Mail,
  RefreshCw,
  ShieldCheck,
  Ticket,
} from "lucide-react";
import { z } from "zod";
import { api, ApiError } from "@/src/api/client";
import {
  booking,
  bookingPage,
  cancellationQuote,
  cancellationResult,
  resendTicketResult,
} from "@/src/api/contracts";
import { Empty, Problem, Skeleton } from "@/src/components/state";
import { useText, useToast } from "@/src/components/providers";
import { SignIn, isSignedOut, useProfile } from "@/src/features/auth";
import { dateLabel, departureTime, fare } from "@/src/features/journey";
import { openCheckout } from "@/src/features/razorpay";
import {
  resumePaymentIntent,
  verifyReceipt,
} from "@/src/features/checkout-requests";
import {
  TRANSITIONAL_BOOKING_STATUSES,
  useBookingLive,
} from "@/src/features/use-booking-live";

import { Boarding, Stops, TicketActions } from "./ticket-view";
import { needsUpdates } from "./trip-tools";
import { daysAhead } from "./journey";

const filters = [
  ["ALL", "All", "सभी"],
  ["UPCOMING", "Upcoming", "आगामी"],
  ["PAST_TRIPS", "Past trips", "पिछली यात्राएँ"],
  ["CANCELLED", "Cancelled", "रद्द"],
] as const;

type TripFilter = (typeof filters)[number][0];

function accessDenied(error: unknown) {
  return error instanceof ApiError && [401, 403, 404].includes(error.status);
}

function statusLabel(status: string) {
  return status.replace(/_/g, " ").toLowerCase();
}

export async function downloadTicketPdf(bookingId: string) {
  let response = await fetch(`/api/aibus/tickets/booking/${bookingId}/pdf`, {
    credentials: "same-origin",
  });
  if (response.status === 401) {
    const refreshed = await fetch("/api/aibus/auth/refresh", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    if (refreshed.ok) {
      response = await fetch(`/api/aibus/tickets/booking/${bookingId}/pdf`, {
        credentials: "same-origin",
      });
    }
  }
  if (response.status === 401) {
    throw new Error("401: Please sign in again to download your ticket PDF.");
  }
  if (!response.ok) throw new Error("Ticket PDF is not ready yet.");
  const file = await response.blob();
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = "aibus-ticket.pdf";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Bookings() {
  const t = useText();
  const router = useRouter();
  const params = useSearchParams();
  const rawFilter = params.get("filter");
  const filter: TripFilter = filters.some(([key]) => key === rawFilter)
    ? (rawFilter as TripFilter)
    : "ALL";
  const profile = useProfile();
  const list = useInfiniteQuery({
    queryKey: ["session", "bookings", filter, profile.data?.id],
    enabled: Boolean(profile.data),
    staleTime: 0,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      api("bookings/my-bookings", bookingPage, {
        session: true,
        signal,
        query: {
          limit: 15,
          filter: filter === "ALL" ? undefined : filter,
          cursor: pageParam,
        },
      }),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    refetchInterval: (query) => {
      if (accessDenied(query.state.error)) return false;
      const rows = query.state.data?.pages.flatMap((page) => page.items) ?? [];
      return rows.some(needsUpdates)
        ? Math.min(60_000, 8000 * (query.state.data?.pages.length || 1))
        : false;
    },
  });

  if (list.isError && isSignedOut(list.error)) return <SignIn />;
  if (profile.isPending)
    return <Skeleton label={t("Loading bookings", "बुकिंग लोड हो रही हैं")} />;
  if (profile.isError)
    return isSignedOut(profile.error) ? (
      <SignIn />
    ) : (
      <Problem error={profile.error} retry={() => void profile.refetch()} />
    );

  const rows = list.data?.pages.flatMap((page) => page.items) ?? [];
  const items = [...new Map(rows.map((row) => [row.id, row])).values()];
  const today = daysAhead(0);
  const upcoming = (item: (typeof items)[number]) =>
    item.journeyDate >= today &&
    !item.cancelledAt &&
    (item.status === "CONFIRMED" ||
      TRANSITIONAL_BOOKING_STATUSES.has(item.status));
  const groups = [
    {
      future: true,
      trips: items
        .filter(upcoming)
        .sort((a, b) =>
          (a.pickupTime || a.journeyDate).localeCompare(
            b.pickupTime || b.journeyDate,
          ),
        ),
    },
    { future: false, trips: items.filter((item) => !upcoming(item)) },
  ];

  return (
    <div className="stack trips-page">
      <div className="rb-page-head">
        <div>
          <h1>{t("My bookings", "मेरी बुकिंग")}</h1>
          <p className="muted">
            {t(
              "Track upcoming journeys, download PDF tickets, or cancel seats.",
              "आगामी यात्राएँ ट्रैक करें, पीडीएफ टिकट डाउनलोड करें या सीट रद्द करें।",
            )}
          </p>
        </div>
        <button
          type="button"
          className="icon-button"
          disabled={list.isFetching}
          onClick={() => void list.refetch()}
          aria-label={t("Refresh trips", "यात्राएँ ताज़ा करें")}
        >
          <RefreshCw
            className={list.isFetching ? "rb-spin" : undefined}
            size={20}
          />
        </button>
        <Link href="/manage" className="button secondary pill-btn">
          {t("Lookup by PNR / Booking ID", "पीएनआर से खोजें")}
        </Link>
      </div>

      <div
        className="tabs"
        role="group"
        aria-label={t("Trip filter", "यात्रा फ़िल्टर")}
      >
        {filters.map(([key, en, hi]) => (
          <button
            key={key}
            type="button"
            aria-pressed={filter === key}
            className={filter === key ? "tab active" : "tab"}
            onClick={() => router.replace("/bookings?filter=" + key)}
          >
            {t(en, hi)}
          </button>
        ))}
      </div>

      {list.isError && (
        <Problem
          error={list.error}
          retry={() =>
            void (list.isFetchNextPageError
              ? list.fetchNextPage()
              : list.refetch())
          }
        />
      )}
      {list.isPending ? (
        <Skeleton label={t("Loading trips", "यात्राएँ लोड हो रही हैं")} rows={3} />
      ) : items.length && !accessDenied(list.error) ? (
        <div className="stack trip-enter" key={filter}>
          {groups.map(
            ({ future, trips }) =>
              trips.length > 0 && (
                <section className="stack" key={future ? "future" : "past"}>
                  {filter === "ALL" && !future && (
                    <h2>{t("Past bookings", "पिछली बुकिंग")}</h2>
                  )}
                  <div className={future ? "trip-gallery" : "stack"}>
                    {trips.map((item) => (
                      <article className="trip-shell" key={item.id}>
                        {future && (
                          <div className="trip-sky">
                            <div>
                              <strong>
                                {departureTime(item.pickupTime || "")}
                              </strong>
                              {item.journeyDate === today &&
                                t("Today, ", "आज, ")}
                              {dateLabel(item.journeyDate)}
                            </div>
                            <Link
                              href={"/bookings/" + item.id + "?view=boarding"}
                            >
                              <MapPin size={16} />
                              {t("Boarding point", "बोर्डिंग पॉइंट")}
                            </Link>
                          </div>
                        )}
                        <Link
                          href={"/bookings/" + item.id}
                          className="rb-trip-row-card"
                        >
                          <div className="rb-trip-row-left">
                            <span className="rb-trip-row-icon" aria-hidden>
                              <BusFront size={20} />
                            </span>
                            <div>
                              <div className="rb-trip-row-title">
                                <strong>
                                  {item.fromCityName} → {item.toCityName}
                                </strong>
                                <span
                                  className="status-pill"
                                  data-status={item.status}
                                >
                                  {statusLabel(item.status)}
                                </span>
                              </div>
                              <p className="muted">
                                {dateLabel(item.journeyDate)} ·{" "}
                                {item.operatorName}
                              </p>
                              {item.pickupLocation && (
                                <p className="muted">
                                  {item.pickupLocation} →{" "}
                                  {item.dropoffLocation || item.toCityName}
                                </p>
                              )}
                              <small className="muted">
                                {!!item.seats?.length && (
                                  <>
                                    <Users size={14} aria-hidden />{" "}
                                    {item.seats.length} ·{" "}
                                  </>
                                )}
                                {item.bookingNumber}
                                {item.ticket?.pnrNumber
                                  ? ` · PNR ${item.ticket.pnrNumber}`
                                  : ""}
                              </small>
                            </div>
                          </div>
                          <div className="rb-trip-row-right">
                            <strong>{fare(item.totalFare)}</strong>
                            <span className="rb-link-cta">
                              {t("See details", "विवरण देखें")}
                            </span>
                          </div>
                        </Link>
                      </article>
                    ))}
                  </div>
                </section>
              ),
          )}
          {list.hasNextPage && (
            <div className="center-row">
              <button
                type="button"
                className="button secondary pill-btn"
                disabled={list.isFetching}
                onClick={() => void list.fetchNextPage()}
              >
                {list.isFetchingNextPage
                  ? t("Loading…", "लोड हो रहा है…")
                  : t("Load more", "और दिखाएँ")}
              </button>
            </div>
          )}
        </div>
      ) : list.isError ? null : (
        <Empty title={t("No trips in this tab", "इस टैब में कोई यात्रा नहीं")}>
          <p>
            {t(
              "You have no trips in this category. Plan your next journey today!",
              "इस श्रेणी में कोई यात्रा नहीं है। आज ही अपनी अगली यात्रा की योजना बनाएं!",
            )}
          </p>
          <div className="center-row">
            <Link href="/" className="button primary pill-btn">
              {t("Book now", "अभी बुक करें")}
            </Link>
          </div>
        </Empty>
      )}
    </div>
  );
}

function CancelTrip({
  trip,
  onDone,
}: {
  trip: z.infer<typeof booking>;
  onDone: () => void;
}) {
  const t = useText();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("Change of travel plans");
  const [refundToWallet, setRefundToWallet] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<unknown>();
  const [done, setDone] = useState<string>();

  const active = (trip.seats ?? []).filter((seat) => !seat.cancelledAt);
  const quote = useQuery({
    queryKey: ["session", "cancel-quote", trip.id],
    enabled: open && active.length > 0,
    staleTime: 0,
    gcTime: 0,
    queryFn: ({ signal }) =>
      api(`cancellations/${trip.id}/check`, cancellationQuote, {
        session: true,
        signal,
      }),
  });

  if (
    !active.length ||
    trip.status !== "CONFIRMED" ||
    trip.journeyDate < daysAhead(0)
  )
    return null;

  async function confirmCancel() {
    setCancelling(true);
    setCancelError(undefined);
    try {
      const result = await api(`cancellations/${trip.id}`, cancellationResult, {
        method: "POST",
        session: true,
        key:
          typeof crypto !== "undefined" && crypto.randomUUID
            ? crypto.randomUUID()
            : undefined,
        body: {
          reason: reason.trim() || undefined,
          refundToWallet,
        },
      });
      setDone(result.cancellation.status);
      setOpen(false);
      onDone();
    } catch (error) {
      setCancelError(error);
    } finally {
      setCancelling(false);
    }
  }

  return (
    <section className="panel padded stack">
      <h3>{t("Cancel ticket", "टिकट रद्द करें")}</h3>
      <p className="muted">
        {t(
          "Only full-ticket cancellation is supported. Preview exact operator refund charges for all seats before confirming.",
          "केवल पूर्ण टिकट रद्दीकरण समर्थित है। पुष्टि से पहले सभी सीटों के रिफंड शुल्क देखें।",
        )}
      </p>
      <div
        className="rb-chip-wrap"
        aria-label={t("Seats on ticket", "टिकट की सीटें")}
      >
        {active.map((seat) => (
          <span key={seat.seatNo} className="rb-seat-chip">
            Seat {seat.seatNo}
          </span>
        ))}
      </div>

      {done && (
        <p className="notice" role="status">
          Cancellation status: {done.toLowerCase()}.
        </p>
      )}

      <div>
        <button
          type="button"
          className="button secondary pill-btn"
          onClick={() => {
            setCancelError(undefined);
            setOpen(true);
          }}
        >
          {t("Review cancellation", "रद्दीकरण की समीक्षा करें")}
        </button>
      </div>

      <Dialog.Root
        open={open}
        onOpenChange={(next) => !cancelling && setOpen(next)}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content className="confirm-dialog stack">
            <Dialog.Title>
              {t(
                "Confirm full ticket cancellation",
                "पूर्ण टिकट रद्दीकरण की पुष्टि करें",
              )}
            </Dialog.Title>
            <Dialog.Description>
              {t(
                "All seats on this ticket will be cancelled:",
                "इस टिकट की सभी सीटें रद्द हो जाएँगी:",
              )}{" "}
              <strong>{active.map((s) => s.seatNo).join(", ")}</strong>
            </Dialog.Description>
            {quote.isPending && (
              <Skeleton label="Checking cancellation fee" rows={1} />
            )}
            {quote.isError && (
              <Problem error={quote.error} retry={() => void quote.refetch()} />
            )}
            {quote.data &&
              (quote.data.IsCancellable ? (
                <div className="rb-fare-summary-box">
                  <div className="rb-fare-line">
                    <span>{t("Cancellation charge", "रद्दीकरण शुल्क")}</span>
                    <span>{fare(quote.data.CancellationCharge ?? 0)}</span>
                  </div>
                  <div className="rb-fare-line total green">
                    <strong>{t("Estimated refund", "अनुमानित रिफंड")}</strong>
                    <strong>{fare(quote.data.RefundAmount ?? 0)}</strong>
                  </div>
                </div>
              ) : (
                <p className="notice error">
                  {t(
                    "This ticket cannot be cancelled online.",
                    "यह टिकट ऑनलाइन रद्द नहीं किया जा सकता।",
                  )}
                </p>
              ))}
            <label>
              {t("Reason (optional)", "कारण (वैकल्पिक)")}
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={250}
              />
            </label>
            <label className="rb-gst-toggle">
              <input
                type="checkbox"
                checked={refundToWallet}
                onChange={(e) => setRefundToWallet(e.target.checked)}
              />
              <span>
                {t("Instant refund to AiBus Wallet", "AiBus वॉलेट में तुरंत रिफंड")}
              </span>
            </label>
            {Boolean(cancelError) && <Problem error={cancelError} />}
            <div className="two-cols">
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="button secondary pill-btn"
                  disabled={cancelling}
                >
                  {t("Keep booking", "बुकिंग रखें")}
                </button>
              </Dialog.Close>
              <button
                type="button"
                className="button primary pill-btn"
                disabled={
                  cancelling ||
                  quote.isFetching ||
                  quote.isError ||
                  !quote.data?.IsCancellable
                }
                onClick={confirmCancel}
              >
                {cancelling
                  ? t("Cancelling…", "रद्द हो रहा है…")
                  : t("Confirm cancellation", "रद्दीकरण की पुष्टि करें")}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}

export function BookingDetail({ id }: { id: string }) {
  const t = useText();
  const showToast = useToast((s) => s.show);
  const client = useQueryClient();
  const params = useSearchParams();
  const [view, setView] = useState(
    params.get("view") === "boarding" ? "boarding" : "ticket",
  );
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState<string>();
  const [emailBusy, setEmailBusy] = useState(false);
  const [resumeBusy, setResumeBusy] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["session", "booking", id],
    staleTime: 0,
    queryFn: ({ signal }) =>
      api("bookings/" + id, booking, { session: true, signal }),
    refetchInterval: (q) => {
      if (
        accessDenied(q.state.error) ||
        !q.state.data ||
        !needsUpdates(q.state.data)
      )
        return false;
      const count = q.state.dataUpdateCount + q.state.errorUpdateCount;
      return count < 5 ? 2500 : count < 10 ? 6000 : 30000;
    },
  });

  const live = useBookingLive(
    id,
    accessDenied(query.error) ? undefined : query.data?.status,
  );

  const status = query.data?.status;
  useEffect(() => {
    if (status) {
      void client.invalidateQueries({ queryKey: ["session", "bookings"] });
      if (["CONFIRMED", "CANCELLED", "REFUNDED"].includes(status))
        void client.invalidateQueries({ queryKey: ["session", "profile"] });
    }
  }, [status, client]);

  if (query.isPending)
    return (
      <div className="pass-placeholder">
        <Skeleton label={t("Loading booking", "बुकिंग लोड हो रही है")} rows={4} />
      </div>
    );
  if (query.isError && (!query.data || accessDenied(query.error)))
    return isSignedOut(query.error) ? (
      <SignIn />
    ) : (
      <Problem error={query.error} retry={() => void query.refetch()} />
    );

  const trip = query.data!;
  const pnr = trip.ticket?.pnrNumber || trip.providerPnrNo;
  const ticketNo = trip.ticket?.ticketNumber || trip.providerTicketNo;
  const isConfirming =
    trip.status === "PAYMENT_SUCCESS" ||
    trip.status === "BOOKING_REQUESTED" ||
    trip.status === "BOOKING_UNKNOWN";
  const pendingRazorpay = trip.payments?.find(
    (p) =>
      p.gateway === "RAZORPAY" && p.gatewayOrderId && p.status === "PENDING",
  );
  const canResumePayment =
    !query.isError &&
    trip.status === "PAYMENT_PENDING" &&
    Boolean(pendingRazorpay?.gatewayOrderId);

  async function downloadTicket() {
    setPdfBusy(true);
    setPdfError(undefined);
    try {
      await downloadTicketPdf(trip.id);
    } catch (error) {
      setPdfError(error instanceof Error ? error.message : "Download failed.");
    } finally {
      setPdfBusy(false);
    }
  }

  async function resumePayment() {
    if (!pendingRazorpay?.gatewayOrderId) return;
    setResumeBusy(true);
    try {
      const intent = await resumePaymentIntent({
        bookingId: trip.id,
        merchantTxnId: pendingRazorpay.merchantTxnId,
        gatewayOrderId: pendingRazorpay.gatewayOrderId,
      });
      if (!intent) {
        throw new Error(
          t(
            "This payment order is no longer resumable.",
            "यह भुगतान ऑर्डर अब पुनः शुरू नहीं किया जा सकता।",
          ),
        );
      }
      await openCheckout(
        intent,
        async (receipt) => {
          try {
            const result = await verifyReceipt(
              {
                booking: trip,
                paymentIntent: intent,
                confirmed: false,
                expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
              },
              receipt,
            );
            if (result.status !== "SUCCESS") {
              showToast(
                t("Checking payment status…", "भुगतान की जाँच जारी है…"),
                "info",
              );
              void query.refetch();
              return;
            }
            showToast(
              t(
                "Payment received! Confirming your ticket automatically…",
                "भुगतान प्राप्त! टिकट की पुष्टि हो रही है…",
              ),
              "success",
            );
            await client.invalidateQueries({
              queryKey: ["session", "booking", id],
            });
          } catch {
            showToast(
              t(
                "Checking payment status automatically…",
                "भुगतान की स्थिति स्वतः जाँची जा रही है…",
              ),
              "info",
            );
            void query.refetch();
          } finally {
            setResumeBusy(false);
          }
        },
        () => {
          setResumeBusy(false);
          showToast(
            t("Checkout closed before completing payment.", "चेकआउट बंद हो गया।"),
            "info",
          );
          void query.refetch();
        },
        (failure) => {
          showToast(
            failure.description ||
              t(
                "Payment failed. You can retry.",
                "भुगतान विफल हुआ। पुनः प्रयास करें।",
              ),
            "info",
          );
          void query.refetch();
        },
      );
    } catch (error) {
      showToast(
        error instanceof Error
          ? error.message
          : t("Could not resume payment.", "भुगतान पुनः शुरू नहीं हो सका।"),
        "info",
      );
      setResumeBusy(false);
    }
  }

  async function resendEmail() {
    setEmailBusy(true);
    try {
      const res = await api(
        `tickets/booking/${trip.id}/resend`,
        resendTicketResult,
        {
          method: "POST",
          session: true,
          body: {},
        },
      );
      showToast(
        res.sent
          ? t(
              `Ticket emailed to ${res.recipient}`,
              `टिकट ${res.recipient} पर भेजा गया`,
            )
          : t(
              "Email skipped (add a real email on profile)",
              "ईमेल नहीं भेजा जा सका",
            ),
        res.sent ? "success" : "info",
      );
    } catch {
      showToast(
        t("Could not send email right now.", "ईमेल नहीं भेजा जा सका।"),
        "info",
      );
    } finally {
      setEmailBusy(false);
    }
  }

  async function copyValue(label: string, val: string) {
    try {
      await navigator.clipboard.writeText(val);
    } catch {
      showToast(
        t(
          "Copy unavailable. Select the number to copy it.",
          "नंबर चुनकर कॉपी करें।",
        ),
        "info",
      );
      return;
    }
    setCopiedField(label);
    showToast(`${label} copied`);
    setTimeout(() => setCopiedField(null), 1500);
  }

  const pass = (
    <article className="rb-boarding-pass">
      <div className="rb-bp-dark">
        <div className="rb-bp-top">
          <span className="rb-bp-tag">
            <Ticket size={14} aria-hidden />
            {trip.bookingNumber}
          </span>
          <span className="status-pill" data-status={trip.status}>
            {statusLabel(trip.status)}
          </span>
        </div>
        <Stops trip={trip} />
      </div>

      <div className="rb-bp-divider" aria-hidden />

      <div className="rb-bp-stub stack">
        <div>
          <strong>{trip.operatorName}</strong>
          <p className="muted">
            {trip.busType
              .replaceAll("_", " ")
              .toLowerCase()
              .replace(/\b[a-z]/g, (c) => c.toUpperCase())
              .replace(/\bAc\b/g, "AC")}
          </p>
        </div>
        {!trip.passengers?.length && !!trip.seats?.length && (
          <div className="rb-chip-wrap">
            {trip.seats.map((seat) => (
              <span key={seat.seatNo} className="rb-seat-chip">
                {t("Seat", "सीट")} {seat.seatNo}
              </span>
            ))}
          </div>
        )}
        {(ticketNo || pnr) && (
          <div className="rb-bp-codes">
            {ticketNo && (
              <div className="rb-code-box">
                <small>{t("Ticket #", "टिकट नंबर")}</small>
                <div>
                  <strong>{ticketNo}</strong>
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => copyValue("Ticket #", ticketNo)}
                    aria-label="Copy ticket number"
                  >
                    {copiedField === "Ticket #" ? (
                      <Check size={14} />
                    ) : (
                      <Copy size={14} />
                    )}
                  </button>
                </div>
              </div>
            )}
            {pnr && (
              <div className="rb-code-box">
                <small>PNR</small>
                <div>
                  <strong>PNR {pnr}</strong>
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => copyValue("PNR", pnr)}
                    aria-label="Copy PNR"
                  >
                    {copiedField === "PNR" ? (
                      <Check size={14} />
                    ) : (
                      <Copy size={14} />
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {trip.passengers && trip.passengers.length > 0 && (
          <div className="stack">
            <small className="muted">{t("Passengers", "यात्री")}</small>
            {trip.passengers.map((p) => (
              <div key={p.seatNo} className="rb-bp-pax-row">
                <span>
                  <strong>{p.name}</strong> · {p.gender}, {p.age}y
                </span>
                <span className="rb-seat-chip">Seat {p.seatNo}</span>
              </div>
            ))}
          </div>
        )}

        <div className="rb-fare-summary-box">
          {Number(trip.discountAmount ?? 0) > 0 && (
            <div className="rb-fare-line green">
              <span>{t("Coupon savings", "कूपन बचत")}</span>
              <span>-{fare(trip.discountAmount ?? 0)}</span>
            </div>
          )}
          {Number(trip.walletAmount ?? 0) > 0 && (
            <div className="rb-fare-line">
              <span>{t("Paid via Wallet", "वॉलेट भुगतान")}</span>
              <span>{fare(trip.walletAmount ?? 0)}</span>
            </div>
          )}
          <div className="rb-fare-line total">
            <strong>{t("Total fare", "कुल किराया")}</strong>
            <strong>{fare(trip.totalFare)}</strong>
          </div>
        </div>
      </div>
    </article>
  );

  return (
    <div className="stack trips-page">
      <div className="rb-page-head">
        <div>
          <Link href="/bookings" className="rb-link-cta">
            ← {t("All bookings", "सभी बुकिंग")}
          </Link>
          <h1>
            {trip.fromCityName} → {trip.toCityName}
          </h1>
        </div>
        <button
          type="button"
          className="button secondary pill-btn"
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
        >
          <RefreshCw
            size={15}
            aria-hidden
            className={query.isFetching ? "rb-spin" : undefined}
          />
          {query.isFetching
            ? t("Checking…", "जाँच रहे हैं…")
            : t("Refresh status", "स्थिति ताज़ा करें")}
        </button>
      </div>

      {query.isError && (
        <Problem error={query.error} retry={() => void query.refetch()} />
      )}
      {isConfirming && (
        <section className="pass-confirm trip-enter" role="status">
          <div className="pass-ring" aria-hidden />
          <h2>{t("Confirming your booking…", "बुकिंग की पुष्टि हो रही है…")}</h2>
          <p>{t("We’ve received your payment", "भुगतान प्राप्त हुआ")}</p>
          <small className="muted">
            {trip.bookingNumber} ·{" "}
            {live.connected
              ? t("Live updates active", "लाइव अपडेट सक्रिय")
              : t("Checking automatically", "स्वतः जाँच जारी है")}
          </small>
          <p>
            {t(
              "You can return to My bookings later. Please don’t pay again.",
              "मेरी बुकिंग में स्थिति देखें। दोबारा भुगतान न करें।",
            )}
          </p>
          <Link
            className="rb-link-cta"
            href={
              "/help?bookingNumber=" + encodeURIComponent(trip.bookingNumber)
            }
          >
            {t("Need help?", "सहायता चाहिए?")}
          </Link>
        </section>
      )}

      {trip.status === "PAYMENT_FAILED" && (
        <p className="notice error" role="alert">
          {t(
            "Payment failed. Check any debit before booking again.",
            "भुगतान विफल हुआ। दोबारा बुक करने से पहले खाते की जाँच करें।",
          )}
        </p>
      )}
      {trip.status === "HOLD_EXPIRED" && (
        <p className="notice">
          {t(
            "The seat hold expired. Check any debit before choosing new seats.",
            "सीट होल्ड समाप्त हुआ। नई सीट चुनने से पहले भुगतान जाँचें।",
          )}
        </p>
      )}
      {trip.status === "PAYMENT_PENDING" && (
        <p className="notice" role="status">
          {t(
            "Checking payment. If debited, wait for confirmation before paying again.",
            "भुगतान जाँच जारी है। पैसे कटने पर दोबारा भुगतान न करें।",
          )}
        </p>
      )}
      {canResumePayment && (
        <section
          className="rb-live-confirm-banner rb-resume-banner"
          aria-live="polite"
        >
          <div>
            <strong>
              {t("Resume the original order", "मूल भुगतान जारी रखें")}
            </strong>
            <p className="muted">
              {t(
                "Continue only if you haven’t already paid.",
                "यदि आपने पहले भुगतान नहीं किया है तभी जारी रखें।",
              )}
            </p>
          </div>
          <button
            type="button"
            className="button primary pill-btn"
            disabled={resumeBusy || query.isFetching}
            onClick={() => void resumePayment()}
          >
            <ShieldCheck size={16} aria-hidden />
            {resumeBusy
              ? t("Opening checkout…", "चेकआउट खुल रहा है…")
              : t("Complete payment", "भुगतान पूरा करें")}
          </button>
        </section>
      )}

      {trip.status === "BOOKING_FAILED" && (
        <section
          className="rb-live-confirm-banner rb-failed-banner"
          role="alert"
        >
          <strong>
            {t(
              "Booking could not be confirmed by the operator",
              "ऑपरेटर द्वारा बुकिंग की पुष्टि नहीं हो सकी",
            )}
          </strong>
          <p className="muted">
            {t(
              "Any captured amount is automatically queued for full refund to your original payment method or AiBus Wallet.",
              "प्राप्त राशि स्वतः आपके मूल भुगतान माध्यम या वॉलेट में वापस की जा रही है।",
            )}
          </p>
        </section>
      )}

      {trip.status === "CONFIRMED" && (!ticketNo || !pnr) && (
        <p className="notice" role="status">
          {t(
            "Seats confirmed. Checking for your ticket number and PNR…",
            "सीटें कन्फर्म हैं। टिकट नंबर और पीएनआर की जाँच जारी है…",
          )}
        </p>
      )}
      {!isConfirming && (
        <>
          <div
            className="tabs"
            role="group"
            aria-label={t("Trip information", "यात्रा जानकारी")}
          >
            {[
              ["ticket", t("Ticket details", "टिकट विवरण")],
              ["updates", t("Updates", "अपडेट")],
              ["boarding", t("Boarding point", "बोर्डिंग पॉइंट")],
            ].map(([key, label]) => (
              <button
                type="button"
                key={key}
                className={view === key ? "tab active" : "tab"}
                aria-pressed={view === key}
                onClick={() => setView(key)}
              >
                {label}
              </button>
            ))}
          </div>
          {view === "boarding" ? (
            <Boarding trip={trip} />
          ) : view === "updates" ? (
            <section className="panel padded stack trip-enter">
              <h2>{trip.operatorName}</h2>
              <strong>{statusLabel(trip.status)}</strong>
              {needsUpdates(trip) && (
                <p>
                  {t(
                    "Checking automatically. Please don’t pay again.",
                    "जाँच जारी है। दोबारा भुगतान न करें।",
                  )}
                </p>
              )}
              {trip.status === "CONFIRMED" && (
                <p>
                  {t(
                    "Live vehicle location is unavailable for this booking.",
                    "इस बुकिंग के लिए लाइव लोकेशन उपलब्ध नहीं है।",
                  )}
                </p>
              )}
              {trip.refunds?.map((r) => (
                <p key={r.id}>
                  {fare(r.amount)} · {statusLabel(r.status)}
                </p>
              ))}
            </section>
          ) : (
            <div className="rb-ticket-detail-grid trip-enter">
              {/* Left: RedBus Boarding-Pass Card */}
              {pass}
              {/* Right: Actions, Refunds, Cancellation, Help */}
              <div className="stack">
                <section className="panel padded stack">
                  <h3>{t("Ticket actions", "टिकट कार्रवाई")}</h3>
                  <div className="rb-action-btns">
                    {!query.isError &&
                      trip.status === "CONFIRMED" &&
                      ticketNo &&
                      pnr && (
                        <>
                          <TicketActions trip={trip}>{pass}</TicketActions>
                          <button
                            type="button"
                            className="button primary pill-btn"
                            disabled={pdfBusy}
                            onClick={downloadTicket}
                          >
                            <Download size={16} aria-hidden />
                            {t("Download ticket", "टिकट डाउनलोड करें")}
                          </button>
                          <button
                            type="button"
                            className="button secondary pill-btn"
                            disabled={emailBusy}
                            onClick={resendEmail}
                          >
                            <Mail size={16} aria-hidden />
                            {emailBusy
                              ? t("Sending…", "भेजा जा रहा है…")
                              : t("Email ticket", "टिकट ईमेल करें")}
                          </button>
                        </>
                      )}
                    {!query.isError &&
                      ["CANCELLED", "REFUNDED"].includes(trip.status) &&
                      ticketNo &&
                      pnr && (
                        <button
                          type="button"
                          className="button secondary pill-btn"
                          disabled={pdfBusy}
                          onClick={downloadTicket}
                        >
                          <Download size={16} />
                          {t(
                            "Download ticket record",
                            "टिकट रिकॉर्ड डाउनलोड करें",
                          )}
                        </button>
                      )}
                    <Link
                      href={`/help?bookingNumber=${encodeURIComponent(trip.bookingNumber)}`}
                      className="button secondary pill-btn"
                    >
                      <Headphones size={16} aria-hidden />
                      {t("Need help?", "सहायता चाहिए?")}
                    </Link>
                  </div>
                  {pdfError && (
                    <p className="field-error" role="alert">
                      {pdfError}
                    </p>
                  )}
                </section>

                {!!trip.cancellations?.length && (
                  <section className="panel padded stack">
                    <h3>{t("Cancellation details", "रद्दीकरण विवरण")}</h3>
                    {trip.cancellations.map((c) => (
                      <div key={c.id} className="rb-refund-row">
                        <div>
                          <strong>
                            {t("Seats", "सीटें")}: {c.seatNos.join(", ")}
                          </strong>
                          <small className="muted">
                            {t("Refund", "रिफंड")}: {fare(c.refundAmount)}
                            {c.chargeAmt !== undefined &&
                            Number(c.chargeAmt) > 0
                              ? ` · ${t("Fee", "शुल्क")}: ${fare(c.chargeAmt)}`
                              : ""}
                          </small>
                        </div>
                        <span className="status-pill" data-status={c.status}>
                          {statusLabel(c.status)}
                        </span>
                      </div>
                    ))}
                  </section>
                )}

                {!!trip.refunds?.length && (
                  <section className="panel padded stack">
                    <h3>{t("Refunds", "रिफंड")}</h3>
                    {trip.refunds.map((refund) => (
                      <div key={refund.id} className="rb-refund-row">
                        <div>
                          <strong>{fare(refund.amount)}</strong>
                          <small className="muted">
                            {refund.destination.replace(/_/g, " ")}
                          </small>
                        </div>
                        <span
                          className="status-pill"
                          data-status={refund.status}
                        >
                          {statusLabel(refund.status)}
                        </span>
                      </div>
                    ))}
                  </section>
                )}

                {!query.isError && (
                  <CancelTrip
                    trip={trip}
                    onDone={() => {
                      void query.refetch();
                      void client.invalidateQueries({
                        queryKey: ["session", "bookings"],
                      });
                    }}
                  />
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

"use client";
import { useState, useEffect, useRef } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  ArrowRight,
  BusFront,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  Headphones,
  Mail,
  MapPin,
  ReceiptText,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Ticket,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { z } from "zod";
import { api, ApiError, ensureRefreshedSession } from "@/src/api/client";
import {
  booking,
  bookingPage,
  cancellationPolicyItem,
  cancellationQuote,
  cancellationResult,
  resendTicketResult,
} from "@/src/api/contracts";
import { PullToRefresh } from "@/src/components/pull-to-refresh";
import {
  BookingDetailSkeleton,
  BookingsListSkeleton,
  Empty,
  Problem,
  Skeleton,
} from "@/src/components/state";
import { useText, useToast } from "@/src/components/providers";
import { SignIn, isSignedOut, useProfile } from "@/src/features/auth";
import {
  clearPendingPayment,
  listRecentPendingPayments,
  openCashfreeCheckout,
  preloadCashfreeSdk,
  readPendingPayment,
  verifyBookingPayment,
  type PendingPaymentContext,
} from "@/src/features/cashfree";
import {
  createBookingPaymentIntent,
  resumePaymentIntent,
} from "@/src/features/checkout-requests";
import {
  dateLabel,
  daysAhead,
  departureTime,
  fare,
} from "@/src/features/journey";
import {
  TRANSITIONAL_BOOKING_STATUSES,
  useBookingLive,
} from "@/src/features/use-booking-live";
import { Boarding, Stops, TicketActions } from "./ticket-view";
import { needsUpdates } from "./trip-tools";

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

function formatCancellationWindow(
  item: z.infer<typeof cancellationPolicyItem>,
  t: (en: string, hi: string) => string,
) {
  const mins = item.Mins ?? 0;
  if (mins <= 0) return t("At departure", "प्रस्थान समय पर");
  if (mins >= 1440 && mins % 1440 === 0) {
    const days = mins / 1440;
    return days === 1
      ? t("> 1 day before departure", "प्रस्थान से > 1 दिन पहले")
      : t(`> ${days} days before departure`, `प्रस्थान से > ${days} दिन पहले`);
  }
  if (mins >= 60) {
    const hrs = Math.round((mins / 60) * 10) / 10;
    return t(`> ${hrs} hrs before departure`, `प्रस्थान से > ${hrs} घंटे पहले`);
  }
  return t(`> ${mins} mins before departure`, `प्रस्थान से > ${mins} मिनट पहले`);
}

function formatBusType(busType: string) {
  return busType
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/\b[a-z]/g, (c) => c.toUpperCase())
    .replace(/\bAc\b/g, "AC");
}

function formatTimestamp(iso?: string | null) {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(ms));
}

export async function downloadTicketPdf(bookingId: string) {
  let response = await fetch(`/api/aibus/tickets/booking/${bookingId}/pdf`, {
    credentials: "same-origin",
  });
  if (response.status === 401) {
    const refreshed = await ensureRefreshedSession().catch(() => false);
    if (refreshed) {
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
  const disposition = response.headers.get("content-disposition") ?? "";
  const match = /filename="?([^";\n]+)"?/i.exec(disposition);
  const filename = match?.[1] || `aibus-ticket-${bookingId.slice(0, 8)}.pdf`;
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function sortableTripMs(
  journeyDate: string,
  pickupTime?: string | null,
): number {
  const baseMs = Date.parse(journeyDate + "T00:00:00Z");
  if (!pickupTime) return Number.isFinite(baseMs) ? baseMs : 0;
  if (/^\d{4}-\d{2}-\d{2}[T ]/.test(pickupTime)) {
    const parsed = Date.parse(pickupTime);
    if (Number.isFinite(parsed)) return parsed;
  }
  const m = /^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i.exec(pickupTime.trim());
  if (!m || !Number.isFinite(baseMs))
    return Number.isFinite(baseMs) ? baseMs : 0;
  let h = Number(m[1]);
  const min = Number(m[2]);
  const ap = m[3]?.toUpperCase();
  if (ap === "PM" && h < 12) h += 12;
  if (ap === "AM" && h === 12) h = 0;
  return baseMs + (h * 60 + min) * 60_000;
}

export function Bookings() {
  const t = useText();
  const router = useRouter();
  const showToast = useToast((s) => s.show);
  const params = useSearchParams();
  const [searchTerm, setSearchTerm] = useState("");
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [pendingRecovery, setPendingRecovery] =
    useState<PendingPaymentContext | null>(null);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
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

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const recent =
        listRecentPendingPayments().find(
          (p) => p.kind === "booking" && p.bookingId,
        ) ?? null;
      setPendingRecovery(recent);
    });
    return () => {
      cancelled = true;
    };
  }, [list.dataUpdatedAt]);

  const lastSyncedAt =
    list.dataUpdatedAt > 0
      ? new Intl.DateTimeFormat("en-IN", {
          hour: "numeric",
          minute: "2-digit",
        }).format(new Date(list.dataUpdatedAt))
      : null;

  if (list.isError && isSignedOut(list.error)) return <SignIn />;
  if (profile.isPending)
    return (
      <BookingsListSkeleton
        label={t("Loading bookings", "बुकिंग लोड हो रही हैं")}
      />
    );
  if (profile.isError)
    return isSignedOut(profile.error) ? (
      <SignIn />
    ) : (
      <Problem error={profile.error} retry={() => void profile.refetch()} />
    );

  const rows = list.data?.pages.flatMap((page) => page.items) ?? [];
  const allItems = [...new Map(rows.map((row) => [row.id, row])).values()];
  const normalizedQuery = searchTerm.trim().toLowerCase();
  const items = normalizedQuery
    ? allItems.filter((item) => {
        const hay = [
          item.fromCityName,
          item.toCityName,
          item.operatorName,
          item.bookingNumber,
          item.ticket?.pnrNumber,
          item.providerPnrNo,
          item.pickupLocation,
          item.dropoffLocation,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return hay.includes(normalizedQuery);
      })
    : allItems;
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
        .sort(
          (a, b) =>
            sortableTripMs(a.journeyDate, a.pickupTime) -
            sortableTripMs(b.journeyDate, b.pickupTime),
        ),
    },
    { future: false, trips: items.filter((item) => !upcoming(item)) },
  ];

  const matchingRecoveryBooking = pendingRecovery?.bookingId
    ? allItems.find((b) => b.id === pendingRecovery.bookingId)
    : undefined;
  const showPendingRecoveryBanner =
    Boolean(pendingRecovery?.bookingId) &&
    (!matchingRecoveryBooking ||
      ["HELD", "INITIATED", "PAYMENT_PENDING", "PAYMENT_FAILED"].includes(
        matchingRecoveryBooking.status,
      ));

  async function handleRefresh() {
    if (manualRefreshing) return;
    setManualRefreshing(true);
    try {
      const pendingTargets = allItems.filter(
        (b) =>
          b.status === "PAYMENT_PENDING" &&
          b.payments?.some(
            (p) =>
              p.gateway === "CASHFREE" &&
              p.gatewayOrderId &&
              p.status === "PENDING",
          ),
      );
      for (const target of pendingTargets.slice(0, 3)) {
        const cfPay = target.payments?.find(
          (p) =>
            p.gateway === "CASHFREE" &&
            p.gatewayOrderId &&
            p.status === "PENDING",
        );
        if (cfPay?.gatewayOrderId) {
          await verifyBookingPayment(
            {
              bookingId: target.id,
              merchantTxnId: cfPay.merchantTxnId,
              gatewayOrderId: cfPay.gatewayOrderId,
            },
            { maxAttempts: 1 },
          ).catch(() => {});
        }
      }
      const res = await list.refetch();
      if (res.isError) {
        showToast(
          t(
            "Could not refresh trips. Check your connection.",
            "यात्राएँ ताज़ा नहीं हो सकीं।",
          ),
          "info",
        );
      }
    } finally {
      setManualRefreshing(false);
    }
  }

  async function verifyRecoveryNow() {
    if (!pendingRecovery?.bookingId || recoveryBusy) return;
    setRecoveryBusy(true);
    try {
      const result = await verifyBookingPayment(
        {
          bookingId: pendingRecovery.bookingId,
          merchantTxnId: pendingRecovery.merchantTxnId,
          gatewayOrderId: pendingRecovery.gatewayOrderId,
        },
        { maxAttempts: 2, intervalMs: 1200 },
      );
      if (result.status !== "PENDING") {
        clearPendingPayment(pendingRecovery.merchantTxnId);
        setPendingRecovery(null);
      }
      await list.refetch();
      router.push(`/bookings/${pendingRecovery.bookingId}?live=1`);
    } catch {
      router.push(`/bookings/${pendingRecovery.bookingId}`);
    } finally {
      setRecoveryBusy(false);
    }
  }

  return (
    <PullToRefresh
      onRefresh={handleRefresh}
      isRefreshing={manualRefreshing}
      pullLabel={t("Pull down to refresh trips", "ताज़ा करने के लिए नीचे खींचें")}
      releaseLabel={t("Release to refresh", "ताज़ा करने के लिए छोड़ें")}
      refreshingLabel={t("Refreshing trips…", "यात्राएँ ताज़ा हो रही हैं…")}
    >
      <div className="stack trips-page">
        <div className="rb-page-head">
          <div>
            <h1>{t("My bookings", "मेरी बुकिंग")}</h1>
            {lastSyncedAt && (
              <small className="ab-synced-chip muted">
                {t(`Updated ${lastSyncedAt}`, `अपडेट ${lastSyncedAt}`)}
              </small>
            )}
            <p className="muted">
              {t(
                "Track upcoming journeys, download PDF tickets, monitor refunds, or cancel seats.",
                "आगामी यात्राएँ ट्रैक करें, पीडीएफ टिकट डाउनलोड करें, रिफंड देखें या सीट रद्द करें।",
              )}
            </p>
          </div>
          <div className="ab-page-head-actions">
            <button
              type="button"
              className="icon-button"
              disabled={manualRefreshing || list.isFetching}
              onClick={() => void handleRefresh()}
              aria-label={t("Refresh trips", "यात्राएँ ताज़ा करें")}
            >
              <RefreshCw
                className={
                  manualRefreshing || list.isFetching ? "rb-spin" : undefined
                }
                size={20}
              />
            </button>
            <Link href="/manage" className="button secondary pill-btn">
              {t("Lookup by PNR / Booking ID", "पीएनआर से खोजें")}
            </Link>
          </div>
        </div>

        {showPendingRecoveryBanner && pendingRecovery && (
          <section
            className="rb-live-confirm-banner rb-resume-banner"
            role="status"
          >
            <div>
              <strong>
                {t(
                  `Unfinished Cashfree payment (${fare(pendingRecovery.amount)})`,
                  `अधूरा Cashfree भुगतान (${fare(pendingRecovery.amount)})`,
                )}
              </strong>
              <p className="muted">
                {t(
                  "If you approved UPI or returned from Cashfree, tap Verify & open booking to sync your ticket.",
                  "यदि आपने भुगतान कर दिया है, तो टिकट सिंक करने के लिए जाँचें दबाएँ।",
                )}
              </p>
            </div>
            <div className="ab-resume-actions">
              <button
                type="button"
                className="button primary pill-btn"
                disabled={recoveryBusy}
                onClick={() => void verifyRecoveryNow()}
              >
                <ShieldCheck size={15} aria-hidden />
                {recoveryBusy
                  ? t("Verifying…", "जाँच रहे हैं…")
                  : t("Verify & open booking", "जाँचें और बुकिंग खोलें")}
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label={t("Dismiss reminder", "सूचना हटाएँ")}
                onClick={() => {
                  clearPendingPayment(pendingRecovery.merchantTxnId);
                  setPendingRecovery(null);
                }}
              >
                <X size={15} aria-hidden />
              </button>
            </div>
          </section>
        )}

        <div className="ab-bookings-toolbar">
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

          {allItems.length > 0 && (
            <div className="ab-bookings-search">
              <Search size={15} aria-hidden />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={t(
                  "Search route, PNR, operator…",
                  "रूट, पीएनआर या ऑपरेटर खोजें…",
                )}
                aria-label={t("Search bookings", "बुकिंग खोजें")}
              />
              {searchTerm && (
                <button
                  type="button"
                  className="rb-clear-btn"
                  onClick={() => setSearchTerm("")}
                  aria-label={t("Clear booking search", "खोज साफ़ करें")}
                >
                  <X size={13} aria-hidden />
                </button>
              )}
            </div>
          )}
        </div>

        {list.isError && allItems.length === 0 && (
          <Problem
            error={list.error}
            retry={() =>
              void (list.isFetchNextPageError
                ? list.fetchNextPage()
                : list.refetch())
            }
          />
        )}
        {list.isError && allItems.length > 0 && (
          <div className="ab-refresh-banner" role="status">
            <span>
              {t(
                "Could not sync latest updates. Showing cached trips.",
                "ताज़ा अपडेट नहीं मिल सका। सहेजी गई यात्राएँ दिखाई जा रही हैं।",
              )}
            </span>
            <button
              type="button"
              className="text-button"
              onClick={() => void handleRefresh()}
            >
              {t("Retry", "पुनः प्रयास करें")}
            </button>
          </div>
        )}
        {list.isPending ? (
          <BookingsListSkeleton
            label={t("Loading trips", "यात्राएँ लोड हो रही हैं")}
          />
        ) : items.length && !accessDenied(list.error) ? (
          <div className="stack trip-enter" key={filter}>
            {groups.map(
              ({ future, trips }) =>
                trips.length > 0 && (
                  <section className="stack" key={future ? "future" : "past"}>
                    {filter === "ALL" && !future && (
                      <h2>{t("Past & closed bookings", "पिछली और बंद बुकिंग")}</h2>
                    )}
                    <div className={future ? "trip-gallery" : "stack"}>
                      {trips.map((item) => {
                        const pnr =
                          item.ticket?.pnrNumber || item.providerPnrNo;
                        const activeRefund = item.refunds?.[0];
                        return (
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
                                  href={
                                    "/bookings/" + item.id + "?view=boarding"
                                  }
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
                                    {pnr ? ` · PNR ${pnr}` : ""}
                                    {activeRefund
                                      ? ` · Refund ${statusLabel(activeRefund.status)}`
                                      : ""}
                                  </small>
                                </div>
                              </div>
                              <div className="rb-trip-row-right">
                                <strong>{fare(item.totalFare)}</strong>
                                <span className="rb-link-cta">
                                  {item.status === "PAYMENT_PENDING"
                                    ? t("Resume / verify", "पूरा करें / जाँचें")
                                    : item.status === "HELD" ||
                                        item.status === "INITIATED"
                                      ? t("Complete payment", "भुगतान पूरा करें")
                                      : t("See details", "विवरण देखें")}
                                </span>
                              </div>
                            </Link>
                          </article>
                        );
                      })}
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
          <Empty
            title={
              normalizedQuery
                ? t("No matching bookings", "कोई बुकिंग नहीं मिली")
                : t("No trips in this tab", "इस टैब में कोई यात्रा नहीं")
            }
          >
            <p>
              {normalizedQuery
                ? t(
                    "Try clearing your search filter to see all bookings.",
                    "सभी बुकिंग देखने के लिए खोज फ़िल्टर हटाएँ।",
                  )
                : t(
                    "You have no trips in this category. Plan your next journey today!",
                    "इस श्रेणी में कोई यात्रा नहीं है। आज ही अपनी अगली यात्रा की योजना बनाएं!",
                  )}
            </p>
            <div className="center-row">
              {normalizedQuery ? (
                <button
                  type="button"
                  className="button secondary pill-btn"
                  onClick={() => setSearchTerm("")}
                >
                  {t("Clear search", "खोज हटाएँ")}
                </button>
              ) : (
                <Link href="/" className="button primary pill-btn">
                  {t("Book now", "अभी बुक करें")}
                </Link>
              )}
            </div>
          </Empty>
        )}
      </div>
    </PullToRefresh>
  );
}

function ConfirmationTracker({
  trip,
  liveConnected,
  onCheckNow,
  checking,
}: {
  trip: z.infer<typeof booking>;
  liveConnected: boolean;
  onCheckNow: () => void;
  checking: boolean;
}) {
  const t = useText();
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const paidDone =
    trip.status === "PAYMENT_SUCCESS" ||
    trip.status === "BOOKING_REQUESTED" ||
    trip.status === "BOOKING_UNKNOWN" ||
    trip.status === "CONFIRMED";
  const bookingSent =
    trip.status === "BOOKING_REQUESTED" ||
    trip.status === "BOOKING_UNKNOWN" ||
    trip.status === "CONFIRMED";
  const steps = [
    {
      label: t("Payment received", "भुगतान प्राप्त"),
      sub: t("Verified securely", "सुरक्षित रूप से सत्यापित"),
      state: paidDone ? "done" : "active",
    },
    {
      label: t("Confirming seats with operator", "ऑपरेटर से सीट कन्फर्मेशन"),
      sub: t("Locking seats & boarding pass", "सीटें और बोर्डिंग पास सुरक्षित"),
      state:
        trip.status === "CONFIRMED"
          ? "done"
          : bookingSent
            ? "active"
            : "pending",
    },
    {
      label: t("Issuing E-Ticket & PNR", "ई-टिकट और पीएनआर जारी"),
      sub: t("Generating PDF & SMS receipt", "पीडीएफ और एसएमएस रसीद"),
      state: trip.status === "CONFIRMED" ? "done" : "pending",
    },
  ];

  return (
    <section
      className="pass-confirm trip-enter"
      role="status"
      aria-live="polite"
    >
      <div className="pass-ring" aria-hidden />
      <h2>{t("Confirming your booking…", "बुकिंग की पुष्टि हो रही है…")}</h2>
      <p>
        {t(
          "We’ve received your payment and are issuing your PNR.",
          "भुगतान प्राप्त हुआ, पीएनआर जारी किया जा रहा है।",
        )}
      </p>

      <ol
        className="ab-live-tracker"
        aria-label={t("Booking confirmation steps", "बुकिंग पुष्टि चरण")}
      >
        {steps.map((s, idx) => (
          <li key={s.label} className={`ab-tracker-step ${s.state}`}>
            <span className="ab-tracker-dot" aria-hidden>
              {s.state === "done" ? <Check size={13} /> : idx + 1}
            </span>
            <div>
              <strong>{s.label}</strong>
              <small>{s.sub}</small>
            </div>
          </li>
        ))}
      </ol>

      <div className="ab-tracker-preview">
        <span>
          <strong>
            {trip.fromCityName} → {trip.toCityName}
          </strong>{" "}
          · {dateLabel(trip.journeyDate)}
        </span>
        <span>
          {trip.operatorName} · {fare(trip.totalFare)}
        </span>
      </div>

      {elapsedSec >= 12 && (
        <div className="ab-tracker-delayed">
          <small className="muted">
            {t(
              `Operator response is taking slightly longer (${elapsedSec}s). Your payment is safe; automatic reconciliation is running.`,
              `ऑपरेटर प्रतिक्रिया में थोड़ा समय लग रहा है (${elapsedSec}s)। आपका भुगतान सुरक्षित है।`,
            )}
          </small>
          <button
            type="button"
            className="button secondary pill-btn"
            disabled={checking}
            onClick={onCheckNow}
          >
            <RefreshCw
              size={14}
              aria-hidden
              className={checking ? "rb-spin" : undefined}
            />
            {checking
              ? t("Checking…", "जाँच रहे हैं…")
              : t("Check status now", "अभी स्थिति जाँचें")}
          </button>
        </div>
      )}

      <small className="muted">
        {trip.bookingNumber} ·{" "}
        {liveConnected
          ? t("Live updates active", "लाइव अपडेट सक्रिय")
          : t("Checking automatically", "स्वतः जाँच जारी है")}
      </small>
      <p className="muted">
        {t(
          "You can leave this page safely — your ticket will appear in My bookings. Please don’t pay again.",
          "मेरी बुकिंग में स्थिति देखें। दोबारा भुगतान न करें।",
        )}
      </p>
      <Link
        className="rb-link-cta"
        href={"/help?bookingNumber=" + encodeURIComponent(trip.bookingNumber)}
      >
        {t("Need help?", "सहायता चाहिए?")}
      </Link>
    </section>
  );
}

function RefundTimelineCard({
  refund,
  t,
}: {
  refund: NonNullable<z.infer<typeof booking>["refunds"]>[number];
  t: (en: string, hi: string) => string;
}) {
  const isWallet = refund.destination === "WALLET";
  const isCompleted = refund.status === "COMPLETED";
  const isFailed = refund.status === "FAILED";
  const isProcessing = refund.status === "PROCESSING";

  const steps = [
    { label: t("Requested", "अनुरोधित"), state: "done" },
    {
      label: isWallet
        ? t("Wallet credit", "वॉलेट क्रेडिट")
        : t("Cashfree reversal", "Cashfree वापसी"),
      state: isCompleted
        ? "done"
        : isFailed
          ? "failed"
          : isProcessing
            ? "active"
            : "pending",
    },
    {
      label: isCompleted
        ? t("Settled", "पूर्ण")
        : isFailed
          ? t("Action needed", "सहायता चाहिए")
          : t("Credited", "खाते में जमा"),
      state: isCompleted ? "done" : isFailed ? "failed" : "pending",
    },
  ];

  return (
    <div className="ab-refund-card">
      <div className="rb-refund-row">
        <div>
          <strong>{fare(refund.amount)}</strong>
          <small className="muted">
            {isWallet
              ? t("AiBus Wallet (Instant)", "AiBus वॉलेट (तुरंत)")
              : t(
                  "Original payment mode via Cashfree",
                  "Cashfree मूल भुगतान माध्यम",
                )}
          </small>
        </div>
        <span className="status-pill" data-status={refund.status}>
          {statusLabel(refund.status)}
        </span>
      </div>
      <ol className="ab-refund-steps">
        {steps.map((step) => (
          <li key={step.label} className={step.state}>
            <span className="ab-refund-dot" aria-hidden />
            <span>{step.label}</span>
          </li>
        ))}
      </ol>
      <div className="ab-refund-meta">
        {refund.gatewayRefundId && (
          <small className="muted">
            Ref ID: <code>{refund.gatewayRefundId}</code>
          </small>
        )}
        <small className="muted">
          {isCompleted && refund.completedAt
            ? `${t("Settled", "जमा")}: ${formatTimestamp(refund.completedAt)}`
            : isWallet
              ? t(
                  "Credited instantly on cancellation",
                  "रद्द होने पर तुरंत वॉलेट में जमा",
                )
              : t(
                  "UPI settles in 2–4 hrs; cards/netbanking in 3–5 business days",
                  "UPI में 2–4 घंटे; कार्ड/नेटबैंकिंग में 3–5 कार्यदिवस",
                )}
        </small>
      </div>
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
  const showToast = useToast((s) => s.show);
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

  const onlyWalletPaid =
    Number(trip.walletAmount ?? 0) >= Number(trip.totalFare);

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
          refundToWallet: onlyWalletPaid ? true : refundToWallet,
        },
      });
      setDone(result.cancellation.status);
      setOpen(false);
      showToast(
        result.walletCredited
          ? t(
              "Ticket cancelled & refunded instantly to AiBus Wallet!",
              "टिकट रद्द हुआ और वॉलेट में तुरंत रिफंड हो गया!",
            )
          : t(
              "Ticket cancelled. Refund initiated via Cashfree.",
              "टिकट रद्द हुआ। Cashfree से रिफंड शुरू हो गया।",
            ),
        "success",
      );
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
                  {quote.data.Message ||
                    t(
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
            {!onlyWalletPaid && (
              <fieldset className="ab-refund-mode-fieldset">
                <legend>
                  {t("Where should we send your refund?", "रिफंड कहाँ भेजें?")}
                </legend>
                <label
                  className={
                    !refundToWallet
                      ? "ab-refund-option active"
                      : "ab-refund-option"
                  }
                >
                  <input
                    type="radio"
                    name="refund-destination"
                    checked={!refundToWallet}
                    onChange={() => setRefundToWallet(false)}
                  />
                  <div>
                    <strong>
                      {t(
                        "Original payment source (Cashfree)",
                        "मूल भुगतान माध्यम (Cashfree)",
                      )}
                    </strong>
                    <small className="muted">
                      {t(
                        "UPI in 2–4 hrs · Cards/Netbanking in 3–5 business days",
                        "UPI 2–4 घंटे · कार्ड 3–5 दिन",
                      )}
                    </small>
                  </div>
                </label>
                <label
                  className={
                    refundToWallet
                      ? "ab-refund-option active"
                      : "ab-refund-option"
                  }
                >
                  <input
                    type="radio"
                    name="refund-destination"
                    checked={refundToWallet}
                    onChange={() => setRefundToWallet(true)}
                  />
                  <div>
                    <strong>
                      {t(
                        "Instant refund to AiBus Wallet",
                        "AiBus वॉलेट में तुरंत रिफंड",
                      )}
                    </strong>
                    <small className="muted">
                      {t(
                        "Available immediately for your next bus booking",
                        "अगली बुकिंग के लिए तुरंत उपलब्ध",
                      )}
                    </small>
                  </div>
                </label>
              </fieldset>
            )}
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
  const fromLiveRedirect = params.get("live") === "1";
  const [view, setView] = useState(
    params.get("view") === "boarding" ? "boarding" : "ticket",
  );
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState<string>();
  const [emailBusy, setEmailBusy] = useState(false);
  const [customEmailOpen, setCustomEmailOpen] = useState(false);
  const [recipientEmail, setRecipientEmail] = useState("");
  const [resumeBusy, setResumeBusy] = useState(false);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [paymentActionError, setPaymentActionError] = useState<unknown>();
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
  const searchParams = useSearchParams();
  const isLiveReturn = searchParams.get("live") === "1";
  const autoVerifiedRef = useRef<string | null>(null);
  useEffect(() => {
    preloadCashfreeSdk();
  }, []);
  useEffect(() => {
    if (status) {
      void client.invalidateQueries({ queryKey: ["session", "bookings"] });
      if (["CONFIRMED", "CANCELLED", "REFUNDED"].includes(status))
        void client.invalidateQueries({ queryKey: ["session", "profile"] });
    }
  }, [status, client]);

  const firstPendingCf = query.data?.payments?.find(
    (p) =>
      p.gateway === "CASHFREE" && p.gatewayOrderId && p.status === "PENDING",
  );
  useEffect(() => {
    if (
      status !== "PAYMENT_PENDING" ||
      !firstPendingCf?.gatewayOrderId ||
      autoVerifiedRef.current === firstPendingCf.merchantTxnId
    ) {
      return;
    }
    const storedPending = readPendingPayment(firstPendingCf.merchantTxnId);
    if (!isLiveReturn && !storedPending) return;
    autoVerifiedRef.current = firstPendingCf.merchantTxnId;
    void verifyBookingPayment(
      {
        bookingId: id,
        merchantTxnId: firstPendingCf.merchantTxnId,
        gatewayOrderId: firstPendingCf.gatewayOrderId,
      },
      { maxAttempts: 2, intervalMs: 1200 },
    )
      .then(() => {
        void client.invalidateQueries({ queryKey: ["session", "booking", id] });
      })
      .catch(() => {});
  }, [
    status,
    isLiveReturn,
    firstPendingCf?.merchantTxnId,
    firstPendingCf?.gatewayOrderId,
    id,
    client,
  ]);

  if (query.isPending)
    return (
      <div className="pass-placeholder">
        <BookingDetailSkeleton
          label={t("Loading booking", "बुकिंग लोड हो रही है")}
        />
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
  const pendingCashfree = trip.payments?.find(
    (p) =>
      p.gateway === "CASHFREE" && p.gatewayOrderId && p.status === "PENDING",
  );
  const canResumePayment =
    !query.isError &&
    trip.status === "PAYMENT_PENDING" &&
    Boolean(pendingCashfree?.gatewayOrderId);
  const canInitiateHeldPayment =
    !query.isError &&
    (trip.status === "HELD" || trip.status === "INITIATED") &&
    !pendingCashfree;
  const walletUsed = Number(trip.walletAmount ?? 0);
  const cashfreePaid = Math.max(0, Number(trip.totalFare) - walletUsed);
  const policyList = trip.cancellationPolicy ?? [];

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

  async function checkPaymentStatusNow() {
    if (!pendingCashfree?.gatewayOrderId) return;
    setVerifyBusy(true);
    try {
      const result = await verifyBookingPayment(
        {
          bookingId: trip.id,
          merchantTxnId: pendingCashfree.merchantTxnId,
          gatewayOrderId: pendingCashfree.gatewayOrderId,
        },
        { maxAttempts: 2, intervalMs: 1200 },
      );
      void client.invalidateQueries({ queryKey: ["session", "booking", id] });
      if (result.status === "SUCCESS") {
        showToast(
          t(
            "Payment verified! Confirming seats automatically…",
            "भुगतान सत्यापित! सीटें कन्फर्म हो रही हैं…",
          ),
          "success",
        );
      } else if (
        result.status === "BOOKING_UNKNOWN" ||
        result.status === "BOOKING_FAILED"
      ) {
        showToast(
          t(
            "Payment captured; finalizing booking or automatic refund.",
            "भुगतान प्राप्त हुआ; बुकिंग या स्वतः रिफंड प्रक्रिया में है।",
          ),
          "info",
        );
      } else if (result.status === "FAILED") {
        showToast(
          t("Payment failed or expired.", "भुगतान विफल या समाप्त हो गया।"),
          "info",
        );
      } else {
        showToast(
          t(
            "Still waiting for Cashfree confirmation.",
            "Cashfree पुष्टि की प्रतीक्षा है।",
          ),
          "info",
        );
      }
      void query.refetch();
    } catch {
      showToast(
        t("Could not verify payment right now.", "भुगतान की जाँच नहीं हो सकी।"),
        "info",
      );
    } finally {
      setVerifyBusy(false);
    }
  }

  async function runCashfreeOrderCheckout(
    intent: Awaited<ReturnType<typeof resumePaymentIntent>>,
  ) {
    const outcome = await openCashfreeCheckout(intent, {
      kind: "booking",
      bookingId: trip.id,
    });
    if (outcome.outcome === "redirected") {
      showToast(
        t(
          "Completing payment with Cashfree…",
          "Cashfree पर भुगतान पूरा हो रहा है…",
        ),
        "info",
      );
      return;
    }
    if (outcome.outcome === "error") {
      try {
        const checked = await verifyBookingPayment(
          {
            bookingId: trip.id,
            merchantTxnId: intent.merchantTxnId,
            gatewayOrderId: intent.gatewayOrderId,
          },
          { maxAttempts: 2, intervalMs: 1200 },
        );
        if (
          checked.status === "SUCCESS" ||
          checked.status === "BOOKING_UNKNOWN" ||
          checked.status === "BOOKING_FAILED"
        ) {
          showToast(
            t(
              "Payment received! Updating booking status…",
              "भुगतान प्राप्त! बुकिंग स्थिति अपडेट हो रही है…",
            ),
            "success",
          );
          void query.refetch();
          return;
        }
      } catch {
        // Surface original Cashfree error message below
      }
      showToast(
        outcome.message ||
          t("Payment failed. You can retry.", "भुगतान विफल हुआ। पुनः प्रयास करें।"),
        "info",
      );
      void query.refetch();
      return;
    }
    const result = await verifyBookingPayment(
      {
        bookingId: trip.id,
        merchantTxnId: intent.merchantTxnId,
        gatewayOrderId: intent.gatewayOrderId,
      },
      outcome.outcome === "completed"
        ? { maxAttempts: 12, intervalMs: 2500 }
        : { maxAttempts: 2, intervalMs: 1200 },
    );
    if (result.status !== "SUCCESS") {
      showToast(
        outcome.outcome === "dismissed"
          ? t("Checkout closed before completing payment.", "चेकआउट बंद हो गया।")
          : t("Checking payment status…", "भुगतान की जाँच जारी है…"),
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
  }

  async function resumePayment() {
    if (!pendingCashfree?.gatewayOrderId) return;
    setResumeBusy(true);
    setPaymentActionError(undefined);
    try {
      const intent = await resumePaymentIntent({
        bookingId: trip.id,
        merchantTxnId: pendingCashfree.merchantTxnId,
        gatewayOrderId: pendingCashfree.gatewayOrderId,
      });
      if (!intent) {
        throw new Error(
          t(
            "This payment order is no longer resumable.",
            "यह भुगतान ऑर्डर अब पुनः शुरू नहीं किया जा सकता।",
          ),
        );
      }
      await runCashfreeOrderCheckout(intent);
    } catch (error) {
      setPaymentActionError(error);
      showToast(
        error instanceof Error
          ? error.message
          : t("Could not resume payment.", "भुगतान पुनः शुरू नहीं हो सका।"),
        "info",
      );
      void query.refetch();
    } finally {
      setResumeBusy(false);
    }
  }

  async function startHeldPayment() {
    setResumeBusy(true);
    setPaymentActionError(undefined);
    try {
      const intent = await createBookingPaymentIntent(trip.id);
      await runCashfreeOrderCheckout(intent);
    } catch (error) {
      setPaymentActionError(error);
      showToast(
        error instanceof Error
          ? error.message
          : t("Could not start payment.", "भुगतान शुरू नहीं हो सका।"),
        "info",
      );
      void query.refetch();
    } finally {
      setResumeBusy(false);
    }
  }

  async function resendEmail(customTarget?: string) {
    setEmailBusy(true);
    try {
      const target = customTarget?.trim() || undefined;
      const res = await api(
        `tickets/booking/${trip.id}/resend`,
        resendTicketResult,
        {
          method: "POST",
          session: true,
          body: target ? { email: target } : {},
        },
      );
      showToast(
        res.sent
          ? t(
              `Ticket emailed to ${res.recipient}`,
              `टिकट ${res.recipient} पर भेजा गया`,
            )
          : t(
              "Email skipped (enter a valid email recipient)",
              "ईमेल नहीं भेजा जा सका",
            ),
        res.sent ? "success" : "info",
      );
      if (res.sent) setCustomEmailOpen(false);
    } catch (error) {
      showToast(
        error instanceof ApiError
          ? error.message
          : t("Could not send email right now.", "ईमेल नहीं भेजा जा सका।"),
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
          <p className="muted">{formatBusType(trip.busType)}</p>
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

        {(trip.contactEmail || trip.contactPhone) && (
          <div className="ab-bp-contact-row">
            <small className="muted">
              {t("Booking contact", "संपर्क विवरण")}
            </small>
            <small>
              {[trip.contactEmail, trip.contactPhone]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </div>
        )}

        <div className="rb-fare-summary-box">
          {Number(trip.baseFare ?? 0) > 0 && (
            <div className="rb-fare-line">
              <span>{t("Base fare", "मूल किराया")}</span>
              <span>{fare(trip.baseFare ?? 0)}</span>
            </div>
          )}
          {Number(trip.serviceTax ?? 0) > 0 && (
            <div className="rb-fare-line">
              <span>{t("Taxes & operator GST", "कर और जीएसटी")}</span>
              <span>{fare(trip.serviceTax ?? 0)}</span>
            </div>
          )}
          {Number(trip.convenienceFee ?? 0) > 0 && (
            <div className="rb-fare-line">
              <span>{t("Convenience fee", "सुविधा शुल्क")}</span>
              <span>{fare(trip.convenienceFee ?? 0)}</span>
            </div>
          )}
          {Number(trip.discountAmount ?? 0) > 0 && (
            <div className="rb-fare-line green">
              <span>{t("Coupon savings", "कूपन बचत")}</span>
              <span>-{fare(trip.discountAmount ?? 0)}</span>
            </div>
          )}
          {walletUsed > 0 && (
            <div className="rb-fare-line">
              <span>{t("Paid via AiBus Wallet", "AiBus वॉलेट से भुगतान")}</span>
              <span>{fare(walletUsed)}</span>
            </div>
          )}
          {cashfreePaid > 0 && (
            <div className="rb-fare-line">
              <span>{t("Paid via Cashfree", "Cashfree से भुगतान")}</span>
              <span>{fare(cashfreePaid)}</span>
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

  async function handleDetailRefresh() {
    if (manualRefreshing) return;
    setManualRefreshing(true);
    try {
      if (
        trip.status === "PAYMENT_PENDING" &&
        pendingCashfree?.gatewayOrderId
      ) {
        await verifyBookingPayment(
          {
            bookingId: trip.id,
            merchantTxnId: pendingCashfree.merchantTxnId,
            gatewayOrderId: pendingCashfree.gatewayOrderId,
          },
          { maxAttempts: 1 },
        ).catch(() => {});
      }
      const res = await query.refetch();
      if (res.isError) {
        showToast(
          t(
            "Could not refresh booking status.",
            "बुकिंग स्थिति ताज़ा नहीं हो सकी।",
          ),
          "info",
        );
      }
    } finally {
      setManualRefreshing(false);
    }
  }

  return (
    <PullToRefresh
      onRefresh={handleDetailRefresh}
      isRefreshing={manualRefreshing}
      pullLabel={t(
        "Pull down to refresh ticket",
        "टिकट ताज़ा करने के लिए नीचे खींचें",
      )}
      releaseLabel={t("Release to refresh", "ताज़ा करने के लिए छोड़ें")}
      refreshingLabel={t("Checking status…", "स्थिति जाँच रहे हैं…")}
    >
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
            disabled={manualRefreshing || query.isFetching}
            onClick={() => void handleDetailRefresh()}
          >
            <RefreshCw
              size={15}
              aria-hidden
              className={
                manualRefreshing || query.isFetching ? "rb-spin" : undefined
              }
            />
            {manualRefreshing || query.isFetching
              ? t("Checking…", "जाँच रहे हैं…")
              : t("Refresh status", "स्थिति ताज़ा करें")}
          </button>
        </div>

        {query.isError && (
          <Problem error={query.error} retry={() => void query.refetch()} />
        )}

        {fromLiveRedirect && trip.status === "CONFIRMED" && (
          <section className="ab-confirmed-banner trip-enter" role="status">
            <span className="ab-confirmed-icon" aria-hidden>
              <CheckCircle2 size={22} />
            </span>
            <div>
              <strong>
                {t(
                  "Booking confirmed! Your e-ticket is ready.",
                  "बुकिंग कन्फर्म हो गई! आपका ई-टिकट तैयार है।",
                )}
              </strong>
              <p className="muted">
                {pnr
                  ? t(
                      `PNR ${pnr} issued. Show this digital boarding pass or PDF while boarding.`,
                      `PNR ${pnr} जारी। बोर्डिंग के समय यह डिजिटल पास या पीडीएफ दिखाएँ।`,
                    )
                  : t(
                      "Show this digital boarding pass or PDF while boarding.",
                      "बोर्डिंग के समय यह डिजिटल पास या पीडीएफ दिखाएँ।",
                    )}
              </p>
            </div>
          </section>
        )}

        {isConfirming && (
          <ConfirmationTracker
            trip={trip}
            liveConnected={live.connected}
            onCheckNow={() => void handleDetailRefresh()}
            checking={manualRefreshing || query.isFetching}
          />
        )}

        {trip.status === "REFUND_PENDING" && (
          <section
            className="rb-live-confirm-banner rb-resume-banner"
            role="status"
          >
            <div>
              <strong>
                {t(
                  "Automatic refund in progress",
                  "स्वतः रिफंड प्रक्रिया में है",
                )}
              </strong>
              <p className="muted">
                {t(
                  "Your payment was captured after hold expiry or failed confirmation. A full refund is being processed automatically.",
                  "भुगतान प्राप्त होने के बाद बुकिंग पूरी नहीं हो सकी। पूरा रिफंड स्वतः प्रक्रिया में है।",
                )}
              </p>
            </div>
          </section>
        )}

        {trip.status === "PAYMENT_FAILED" && (
          <section
            className="rb-live-confirm-banner rb-failed-banner"
            role="alert"
          >
            <div>
              <strong>
                {t("Payment failed or expired", "भुगतान विफल या समाप्त")}
              </strong>
              <p className="muted">
                {t(
                  "Check any bank/UPI debit before booking fresh seats on this route.",
                  "इस रूट पर नई सीट बुक करने से पहले किसी भी डेबिट की जाँच करें।",
                )}
              </p>
            </div>
            <Link href="/" className="button primary pill-btn">
              {t("Search buses again", "फिर से बस खोजें")}
              <ArrowRight size={15} aria-hidden />
            </Link>
          </section>
        )}

        {trip.status === "HOLD_EXPIRED" && (
          <section className="rb-live-confirm-banner" role="status">
            <div>
              <strong>{t("Seat hold expired", "सीट होल्ड समाप्त")}</strong>
              <p className="muted">
                {t(
                  "Your temporary seat reservation timed out before payment settled. Search again to pick seats.",
                  "भुगतान से पहले सीट होल्ड समय समाप्त हो गया। नई सीट चुनने के लिए फिर से खोजें।",
                )}
              </p>
            </div>
            <Link href="/" className="button primary pill-btn">
              {t("Book new seats", "नई सीट बुक करें")}
              <ArrowRight size={15} aria-hidden />
            </Link>
          </section>
        )}

        {trip.status === "PAYMENT_PENDING" && !canResumePayment && (
          <p className="notice" role="status">
            {t(
              "Checking payment with Cashfree. If debited, wait for confirmation before paying again.",
              "Cashfree से भुगतान की जाँच जारी है। पैसे कटने पर दोबारा भुगतान न करें।",
            )}
          </p>
        )}

        {canInitiateHeldPayment && (
          <section
            className="rb-live-confirm-banner rb-resume-banner"
            aria-live="polite"
          >
            <div>
              <strong>
                {t(
                  "Seat hold active — complete your Cashfree payment",
                  "सीट होल्ड सक्रिय है — अपना Cashfree भुगतान पूरा करें",
                )}
              </strong>
              <p className="muted">
                {t(
                  "Your seats are reserved for this booking. Pay before the hold expires to issue your ticket.",
                  "आपकी सीटें इस बुकिंग के लिए आरक्षित हैं। टिकट जारी करने के लिए होल्ड समाप्त होने से पहले भुगतान करें।",
                )}
              </p>
            </div>
            <div className="ab-resume-actions">
              <button
                type="button"
                className="button primary pill-btn"
                disabled={resumeBusy || verifyBusy || query.isFetching}
                onClick={() => void startHeldPayment()}
              >
                <ShieldCheck size={16} aria-hidden />
                {resumeBusy
                  ? t("Opening checkout…", "चेकआउट खुल रहा है…")
                  : t("Pay via Cashfree", "Cashfree से भुगतान करें")}
              </button>
            </div>
          </section>
        )}

        {Boolean(paymentActionError) && <Problem error={paymentActionError} />}

        {canResumePayment && (
          <section
            className="rb-live-confirm-banner rb-resume-banner"
            aria-live="polite"
          >
            <div>
              <strong>
                {t(
                  "Complete or verify your Cashfree payment",
                  "अपना Cashfree भुगतान पूरा या सत्यापित करें",
                )}
              </strong>
              <p className="muted">
                {t(
                  "If you already approved UPI/payment, tap Verify now. Otherwise resume checkout.",
                  "यदि आपने UPI से भुगतान कर दिया है तो अभी सत्यापित करें, अन्यथा चेकआउट पूरा करें।",
                )}
              </p>
            </div>
            <div className="ab-resume-actions">
              <button
                type="button"
                className="button secondary pill-btn"
                disabled={verifyBusy || resumeBusy}
                onClick={() => void checkPaymentStatusNow()}
              >
                <Clock size={15} aria-hidden />
                {verifyBusy
                  ? t("Checking…", "जाँच रहे हैं…")
                  : t("Verify payment", "भुगतान जाँचें")}
              </button>
              <button
                type="button"
                className="button primary pill-btn"
                disabled={resumeBusy || verifyBusy || query.isFetching}
                onClick={() => void resumePayment()}
              >
                <ShieldCheck size={16} aria-hidden />
                {resumeBusy
                  ? t("Opening checkout…", "चेकआउट खुल रहा है…")
                  : t("Pay via Cashfree", "Cashfree से भुगतान करें")}
              </button>
            </div>
          </section>
        )}

        {trip.status === "BOOKING_FAILED" && (
          <section
            className="rb-live-confirm-banner rb-failed-banner"
            role="alert"
          >
            <div>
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
            </div>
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
                ["ticket", t("Ticket & receipt", "टिकट और रसीद")],
                ["boarding", t("Boarding & dropping", "बोर्डिंग और ड्रॉपिंग")],
                ["updates", t("Status & timeline", "स्थिति और टाइमलाइन")],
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
                <div className="ab-status-row">
                  <strong>{t("Booking status", "बुकिंग स्थिति")}</strong>
                  <span className="status-pill" data-status={trip.status}>
                    {statusLabel(trip.status)}
                  </span>
                </div>
                {trip.createdAt && (
                  <small className="muted">
                    {t("Booked", "बुक किया गया")}:{" "}
                    {formatTimestamp(trip.createdAt)}
                    {trip.confirmedAt
                      ? ` · ${t("Confirmed", "कन्फर्म")}: ${formatTimestamp(trip.confirmedAt)}`
                      : ""}
                    {trip.cancelledAt
                      ? ` · ${t("Cancelled", "रद्द")}: ${formatTimestamp(trip.cancelledAt)}`
                      : ""}
                  </small>
                )}
                {needsUpdates(trip) && (
                  <p>
                    {t(
                      "Checking automatically. Please don’t pay again.",
                      "जाँच जारी है। दोबारा भुगतान न करें।",
                    )}
                  </p>
                )}
                {trip.status === "CONFIRMED" && (
                  <p className="muted">
                    {t(
                      "GPS tracking link activates closer to departure when enabled by the operator.",
                      "ऑपरेटर द्वारा सक्रिय होने पर प्रस्थान के समय लाइव ट्रैकिंग उपलब्ध होती है।",
                    )}
                  </p>
                )}
                {!!trip.refunds?.length && (
                  <div className="stack">
                    <h3>{t("Refund updates", "रिफंड अपडेट")}</h3>
                    {trip.refunds.map((refund) => (
                      <RefundTimelineCard
                        key={refund.id}
                        refund={refund}
                        t={t}
                      />
                    ))}
                  </div>
                )}
              </section>
            ) : (
              <div className="rb-ticket-detail-grid trip-enter">
                {/* Left: Boarding-Pass Card + Policy */}
                <div className="stack">
                  {pass}

                  {policyList.length > 0 && (
                    <section className="panel padded stack ab-policy-panel">
                      <h3>
                        {t(
                          "Operator cancellation policy",
                          "ऑपरेटर रद्दीकरण नीति",
                        )}
                      </h3>
                      <div className="ab-policy-table">
                        {policyList.map((rule, index) => (
                          <div key={index} className="ab-policy-row">
                            <span>{formatCancellationWindow(rule, t)}</span>
                            <strong>
                              {rule.Pct !== undefined
                                ? `${rule.Pct}% ${t("deduction", "कटौती")}`
                                : rule.Amt !== undefined
                                  ? `${fare(rule.Amt)} ${t("fee", "शुल्क")}`
                                  : t("As per operator", "ऑपरेटर नियम")}
                            </strong>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </div>

                {/* Right: Actions, Payment Receipt, Refunds, Cancellation, Help */}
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
                              {pdfBusy
                                ? t("Preparing PDF…", "पीडीएफ बन रही है…")
                                : t(
                                    "Download PDF ticket",
                                    "पीडीएफ टिकट डाउनलोड",
                                  )}
                            </button>
                            <button
                              type="button"
                              className="button secondary pill-btn"
                              disabled={emailBusy}
                              onClick={() => void resendEmail()}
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
                            <Download size={16} aria-hidden />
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

                    {!query.isError &&
                      trip.status === "CONFIRMED" &&
                      ticketNo &&
                      pnr && (
                        <div className="ab-custom-email-wrap">
                          {!customEmailOpen ? (
                            <button
                              type="button"
                              className="ab-link-inline"
                              onClick={() => {
                                setRecipientEmail(trip.contactEmail ?? "");
                                setCustomEmailOpen(true);
                              }}
                            >
                              <Sparkles size={13} aria-hidden />
                              {t(
                                "Send to a different email address",
                                "किसी अन्य ईमेल पर भेजें",
                              )}
                            </button>
                          ) : (
                            <form
                              className="ab-inline-email-form"
                              onSubmit={(e) => {
                                e.preventDefault();
                                void resendEmail(recipientEmail);
                              }}
                            >
                              <input
                                type="email"
                                required
                                placeholder="name@example.com"
                                value={recipientEmail}
                                onChange={(e) =>
                                  setRecipientEmail(e.target.value)
                                }
                                aria-label={t("Recipient email", "ईमेल पता")}
                              />
                              <button
                                type="submit"
                                className="button primary pill-btn"
                                disabled={emailBusy}
                              >
                                {t("Send", "भेजें")}
                              </button>
                              <button
                                type="button"
                                className="button secondary pill-btn"
                                onClick={() => setCustomEmailOpen(false)}
                              >
                                {t("Cancel", "बंद")}
                              </button>
                            </form>
                          )}
                        </div>
                      )}

                    {pdfError && (
                      <p className="field-error" role="alert">
                        {pdfError}
                      </p>
                    )}
                  </section>

                  {(!!trip.payments?.length || walletUsed > 0) && (
                    <section className="panel padded stack ab-receipt-card">
                      <div className="ab-receipt-head">
                        <h3>
                          <ReceiptText size={16} aria-hidden />
                          {t("Payment receipt", "भुगतान रसीद")}
                        </h3>
                        <span className="muted">Cashfree · Wallet</span>
                      </div>
                      {walletUsed > 0 && (
                        <div className="ab-payment-item">
                          <div>
                            <strong>
                              <Wallet size={14} aria-hidden />{" "}
                              {t("AiBus Wallet", "AiBus वॉलेट")}
                            </strong>
                            <small className="muted">
                              {t("Instant wallet deduction", "तुरंत वॉलेट भुगतान")}
                            </small>
                          </div>
                          <div className="ab-payment-right">
                            <strong>{fare(walletUsed)}</strong>
                            <span className="status-pill" data-status="SUCCESS">
                              {t("settled", "पूर्ण")}
                            </span>
                          </div>
                        </div>
                      )}
                      {trip.payments?.map((pay) => (
                        <div key={pay.id} className="ab-payment-item">
                          <div>
                            <strong>
                              <CreditCard size={14} aria-hidden />{" "}
                              {pay.gateway === "CASHFREE"
                                ? "Cashfree"
                                : pay.gateway}
                              {pay.paymentMethod
                                ? ` (${pay.paymentMethod})`
                                : ""}
                            </strong>
                            <small className="muted">
                              Order: <code>{pay.merchantTxnId}</code>
                              <button
                                type="button"
                                className="ab-copy-mini"
                                onClick={() =>
                                  copyValue("Order ID", pay.merchantTxnId)
                                }
                                aria-label="Copy transaction ID"
                              >
                                {copiedField === "Order ID" ? (
                                  <Check size={12} />
                                ) : (
                                  <Copy size={12} />
                                )}
                              </button>
                            </small>
                            {pay.gatewayPaymentId && (
                              <small className="muted">
                                Ref: {pay.gatewayPaymentId}
                                {pay.webhookVerified ? " · Verified" : ""}
                              </small>
                            )}
                          </div>
                          <div className="ab-payment-right">
                            <strong>{fare(pay.amount)}</strong>
                            <span
                              className="status-pill"
                              data-status={pay.status}
                            >
                              {statusLabel(pay.status)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </section>
                  )}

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
                      <h3>{t("Refund tracker", "रिफंड ट्रैकर")}</h3>
                      {trip.refunds.map((refund) => (
                        <RefundTimelineCard
                          key={refund.id}
                          refund={refund}
                          t={t}
                        />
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
    </PullToRefresh>
  );
}

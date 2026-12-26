"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useInfiniteQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  BusFront,
  ChevronRight,
  MapPin,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import { api, ApiError } from "@/src/api/client";
import { bookingPage } from "@/src/api/contracts";
import { PullToRefresh } from "@/src/components/pull-to-refresh";
import { BookingsListSkeleton, Empty, Problem } from "@/src/components/state";
import { useText, useToast } from "@/src/components/providers";
import { SignIn, isSignedOut, useProfile } from "@/src/features/auth";
import {
  clearPendingPayment,
  listRecentPendingPayments,
  verifyBookingPayment,
  type PendingPaymentContext,
} from "@/src/features/cashfree";
import {
  dateLabel,
  daysAhead,
  departureTime,
  fare,
  shiftDate,
} from "@/src/features/journey";
import { needsUpdates } from "@/src/features/trip-tools";
import { TRANSITIONAL_BOOKING_STATUSES } from "@/src/features/use-booking-live";
import { AccountBookingsShell } from "./AccountBookingsShell";
import { BookingFilterDialog } from "./BookingFilterDialog";
import { NoTripsIllustration } from "./NoTripsIllustration";
import {
  ACTIONABLE_BOOKING_STATUSES,
  BOOKING_FILTERS,
  FAILED_BOOKING_STATUSES,
  classifyPastStatus,
  sortableTripMs,
  statusLabel,
  statusTone,
  type PastStatusFilter,
  type TimeframeFilter,
  type Trip,
  type TripFilter,
} from "./utils";

function accessDenied(error: unknown) {
  return error instanceof ApiError && [401, 403, 404].includes(error.status);
}

function isUpcomingTrip(item: Trip, today: string) {
  return (
    item.journeyDate >= today &&
    !item.cancelledAt &&
    (item.status === "CONFIRMED" ||
      TRANSITIONAL_BOOKING_STATUSES.has(item.status))
  );
}

const PAST_CHIPS: Array<[PastStatusFilter, string, string]> = [
  ["ALL", "All", "सभी"],
  ["COMPLETED", "Completed", "पूर्ण"],
  ["CANCELLED", "Cancelled", "रद्द"],
  ["FAILED", "Failed", "विफल"],
];

function getTripNoticeBanner(
  item: Trip,
  t: (en: string, hi: string) => string,
): {
  tone: "danger" | "warning" | "info" | "success";
  text: string;
  cta: string;
} | null {
  const activeRefund = item.refunds?.[0];
  if (item.status === "PAYMENT_FAILED") {
    return {
      tone: "danger",
      text: t("Payment failed", "भुगतान विफल"),
      cta: t("See details", "विवरण देखें"),
    };
  }
  if (item.status === "HOLD_EXPIRED" || item.status === "HOLD_FAILED") {
    return {
      tone: "danger",
      text: t("Seat hold expired", "सीट होल्ड समाप्त"),
      cta: t("See details", "विवरण देखें"),
    };
  }
  if (item.status === "BOOKING_FAILED") {
    return {
      tone: "danger",
      text: activeRefund
        ? `${t("Booking failed · Refund", "बुकिंग विफल · रिफंड")} ${statusLabel(activeRefund.status)}`
        : t("Booking failed · Auto-refund queued", "बुकिंग विफल · स्वतः रिफंड"),
      cta: t("See details", "विवरण देखें"),
    };
  }
  if (item.status === "CANCELLATION_FAILED") {
    return {
      tone: "danger",
      text: t("Cancellation confirmation failed", "रद्दीकरण पुष्टि विफल रही"),
      cta: t("See details", "विवरण देखें"),
    };
  }
  if (item.status === "CANCELLATION_REQUESTED") {
    return {
      tone: "warning",
      text: t(
        "Cancellation requested — awaiting operator",
        "रद्दीकरण अनुरोधित — ऑपरेटर की प्रतीक्षा",
      ),
      cta: t("Track status", "स्थिति देखें"),
    };
  }
  if (item.status === "PAYMENT_PENDING") {
    return {
      tone: "warning",
      text: t("Payment pending verification", "भुगतान सत्यापन लंबित है"),
      cta: t("Resume / verify", "पूरा करें / जाँचें"),
    };
  }
  if (item.status === "HELD" || item.status === "INITIATED") {
    return {
      tone: "warning",
      text: t("Seat hold active — finish payment", "सीट होल्ड सक्रिय — भुगतान करें"),
      cta: t("Complete payment", "भुगतान पूरा करें"),
    };
  }
  if (item.status === "REFUND_PENDING") {
    return {
      tone: "warning",
      text: t("Automatic refund in progress", "स्वतः रिफंड प्रक्रिया में है"),
      cta: t("Track refund", "रिफंड ट्रैक करें"),
    };
  }
  if (
    activeRefund ||
    item.status === "CANCELLED" ||
    item.status === "REFUNDED"
  ) {
    if (activeRefund) {
      return {
        tone: activeRefund.status === "COMPLETED" ? "success" : "info",
        text: `${t("Refund", "रिफंड")} ${statusLabel(activeRefund.status)} · ${fare(activeRefund.amount)}`,
        cta: t("See details", "विवरण देखें"),
      };
    }
    return {
      tone: "info",
      text: t("Ticket cancelled", "टिकट रद्द"),
      cta: t("See details", "विवरण देखें"),
    };
  }
  return null;
}

export function Bookings() {
  const t = useText();
  const router = useRouter();
  const showToast = useToast((s) => s.show);
  const params = useSearchParams();

  const [searchTerm, setSearchTerm] = useState("");
  const [pastStatusFilter, setPastStatusFilter] =
    useState<PastStatusFilter>("ALL");
  const [timeframeFilter, setTimeframeFilter] =
    useState<TimeframeFilter>("ALL");
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [pendingRecovery, setPendingRecovery] =
    useState<PendingPaymentContext | null>(null);
  const [recoveryBusy, setRecoveryBusy] = useState(false);

  const rawFilter = params.get("filter");
  const filter: TripFilter = BOOKING_FILTERS.some(([key]) => key === rawFilter)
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

  const allItems = useMemo(() => {
    const rows = list.data?.pages.flatMap((page) => page.items) ?? [];
    return [...new Map(rows.map((row) => [row.id, row])).values()];
  }, [list.data]);

  const today = daysAhead(0);
  const cutoff30 = shiftDate(today, -30);
  const cutoff180 = shiftDate(today, -180);
  const normalizedQuery = searchTerm.trim().toLowerCase();

  const searchedItems = useMemo(() => {
    if (!normalizedQuery) return allItems;
    return allItems.filter((item) => {
      const hay = [
        item.fromCityName,
        item.toCityName,
        item.operatorName,
        item.bookingNumber,
        item.ticket?.pnrNumber,
        item.providerPnrNo,
        item.ticket?.ticketNumber,
        item.providerTicketNo,
        item.pickupLocation,
        item.dropoffLocation,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(normalizedQuery);
    });
  }, [allItems, normalizedQuery]);

  const upcomingTrips = useMemo(
    () =>
      searchedItems
        .filter((item) => isUpcomingTrip(item, today))
        .sort(
          (a, b) =>
            sortableTripMs(a.journeyDate, a.pickupTime) -
            sortableTripMs(b.journeyDate, b.pickupTime),
        ),
    [searchedItems, today],
  );

  const rawPastTrips = useMemo(
    () =>
      filter === "UPCOMING"
        ? []
        : searchedItems.filter((item) => !isUpcomingTrip(item, today)),
    [filter, searchedItems, today],
  );

  const filteredPastTrips = useMemo(() => {
    return rawPastTrips.filter((item) => {
      if (filter !== "CANCELLED" && pastStatusFilter !== "ALL") {
        if (classifyPastStatus(item) !== pastStatusFilter) return false;
      }
      if (timeframeFilter === "30D" && item.journeyDate < cutoff30) {
        return false;
      }
      if (timeframeFilter === "6M" && item.journeyDate < cutoff180) {
        return false;
      }
      return true;
    });
  }, [
    rawPastTrips,
    filter,
    pastStatusFilter,
    timeframeFilter,
    cutoff30,
    cutoff180,
  ]);

  const activeModalFiltersCount =
    (pastStatusFilter !== "ALL" ? 1 : 0) + (timeframeFilter !== "ALL" ? 1 : 0);

  if (list.isError && isSignedOut(list.error)) {
    return (
      <AccountBookingsShell activeRoute="bookings">
        <SignedOutBookingsView />
      </AccountBookingsShell>
    );
  }
  if (profile.isPending) {
    return (
      <AccountBookingsShell activeRoute="bookings">
        <BookingsListSkeleton
          label={t("Loading bookings", "बुकिंग लोड हो रही हैं")}
        />
      </AccountBookingsShell>
    );
  }
  if (profile.isError) {
    return isSignedOut(profile.error) ? (
      <AccountBookingsShell activeRoute="bookings">
        <SignedOutBookingsView />
      </AccountBookingsShell>
    ) : (
      <AccountBookingsShell activeRoute="bookings">
        <Problem error={profile.error} retry={() => void profile.refetch()} />
      </AccountBookingsShell>
    );
  }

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

  function changeMainFilter(nextFilter: TripFilter) {
    if (nextFilter !== "ALL" && nextFilter !== "PAST_TRIPS") {
      setPastStatusFilter("ALL");
    }
    router.replace(`/bookings?filter=${nextFilter}`, { scroll: false });
  }

  const showUpcomingSection = filter === "ALL" || filter === "UPCOMING";
  const showPastSection = filter !== "UPCOMING";

  return (
    <AccountBookingsShell user={profile.data} activeRoute="bookings">
      <PullToRefresh
        onRefresh={handleRefresh}
        isRefreshing={manualRefreshing}
        pullLabel={t("Pull down to refresh trips", "ताज़ा करने के लिए नीचे खींचें")}
        releaseLabel={t("Release to refresh", "ताज़ा करने के लिए छोड़ें")}
        refreshingLabel={t("Refreshing trips…", "यात्राएँ ताज़ा हो रही हैं…")}
      >
        <div className="rbb-bookings-root trips-page">
          {/* Unified Responsive Header: App bar on mobile (<=1050px), RedBus title card on desktop */}
          <header className="rbb-head-card">
            <div className="rbb-head-left">
              <Link
                href="/"
                className="rbb-mobile-back"
                aria-label={t("Back to home", "होम पर वापस जाएँ")}
              >
                <ArrowLeft size={20} aria-hidden />
              </Link>
              <div className="rbb-head-titles">
                <h1>{t("My bookings", "मेरी बुकिंग")}</h1>
                <div className="rbb-head-meta">
                  {lastSyncedAt && (
                    <small className="ab-synced-chip muted">
                      {t(`Updated ${lastSyncedAt}`, `अपडेट ${lastSyncedAt}`)}
                    </small>
                  )}
                  <p className="muted rbb-head-sub">
                    {t(
                      "Track upcoming journeys, download PDF tickets, monitor refunds, or cancel seats.",
                      "आगामी यात्राएँ ट्रैक करें, पीडीएफ टिकट डाउनलोड करें, रिफंड देखें या सीट रद्द करें।",
                    )}
                  </p>
                </div>
              </div>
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
                  size={19}
                  aria-hidden
                />
              </button>
              <Link
                href="/manage"
                className="button secondary pill-btn rbb-head-lookup"
              >
                {t("Lookup by PNR / Booking ID", "पीएनआर से खोजें")}
              </Link>
            </div>
          </header>

          {/* Pending Cashfree Payment Recovery Banner */}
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

          {/* Top Navigation Tabs + Search Bar */}
          <div className="rbb-toolbar">
            <div
              className="tabs"
              role="group"
              aria-label={t("Trip filter", "यात्रा फ़िल्टर")}
            >
              {BOOKING_FILTERS.map(([key, en, hi]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={filter === key}
                  className={filter === key ? "tab active" : "tab"}
                  onClick={() => changeMainFilter(key)}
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
          ) : !accessDenied(list.error) && !list.isError ? (
            <div className="rbb-sections-stack trip-enter" key={filter}>
              {/* 1. UPCOMING SECTION */}
              {showUpcomingSection && (
                <section
                  className="rbb-upcoming-section"
                  aria-label={t("Upcoming trips", "आगामी यात्राएँ")}
                >
                  {upcomingTrips.length > 0 ? (
                    <div className="trip-gallery">
                      {upcomingTrips.map((item) => {
                        const pnr =
                          item.ticket?.pnrNumber || item.providerPnrNo;
                        const activeRefund = item.refunds?.[0];
                        return (
                          <article className="trip-shell" key={item.id}>
                            <div className="trip-sky">
                              <div>
                                <strong>
                                  {departureTime(item.pickupTime || "")}
                                </strong>
                                {item.journeyDate === today &&
                                  t("Today, ", "आज, ")}
                                {dateLabel(item.journeyDate)}
                              </div>
                              <div className="rbb-sky-actions">
                                <span
                                  className="status-pill"
                                  data-status={item.status}
                                  data-tone={statusTone(item.status)}
                                >
                                  {statusLabel(item.status)}
                                </span>
                                <Link
                                  href={`/bookings/${item.id}?view=boarding`}
                                >
                                  <MapPin size={15} aria-hidden />
                                  {t("Boarding point", "बोर्डिंग पॉइंट")}
                                </Link>
                              </div>
                            </div>

                            <Link
                              href={`/bookings/${item.id}`}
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
                                      data-tone={statusTone(item.status)}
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
                                    : ACTIONABLE_BOOKING_STATUSES.has(
                                          item.status,
                                        )
                                      ? t("Complete payment", "भुगतान पूरा करें")
                                      : t("See details", "विवरण देखें")}
                                </span>
                              </div>
                            </Link>
                          </article>
                        );
                      })}
                    </div>
                  ) : !normalizedQuery ? (
                    <div className="rbb-upcoming-empty">
                      <div className="rbb-upcoming-empty-inner">
                        <NoTripsIllustration />
                        <p>
                          {t(
                            "You have no upcoming trips. Plan your next journey today!",
                            "आपकी कोई आगामी यात्रा नहीं है। आज ही अपनी अगली यात्रा की योजना बनाएं!",
                          )}
                        </p>
                        <Link href="/" className="rbb-blush-cta">
                          {t("Book now", "अभी बुक करें")}
                        </Link>
                      </div>
                    </div>
                  ) : null}
                </section>
              )}

              {/* 2. PAST BOOKINGS CARD (RedBus pastContent white card) */}
              {showPastSection && (
                <section
                  className="rbb-past-section"
                  aria-label={t("Past Bookings", "पिछली बुकिंग")}
                >
                  <div className="rbb-past-card">
                    <div className="rbb-past-head">
                      <h2>
                        {filter === "CANCELLED"
                          ? t("Cancelled Bookings", "रद्द बुकिंग")
                          : t("Past Bookings", "पिछली बुकिंग")}
                      </h2>
                      <button
                        type="button"
                        className={
                          activeModalFiltersCount > 0
                            ? "rbb-filter-trigger active"
                            : "rbb-filter-trigger"
                        }
                        onClick={() => setFilterSheetOpen(true)}
                        aria-label={t(
                          "Filter past bookings",
                          "पिछली बुकिंग फ़िल्टर करें",
                        )}
                      >
                        <SlidersHorizontal size={18} aria-hidden />
                        {activeModalFiltersCount > 0 && (
                          <span className="rbb-filter-dot" aria-hidden>
                            {activeModalFiltersCount}
                          </span>
                        )}
                      </button>
                    </div>

                    {filter !== "CANCELLED" && (
                      <div
                        className="rbb-chip-row"
                        role="group"
                        aria-label={t(
                          "Booking status filter",
                          "बुकिंग स्थिति फ़िल्टर",
                        )}
                      >
                        {PAST_CHIPS.map(([key, en, hi]) => (
                          <button
                            key={key}
                            type="button"
                            aria-pressed={pastStatusFilter === key}
                            className={
                              pastStatusFilter === key
                                ? "rbb-chip active"
                                : "rbb-chip"
                            }
                            onClick={() => setPastStatusFilter(key)}
                          >
                            {t(en, hi)}
                          </button>
                        ))}
                      </div>
                    )}

                    {filteredPastTrips.length > 0 ? (
                      <div className="rbb-past-list">
                        {filteredPastTrips.map((item) => {
                          const pnr =
                            item.ticket?.pnrNumber || item.providerPnrNo;
                          const notice = getTripNoticeBanner(item, t);
                          const isFailed = FAILED_BOOKING_STATUSES.has(
                            item.status,
                          );
                          const isCancelled = Boolean(
                            item.cancelledAt || item.status === "CANCELLED",
                          );

                          return (
                            <article key={item.id} className="rbb-past-item">
                              <Link
                                href={`/bookings/${item.id}`}
                                className="rbb-past-link"
                              >
                                <div className="rbb-past-top">
                                  <span className="rbb-mode-badge">
                                    <BusFront size={15} aria-hidden />
                                    <span>AiBus</span>
                                  </span>
                                  <div className="rbb-past-right-meta">
                                    {(isFailed ||
                                      isCancelled ||
                                      item.status !== "CONFIRMED") && (
                                      <span
                                        className="status-pill"
                                        data-status={item.status}
                                        data-tone={statusTone(item.status)}
                                      >
                                        {statusLabel(item.status)}
                                      </span>
                                    )}
                                    {!!item.seats?.length && (
                                      <span
                                        className="rbb-pax-badge"
                                        title={t("Seats", "सीटें")}
                                      >
                                        <Users size={14} aria-hidden />
                                        {item.seats.length}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="rbb-past-main">
                                  <div className="rbb-past-info">
                                    <h3 className="rbb-past-route">
                                      {item.fromCityName}{" "}
                                      <ArrowRight
                                        size={15}
                                        className="rbb-route-arrow"
                                        aria-hidden
                                      />{" "}
                                      {item.toCityName}
                                    </h3>
                                    <p className="rbb-past-datetime">
                                      {dateLabel(item.journeyDate)}
                                      {item.pickupTime
                                        ? `, ${departureTime(item.pickupTime)}`
                                        : ""}
                                    </p>
                                    <p className="rbb-past-service">
                                      <span>Bus · {item.operatorName}</span>
                                      <span className="muted">
                                        {" "}
                                        · {item.bookingNumber}
                                        {pnr ? ` · PNR ${pnr}` : ""}
                                      </span>
                                    </p>
                                  </div>
                                  <div className="rbb-past-fare-col">
                                    <strong>{fare(item.totalFare)}</strong>
                                    <ChevronRight
                                      size={16}
                                      className="muted"
                                      aria-hidden
                                    />
                                  </div>
                                </div>

                                {notice && (
                                  <div
                                    className={`rbb-past-alert tone-${notice.tone}`}
                                  >
                                    <span>{notice.text}</span>
                                    <span className="rbb-past-alert-cta">
                                      {notice.cta}
                                    </span>
                                  </div>
                                )}
                              </Link>
                            </article>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="rbb-past-empty">
                        <p className="muted">
                          {normalizedQuery
                            ? t(
                                "No loaded bookings matched your search.",
                                "आपकी खोज से कोई लोड की गई बुकिंग नहीं मिली।",
                              )
                            : activeModalFiltersCount > 0
                              ? t(
                                  "No bookings match the selected filters.",
                                  "चयनित फ़िल्टर से कोई बुकिंग नहीं मिली।",
                                )
                              : filter === "CANCELLED"
                                ? t(
                                    "You have no cancelled bookings.",
                                    "आपकी कोई रद्द बुकिंग नहीं है।",
                                  )
                                : t(
                                    "No past bookings yet.",
                                    "अभी तक कोई पिछली बुकिंग नहीं है।",
                                  )}
                        </p>
                        {(normalizedQuery || activeModalFiltersCount > 0) && (
                          <div className="rbb-empty-actions">
                            {normalizedQuery && (
                              <button
                                type="button"
                                className="button secondary pill-btn"
                                onClick={() => setSearchTerm("")}
                              >
                                {t("Clear search", "खोज हटाएँ")}
                              </button>
                            )}
                            {activeModalFiltersCount > 0 && (
                              <button
                                type="button"
                                className="button secondary pill-btn"
                                onClick={() => {
                                  setPastStatusFilter("ALL");
                                  setTimeframeFilter("ALL");
                                }}
                              >
                                {t("Clear filters", "फ़िल्टर हटाएँ")}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </section>
              )}

              {/* Search empty state when UPCOMING-only filter + search yielded 0 */}
              {!showPastSection &&
                upcomingTrips.length === 0 &&
                normalizedQuery && (
                  <Empty title={t("No matching bookings", "कोई बुकिंग नहीं मिली")}>
                    <p>
                      {t(
                        "Try clearing your search filter to see upcoming bookings.",
                        "आगामी बुकिंग देखने के लिए खोज फ़िल्टर हटाएँ।",
                      )}
                    </p>
                    <div className="center-row">
                      <button
                        type="button"
                        className="button secondary pill-btn"
                        onClick={() => setSearchTerm("")}
                      >
                        {t("Clear search", "खोज हटाएँ")}
                      </button>
                    </div>
                  </Empty>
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
                      : normalizedQuery
                        ? t(
                            "Load more trips to search",
                            "खोजने के लिए और यात्राएँ लोड करें",
                          )
                        : t("Load more", "और दिखाएँ")}
                  </button>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </PullToRefresh>

      <BookingFilterDialog
        open={filterSheetOpen}
        onOpenChange={setFilterSheetOpen}
        statusFilter={pastStatusFilter}
        timeframeFilter={timeframeFilter}
        onApply={(nextStatus, nextTime) => {
          setPastStatusFilter(nextStatus);
          setTimeframeFilter(nextTime);
        }}
      />
    </AccountBookingsShell>
  );
}

function SignedOutBookingsView() {
  const t = useText();
  return (
    <div className="rbb-signed-out-wrap">
      <div className="rbb-mobile-topbar">
        <Link
          href="/"
          className="rbb-mobile-back"
          aria-label={t("Back to home", "होम पर वापस जाएँ")}
        >
          <ArrowLeft size={20} aria-hidden />
        </Link>
        <div className="rbb-mobile-title-wrap">
          <span className="rbb-mobile-title">
            {t("My bookings", "मेरी बुकिंग")}
          </span>
        </div>
      </div>

      <div className="rbb-guest-hero panel padded">
        <NoTripsIllustration />
        <h1>
          {t("Login to manage your trips", "यात्राएँ प्रबंधित करने के लिए लॉग इन करें")}
        </h1>
        <p className="muted">
          {t(
            "Track, modify or cancel with ease",
            "आसानी से ट्रैक करें, डाउनलोड करें या रद्द करें",
          )}
        </p>
      </div>

      <SignIn />

      <div className="rbb-guest-lookup-card panel padded">
        <div>
          <strong>
            {t(
              "Have a Booking Number or PNR?",
              "क्या आपके पास बुकिंग नंबर या पीएनआर है?",
            )}
          </strong>
          <p className="muted">
            {t(
              "Download or cancel a guest ticket directly without signing in.",
              "साइन इन किए बिना सीधे टिकट खोजें, डाउनलोड करें या रद्द करें।",
            )}
          </p>
        </div>
        <Link href="/manage" className="button secondary pill-btn">
          {t("Lookup ticket", "टिकट खोजें")}
        </Link>
      </div>
    </div>
  );
}

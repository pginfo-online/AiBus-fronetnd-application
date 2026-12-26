"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  Headphones,
  Mail,
  MessageSquare,
  QrCode,
  ReceiptText,
  RefreshCw,
  Share2,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import { api, ApiError } from "@/src/api/client";
import { booking, resendTicketResult } from "@/src/api/contracts";
import { PullToRefresh } from "@/src/components/pull-to-refresh";
import { BookingDetailSkeleton, Problem } from "@/src/components/state";
import { useText, useToast } from "@/src/components/providers";
import { SignIn, isSignedOut } from "@/src/features/auth";
import {
  openCashfreeCheckout,
  preloadCashfreeSdk,
  readPendingPayment,
  requestDynamicUpiQr,
  verifyBookingPayment,
} from "@/src/features/cashfree";
import {
  UpiQrPaymentModal,
  type UpiQrTarget,
} from "@/src/features/upi-qr-modal";
import {
  createBookingPaymentIntent,
  resumePaymentIntent,
} from "@/src/features/checkout-requests";
import { fare } from "@/src/features/journey";
import { Boarding, TicketActions } from "@/src/features/ticket-view";
import { needsUpdates } from "@/src/features/trip-tools";
import { useBookingLive } from "@/src/features/use-booking-live";
import { BoardingPassCard } from "./BoardingPassCard";
import { CancelTicketCard } from "./CancelTicketCard";
import { ConfirmationTracker } from "./ConfirmationTracker";
import { RefundTimelineCard } from "./RefundTimelineCard";
import {
  downloadTicketPdf,
  formatCancellationWindow,
  formatTimestamp,
  statusLabel,
  statusTone,
} from "./utils";

function accessDenied(error: unknown) {
  return error instanceof ApiError && [401, 403, 404].includes(error.status);
}

type DetailTab = "ticket" | "boarding" | "updates";

export function BookingDetail({ id }: { id: string }) {
  const t = useText();
  const showToast = useToast((s) => s.show);
  const client = useQueryClient();
  const searchParams = useSearchParams();
  const fromLiveRedirect = searchParams.get("live") === "1";
  const urlView = searchParams.get("view");

  const [tabOverride, setTabOverride] = useState<{
    source: string | null;
    tab: DetailTab;
  } | null>(null);
  const urlTab: DetailTab =
    urlView === "boarding"
      ? "boarding"
      : urlView === "updates"
        ? "updates"
        : "ticket";
  const view: DetailTab =
    tabOverride && tabOverride.source === urlView ? tabOverride.tab : urlTab;
  const setView = (next: DetailTab) =>
    setTabOverride({ source: urlView, tab: next });

  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState<string>();
  const [emailBusy, setEmailBusy] = useState(false);
  const [customEmailOpen, setCustomEmailOpen] = useState(false);
  const [recipientEmail, setRecipientEmail] = useState("");
  const [resumeBusy, setResumeBusy] = useState(false);
  const [qrBusy, setQrBusy] = useState(false);
  const [qrTarget, setQrTarget] = useState<UpiQrTarget | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [paymentActionError, setPaymentActionError] = useState<unknown>();
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [supportPromptIdx, setSupportPromptIdx] = useState(0);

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
  const prevStatusRef = useRef<string | undefined>(undefined);
  const autoVerifiedRef = useRef<string | null>(null);

  useEffect(() => {
    preloadCashfreeSdk();
  }, []);

  useEffect(() => {
    if (!status) return;
    const prev = prevStatusRef.current;
    prevStatusRef.current = status;
    if (prev && prev !== status) {
      void client.invalidateQueries({ queryKey: ["session", "bookings"] });
      if (["CONFIRMED", "CANCELLED", "REFUNDED"].includes(status)) {
        void client.invalidateQueries({ queryKey: ["session", "profile"] });
        void client.invalidateQueries({ queryKey: ["session", "wallet"] });
      }
    }
  }, [status, client]);

  useEffect(() => {
    const idTimer = setInterval(() => {
      setSupportPromptIdx((idx) => (idx + 1) % 3);
    }, 4500);
    return () => clearInterval(idTimer);
  }, []);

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
    if (!fromLiveRedirect && !storedPending) return;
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
    fromLiveRedirect,
    firstPendingCf?.merchantTxnId,
    firstPendingCf?.gatewayOrderId,
    id,
    client,
  ]);

  if (query.isPending) {
    return (
      <div className="pass-placeholder">
        <BookingDetailSkeleton
          label={t("Loading booking", "बुकिंग लोड हो रही है")}
        />
      </div>
    );
  }
  if (query.isError && (!query.data || accessDenied(query.error))) {
    return isSignedOut(query.error) ? (
      <SignIn />
    ) : (
      <Problem error={query.error} retry={() => void query.refetch()} />
    );
  }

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
  const policyList = trip.cancellationPolicy ?? [];

  const supportPrompts = [
    t(
      "Need help with boarding or dropping details?",
      "बोर्डिंग या ड्रॉपिंग विवरण में सहायता चाहिए?",
    ),
    t(
      "Want to check cancellation or refund status?",
      "रद्दीकरण या रिफंड स्थिति की जाँच करना चाहते हैं?",
    ),
    t(
      "Need help reporting an issue with your trip?",
      "अपनी यात्रा से जुड़ी समस्या की रिपोर्ट करने में सहायता चाहिए?",
    ),
  ];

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

  async function quickShare() {
    const summary = [
      trip.operatorName,
      `${trip.fromCityName} → ${trip.toCityName}`,
      trip.pickupTime || trip.journeyDate,
      trip.pickupLocation,
      ticketNo ? `Ticket #${ticketNo}` : `Booking #${trip.bookingNumber}`,
      pnr ? `PNR ${pnr}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    try {
      if (navigator.share) {
        await navigator.share({ title: "AiBus Ticket", text: summary });
      } else {
        await navigator.clipboard.writeText(summary);
        showToast(t("Ticket copied", "टिकट कॉपी हुआ"));
      }
    } catch (err) {
      if (!(err instanceof Error && err.name === "AbortError")) {
        showToast(
          t("Unable to share right now.", "साझा नहीं किया जा सका।"),
          "info",
        );
      }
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

  async function startQrPayment(mode: "held" | "resume") {
    setQrBusy(true);
    setPaymentActionError(undefined);
    try {
      const qr = await requestDynamicUpiQr({
        kind: "booking",
        bookingId: trip.id,
        ...(mode === "resume" && pendingCashfree?.gatewayOrderId
          ? {
              merchantTxnId: pendingCashfree.gatewayOrderId,
              gatewayOrderId: pendingCashfree.gatewayOrderId,
            }
          : {}),
      });
      setQrTarget({
        kind: "booking",
        title: t("Scan & Pay via UPI QR", "UPI QR से स्कैन और भुगतान करें"),
        subtitle: `${trip.fromCityName} → ${trip.toCityName} · ${trip.operatorName}`,
        qrCode: qr.qrCode,
        amount: qr.amount,
        merchantTxnId: qr.merchantTxnId,
        gatewayOrderId: qr.gatewayOrderId,
        bookingId: trip.id,
        expiresAt: qr.expiresAt,
      });
    } catch (error) {
      setPaymentActionError(error);
      showToast(
        error instanceof Error
          ? error.message
          : t("Could not generate UPI QR.", "UPI QR कोड नहीं बन सका।"),
        "info",
      );
      void query.refetch();
    } finally {
      setQrBusy(false);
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
          t("Could not refresh booking status.", "बुकिंग स्थिति ताज़ा नहीं हो सकी।"),
          "info",
        );
      }
    } finally {
      setManualRefreshing(false);
    }
  }

  const pass = (
    <BoardingPassCard
      trip={trip}
      copiedField={copiedField}
      onCopy={copyValue}
    />
  );

  const tabsList: Array<[DetailTab, string]> = [
    ["ticket", t("Ticket & receipt", "टिकट और रसीद")],
    ["boarding", t("Boarding & dropping", "बोर्डिंग और ड्रॉपिंग")],
    ["updates", t("Status & timeline", "स्थिति और टाइमलाइन")],
  ];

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
      <div className="rbb-detail-page trips-page">
        {/* RedBus busBuddy Top Sub-Header */}
        <header className="rbb-detail-topbar">
          <div className="rbb-detail-topbar-inner">
            <div className="rbb-detail-topbar-left">
              <Link
                href="/bookings"
                className="icon-button"
                aria-label={t("All bookings", "सभी बुकिंग")}
              >
                <ArrowLeft size={19} aria-hidden />
              </Link>
              <div className="rbb-detail-title-group">
                <h1>
                  {trip.fromCityName} → {trip.toCityName}
                </h1>
                <small className="muted">
                  {t("Ticket Details", "टिकट विवरण")} · {trip.bookingNumber}
                </small>
              </div>
            </div>
            <div className="rbb-detail-topbar-right">
              <button
                type="button"
                className="button secondary pill-btn rbb-refresh-btn"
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
                <span>
                  {manualRefreshing || query.isFetching
                    ? t("Checking…", "जाँच रहे हैं…")
                    : t("Refresh status", "स्थिति ताज़ा करें")}
                </span>
              </button>
              <Link
                href={`/help?bookingNumber=${encodeURIComponent(trip.bookingNumber)}`}
                className="icon-button"
                aria-label={t("Customer Care", "ग्राहक सहायता")}
              >
                <Headphones size={18} aria-hidden />
              </Link>
              <button
                type="button"
                className="icon-button"
                onClick={() => void quickShare()}
                aria-label={t("Share ticket", "टिकट साझा करें")}
              >
                <Share2 size={18} aria-hidden />
              </button>
            </div>
          </div>
        </header>

        <div className="wrap rbb-detail-body stack">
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

          {trip.status === "CANCELLATION_REQUESTED" && (
            <section
              className="rb-live-confirm-banner rb-resume-banner"
              role="status"
            >
              <div>
                <strong>
                  {t(
                    "Cancellation submitted — awaiting operator confirmation",
                    "रद्दीकरण अनुरोध भेजा गया — ऑपरेटर पुष्टि की प्रतीक्षा है",
                  )}
                </strong>
                <p className="muted">
                  {t(
                    "Your cancellation request is being reconciled with the bus operator. Refund settlement starts automatically once confirmed.",
                    "आपका रद्दीकरण अनुरोध ऑपरेटर से सत्यापित किया जा रहा है।",
                  )}
                </p>
              </div>
            </section>
          )}

          {trip.status === "CANCELLATION_FAILED" && (
            <section
              className="rb-live-confirm-banner rb-failed-banner"
              role="alert"
            >
              <div>
                <strong>
                  {t(
                    "Cancellation could not complete automatically",
                    "रद्दीकरण स्वतः पूरा नहीं हो सका",
                  )}
                </strong>
                <p className="muted">
                  {t(
                    "Contact AiBus 24×7 support with your Booking Number so our team can verify and process it right away.",
                    "त्वरित सहायता के लिए अपने बुकिंग नंबर के साथ 24×7 सहायता टीम से संपर्क करें।",
                  )}
                </p>
              </div>
              <Link
                href={`/help?bookingNumber=${encodeURIComponent(trip.bookingNumber)}`}
                className="button primary pill-btn"
              >
                {t("Contact support", "सहायता से संपर्क करें")}
                <ArrowRight size={15} aria-hidden />
              </Link>
            </section>
          )}

          {trip.status === "REFUND_PENDING" && (
            <section
              className="rb-live-confirm-banner rb-resume-banner"
              role="status"
            >
              <div>
                <strong>
                  {t("Automatic refund in progress", "स्वतः रिफंड प्रक्रिया में है")}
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
                  className="button secondary pill-btn"
                  disabled={resumeBusy || qrBusy || verifyBusy || query.isFetching}
                  onClick={() => void startQrPayment("held")}
                >
                  <QrCode size={16} aria-hidden />
                  {qrBusy
                    ? t("Generating QR…", "QR बन रहा है…")
                    : t("Pay via UPI QR", "UPI QR से भुगतान करें")}
                </button>
                <button
                  type="button"
                  className="button primary pill-btn"
                  disabled={resumeBusy || qrBusy || verifyBusy || query.isFetching}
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

          {Boolean(paymentActionError) && (
            <Problem error={paymentActionError} />
          )}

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
                  disabled={verifyBusy || resumeBusy || qrBusy}
                  onClick={() => void checkPaymentStatusNow()}
                >
                  <Clock size={15} aria-hidden />
                  {verifyBusy
                    ? t("Checking…", "जाँच रहे हैं…")
                    : t("Verify payment", "भुगतान जाँचें")}
                </button>
                <button
                  type="button"
                  className="button secondary pill-btn"
                  disabled={resumeBusy || qrBusy || verifyBusy || query.isFetching}
                  onClick={() => void startQrPayment("resume")}
                >
                  <QrCode size={16} aria-hidden />
                  {qrBusy
                    ? t("Loading QR…", "QR लोड हो रहा है…")
                    : t("Pay via UPI QR", "UPI QR से भुगतान करें")}
                </button>
                <button
                  type="button"
                  className="button primary pill-btn"
                  disabled={resumeBusy || qrBusy || verifyBusy || query.isFetching}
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
            <div className="rbb-detail-split trip-enter">
              {/* Left Column on Desktop / Primary Ticket Pass */}
              <div className="rbb-detail-left stack">
                {pass}

                {policyList.length > 0 && (
                  <section className="panel padded stack ab-policy-panel">
                    <h3>
                      {t("Operator cancellation policy", "ऑपरेटर रद्दीकरण नीति")}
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

              {/* Right Column on Desktop (RedBus busBuddy underline tabs + modular cards) / Tabbed on Mobile */}
              <div className="rbb-detail-right stack">
                <div
                  className="rbb-underline-tabs"
                  role="group"
                  aria-label={t("Trip information", "यात्रा जानकारी")}
                >
                  {tabsList.map(([key, label]) => (
                    <button
                      type="button"
                      key={key}
                      className={
                        view === key
                          ? "rbb-underline-tab active"
                          : "rbb-underline-tab"
                      }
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
                      <span
                        className="status-pill"
                        data-status={trip.status}
                        data-tone={statusTone(trip.status)}
                      >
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
                          <RefundTimelineCard key={refund.id} refund={refund} />
                        ))}
                      </div>
                    )}
                  </section>
                ) : (
                  <div className="stack trip-enter">
                    {/* Ticket Actions Card */}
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

                    {/* RedBus-style 24x7 Customer Care Card */}
                    <section className="panel padded rbb-care-widget">
                      <span className="rbb-care-avatar" aria-hidden>
                        <Headphones size={22} />
                      </span>
                      <strong>{supportPrompts[supportPromptIdx]}</strong>
                      <small className="muted">
                        {t(
                          "24×7 support · Quick resolution · Multilingual",
                          "24×7 सहायता · त्वरित समाधान · हिंदी व अंग्रेजी",
                        )}
                      </small>
                      <Link
                        href={`/help?bookingNumber=${encodeURIComponent(trip.bookingNumber)}`}
                        className="rbb-blush-cta rbb-care-cta"
                      >
                        <MessageSquare size={15} aria-hidden />
                        <span>
                          {t("24×7 AiBus Support", "24×7 AiBus सहायता")}
                        </span>
                      </Link>
                    </section>

                    {/* Payment Receipt Card */}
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
                                {t(
                                  "Instant wallet deduction",
                                  "तुरंत वॉलेट भुगतान",
                                )}
                              </small>
                            </div>
                            <div className="ab-payment-right">
                              <strong>{fare(walletUsed)}</strong>
                              <span
                                className="status-pill"
                                data-status="SUCCESS"
                                data-tone="success"
                              >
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
                                  aria-label={t(
                                    "Copy transaction ID",
                                    "ऑर्डर आईडी कॉपी करें",
                                  )}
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
                                data-tone={statusTone(pay.status)}
                              >
                                {statusLabel(pay.status)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </section>
                    )}

                    {/* Cancellation Details */}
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
                            <span
                              className="status-pill"
                              data-status={c.status}
                              data-tone={statusTone(c.status)}
                            >
                              {statusLabel(c.status)}
                            </span>
                          </div>
                        ))}
                      </section>
                    )}

                    {/* Refund Tracker */}
                    {!!trip.refunds?.length && (
                      <section className="panel padded stack">
                        <h3>{t("Refund tracker", "रिफंड ट्रैकर")}</h3>
                        {trip.refunds.map((refund) => (
                          <RefundTimelineCard key={refund.id} refund={refund} />
                        ))}
                      </section>
                    )}

                    {/* Full-Ticket Cancellation Card */}
                    {!query.isError && (
                      <CancelTicketCard
                        trip={trip}
                        onDone={(walletCredited) => {
                          void query.refetch();
                          void client.invalidateQueries({
                            queryKey: ["session", "bookings"],
                          });
                          void client.invalidateQueries({
                            queryKey: ["session", "profile"],
                          });
                          if (walletCredited) {
                            void client.invalidateQueries({
                              queryKey: ["session", "wallet"],
                            });
                          }
                        }}
                      />
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
      <UpiQrPaymentModal
        target={qrTarget}
        onClose={() => {
          setQrTarget(null);
          void query.refetch();
        }}
        onVerified={() => {
          setQrTarget(null);
          showToast(
            t(
              "UPI payment received! Issuing your ticket…",
              "UPI भुगतान प्राप्त! आपका टिकट जारी हो रहा है…",
            ),
            "success",
          );
          void client.invalidateQueries({ queryKey: ["session", "bookings"] });
          void query.refetch();
        }}
        onFallbackCheckout={() => {
          setQrTarget(null);
          if (canResumePayment) {
            void resumePayment();
          } else {
            void startHeldPayment();
          }
        }}
        onExpired={() => {
          setQrTarget(null);
          void query.refetch();
        }}
      />
    </PullToRefresh>
  );
}

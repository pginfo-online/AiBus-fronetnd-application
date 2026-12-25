"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { api } from "@/src/api/client";
import { booking, bookingPage } from "@/src/api/contracts";
import { useText, useToast } from "@/src/components/providers";
import { isSignedOut, SignIn } from "@/src/features/auth";
import {
  clearPendingPayment,
  readPendingPayment,
  verifyBookingPayment,
  verifyWalletTopupWithRetry,
} from "@/src/features/cashfree";

type ReturnState = {
  phase: "verifying" | "success" | "pending" | "failed" | "auth_required";
  kind: "booking" | "wallet" | "unknown";
  bookingId?: string;
  messageEn: string;
  messageHi: string;
  rawError?: string;
};

export function PaymentReturn() {
  const t = useText();
  const router = useRouter();
  const params = useSearchParams();
  const client = useQueryClient();
  const showToast = useToast((s) => s.show);
  const orderIdParam =
    params.get("order_id") ||
    params.get("merchantTxnId") ||
    params.get("merchant_txn_id") ||
    params.get("orderId");
  const bookingIdParam = params.get("bookingId");
  const kindParam = params.get("kind");

  const [attempt, setAttempt] = useState(0);
  const [copiedRef, setCopiedRef] = useState(false);
  const [state, setState] = useState<ReturnState>({
    phase: "verifying",
    kind:
      kindParam === "wallet"
        ? "wallet"
        : bookingIdParam
          ? "booking"
          : "unknown",
    messageEn: "Confirming payment status securely with Cashfree…",
    messageHi: "Cashfree के साथ भुगतान स्थिति सत्यापित हो रही है…",
  });

  useEffect(() => {
    const controller = new AbortController();
    let redirectTimer: ReturnType<typeof setTimeout> | undefined;

    async function resolvePayment() {
      setState((prev) => ({
        ...prev,
        phase: "verifying",
        rawError: undefined,
        messageEn: "Confirming payment status securely with Cashfree…",
        messageHi: "Cashfree के साथ भुगतान स्थिति सत्यापित हो रही है…",
      }));

      const pending = readPendingPayment(orderIdParam);
      const isWallet =
        kindParam === "wallet" ||
        pending?.kind === "wallet" ||
        Boolean(orderIdParam && /^(?:CFW|WLT|WTOPUP)/i.test(orderIdParam));

      if (isWallet && (pending?.merchantTxnId || orderIdParam)) {
        const merchantTxnId = pending?.merchantTxnId || orderIdParam!;
        const gatewayOrderId = pending?.gatewayOrderId || orderIdParam!;
        setState({
          phase: "verifying",
          kind: "wallet",
          messageEn: "Verifying your Cashfree wallet top-up…",
          messageHi: "आपके वॉलेट टॉप-अप की पुष्टि हो रही है…",
        });
        try {
          await verifyWalletTopupWithRetry(
            { merchantTxnId, gatewayOrderId },
            { maxAttempts: 12, intervalMs: 2500, signal: controller.signal },
          );
          if (controller.signal.aborted) return;
          void client.invalidateQueries({ queryKey: ["session", "wallet"] });
          void client.invalidateQueries({ queryKey: ["session", "profile"] });
          setState({
            phase: "success",
            kind: "wallet",
            messageEn: "Wallet top-up confirmed! Redirecting to your account…",
            messageHi: "वॉलेट रिचार्ज सफल! आपके खाते पर जा रहे हैं…",
          });
          redirectTimer = setTimeout(
            () => router.replace("/account#wallet"),
            900,
          );
        } catch (err) {
          if (controller.signal.aborted) return;
          if (isSignedOut(err)) {
            setState({
              phase: "auth_required",
              kind: "wallet",
              messageEn:
                "Please sign in again to finish verifying your wallet top-up.",
              messageHi:
                "वॉलेट टॉप-अप सत्यापित करने के लिए कृपया फिर से साइन इन करें।",
            });
            return;
          }
          const msg = err instanceof Error ? err.message : "";
          setState({
            phase: /timed out|not confirmed/i.test(msg) ? "pending" : "failed",
            kind: "wallet",
            messageEn: "Wallet top-up could not be verified yet.",
            messageHi: "वॉलेट रिचार्ज की पुष्टि नहीं हो सकी।",
            rawError: msg || undefined,
          });
        }
        return;
      }

      let resolvedBookingId =
        bookingIdParam ||
        (pending?.kind === "booking" ? pending.bookingId : undefined);
      let merchantTxnId = pending?.merchantTxnId || orderIdParam || undefined;
      let gatewayOrderId = pending?.gatewayOrderId;
      let sawAuthError = false;

      if (resolvedBookingId && !gatewayOrderId && merchantTxnId) {
        try {
          const trip = await api("bookings/" + resolvedBookingId, booking, {
            session: true,
            signal: controller.signal,
          });
          const match = trip.payments?.find(
            (p) =>
              p.merchantTxnId === merchantTxnId ||
              p.gatewayOrderId === merchantTxnId,
          );
          if (match) {
            merchantTxnId = match.merchantTxnId;
            gatewayOrderId = match.gatewayOrderId || match.merchantTxnId;
          }
        } catch (err) {
          if (isSignedOut(err)) sawAuthError = true;
        }
      }

      if ((!resolvedBookingId || !gatewayOrderId) && orderIdParam && !sawAuthError) {
        try {
          const recent = await api("bookings/my-bookings", bookingPage, {
            session: true,
            signal: controller.signal,
            query: { limit: 15 },
          });
          const candidateIds: string[] = [];
          for (const item of recent.items) {
            const match = item.payments?.find(
              (p) =>
                p.merchantTxnId === orderIdParam ||
                p.gatewayOrderId === orderIdParam,
            );
            if (match) {
              resolvedBookingId = item.id;
              merchantTxnId = match.merchantTxnId;
              gatewayOrderId = match.gatewayOrderId || match.merchantTxnId;
              break;
            }
            if (
              candidateIds.length < 6 &&
              [
                "PAYMENT_PENDING",
                "HELD",
                "PAYMENT_SUCCESS",
                "BOOKING_REQUESTED",
                "BOOKING_UNKNOWN",
                "BOOKING_FAILED",
                "CONFIRMED",
                "PAYMENT_FAILED",
              ].includes(item.status)
            ) {
              candidateIds.push(item.id);
            }
          }
          if (!resolvedBookingId || !gatewayOrderId) {
            for (const candidateId of candidateIds) {
              if (controller.signal.aborted) break;
              try {
                const detail = await api("bookings/" + candidateId, booking, {
                  session: true,
                  signal: controller.signal,
                });
                const match = detail.payments?.find(
                  (p) =>
                    p.merchantTxnId === orderIdParam ||
                    p.gatewayOrderId === orderIdParam,
                );
                if (match) {
                  resolvedBookingId = detail.id;
                  merchantTxnId = match.merchantTxnId;
                  gatewayOrderId = match.gatewayOrderId || match.merchantTxnId;
                  break;
                }
              } catch {
                // Ignore individual candidate fetch errors
              }
            }
          }
        } catch (err) {
          if (isSignedOut(err)) sawAuthError = true;
        }
      }

      if (sawAuthError) {
        setState({
          phase: "auth_required",
          kind: "booking",
          bookingId: resolvedBookingId,
          messageEn:
            "Your session timed out during bank verification. Sign in to complete ticket confirmation.",
          messageHi:
            "बैंक सत्यापन के दौरान आपका सत्र समाप्त हो गया। टिकट पुष्टि के लिए साइन इन करें।",
        });
        return;
      }

      if (!resolvedBookingId || !merchantTxnId) {
        if (orderIdParam) {
          try {
            await verifyWalletTopupWithRetry(
              { merchantTxnId: orderIdParam, gatewayOrderId: orderIdParam },
              { maxAttempts: 2, intervalMs: 1500, signal: controller.signal },
            );
            if (controller.signal.aborted) return;
            void client.invalidateQueries({ queryKey: ["session", "wallet"] });
            void client.invalidateQueries({ queryKey: ["session", "profile"] });
            setState({
              phase: "success",
              kind: "wallet",
              messageEn:
                "Wallet top-up confirmed! Redirecting to your account…",
              messageHi: "वॉलेट रिचार्ज सफल!",
            });
            redirectTimer = setTimeout(
              () => router.replace("/account#wallet"),
              900,
            );
            return;
          } catch (err) {
            if (isSignedOut(err)) {
              setState({
                phase: "auth_required",
                kind: "unknown",
                messageEn:
                  "Please sign in to verify this Cashfree payment order.",
                messageHi:
                  "इस Cashfree भुगतान ऑर्डर को सत्यापित करने के लिए साइन इन करें।",
              });
              return;
            }
          }
        }
        setState({
          phase: "pending",
          kind: "unknown",
          messageEn:
            "We received your return from Cashfree. Open My Bookings or Wallet to view your latest status.",
          messageHi:
            "Cashfree से वापसी प्राप्त हुई। ताज़ा स्थिति के लिए मेरी बुकिंग या वॉलेट देखें।",
        });
        return;
      }

      setState({
        phase: "verifying",
        kind: "booking",
        bookingId: resolvedBookingId,
        messageEn: "Confirming your bus booking payment with Cashfree…",
        messageHi: "Cashfree से आपकी बस बुकिंग भुगतान की पुष्टि हो रही है…",
      });

      try {
        const result = await verifyBookingPayment(
          {
            bookingId: resolvedBookingId,
            merchantTxnId,
            ...(gatewayOrderId ? { gatewayOrderId } : {}),
          },
          { maxAttempts: 12, intervalMs: 2500, signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        void client.invalidateQueries({ queryKey: ["session"] });

        if (
          result.status === "SUCCESS" ||
          result.status === "BOOKING_UNKNOWN" ||
          result.status === "BOOKING_FAILED" ||
          result.booking?.status === "CONFIRMED" ||
          result.booking?.status === "PAYMENT_SUCCESS" ||
          result.booking?.status === "BOOKING_REQUESTED" ||
          result.booking?.status === "REFUND_PENDING" ||
          result.booking?.status === "REFUNDED"
        ) {
          clearPendingPayment(merchantTxnId);
          setState({
            phase: "success",
            kind: "booking",
            bookingId: resolvedBookingId,
            messageEn: "Payment verified! Opening your live ticket status…",
            messageHi: "भुगतान सत्यापित! आपका लाइव टिकट खुल रहा है…",
          });
          redirectTimer = setTimeout(
            () => router.replace(`/bookings/${resolvedBookingId}?live=1`),
            750,
          );
          return;
        }

        if (result.booking?.status === "HOLD_EXPIRED") {
          clearPendingPayment(merchantTxnId);
          setState({
            phase: "failed",
            kind: "booking",
            bookingId: resolvedBookingId,
            messageEn:
              "Seat hold expired before payment completed. Any captured charge is refunded automatically.",
            messageHi:
              "भुगतान पूरा होने से पहले सीट होल्ड समाप्त हो गया। काटी गई राशि स्वतः वापस की जाएगी।",
          });
          return;
        }

        if (result.status === "FAILED") {
          clearPendingPayment(merchantTxnId);
          setState({
            phase: "failed",
            kind: "booking",
            bookingId: resolvedBookingId,
            messageEn: "Cashfree reported that this payment did not succeed.",
            messageHi: "Cashfree के अनुसार यह भुगतान पूरा नहीं हुआ।",
          });
          return;
        }

        setState({
          phase: "pending",
          kind: "booking",
          bookingId: resolvedBookingId,
          messageEn:
            "Cashfree is still settling this payment. You can open the booking page for live updates.",
          messageHi:
            "Cashfree भुगतान अभी संसाधित हो रहा है। लाइव अपडेट के लिए बुकिंग खोलें।",
        });
      } catch (err) {
        if (controller.signal.aborted) return;
        if (isSignedOut(err)) {
          setState({
            phase: "auth_required",
            kind: "booking",
            bookingId: resolvedBookingId,
            messageEn:
              "Please sign in again to verify your payment and issue your ticket.",
            messageHi:
              "अपना भुगतान सत्यापित करने और टिकट जारी करने के लिए फिर से साइन इन करें।",
          });
          return;
        }
        setState({
          phase: "pending",
          kind: "booking",
          bookingId: resolvedBookingId,
          messageEn:
            "Payment check interrupted. Open your booking to continue tracking.",
          messageHi: "भुगतान जाँच बाधित हुई। स्थिति देखने के लिए बुकिंग खोलें।",
          rawError: err instanceof Error ? err.message : undefined,
        });
      }
    }

    void resolvePayment();
    return () => {
      controller.abort();
      if (redirectTimer) clearTimeout(redirectTimer);
    };
  }, [attempt, bookingIdParam, client, kindParam, orderIdParam, router]);

  async function copyOrderRef() {
    if (!orderIdParam) return;
    try {
      await navigator.clipboard.writeText(orderIdParam);
      setCopiedRef(true);
      showToast(t("Order reference copied", "ऑर्डर संदर्भ कॉपी हुआ"));
      setTimeout(() => setCopiedRef(false), 1800);
    } catch {}
  }

  return (
    <section
      className="panel padded stack ab-payment-return"
      aria-live="polite"
    >
      <div className="ab-return-badge" data-phase={state.phase} aria-hidden>
        {state.phase === "verifying" && (
          <RefreshCw size={26} className="rb-spin" />
        )}
        {state.phase === "success" && <CheckCircle2 size={28} />}
        {(state.phase === "pending" || state.phase === "auth_required") && (
          <Clock size={26} />
        )}
        {state.phase === "failed" && <AlertTriangle size={26} />}
      </div>

      <h1>
        {state.phase === "verifying" &&
          t(
            "Finalizing your Cashfree payment",
            "आपका Cashfree भुगतान पूरा हो रहा है",
          )}
        {state.phase === "success" && t("Payment confirmed!", "भुगतान सफल!")}
        {state.phase === "pending" &&
          t("Payment awaiting confirmation", "भुगतान पुष्टि की प्रतीक्षा")}
        {state.phase === "auth_required" &&
          t("Sign in to confirm payment", "भुगतान पुष्टि के लिए साइन इन करें")}
        {state.phase === "failed" &&
          t("Payment not completed", "भुगतान पूरा नहीं हुआ")}
      </h1>

      <p className="muted">
        {state.rawError || t(state.messageEn, state.messageHi)}
      </p>

      {(state.phase === "verifying" || state.phase === "success") && (
        <ol
          className="ab-live-tracker"
          aria-label={t("Verification progress", "सत्यापन चरण")}
        >
          <li className="ab-tracker-step done">
            <span className="ab-tracker-dot" aria-hidden>
              <Check size={13} />
            </span>
            <div>
              <strong>{t("Returned from Cashfree", "Cashfree से वापसी")}</strong>
              <small>{t("Order reference received", "ऑर्डर संदर्भ प्राप्त")}</small>
            </div>
          </li>
          <li
            className={`ab-tracker-step ${state.phase === "success" ? "done" : "active"}`}
          >
            <span className="ab-tracker-dot" aria-hidden>
              {state.phase === "success" ? <Check size={13} /> : 2}
            </span>
            <div>
              <strong>
                {t("Verifying payment status", "भुगतान स्थिति सत्यापन")}
              </strong>
              <small>
                {t("Checking gateway & bank settlement", "गेटवे पुष्टि की जाँच")}
              </small>
            </div>
          </li>
          <li
            className={`ab-tracker-step ${state.phase === "success" ? "done" : "pending"}`}
          >
            <span className="ab-tracker-dot" aria-hidden>
              {state.phase === "success" ? <Check size={13} /> : 3}
            </span>
            <div>
              <strong>
                {state.kind === "wallet"
                  ? t("Crediting AiBus Wallet", "वॉलेट में राशि जमा")
                  : t("Opening live e-ticket", "लाइव ई-टिकट खोलना")}
              </strong>
              <small>
                {t("Instant synchronization", "त्वरित सिंक्रोनाइज़ेशन")}
              </small>
            </div>
          </li>
        </ol>
      )}

      {orderIdParam && (
        <div className="ab-return-ref-row">
          <small className="muted">
            {t("Order reference", "ऑर्डर संदर्भ")}: <code>{orderIdParam}</code>
          </small>
          <button
            type="button"
            className="ab-copy-mini"
            onClick={() => void copyOrderRef()}
            aria-label={t("Copy order reference", "ऑर्डर संदर्भ कॉपी करें")}
          >
            {copiedRef ? <Check size={13} /> : <Copy size={13} />}
          </button>
        </div>
      )}

      {state.phase === "auth_required" && (
        <div className="ab-return-signin">
          <SignIn compact onSuccess={() => setAttempt((a) => a + 1)} />
        </div>
      )}

      <div className="ab-return-actions">
        {(state.phase === "pending" || state.phase === "failed") && (
          <button
            type="button"
            className="button primary pill-btn"
            onClick={() => setAttempt((a) => a + 1)}
          >
            <RefreshCw size={15} aria-hidden />
            {t("Check again", "फिर से जाँचें")}
          </button>
        )}

        {state.bookingId && (
          <Link
            href={`/bookings/${state.bookingId}?live=1`}
            className="button primary pill-btn"
          >
            {t("View booking", "बुकिंग देखें")}
            <ArrowRight size={15} aria-hidden />
          </Link>
        )}

        {state.kind === "wallet" && (
          <Link href="/account#wallet" className="button primary pill-btn">
            {t("Open AiBus Wallet", "AiBus वॉलेट खोलें")}
            <ArrowRight size={15} aria-hidden />
          </Link>
        )}

        <Link href="/bookings" className="button secondary pill-btn">
          {t("All my bookings", "मेरी सभी बुकिंग")}
        </Link>
      </div>

      <small className="ab-security-foot muted">
        <ShieldCheck size={14} aria-hidden />
        {t(
          "Secured with Cashfree Payments · Do not refresh unnecessarily if already debited.",
          "Cashfree द्वारा सुरक्षित · पैसे कटने पर दोबारा भुगतान न करें।",
        )}
      </small>
    </section>
  );
}

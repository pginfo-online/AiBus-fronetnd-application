"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { api } from "@/src/api/client";
import { booking, bookingPage } from "@/src/api/contracts";
import { useText } from "@/src/components/providers";
import {
  clearPendingPayment,
  readPendingPayment,
  verifyBookingPayment,
  verifyWalletTopupWithRetry,
} from "@/src/features/cashfree";

type ReturnState = {
  phase: "verifying" | "success" | "pending" | "failed";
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
  const orderIdParam =
    params.get("order_id") ||
    params.get("merchantTxnId") ||
    params.get("merchant_txn_id") ||
    params.get("orderId");
  const bookingIdParam = params.get("bookingId");
  const kindParam = params.get("kind");

  const [attempt, setAttempt] = useState(0);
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
        } catch {
          // Fall back to my-bookings or omit optional gatewayOrderId
        }
      }

      if ((!resolvedBookingId || !gatewayOrderId) && orderIdParam) {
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
          // Summary listings omit payment rows on the backend; inspect recent active candidates if needed.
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
        } catch {
          // Leave missing; handled gracefully below
        }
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
          } catch {
            // Fall through to manual pending recovery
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
        {state.phase === "pending" && <Clock size={26} />}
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
        {state.phase === "failed" &&
          t("Payment not completed", "भुगतान पूरा नहीं हुआ")}
      </h1>

      <p className="muted">
        {state.rawError || t(state.messageEn, state.messageHi)}
      </p>

      {orderIdParam && (
        <small className="muted">
          {t("Order reference", "ऑर्डर संदर्भ")}: <code>{orderIdParam}</code>
        </small>
      )}

      <div className="ab-return-actions">
        {state.phase === "pending" && (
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

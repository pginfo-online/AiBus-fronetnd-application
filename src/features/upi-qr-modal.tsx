"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  CheckCircle2,
  Clock,
  Download,
  QrCode,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import { ApiError } from "@/src/api/client";
import { useText } from "@/src/components/providers";
import {
  verifyBookingPayment,
  verifyWalletTopupWithRetry,
} from "./cashfree";
import { fare } from "./journey";

export interface UpiQrTarget {
  kind: "booking" | "wallet";
  title: string;
  subtitle?: string;
  qrCode: string;
  amount: number;
  merchantTxnId: string;
  gatewayOrderId: string;
  bookingId?: string;
  expiresAt?: string;
}

const SETTLED_BOOKING_STATUSES = new Set([
  "PAYMENT_SUCCESS",
  "BOOKING_REQUESTED",
  "CONFIRMED",
  "BOOKING_UNKNOWN",
  "BOOKING_FAILED",
  "REFUND_PENDING",
  "REFUNDED",
]);

function computeInitialSeconds(expiresAt?: string): {
  deadlineMs: number;
  initialSeconds: number;
} {
  const parsed = expiresAt ? Date.parse(expiresAt) : NaN;
  const deadlineMs = Number.isFinite(parsed) ? parsed : Date.now() + 300_000;
  return {
    deadlineMs,
    initialSeconds: Math.max(0, Math.floor((deadlineMs - Date.now()) / 1000)),
  };
}

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function UpiQrModalBody({
  target,
  onVerified,
  onFallbackCheckout,
  onExpired,
}: {
  target: UpiQrTarget;
  onVerified: (result?: unknown) => Promise<void> | void;
  onFallbackCheckout?: () => void;
  onExpired?: () => void;
}) {
  const t = useText();
  const [{ deadlineMs, initialSeconds }] = useState(() =>
    computeInitialSeconds(target.expiresAt),
  );
  const [secondsLeft, setSecondsLeft] = useState<number>(initialSeconds);
  const [checking, setChecking] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [settled, setSettled] = useState(false);
  const settledRef = useRef(false);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSecondsLeft(
        Math.max(0, Math.floor((deadlineMs - Date.now()) / 1000)),
      );
    }, 1000);
    return () => window.clearInterval(timer);
  }, [deadlineMs]);

  const checkStatusOnce = useCallback(
    async (signal?: AbortSignal, manual = false) => {
      if (settledRef.current) return false;
      if (manual) {
        setChecking(true);
        setStatusError(null);
      }
      try {
        if (target.kind === "wallet") {
          const wallet = await verifyWalletTopupWithRetry(
            {
              merchantTxnId: target.merchantTxnId,
              gatewayOrderId: target.gatewayOrderId,
            },
            { maxAttempts: 1, signal },
          );
          if (signal?.aborted || settledRef.current) return false;
          settledRef.current = true;
          setSettled(true);
          await onVerified(wallet);
          return true;
        }

        if (!target.bookingId) return false;
        const result = await verifyBookingPayment(
          {
            bookingId: target.bookingId,
            merchantTxnId: target.merchantTxnId,
            gatewayOrderId: target.gatewayOrderId,
          },
          { maxAttempts: 1, signal },
        );
        if (signal?.aborted || settledRef.current) return false;

        if (
          result.status === "SUCCESS" ||
          (result.booking?.status &&
            SETTLED_BOOKING_STATUSES.has(result.booking.status))
        ) {
          settledRef.current = true;
          setSettled(true);
          await onVerified(result);
          return true;
        }

        if (result.booking?.status === "HOLD_EXPIRED") {
          settledRef.current = true;
          onExpired?.();
          return true;
        }

        if (result.status === "FAILED") {
          setStatusError(
            t(
              "QR payment expired or failed. Try generating again or choose Cashfree checkout.",
              "QR भुगतान समाप्त या विफल हो गया। पुनः प्रयास करें या Cashfree चुनें।",
            ),
          );
          return true;
        }

        if (manual) {
          setStatusError(
            t(
              "Payment not received yet. After paying in your UPI app, wait a few seconds or tap again.",
              "भुगतान अभी प्राप्त नहीं हुआ है। UPI ऐप में भुगतान के बाद कुछ सेकंड प्रतीक्षा करें।",
            ),
          );
        }
        return false;
      } catch (err) {
        if (signal?.aborted) return false;
        const stillPending =
          err instanceof ApiError &&
          err.status === 400 &&
          /not confirmed/i.test(err.message);
        if (stillPending) {
          if (manual) {
            setStatusError(
              t(
                "Payment not confirmed yet. Wait a moment after scanning and try again.",
                "भुगतान अभी पुष्टि नहीं हुआ है। स्कैन के बाद पुनः जांचें।",
              ),
            );
          }
          return false;
        }
        if (manual) {
          setStatusError(
            err instanceof Error && err.message
              ? err.message
              : t("Could not verify status.", "स्थिति की जाँच नहीं हो सकी।"),
          );
        }
        return false;
      } finally {
        if (manual) setChecking(false);
      }
    },
    [onExpired, onVerified, t, target],
  );

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const poll = window.setInterval(() => {
      if (!active || controller.signal.aborted || settledRef.current) return;
      void checkStatusOnce(controller.signal, false).then((done) => {
        if (done) window.clearInterval(poll);
      });
    }, 3000);
    return () => {
      active = false;
      controller.abort();
      window.clearInterval(poll);
    };
  }, [checkStatusOnce]);

  return (
    <div className="ab-qr-body">
      <p id="ab-qr-desc" className="muted">
        {target.subtitle ||
          t(
            "Scan this dynamic Cashfree UPI QR in GPay, PhonePe, Paytm or any UPI app. The exact amount is locked automatically.",
            "किसी भी UPI ऐप से यह Cashfree डायनामिक QR स्कैन करें। राशि स्वतः लॉक है।",
          )}
      </p>

      <div className="ab-qr-amount-row">
        <div>
          <small className="muted">{t("Payable amount", "देय राशि")}</small>
          <strong className="ab-qr-amount">{fare(target.amount)}</strong>
        </div>
        <div className="ab-qr-timer">
          <Clock size={14} aria-hidden />
          <span>
            {secondsLeft > 0
              ? formatClock(secondsLeft)
              : t("Expiring", "समाप्त")}
          </span>
        </div>
      </div>

      <div className="ab-qr-frame">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={target.qrCode}
          alt={t(
            `UPI QR Code for ${fare(target.amount)}`,
            `${fare(target.amount)} का UPI QR कोड`,
          )}
          className="ab-qr-image"
        />
        <span className="ab-qr-apps-caption">
          GPay · PhonePe · Paytm · BHIM · CRED UPI
        </span>
      </div>

      <div className="ab-qr-live-status" role="status">
        {settled ? (
          <>
            <CheckCircle2 size={16} aria-hidden />
            <span>
              {t(
                "Payment confirmed! Updating your booking…",
                "भुगतान की पुष्टि हो गई! अपडेट हो रहा है…",
              )}
            </span>
          </>
        ) : (
          <>
            <RefreshCw size={15} className="rb-spin" aria-hidden />
            <span>
              {t(
                "Waiting for UPI confirmation via Cashfree…",
                "Cashfree से UPI पुष्टि की प्रतीक्षा है…",
              )}
            </span>
          </>
        )}
      </div>

      {statusError && (
        <p className="field-error" role="alert">
          {statusError}
        </p>
      )}

      <div className="ab-qr-meta-row">
        <small className="muted">
          <ShieldCheck size={13} aria-hidden /> {t("Order", "ऑर्डर")}{" "}
          {target.merchantTxnId}
        </small>
      </div>

      <div className="ab-qr-actions">
        <button
          type="button"
          className="button primary pill-btn"
          disabled={checking || settled}
          onClick={() => void checkStatusOnce(undefined, true)}
        >
          {checking
            ? t("Checking…", "जाँच रहे हैं…")
            : t("I've paid — Check status", "भुगतान हो गया — स्थिति जांचें")}
        </button>

        {target.qrCode.startsWith("data:image/") && (
          <a
            href={target.qrCode}
            download={`aibus-upi-qr-${target.merchantTxnId}.png`}
            className="button secondary pill-btn"
          >
            <Download size={15} aria-hidden />
            {t("Save QR", "QR सेव करें")}
          </a>
        )}

        {onFallbackCheckout && (
          <button
            type="button"
            className="rb-link-cta"
            onClick={onFallbackCheckout}
          >
            {t("Switch to Cashfree Checkout", "Cashfree चेकआउट पर जाएँ")}
          </button>
        )}
      </div>
    </div>
  );
}

export function UpiQrPaymentModal({
  target,
  onClose,
  onVerified,
  onFallbackCheckout,
  onExpired,
}: {
  target: UpiQrTarget | null;
  onClose: () => void;
  onVerified: (result?: unknown) => Promise<void> | void;
  onFallbackCheckout?: () => void;
  onExpired?: () => void;
}) {
  const t = useText();

  return (
    <Dialog.Root
      open={Boolean(target)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay ab-qr-overlay" />
        <Dialog.Content
          className="confirm-dialog ab-qr-dialog"
          aria-describedby="ab-qr-desc"
        >
          <div className="rb-sheet-head">
            <div className="ab-qr-title-wrap">
              <QrCode size={18} aria-hidden />
              <Dialog.Title>
                {target?.title ||
                  t("Scan & Pay via UPI QR", "UPI QR से स्कैन और भुगतान करें")}
              </Dialog.Title>
            </div>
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

          {target && (
            <UpiQrModalBody
              key={`${target.merchantTxnId}:${target.qrCode.slice(-16)}`}
              target={target}
              onVerified={onVerified}
              onFallbackCheckout={onFallbackCheckout}
              onExpired={onExpired}
            />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

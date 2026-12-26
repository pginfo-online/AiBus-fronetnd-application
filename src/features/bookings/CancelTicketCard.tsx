"use client";
import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { ShieldAlert } from "lucide-react";
import { api } from "@/src/api/client";
import { cancellationQuote, cancellationResult } from "@/src/api/contracts";
import { Problem, Skeleton } from "@/src/components/state";
import { useText, useToast } from "@/src/components/providers";
import { daysAhead, fare } from "@/src/features/journey";
import type { Trip } from "./utils";

export function CancelTicketCard({
  trip,
  onDone,
  defaultOpen = false,
}: {
  trip: Trip;
  onDone: (walletCredited?: boolean) => void;
  defaultOpen?: boolean;
}) {
  const t = useText();
  const showToast = useToast((s) => s.show);
  const [open, setOpen] = useState(defaultOpen);
  const [reason, setReason] = useState("Change of travel plans");
  const [refundToWallet, setRefundToWallet] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<unknown>();
  const [done, setDone] = useState<string>();

  const active = (trip.seats ?? []).filter((seat) => !seat.cancelledAt);
  const eligible =
    active.length > 0 &&
    trip.status === "CONFIRMED" &&
    trip.journeyDate >= daysAhead(0);

  const quote = useQuery({
    queryKey: ["session", "cancel-quote", trip.id],
    enabled: open && eligible,
    staleTime: 0,
    gcTime: 0,
    queryFn: ({ signal }) =>
      api(`cancellations/${trip.id}/check`, cancellationQuote, {
        session: true,
        signal,
      }),
  });

  if (!eligible) return null;

  const onlyWalletPaid =
    Math.round(Number(trip.walletAmount ?? 0) * 100) >=
    Math.round(Number(trip.totalFare) * 100);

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
      onDone(Boolean(result.walletCredited));
    } catch (error) {
      setCancelError(error);
    } finally {
      setCancelling(false);
    }
  }

  return (
    <section className="panel padded stack rbb-cancel-card">
      <div className="rbb-card-title-row">
        <ShieldAlert size={18} className="danger-icon" aria-hidden />
        <h3>{t("Cancel ticket", "टिकट रद्द करें")}</h3>
      </div>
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
            {t("Seat", "सीट")} {seat.seatNo}
          </span>
        ))}
      </div>

      {done && (
        <p className="notice" role="status">
          {t("Cancellation status:", "रद्दीकरण स्थिति:")} {done.toLowerCase()}.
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
              <Skeleton
                label={t("Checking cancellation fee", "रद्दीकरण शुल्क जाँच रहे हैं")}
                rows={1}
              />
            )}
            {quote.isError && (
              <Problem error={quote.error} retry={() => void quote.refetch()} />
            )}
            {quote.data &&
              (quote.data.IsCancellable ? (
                <div className="rb-fare-summary-box">
                  <div className="rb-fare-line">
                    <span>
                      {t("Cancellation charge", "रद्दीकरण शुल्क")}
                      {quote.data.ChargePct !== undefined
                        ? ` (${quote.data.ChargePct}%)`
                        : ""}
                    </span>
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

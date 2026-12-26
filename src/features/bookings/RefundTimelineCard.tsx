"use client";
import { useText } from "@/src/components/providers";
import { fare } from "@/src/features/journey";
import { formatTimestamp, statusLabel, statusTone, type Trip } from "./utils";

export function RefundTimelineCard({
  refund,
}: {
  refund: NonNullable<Trip["refunds"]>[number];
}) {
  const t = useText();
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
        <span
          className="status-pill"
          data-status={refund.status}
          data-tone={statusTone(refund.status)}
        >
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

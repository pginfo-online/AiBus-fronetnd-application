"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, RefreshCw } from "lucide-react";
import { useText } from "@/src/components/providers";
import { dateLabel, fare } from "@/src/features/journey";
import type { Trip } from "./utils";

export function ConfirmationTracker({
  trip,
  liveConnected,
  onCheckNow,
  checking,
}: {
  trip: Trip;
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

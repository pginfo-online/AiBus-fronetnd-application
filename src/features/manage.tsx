"use client";
import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Download, Mail, Search, ShieldAlert, Ticket } from "lucide-react";
import { api } from "@/src/api/client";
import { booking, resendTicketResult } from "@/src/api/contracts";
import { Problem } from "@/src/components/state";
import { useText, useToast } from "@/src/components/providers";
import { dateLabel, departureTime, fare } from "@/src/features/journey";
import { downloadTicketPdf } from "@/src/features/bookings";

const lookupSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, "Enter your Booking ID, Ticket Number, or PNR."),
  contact: z
    .string()
    .trim()
    .min(5, "Enter the phone number or email used at booking."),
});

export function ManageBooking({ mode = "print" }: { mode?: string }) {
  const t = useText();
  const showToast = useToast((s) => s.show);
  const [found, setFound] = useState<z.infer<typeof booking> | null>(null);
  const [error, setError] = useState<unknown>();
  const [emailBusy, setEmailBusy] = useState(false);
  const isCancelMode = mode === "cancel";

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof lookupSchema>>({
    resolver: zodResolver(lookupSchema),
  });

  const submit = handleSubmit(async (values) => {
    setError(undefined);
    setFound(null);
    try {
      const res = await api("bookings/lookup", booking, {
        method: "POST",
        body: values,
      });
      setFound(res);
    } catch (err) {
      setError(err);
    }
  });

  async function resend() {
    if (!found) return;
    setEmailBusy(true);
    try {
      const res = await api(
        `tickets/booking/${found.id}/resend`,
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
              "Could not send email for this booking.",
              "इस बुकिंग के लिए ईमेल नहीं भेजा जा सका।",
            ),
        res.sent ? "success" : "info",
      );
    } catch {
      showToast(
        t(
          "Sign in or verify your email to resend.",
          "दोबारा भेजने के लिए साइन इन करें।",
        ),
        "info",
      );
    } finally {
      setEmailBusy(false);
    }
  }

  return (
    <div className="stack-lg">
      <div className="rb-page-head">
        <div>
          <h1>
            {isCancelMode
              ? t("Cancel bus ticket", "बस टिकट रद्द करें")
              : t(
                  "Print, download & track ticket",
                  "टिकट प्रिंट, डाउनलोड और ट्रैक करें",
                )}
          </h1>
          <p className="muted">
            {t(
              "Look up any AiBus booking using your Booking Number, Ticket Number, or PNR.",
              "अपने बुकिंग नंबर, टिकट नंबर या पीएनआर से कोई भी बुकिंग खोजें।",
            )}
          </p>
        </div>
      </div>

      <div className="rb-manage-grid">
        <form className="panel padded stack" onSubmit={submit} noValidate>
          <div className="rb-coupon-head">
            {isCancelMode ? <ShieldAlert size={19} /> : <Ticket size={19} />}
            <h2>
              {isCancelMode
                ? t("Find your ticket to cancel", "रद्द करने के लिए टिकट खोजें")
                : t("Search your ticket", "अपना टिकट खोजें")}
            </h2>
          </div>
          <label>
            {t("Booking Number / Ticket # / PNR", "बुकिंग नंबर / टिकट / पीएनआर")}
            <input
              placeholder="e.g. AIB-20261218-ZJL8Q"
              {...register("identifier")}
              aria-invalid={!!errors.identifier}
            />
            {errors.identifier && (
              <small className="field-error" role="alert">
                {errors.identifier.message}
              </small>
            )}
          </label>
          <label>
            {t("Registered mobile or email", "पंजीकृत मोबाइल या ईमेल")}
            <input
              autoComplete="tel"
              enterKeyHint="search"
              placeholder="e.g. 9876543210 or you@example.com"
              {...register("contact")}
              aria-invalid={!!errors.contact}
            />
            {errors.contact && (
              <small className="field-error" role="alert">
                {errors.contact.message}
              </small>
            )}
          </label>
          {Boolean(error) && <Problem error={error} />}
          <button
            type="submit"
            className="button primary pill-btn full-width"
            disabled={isSubmitting}
          >
            <Search size={16} aria-hidden />
            {isSubmitting
              ? t("Searching…", "खोज रहे हैं…")
              : t("Find booking", "बुकिंग खोजें")}
          </button>
        </form>

        <aside className="panel padded stack rb-steps-guide">
          <h3>{t("How it works", "यह कैसे काम करता है")}</h3>
          <div className="rb-guide-step">
            <span className="rb-gold-num">1</span>
            <div>
              <strong>{t("Search ticket", "टिकट खोजें")}</strong>
              <p className="muted">
                {t(
                  "Enter your Booking Number or PNR along with your phone or email.",
                  "बुकिंग नंबर या पीएनआर और फ़ोन/ईमेल दर्ज करें।",
                )}
              </p>
            </div>
          </div>
          <div className="rb-guide-step">
            <span className="rb-gold-num">2</span>
            <div>
              <strong>{t("Review status & fare", "स्थिति और किराया देखें")}</strong>
              <p className="muted">
                {t(
                  "Check live seat confirmation, boarding time, and refund history.",
                  "लाइव सीट स्थिति, बोर्डिंग समय और रिफंड इतिहास देखें।",
                )}
              </p>
            </div>
          </div>
          <div className="rb-guide-step">
            <span className="rb-gold-num">3</span>
            <div>
              <strong>
                {t("Download PDF or cancel", "पीडीएफ डाउनलोड करें या रद्द करें")}
              </strong>
              <p className="muted">
                {t(
                  "Sign in with your mobile OTP to download PDFs or execute cancellations.",
                  "पीडीएफ डाउनलोड या रद्दीकरण के लिए मोबाइल OTP से साइन इन करें।",
                )}
              </p>
            </div>
          </div>
        </aside>
      </div>

      {found && (
        <section className="panel padded stack" aria-live="polite">
          <div className="rb-trip-row-title">
            <h2>
              {found.fromCityName} → {found.toCityName}
            </h2>
            <span className="status-pill" data-status={found.status}>
              {found.status.replace(/_/g, " ").toLowerCase()}
            </span>
          </div>
          <p className="muted">
            {found.bookingNumber} · {dateLabel(found.journeyDate)} ·{" "}
            {found.operatorName} ({found.busType})
          </p>
          <div className="rb-bp-stops">
            <div>
              <small>{t("Boarding", "बोर्डिंग")}</small>
              <strong>
                {found.pickupTime ? departureTime(found.pickupTime) : "—"}
              </strong>
              <span>{found.pickupLocation}</span>
            </div>
            <div>
              <small>{t("Dropping", "ड्रॉपिंग")}</small>
              <strong>
                {found.dropoffTime ? departureTime(found.dropoffTime) : "—"}
              </strong>
              <span>{found.dropoffLocation}</span>
            </div>
            <div>
              <small>{t("Total fare", "कुल किराया")}</small>
              <strong>{fare(found.totalFare)}</strong>
              {(found.ticket?.pnrNumber || found.providerPnrNo) && (
                <span>
                  PNR {found.ticket?.pnrNumber || found.providerPnrNo}
                </span>
              )}
            </div>
          </div>
          <div className="rb-action-btns">
            <Link
              href={`/bookings/${found.id}`}
              className="button primary pill-btn"
            >
              {isCancelMode
                ? t("Proceed to cancel", "रद्द करने के लिए आगे बढ़ें")
                : t("Open full ticket & actions", "पूर्ण टिकट खोलें")}
            </Link>
            {found.status === "CONFIRMED" && (
              <>
                <button
                  type="button"
                  className="button secondary pill-btn"
                  onClick={() =>
                    void downloadTicketPdf(found.id).catch((err) => {
                      const msg =
                        err instanceof Error && err.message.includes("401")
                          ? "Sign in to download PDF"
                          : err instanceof Error
                            ? err.message
                            : "Could not download PDF. Sign in or try again.";
                      showToast(msg, "info");
                    })
                  }
                >
                  <Download size={15} aria-hidden />
                  {t("Download PDF", "पीडीएफ डाउनलोड")}
                </button>
                <button
                  type="button"
                  className="button secondary pill-btn"
                  disabled={emailBusy}
                  onClick={resend}
                >
                  <Mail size={15} aria-hidden />
                  {t("Email ticket", "टिकट ईमेल")}
                </button>
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

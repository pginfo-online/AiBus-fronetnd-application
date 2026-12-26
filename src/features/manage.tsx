"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  ArrowLeft,
  ArrowRight,
  Download,
  Mail,
  Search,
  ShieldAlert,
  Ticket,
} from "lucide-react";
import { api } from "@/src/api/client";
import { booking, resendTicketResult } from "@/src/api/contracts";
import { Problem } from "@/src/components/state";
import { useText, useToast } from "@/src/components/providers";
import { useProfile } from "@/src/features/auth";
import { AccountBookingsShell } from "@/src/features/bookings/AccountBookingsShell";
import {
  downloadTicketPdf,
  statusLabel,
  statusTone,
} from "@/src/features/bookings/utils";
import { dateLabel, departureTime, fare } from "@/src/features/journey";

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
  const router = useRouter();
  const showToast = useToast((s) => s.show);
  const profile = useProfile();
  const [found, setFound] = useState<z.infer<typeof booking> | null>(null);
  const [error, setError] = useState<unknown>();
  const [pdfBusy, setPdfBusy] = useState(false);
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

  async function handleDownloadPdf() {
    if (!found || pdfBusy) return;
    setPdfBusy(true);
    try {
      await downloadTicketPdf(found.id);
    } catch (err) {
      const msg =
        err instanceof Error && err.message.includes("401")
          ? t(
              "Sign in to download PDF for this account booking.",
              "इस बुकिंग की पीडीएफ डाउनलोड करने के लिए साइन इन करें।",
            )
          : err instanceof Error
            ? err.message
            : t(
                "Could not download PDF. Sign in or try again.",
                "पीडीएफ डाउनलोड नहीं हो सकी। पुनः प्रयास करें।",
              );
      showToast(msg, "info");
    } finally {
      setPdfBusy(false);
    }
  }

  async function resend() {
    if (!found || emailBusy) return;
    setEmailBusy(true);
    try {
      const res = await api(
        `tickets/booking/${found.id}/resend`,
        resendTicketResult,
        {
          method: "POST",
          session: Boolean(profile.data),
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
          "Sign in or verify your booking details to resend.",
          "दोबारा भेजने के लिए साइन इन करें।",
        ),
        "info",
      );
    } finally {
      setEmailBusy(false);
    }
  }

  const pnr = found?.ticket?.pnrNumber || found?.providerPnrNo;
  const ticketNo = found?.ticket?.ticketNumber || found?.providerTicketNo;

  return (
    <AccountBookingsShell
      user={profile.data}
      activeRoute={isCancelMode ? "cancel" : "manage"}
    >
      <div className="rbb-manage-root">
        {/* Mobile Back Header (matches RedBus /printTicket & /Cancellation mobile) */}
        <div className="rbb-mobile-topbar">
          <Link
            href="/bookings"
            className="rbb-mobile-back"
            aria-label={t("Back to bookings", "बुकिंग पर वापस जाएँ")}
          >
            <ArrowLeft size={20} aria-hidden />
          </Link>
          <div className="rbb-mobile-title-wrap">
            <span className="rbb-mobile-title">
              {isCancelMode
                ? t("Cancel ticket", "टिकट रद्द करें")
                : t("Print ticket", "टिकट प्रिंट करें")}
            </span>
          </div>
        </div>

        <div className="rbb-manage-mode-bar">
          <div
            className="rbb-chip-row"
            role="group"
            aria-label={t("Ticket tool", "टिकट विकल्प")}
          >
            <button
              type="button"
              className={!isCancelMode ? "rbb-chip active" : "rbb-chip"}
              aria-pressed={!isCancelMode}
              onClick={() => router.replace("/manage", { scroll: false })}
            >
              <Ticket size={14} aria-hidden />
              {t("Print / Download ticket", "टिकट प्रिंट / डाउनलोड")}
            </button>
            <button
              type="button"
              className={isCancelMode ? "rbb-chip active" : "rbb-chip"}
              aria-pressed={isCancelMode}
              onClick={() =>
                router.replace("/manage?mode=cancel", { scroll: false })
              }
            >
              <ShieldAlert size={14} aria-hidden />
              {t("Cancel ticket", "टिकट रद्द करें")}
            </button>
          </div>
        </div>

        <div
          className={
            isCancelMode
              ? "rbb-manage-card rbb-manage-card-wide"
              : "rbb-manage-card"
          }
        >
          <form className="rbb-manage-form stack" onSubmit={submit} noValidate>
            <div className="rbb-manage-head">
              <h1>
                {isCancelMode
                  ? t("Cancel ticket", "टिकट रद्द करें")
                  : t("Print ticket", "टिकट प्रिंट करें")}
              </h1>
              <p className="muted">
                {isCancelMode
                  ? t(
                      "Enter your ticket details below to preview live refund charges.",
                      "लाइव रिफंड शुल्क देखने के लिए नीचे टिकट विवरण दर्ज करें।",
                    )
                  : t(
                      "Look up any AiBus booking using your Booking Number, Ticket Number, or PNR.",
                      "अपने बुकिंग नंबर, टिकट नंबर या पीएनआर से कोई भी बुकिंग खोजें।",
                    )}
              </p>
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
              className="button primary pill-btn full-width rbb-manage-submit"
              disabled={isSubmitting}
            >
              <Search size={16} aria-hidden />
              {isSubmitting
                ? t("Searching…", "खोज रहे हैं…")
                : t("Find booking", "बुकिंग खोजें")}
            </button>
          </form>

          {isCancelMode && (
            <aside className="rbb-manage-steps">
              <div className="rb-guide-step rbb-step-row">
                <span className="rbb-gold-step">1</span>
                <div>
                  <strong>{t("Search ticket", "टिकट खोजें")}</strong>
                  <p className="muted">
                    {t(
                      "Enter your Booking Number or PNR and registered phone or email.",
                      "अपना बुकिंग नंबर या पीएनआर और पंजीकृत मोबाइल या ईमेल दर्ज करें।",
                    )}
                  </p>
                </div>
              </div>
              <div className="rb-guide-step rbb-step-row">
                <span className="rbb-gold-step">2</span>
                <div>
                  <strong>
                    {t("Review cancellation", "रद्दीकरण की समीक्षा करें")}
                  </strong>
                  <p className="muted">
                    {t(
                      "Check exact refund details and operator policy for your ticket.",
                      "अपने टिकट के लिए सटीक रिफंड विवरण और ऑपरेटर नीति देखें।",
                    )}
                  </p>
                </div>
              </div>
              <div className="rb-guide-step rbb-step-row">
                <span className="rbb-gold-step">3</span>
                <div>
                  <strong>{t("Confirm", "पुष्टि करें")}</strong>
                  <p className="muted">
                    {t(
                      "Confirm cancellation. Refund is processed instantly to Wallet or original payment source.",
                      "रद्दीकरण की पुष्टि करें। रिफंड वॉलेट या मूल भुगतान माध्यम में वापस किया जाता है।",
                    )}
                  </p>
                </div>
              </div>
            </aside>
          )}
        </div>

        {!isCancelMode && (
          <div className="rbb-manage-card rbb-manage-card-wide rbb-manage-tips">
            <div className="rb-guide-step">
              <span className="rbb-gold-step">1</span>
              <div>
                <strong>{t("Search ticket", "टिकट खोजें")}</strong>
                <p className="muted">
                  {t(
                    "Use your Booking ID (AIB-...) or operator PNR along with your phone or email.",
                    "बुकिंग नंबर या पीएनआर और फ़ोन/ईमेल दर्ज करें।",
                  )}
                </p>
              </div>
            </div>
            <div className="rb-guide-step">
              <span className="rbb-gold-step">2</span>
              <div>
                <strong>
                  {t("Review status & fare", "स्थिति और किराया देखें")}
                </strong>
                <p className="muted">
                  {t(
                    "Check live seat confirmation, boarding time, and refund history.",
                    "लाइव सीट स्थिति, बोर्डिंग समय और रिफंड इतिहास देखें।",
                  )}
                </p>
              </div>
            </div>
            <div className="rb-guide-step">
              <span className="rbb-gold-step">3</span>
              <div>
                <strong>
                  {t("Download PDF or email", "पीडीएफ डाउनलोड या ईमेल करें")}
                </strong>
                <p className="muted">
                  {t(
                    "Print your e-ticket PDF or send a copy to your inbox anytime.",
                    "अपना ई-टिकट पीडीएफ डाउनलोड करें या ईमेल पर प्राप्त करें।",
                  )}
                </p>
              </div>
            </div>
          </div>
        )}

        {found && (
          <section
            className="panel padded stack rbb-found-card"
            aria-live="polite"
          >
            <div className="rb-trip-row-title">
              <h2>
                {found.fromCityName}{" "}
                <ArrowRight size={17} className="rbb-route-arrow" aria-hidden />{" "}
                {found.toCityName}
              </h2>
              <span
                className="status-pill"
                data-status={found.status}
                data-tone={statusTone(found.status)}
              >
                {statusLabel(found.status)}
              </span>
            </div>
            <p className="muted">
              {found.bookingNumber} · {dateLabel(found.journeyDate)} ·{" "}
              {found.operatorName} ({found.busType})
            </p>
            <div className="rb-bp-stops">
              <div>
                <small className="muted">{t("Boarding", "बोर्डिंग")}</small>
                <strong>
                  {found.pickupTime ? departureTime(found.pickupTime) : "—"}
                </strong>
                <span>{found.pickupLocation}</span>
              </div>
              <div>
                <small className="muted">{t("Dropping", "ड्रॉपिंग")}</small>
                <strong>
                  {found.dropoffTime ? departureTime(found.dropoffTime) : "—"}
                </strong>
                <span>{found.dropoffLocation}</span>
              </div>
              <div>
                <small className="muted">{t("Total fare", "कुल किराया")}</small>
                <strong>{fare(found.totalFare)}</strong>
                {(pnr || ticketNo) && (
                  <span>
                    {ticketNo ? `#${ticketNo}` : ""}
                    {ticketNo && pnr ? " · " : ""}
                    {pnr ? `PNR ${pnr}` : ""}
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
                    disabled={pdfBusy}
                    onClick={() => void handleDownloadPdf()}
                  >
                    <Download size={15} aria-hidden />
                    {pdfBusy
                      ? t("Preparing PDF…", "पीडीएफ बन रही है…")
                      : t("Download PDF", "पीडीएफ डाउनलोड")}
                  </button>
                  <button
                    type="button"
                    className="button secondary pill-btn"
                    disabled={emailBusy}
                    onClick={() => void resend()}
                  >
                    <Mail size={15} aria-hidden />
                    {emailBusy
                      ? t("Sending…", "भेजा जा रहा है…")
                      : t("Email ticket", "टिकट ईमेल")}
                  </button>
                </>
              )}
            </div>
          </section>
        )}
      </div>
    </AccountBookingsShell>
  );
}

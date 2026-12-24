"use client";
import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  CheckCircle2,
  CircleHelp,
  Headphones,
  Mail,
  Phone,
  Search,
  Ticket,
} from "lucide-react";
import { api } from "@/src/api/client";
import { supportTicket } from "@/src/api/contracts";
import { Problem } from "@/src/components/state";
import { useText } from "@/src/components/providers";

const ticketSchema = z.object({
  category: z.enum([
    "BOOKING",
    "PAYMENT",
    "REFUND",
    "CANCELLATION",
    "BUS_QUALITY",
    "ACCOUNT",
    "OTHER",
  ]),
  bookingNumber: z.string().trim().max(80).optional(),
  subject: z.string().trim().min(4, "Enter a short subject.").max(160),
  description: z
    .string()
    .trim()
    .min(10, "Describe your issue in at least 10 characters.")
    .max(2000),
  contactEmail: z
    .union([z.email("Enter a valid email."), z.literal("")])
    .optional(),
  contactPhone: z
    .union([
      z
        .string()
        .trim()
        .regex(/^[6-9]\d{9}$/, "Enter a 10-digit mobile."),
      z.literal(""),
    ])
    .optional(),
});

export function HelpContent() {
  const t = useText();
  const params = useSearchParams();
  const initialBooking = params.get("bookingNumber") ?? "";
  const [faqQuery, setFaqQuery] = useState("");
  const [createdTicket, setCreatedTicket] = useState<string | null>(null);
  const [error, setError] = useState<unknown>();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof ticketSchema>>({
    resolver: zodResolver(ticketSchema),
    defaultValues: {
      category: initialBooking ? "BOOKING" : "OTHER",
      bookingNumber: initialBooking,
      subject: "",
      description: "",
      contactEmail: "",
      contactPhone: "",
    },
  });

  const faqs = [
    {
      q: t("Where is my e-ticket?", "मेरा ई-टिकट कहाँ है?"),
      a: t(
        "Open Bookings, select your trip, and download the ticket PDF or email a copy to yourself.",
        "बुकिंग खोलें, अपनी यात्रा चुनें और टिकट पीडीएफ डाउनलोड करें।",
      ),
    },
    {
      q: t(
        "My payment closed before confirmation",
        "भुगतान पुष्टि से पहले बंद हो गया",
      ),
      a: t(
        "If Cashfree checkout closed during payment, check your booking in Bookings to verify status or resume the pending order while your seat hold is active.",
        "यदि चेकआउट बंद हो गया है, तो होल्ड सक्रिय रहने पर ऑर्डर फिर से खोलें या बुकिंग स्थिति ताज़ा करें।",
      ),
    },
    {
      q: t(
        "How are cancellation refunds calculated?",
        "रद्दीकरण रिफंड की गणना कैसे की जाती है?",
      ),
      a: t(
        "Select the seats in your booking and click Review cancellation to view the live operator deduction and exact refund before confirming.",
        "अपनी बुकिंग में सीटें चुनें और पुष्टि से पहले सटीक शुल्क व रिफंड देखें।",
      ),
    },
    {
      q: t(
        "How do I use AiBus Wallet cash?",
        "मैं AiBus वॉलेट बैलेंस का उपयोग कैसे करूं?",
      ),
      a: t(
        "Toggle 'Use AiBus Wallet' at checkout to deduct your available balance. You can also top up your wallet anytime in My Account.",
        "चेकआउट के समय 'AiBus वॉलेट उपयोग करें' चुनें। आप मेरे खाता में वॉलेट में पैसे जोड़ सकते हैं।",
      ),
    },
  ];

  const visibleFaqs = faqs.filter(
    (item) =>
      item.q.toLowerCase().includes(faqQuery.toLowerCase()) ||
      item.a.toLowerCase().includes(faqQuery.toLowerCase()),
  );

  const submit = handleSubmit(async (values) => {
    setError(undefined);
    setCreatedTicket(null);
    try {
      const ticket = await api("support/tickets", supportTicket, {
        method: "POST",
        body: {
          category: values.category,
          bookingNumber: values.bookingNumber || undefined,
          subject: values.subject,
          description: values.description,
          contactEmail: values.contactEmail || undefined,
          contactPhone: values.contactPhone || undefined,
        },
      });
      setCreatedTicket(ticket.ticketNumber);
      reset();
    } catch (err) {
      setError(err);
    }
  });

  return (
    <div className="stack-lg">
      <div className="rb-page-head">
        <div>
          <h1>{t("AiBus 24×7 Care & Support", "AiBus 24×7 सहायता केंद्र")}</h1>
          <p className="muted">
            {t(
              "Instant self-service for tickets, refunds, and cancellations, or raise a support ticket.",
              "टिकट, रिफंड और रद्दीकरण के लिए त्वरित स्व-सेवा, या सहायता टिकट दर्ज करें।",
            )}
          </p>
        </div>
      </div>

      <div className="three-cols">
        <Link href="/manage" className="panel padded rb-care-card">
          <span className="tile-icon">
            <Ticket aria-hidden />
          </span>
          <strong>{t("Print / Download Ticket", "टिकट प्रिंट / डाउनलोड")}</strong>
          <small className="muted">
            {t("Lookup using Booking # or PNR", "बुकिंग नंबर या पीएनआर से खोजें")}
          </small>
        </Link>
        <Link href="/manage?mode=cancel" className="panel padded rb-care-card">
          <span className="tile-icon">
            <CircleHelp aria-hidden />
          </span>
          <strong>{t("Cancel Booking", "बुकिंग रद्द करें")}</strong>
          <small className="muted">
            {t("Check live cancellation fee & refund", "रद्दीकरण शुल्क व रिफंड देखें")}
          </small>
        </Link>
        <Link href="/account#wallet" className="panel padded rb-care-card">
          <span className="tile-icon">
            <Headphones aria-hidden />
          </span>
          <strong>
            {t("Wallet & Support History", "वॉलेट और सहायता इतिहास")}
          </strong>
          <small className="muted">
            {t("Track replies & refund credits", "उत्तर और रिफंड ट्रैक करें")}
          </small>
        </Link>
      </div>

      <div className="rb-help-grid">
        <section className="panel padded stack">
          <div className="section-head">
            <h2>{t("Frequently asked questions", "अक्सर पूछे जाने वाले प्रश्न")}</h2>
          </div>
          <div className="rb-stop-search">
            <Search size={15} aria-hidden />
            <input
              value={faqQuery}
              onChange={(e) => setFaqQuery(e.target.value)}
              placeholder={t("Search help topics…", "सहायता विषय खोजें…")}
            />
          </div>
          <div className="rb-faq-list">
            {visibleFaqs.map((item) => (
              <details key={item.q} className="rb-faq-item">
                <summary>{item.q}</summary>
                <p className="muted">{item.a}</p>
              </details>
            ))}
          </div>
          <div className="rb-contact-chips">
            <a
              className="button secondary pill-btn"
              href="mailto:support@aibus.in"
            >
              <Mail size={15} aria-hidden /> support@aibus.in
            </a>
            <a className="button secondary pill-btn" href="tel:+918047105555">
              <Phone size={15} aria-hidden /> +91 80 4710 5555
            </a>
          </div>
        </section>

        <form className="panel padded stack" onSubmit={submit} noValidate>
          <h2>{t("Raise a support ticket", "सहायता टिकट दर्ज करें")}</h2>
          <p className="muted">
            {t(
              "Our operations team responds promptly for booking, payment, or refund queries.",
              "हमारी टीम बुकिंग, भुगतान या रिफंड प्रश्नों का शीघ्र उत्तर देती है।",
            )}
          </p>
          {createdTicket && (
            <div className="notice" role="status">
              <CheckCircle2 size={18} aria-hidden />
              <span>
                {t(
                  `Support ticket ${createdTicket} created! Track replies in My Account.`,
                  `सहायता टिकट ${createdTicket} बनाया गया!`,
                )}
              </span>
            </div>
          )}
          <div className="two-cols">
            <label>
              {t("Category", "श्रेणी")}
              <select {...register("category")}>
                <option value="BOOKING">{t("Booking", "बुकिंग")}</option>
                <option value="PAYMENT">{t("Payment", "भुगतान")}</option>
                <option value="REFUND">{t("Refund", "रिफंड")}</option>
                <option value="CANCELLATION">
                  {t("Cancellation", "रद्दीकरण")}
                </option>
                <option value="BUS_QUALITY">
                  {t("Bus quality", "बस गुणवत्ता")}
                </option>
                <option value="ACCOUNT">{t("Account", "खाता")}</option>
                <option value="OTHER">{t("Other", "अन्य")}</option>
              </select>
            </label>
            <label>
              {t("Booking / PNR (optional)", "बुकिंग / पीएनआर (वैकल्पिक)")}
              <input
                placeholder="e.g. AIB-20261218-ZJL8Q"
                {...register("bookingNumber")}
              />
            </label>
          </div>
          <label>
            {t("Subject", "विषय")}
            <input
              placeholder={t(
                "Brief summary of your issue",
                "अपनी समस्या का संक्षिप्त विवरण",
              )}
              {...register("subject")}
              aria-invalid={!!errors.subject}
            />
            {errors.subject && (
              <small className="field-error" role="alert">
                {errors.subject.message}
              </small>
            )}
          </label>
          <label>
            {t("Description", "विवरण")}
            <textarea
              rows={4}
              placeholder={t(
                "Share details so we can resolve it quickly…",
                "विवरण साझा करें…",
              )}
              {...register("description")}
              aria-invalid={!!errors.description}
            />
            {errors.description && (
              <small className="field-error" role="alert">
                {errors.description.message}
              </small>
            )}
          </label>
          <div className="two-cols">
            <label>
              {t("Contact email (optional)", "संपर्क ईमेल")}
              <input
                type="email"
                autoComplete="email"
                {...register("contactEmail")}
                aria-invalid={!!errors.contactEmail}
              />
              {errors.contactEmail && (
                <small className="field-error" role="alert">
                  {errors.contactEmail.message}
                </small>
              )}
            </label>
            <label>
              {t("Contact phone (optional)", "संपर्क फोन")}
              <input
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                maxLength={14}
                {...register("contactPhone")}
                aria-invalid={!!errors.contactPhone}
              />
              {errors.contactPhone && (
                <small className="field-error" role="alert">
                  {errors.contactPhone.message}
                </small>
              )}
            </label>
          </div>
          {Boolean(error) && <Problem error={error} />}
          <button
            type="submit"
            className="button primary pill-btn full-width"
            disabled={isSubmitting}
          >
            {isSubmitting
              ? t("Submitting…", "सबमिट हो रहा है…")
              : t("Submit support ticket", "सहायता टिकट सबमिट करें")}
          </button>
        </form>
      </div>
    </div>
  );
}

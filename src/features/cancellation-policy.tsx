"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Calculator,
  CheckCircle2,
  ChevronDown,
  Clock,
  CreditCard,
  FileText,
  Headphones,
  HelpCircle,
  Info,
  Landmark,
  Mail,
  Percent,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Wallet,
} from "lucide-react";
import { useText } from "@/src/components/providers";
import { Reveal } from "@/src/components/motion";

const SECTIONS = [
  { id: "overview", en: "Overview", hi: "अवलोकन" },
  { id: "slabs", en: "Cancellation Slabs", hi: "रद्दीकरण स्लैब" },
  { id: "timelines", en: "Refund Timelines", hi: "रिफंड समय-सीमा" },
  { id: "special-cases", en: "Operator Guarantees", hi: "ऑपरेटर गारंटी" },
  { id: "calculator", en: "Refund Estimator", hi: "रिफंड कैलकुलेटर" },
  { id: "how-to-cancel", en: "How to Cancel", hi: "रद्द कैसे करें" },
  { id: "faqs", en: "Frequently Asked Questions", hi: "सामान्य प्रश्न" },
] as const;

const FARE_PRESETS = [500, 800, 1200, 1800, 2500];

type TimeWindow = "gt24" | "12to24" | "2to12" | "lt2";
type PayMethod = "upi" | "wallet" | "card" | "netbanking";

const WINDOW_CONFIG: Record<
  TimeWindow,
  {
    feePct: number;
    labelEn: string;
    labelHi: string;
    statusEn: string;
    statusHi: string;
    tone: "green" | "blue" | "amber" | "red";
  }
> = {
  gt24: {
    feePct: 10,
    labelEn: "More than 24 hours before departure (10% fee)",
    labelHi: "प्रस्थान से 24 घंटे से अधिक पहले (10% शुल्क)",
    statusEn: "Maximum Refund",
    statusHi: "अधिकतम रिफंड",
    tone: "green",
  },
  "12to24": {
    feePct: 20,
    labelEn: "12 to 24 hours before departure (20% fee)",
    labelHi: "प्रस्थान से 12 से 24 घंटे पहले (20% शुल्क)",
    statusEn: "Standard Refund",
    statusHi: "मानक रिफंड",
    tone: "blue",
  },
  "2to12": {
    feePct: 50,
    labelEn: "2 to 12 hours before departure (50% fee)",
    labelHi: "प्रस्थान से 2 से 12 घंटे पहले (50% शुल्क)",
    statusEn: "Partial Refund",
    statusHi: "आंशिक रिफंड",
    tone: "amber",
  },
  lt2: {
    feePct: 100,
    labelEn: "Within 2 hours or Post-departure (100% fee)",
    labelHi: "प्रस्थान से 2 घंटे के भीतर या बाद (100% शुल्क)",
    statusEn: "Non-Refundable",
    statusHi: "गैर-वापसीयोग्य",
    tone: "red",
  },
};

const METHOD_CONFIG: Record<
  PayMethod,
  {
    labelEn: string;
    labelHi: string;
    etaEn: string;
    etaHi: string;
    noteEn: string;
  }
> = {
  upi: {
    labelEn: "UPI / VPA (GPay, PhonePe, Paytm)",
    labelHi: "UPI / VPA (GPay, PhonePe, Paytm)",
    etaEn: "2 to 4 Hours",
    etaHi: "2 से 4 घंटे",
    noteEn: "Fastest bank-account reversal via Cashfree UPI rails",
  },
  wallet: {
    labelEn: "AiBus Instant Wallet",
    labelHi: "AiBus इंस्टेंट वॉलेट",
    etaEn: "Instant (Within 5 Mins)",
    etaHi: "तुरंत (5 मिनट के भीतर)",
    noteEn: "Credited immediately for your next bus booking",
  },
  card: {
    labelEn: "Debit / Credit Card",
    labelHi: "डेबिट / क्रेडिट कार्ड",
    etaEn: "5 to 7 Business Days",
    etaHi: "5 से 7 कार्य दिवस",
    noteEn: "Subject to issuing bank settlement cycles",
  },
  netbanking: {
    labelEn: "Net Banking",
    labelHi: "नेट बैंकिंग",
    etaEn: "3 to 5 Business Days",
    etaHi: "3 से 5 कार्य दिवस",
    noteEn: "Processed via NEFT / IMPS back to source bank",
  },
};

function formatINR(value: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Math.max(0, Math.round(value)));
}

export function CancellationPolicyView() {
  const t = useText();
  const [activeSection, setActiveSection] = useState<string>("overview");
  const [fareInput, setFareInput] = useState<number>(1000);
  const [timeWindow, setTimeWindow] = useState<TimeWindow>("gt24");
  const [payMethod, setPayMethod] = useState<PayMethod>("upi");
  const [faqQuery, setFaqQuery] = useState("");
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  useEffect(() => {
    const ids = SECTIONS.map((s) => s.id);
    const elements = ids
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => Boolean(el));
    if (!elements.length || !("IntersectionObserver" in window)) return;
    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) {
          setActiveSection(visible[0].target.id);
        }
      },
      { rootMargin: "-120px 0px -60% 0px", threshold: 0.05 },
    );
    elements.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, []);

  const calc = useMemo(() => {
    const gross = Number.isFinite(fareInput) ? Math.max(0, fareInput) : 0;
    const win = WINDOW_CONFIG[timeWindow];
    const deduction = Math.round((gross * win.feePct) / 100);
    const refund = Math.max(0, gross - deduction);
    const refundPct = 100 - win.feePct;
    return {
      gross,
      deduction,
      refund,
      feePct: win.feePct,
      refundPct,
      statusEn: win.statusEn,
      statusHi: win.statusHi,
      tone: win.tone,
      method: METHOD_CONFIG[payMethod],
    };
  }, [fareInput, timeWindow, payMethod]);

  const faqs = useMemo(
    () => [
      {
        q: t(
          "How are bus ticket cancellation charges calculated?",
          "बस टिकट रद्दीकरण शुल्क की गणना कैसे की जाती है?",
        ),
        a: t(
          "Cancellation charges are determined by the individual bus operator and calculated strictly from the scheduled departure time at the bus's primary originating boarding point — not your intermediate boarding point.",
          "रद्दीकरण शुल्क व्यक्तिगत बस ऑपरेटर द्वारा तय किए जाते हैं और बस के प्राथमिक प्रारंभिक बोर्डिंग पॉइंट के निर्धारित प्रस्थान समय से गणना की जाती है — मध्यवर्ती बोर्डिंग पॉइंट से नहीं।",
        ),
      },
      {
        q: t(
          "Can I cancel only one seat out of multiple seats booked together?",
          "क्या मैं एक साथ बुक की गई कई सीटों में से केवल एक सीट रद्द कर सकता हूँ?",
        ),
        a: t(
          "Currently, AiBus supports transparent full-ticket cancellation online so the exact operator deduction and refund amount are verified in real time. Open your booking to preview the live quote before confirming cancellation.",
          "वर्तमान में, AiBus ऑनलाइन पूर्ण-टिकट रद्दीकरण का समर्थन करता है ताकि सटीक ऑपरेटर शुल्क और रिफंड राशि की रीयल-टाइम जांच हो सके। रद्द करने से पहले लाइव कोट देखें।",
        ),
      },
      {
        q: t(
          "How long does it take to receive my refund after cancellation?",
          "रद्दीकरण के बाद मुझे मेरा रिफंड प्राप्त करने में कितना समय लगता है?",
        ),
        a: t(
          "Refunds are initiated immediately upon confirmation. AiBus Instant Wallet credits appear within 5 minutes, UPI refunds usually settle in 2–4 hours, Net Banking takes 3–5 business days, and Credit/Debit cards settle in 5–7 business days.",
          "पुष्टि के तुरंत बाद रिफंड शुरू कर दिया जाता है। AiBus वॉलेट क्रेडिट 5 मिनट में, UPI 2–4 घंटे में, नेट बैंकिंग 3–5 कार्य दिवसों में और कार्ड 5–7 कार्य दिवसों में वापस आते हैं।",
        ),
      },
      {
        q: t(
          "What if the bus operator cancels my trip or the bus breaks down?",
          "यदि बस ऑपरेटर मेरी यात्रा रद्द कर दे या बस खराब हो जाए तो क्या होगा?",
        ),
        a: t(
          "If a service is cancelled by the operator or breaks down mid-journey without a suitable replacement vehicle, you are eligible for a 100% refund of the eligible fare after verification. Contact our 24×7 support desk within 24 hours with your PNR.",
          "यदि सेवा ऑपरेटर द्वारा रद्द की जाती है या यात्रा के दौरान बस खराब हो जाती है और कोई वैकल्पिक बस नहीं मिलती, तो सत्यापन के बाद आपको 100% रिफंड मिलता है। 24 घंटे के भीतर 24×7 सहायता से संपर्क करें।",
        ),
      },
      {
        q: t(
          "Will I get a refund if I miss the bus (no-show)?",
          "यदि मेरी बस छूट जाती है (नो-शो) तो क्या मुझे रिफंड मिलेगा?",
        ),
        a: t(
          "No refund is provided for missed departures due to passenger delay. We recommend reaching your boarding landmark at least 15–30 minutes before the scheduled pickup time.",
          "यात्री की देरी से बस छूटने पर कोई रिफंड नहीं दिया जाता। कृपया निर्धारित समय से कम से कम 15–30 मिनट पहले बोर्डिंग पॉइंट पर पहुँचें।",
        ),
      },
      {
        q: t(
          "Are coupon discounts and convenience fees refundable?",
          "क्या कूपन छूट और सुविधा शुल्क वापस किए जाते हैं?",
        ),
        a: t(
          "Promotional coupon discounts and applicable payment/convenience charges are non-refundable. Only the actual cash/wallet amount paid after subtracting the coupon discount and operator deduction is refunded.",
          "प्रोमोशनल कूपन छूट और लागू सुविधा शुल्क गैर-वापसीयोग्य होते हैं। छूट और ऑपरेटर शुल्क घटाने के बाद भुगतान की गई वास्तविक राशि ही वापस की जाती है।",
        ),
      },
      {
        q: t(
          "Can I reschedule my ticket instead of cancelling?",
          "क्या मैं टिकट रद्द करने के बजाय उसे रीशेड्यूल कर सकता हूँ?",
        ),
        a: t(
          "If an operator permits date changes, you can contact our 24×7 support team with your PNR before departure. Otherwise, cancel your existing ticket after checking the live refund quote and book a new journey immediately.",
          "यदि ऑपरेटर तारीख बदलने की अनुमति देता है, तो प्रस्थान से पहले सहायता टीम से संपर्क करें। अन्यथा लाइव रिफंड कोट जांचकर टिकट रद्द करें और नई यात्रा बुक करें।",
        ),
      },
      {
        q: t(
          "How is GST handled on a cancelled bus ticket?",
          "रद्द किए गए बस टिकट पर जीएसटी की गणना कैसे होती है?",
        ),
        a: t(
          "GST is recalculated in accordance with Indian GST norms on the retained cancellation fee, and the proportional GST on the refunded fare is returned as part of your net refund.",
          "भारतीय जीएसटी नियमों के अनुसार रद्दीकरण शुल्क पर जीएसटी की पुनः गणना की जाती है और रिफंड हिस्से पर लागू जीएसटी आपको वापस किया जाता है।",
        ),
      },
      {
        q: t(
          "How will I know my cancellation is confirmed?",
          "मुझे कैसे पता चलेगा कि मेरा रद्दीकरण पक्का हो गया है?",
        ),
        a: t(
          "Your booking status updates immediately to CANCELLED in My Bookings and the Manage Ticket lookup page, along with your cancellation reference, exact fee charged, and refund destination.",
          "मेरी बुकिंग और टिकट प्रबंधन पेज पर आपकी स्थिति तुरंत CANCELLED हो जाती है, साथ ही रिफंड राशि और विवरण भी दिखाई देता है।",
        ),
      },
      {
        q: t(
          "My refund is delayed beyond the estimated timeline. What should I do?",
          "मेरा रिफंड तय समय से अधिक देर हो रहा है। मुझे क्या करना चाहिए?",
        ),
        a: t(
          "Check your bank statement for the original payment mode and quote your AiBus Booking Number when contacting our 24×7 helpline at +91 80 4710 5555 or emailing support@aibus.in.",
          "मूल भुगतान माध्यम का बैंक स्टेटमेंट जांचें और +91 80 4710 5555 पर कॉल करें या अपने बुकिंग नंबर के साथ support@aibus.in पर ईमेल करें।",
        ),
      },
    ],
    [t],
  );

  const visibleFaqs = useMemo(() => {
    const q = faqQuery.trim().toLowerCase();
    if (!q) return faqs;
    return faqs.filter(
      (item) =>
        item.q.toLowerCase().includes(q) || item.a.toLowerCase().includes(q),
    );
  }, [faqs, faqQuery]);

  return (
    <div className="cp-page">
      {/* Hero Banner — adapted to AiBus deep crimson-burgundy palette */}
      <section className="cp-hero">
        <div className="cp-hero-bg-glow" aria-hidden />
        <div className="wrap cp-hero-inner">
          <span className="cp-hero-badge">
            <Sparkles size={14} aria-hidden />
            {t(
              "AIBUS TRANSPARENT POLICY GUIDELINES",
              "AIBUS पारदर्शी नीति दिशानिर्देश",
            )}
          </span>
          <h1>
            {t(
              "AiBus Cancellation & Refund Policy",
              "AiBus रद्दीकरण और रिफंड नीति",
            )}
          </h1>
          <p className="cp-hero-subtitle">
            {t(
              "Fair, transparent, and hassle-free cancellation terms. Learn how refunds are calculated, banking timelines, operator guarantees, and preview your exact refund before cancelling.",
              "निष्पक्ष, पारदर्शी और आसान रद्दीकरण शर्तें। जानें रिफंड की गणना कैसे होती है, बैंक समय-सीमा, ऑपरेटर गारंटी और रद्द करने से पहले सटीक रिफंड देखें।",
            )}
          </p>
          <div className="cp-hero-pills">
            <span className="cp-hero-pill">
              <ShieldCheck size={15} aria-hidden />
              {t("Operator-Direct Slabs", "ऑपरेटर-डायरेक्ट स्लैब")}
            </span>
            <span className="cp-hero-pill">
              <Clock size={15} aria-hidden />
              {t("Fast 2–4 Hr UPI Refunds", "तेज़ 2–4 घंटे UPI रिफंड")}
            </span>
            <span className="cp-hero-pill">
              <RefreshCw size={15} aria-hidden />
              {t(
                "100% Refund on Service Cancellation",
                "सेवा रद्द होने पर 100% रिफंड",
              )}
            </span>
            <span className="cp-hero-pill">
              <CheckCircle2 size={15} aria-hidden />
              {t(
                "Live Refund Preview Before Cancel",
                "रद्द करने से पहले लाइव रिफंड कोट",
              )}
            </span>
          </div>
        </div>
      </section>

      {/* Sticky Policy Navigation Bar — sits cleanly below 65px global header */}
      <nav
        className="cp-subnav"
        aria-label={t("Policy Navigation", "नीति नेविगेशन")}
      >
        <div className="wrap cp-subnav-inner">
          {SECTIONS.map((sec) => (
            <a
              key={sec.id}
              href={`#${sec.id}`}
              className={
                activeSection === sec.id
                  ? "cp-subnav-link active"
                  : "cp-subnav-link"
              }
              onClick={() => setActiveSection(sec.id)}
            >
              {t(sec.en, sec.hi)}
            </a>
          ))}
        </div>
      </nav>

      {/* Main Stacked Card Container */}
      <div className="wrap cp-main">
        {/* 1. Overview */}
        <Reveal as="section" className="cp-card">
          <div id="overview" className="cp-anchor" />
          <div className="cp-card-head">
            <span className="cp-icon-badge tone-green" aria-hidden>
              <FileText size={20} />
            </span>
            <div>
              <h2>
                {t(
                  "1. Platform Overview & Operator Governance",
                  "1. प्लेटफ़ॉर्म अवलोकन और ऑपरेटर नियम",
                )}
              </h2>
              <p className="muted">
                {t(
                  "Clear industry-standard aggregator rules covering every private and State RTC operator on AiBus.",
                  "AiBus पर प्रत्येक निजी और राज्य RTC ऑपरेटर के लिए स्पष्ट मानक नियम।",
                )}
              </p>
            </div>
          </div>

          <p className="cp-prose">
            {t(
              "AiBus operates as an online bus ticketing technology facilitator connecting travellers across India with verified private bus operators and State Road Transport Corporations (KSRTC, TSRTC, APSRTC, MSRTC, GSRTC, UPSRTC, and more).",
              "AiBus भारत भर के यात्रियों को सत्यापित निजी बस ऑपरेटरों और राज्य सड़क परिवहन निगमों (KSRTC, TSRTC, APSRTC, MSRTC, GSRTC, UPSRTC आदि) से जोड़ने वाले ऑनलाइन बस टिकट प्लेटफ़ॉर्म के रूप में कार्य करता है।",
            )}
          </p>

          <div className="cp-callout tone-blue">
            <Info size={19} aria-hidden />
            <div>
              <strong>{t("Important Principle", "महत्वपूर्ण सिद्धांत")}</strong>
              <p>
                {t(
                  "Cancellation terms, deduction percentages, and cutoff windows are governed directly by individual bus operators — not by AiBus. Charges vary by route, bus class (AC Sleeper vs. Non-AC Seater), and peak holiday dates. The exact policy for your trip is shown on the search card, inside the seat layout dialog, during checkout, and on your confirmed E-Ticket.",
                  "रद्दीकरण शर्तें, कटौती प्रतिशत और समय सीमा सीधे संबंधित बस ऑपरेटर द्वारा तय की जाती हैं — AiBus द्वारा नहीं। आपकी यात्रा की सटीक नीति खोज कार्ड, सीट लेआउट, चेकआउट और ई-टिकट पर प्रदर्शित होती है।",
                )}
              </p>
            </div>
          </div>
        </Reveal>

        {/* 2. Cancellation Slabs */}
        <Reveal as="section" className="cp-card">
          <div id="slabs" className="cp-anchor" />
          <div className="cp-card-head">
            <span className="cp-icon-badge tone-blue" aria-hidden>
              <Percent size={20} />
            </span>
            <div>
              <h2>
                {t(
                  "2. Standard Cancellation Slabs & Charges",
                  "2. मानक रद्दीकरण स्लैब और शुल्क",
                )}
              </h2>
              <p className="muted">
                {t(
                  "Indicative cancellation deduction matrix practiced across major private bus operators.",
                  "प्रमुख निजी बस ऑपरेटरों में प्रचलित मानक रद्दीकरण शुल्क तालिका।",
                )}
              </p>
            </div>
          </div>

          <p className="cp-prose">
            {t(
              "Cancellation charges are measured from the scheduled departure time of the bus from its ",
              "रद्दीकरण शुल्क की गणना बस के ",
            )}
            <strong>
              {t(
                "primary originating boarding point",
                "प्राथमिक प्रारंभिक बोर्डिंग पॉइंट",
              )}
            </strong>
            {t(
              " (not intermediate pickup stops):",
              " के निर्धारित प्रस्थान समय से की जाती है:",
            )}
          </p>

          <div
            className="cp-table-wrap"
            role="region"
            aria-label={t("Cancellation slabs table", "रद्दीकरण स्लैब तालिका")}
            tabIndex={0}
          >
            <table className="cp-slab-table">
              <thead>
                <tr>
                  <th>{t("Cancellation Time Window", "रद्दीकरण समय विंडो")}</th>
                  <th>{t("Operator Penalty Fee", "ऑपरेटर कटौती शुल्क")}</th>
                  <th>{t("Customer Refund", "ग्राहक रिफंड")}</th>
                  <th>{t("Refund Status", "रिफंड स्थिति")}</th>
                </tr>
              </thead>
              <tbody>
                <tr className="row-green">
                  <td>
                    <div className="cp-window-cell">
                      <Clock size={16} aria-hidden />
                      <div>
                        <strong>
                          {t(
                            "More than 24 hours before departure",
                            "प्रस्थान से 24 घंटे से अधिक पहले",
                          )}
                        </strong>
                        <small>{t("Ample notice period", "पर्याप्त समय")}</small>
                      </div>
                    </div>
                  </td>
                  <td>
                    <strong>10% to 15%</strong>{" "}
                    {t("of base fare", "मूल किराए का")}
                  </td>
                  <td>
                    <strong>85% to 90%</strong> {t("Refund", "रिफंड")}
                  </td>
                  <td>
                    <span className="cp-status-pill green">
                      {t("Maximum Refund", "अधिकतम रिफंड")}
                    </span>
                  </td>
                </tr>
                <tr className="row-blue">
                  <td>
                    <div className="cp-window-cell">
                      <Clock size={16} aria-hidden />
                      <div>
                        <strong>
                          {t(
                            "Between 12 to 24 hours before departure",
                            "प्रस्थान से 12 से 24 घंटे के बीच",
                          )}
                        </strong>
                        <small>
                          {t("Standard cancellation", "मानक रद्दीकरण")}
                        </small>
                      </div>
                    </div>
                  </td>
                  <td>
                    <strong>20% to 25%</strong>{" "}
                    {t("of base fare", "मूल किराए का")}
                  </td>
                  <td>
                    <strong>75% to 80%</strong> {t("Refund", "रिफंड")}
                  </td>
                  <td>
                    <span className="cp-status-pill blue">
                      {t("Standard Refund", "मानक रिफंड")}
                    </span>
                  </td>
                </tr>
                <tr className="row-amber">
                  <td>
                    <div className="cp-window-cell">
                      <Clock size={16} aria-hidden />
                      <div>
                        <strong>
                          {t(
                            "Between 2 to 12 hours before departure",
                            "प्रस्थान से 2 से 12 घंटे के बीच",
                          )}
                        </strong>
                        <small>
                          {t("Short notice cancellation", "अल्प सूचना रद्दीकरण")}
                        </small>
                      </div>
                    </div>
                  </td>
                  <td>
                    <strong>50%</strong> {t("of base fare", "मूल किराए का")}
                  </td>
                  <td>
                    <strong>50%</strong> {t("Refund", "रिफंड")}
                  </td>
                  <td>
                    <span className="cp-status-pill amber">
                      {t("Partial Refund", "आंशिक रिफंड")}
                    </span>
                  </td>
                </tr>
                <tr className="row-red">
                  <td>
                    <div className="cp-window-cell">
                      <Clock size={16} aria-hidden />
                      <div>
                        <strong>
                          {t(
                            "Within 2 hours before departure or Post-departure",
                            "प्रस्थान से 2 घंटे के भीतर या बाद",
                          )}
                        </strong>
                        <small>
                          {t(
                            "Last minute / Bus in transit",
                            "अंतिम समय / बस यात्रा में",
                          )}
                        </small>
                      </div>
                    </div>
                  </td>
                  <td>
                    <strong>100%</strong> {t("of base fare", "मूल किराए का")}
                  </td>
                  <td>
                    <strong>0%</strong> {t("(No Refund)", "(कोई रिफंड नहीं)")}
                  </td>
                  <td>
                    <span className="cp-status-pill red">
                      {t("Non-Refundable", "गैर-वापसीयोग्य")}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="two-cols cp-subcallouts">
            <div className="cp-mini-box">
              <strong>
                <Landmark size={16} aria-hidden />
                {t("Government RTC Buses", "सरकारी RTC बसें")}
              </strong>
              <p className="muted">
                {t(
                  "State transport corporations (e.g., KSRTC, TSRTC, APSRTC) follow statutory bylaws with nominal flat slabs (e.g., ₹25–₹50 or 10%–25% based on hours before departure).",
                  "राज्य परिवहन निगम (जैसे KSRTC, TSRTC, APSRTC) अपने नियमों के अनुसार मामूली शुल्क स्लैब लागू करते हैं।",
                )}
              </p>
            </div>
            <div className="cp-mini-box">
              <strong>
                <ShieldCheck size={16} aria-hidden />
                {t("Flexible / Flexi Operators", "लचीले (Flexi) ऑपरेटर")}
              </strong>
              <p className="muted">
                {t(
                  "Look for the Flexi badge on search results for lower operator deduction fees when cancelling several hours before departure. Exact live charges always show before you confirm.",
                  "खोज परिणामों में Flexi बैज वाली बसों पर कम रद्दीकरण शुल्क मिलता है। पुष्टि से पहले सटीक शुल्क हमेशा दिखता है।",
                )}
              </p>
            </div>
          </div>
        </Reveal>

        {/* 3. Refund Processing Timelines */}
        <Reveal as="section" className="cp-card">
          <div id="timelines" className="cp-anchor" />
          <div className="cp-card-head">
            <span className="cp-icon-badge tone-purple" aria-hidden>
              <CreditCard size={20} />
            </span>
            <div>
              <h2>
                {t(
                  "3. Refund Processing Timelines & Modes",
                  "3. रिफंड प्रोसेसिंग समय-सीमा और माध्यम",
                )}
              </h2>
              <p className="muted">
                {t(
                  "Refunds are automatically routed back to your original payment source via Cashfree or AiBus Wallet.",
                  "रिफंड स्वचालित रूप से Cashfree या AiBus वॉलेट के माध्यम से मूल भुगतान स्रोत पर भेजे जाते हैं।",
                )}
              </p>
            </div>
          </div>

          <div className="cp-modes-grid">
            <article className="cp-mode-card">
              <span className="cp-mode-icon">
                <Smartphone size={19} aria-hidden />
              </span>
              <h3>UPI / VPA</h3>
              <small className="muted">Google Pay, PhonePe, Paytm, BHIM</small>
              <strong className="cp-mode-eta">
                {t("2 to 4 Hours", "2 से 4 घंटे")}
              </strong>
              <span className="cp-mode-tag">
                {t("FASTEST BANK METHOD", "सबसे तेज़ बैंक माध्यम")}
              </span>
            </article>

            <article className="cp-mode-card">
              <span className="cp-mode-icon">
                <CreditCard size={19} aria-hidden />
              </span>
              <h3>{t("Debit & Credit Cards", "डेबिट और क्रेडिट कार्ड")}</h3>
              <small className="muted">Visa, Mastercard, RuPay, Amex</small>
              <strong className="cp-mode-eta">
                {t("5 to 7 Business Days", "5 से 7 कार्य दिवस")}
              </strong>
              <span className="cp-mode-tag">
                {t("BANK SETTLEMENT", "बैंक सेटलमेंट")}
              </span>
            </article>

            <article className="cp-mode-card">
              <span className="cp-mode-icon">
                <Building2 size={19} aria-hidden />
              </span>
              <h3>{t("Net Banking", "नेट बैंकिंग")}</h3>
              <small className="muted">
                SBI, HDFC, ICICI, Axis & All Banks
              </small>
              <strong className="cp-mode-eta">
                {t("3 to 5 Business Days", "3 से 5 कार्य दिवस")}
              </strong>
              <span className="cp-mode-tag">NEFT / IMPS REVERSAL</span>
            </article>

            <article className="cp-mode-card highlight">
              <span className="cp-mode-icon">
                <Wallet size={19} aria-hidden />
              </span>
              <h3>{t("AiBus Instant Wallet", "AiBus इंस्टेंट वॉलेट")}</h3>
              <small className="muted">
                {t("Internal travel credit", "तुरंत यात्रा क्रेडिट")}
              </small>
              <strong className="cp-mode-eta">
                {t("Instant (Within 5 Mins)", "तुरंत (5 मिनट में)")}
              </strong>
              <span className="cp-mode-tag solid">
                {t("RECOMMENDED FOR REBOOKING", "दोबारा बुकिंग के लिए सर्वोत्तम")}
              </span>
            </article>
          </div>

          <div className="cp-callout tone-amber">
            <AlertTriangle size={19} aria-hidden />
            <div>
              <strong>
                {t("Bank Holidays & Weekends", "बैंक अवकाश और सप्ताहांत")}
              </strong>
              <p>
                {t(
                  "Card and Net Banking settlements are subject to RBI interbank clearing cycles and do not process on national bank holidays, 2nd/4th Saturdays, or Sundays.",
                  "कार्ड और नेट बैंकिंग रिफंड RBI बैंकिंग कार्य दिवसों के अधीन हैं और राष्ट्रीय अवकाश, दूसरे/चौथे शनिवार या रविवार को प्रोसेस नहीं होते।",
                )}
              </p>
            </div>
          </div>
        </Reveal>

        {/* 4. Special Circumstances */}
        <Reveal as="section" className="cp-card">
          <div id="special-cases" className="cp-anchor" />
          <div className="cp-card-head">
            <span className="cp-icon-badge tone-amber" aria-hidden>
              <ShieldCheck size={20} />
            </span>
            <div>
              <h2>
                {t(
                  "4. Special Circumstances & 100% Refund Guarantees",
                  "4. विशेष परिस्थितियाँ और 100% रिफंड गारंटी",
                )}
              </h2>
              <p className="muted">
                {t(
                  "How travellers are protected when unexpected disruptions occur.",
                  "अप्रत्याशित बाधाओं की स्थिति में यात्रियों की सुरक्षा।",
                )}
              </p>
            </div>
          </div>

          <div className="two-cols cp-cases-grid">
            <article className="cp-case-card ok">
              <div className="cp-case-head">
                <CheckCircle2 size={20} aria-hidden />
                <h3>{t("Bus Cancelled by Operator", "ऑपरेटर द्वारा बस रद्द")}</h3>
              </div>
              <p className="muted">
                {t(
                  "You receive a 100% full refund of your eligible fare and applicable taxes if the operator cancels the service prior to departure.",
                  "यदि ऑपरेटर प्रस्थान से पहले सेवा रद्द कर देता है, तो आपको पात्र किराए और लागू करों का 100% पूर्ण रिफंड मिलता है।",
                )}
              </p>
            </article>

            <article className="cp-case-card ok">
              <div className="cp-case-head">
                <CheckCircle2 size={20} aria-hidden />
                <h3>{t("Bus Breakdown Mid-Journey", "रास्ते में बस खराबी")}</h3>
              </div>
              <p className="muted">
                {t(
                  "If no suitable alternative vehicle is arranged within a reasonable time, you are eligible for a full or proportionate refund upon operator verification.",
                  "यदि उचित समय में कोई वैकल्पिक बस नहीं मिलती, तो सत्यापन के बाद पूर्ण या आनुपातिक रिफंड दिया जाता है।",
                )}
              </p>
            </article>

            <article className="cp-case-card ok">
              <div className="cp-case-head">
                <CheckCircle2 size={20} aria-hidden />
                <h3>
                  {t(
                    "Early Departure / Changed Boarding Point",
                    "समय से पहले प्रस्थान / बदला हुआ बोर्डिंग पॉइंट",
                  )}
                </h3>
              </div>
              <p className="muted">
                {t(
                  "100% refund upon ticket verification if the bus departed early or shifted pickup location without adequate prior notice.",
                  "यदि बस बिना पर्याप्त पूर्व सूचना के जल्दी निकल गई या बोर्डिंग पॉइंट बदला गया, तो सत्यापन पर 100% रिफंड।",
                )}
              </p>
            </article>

            <article className="cp-case-card warn">
              <div className="cp-case-head">
                <AlertTriangle size={20} aria-hidden />
                <h3>
                  {t(
                    "Passenger No-Show (Missed Bus)",
                    "यात्री अनुपस्थिति (बस छूटना)",
                  )}
                </h3>
              </div>
              <p className="muted">
                {t(
                  "No refund is granted for missed departures caused by late arrival. Always reach your boarding point 15–30 minutes before scheduled departure.",
                  "देर से पहुँचने के कारण बस छूटने पर कोई रिफंड नहीं दिया जाता। कृपया समय से 15–30 मिनट पहले पहुँचें।",
                )}
              </p>
            </article>
          </div>
        </Reveal>

        {/* 5. Interactive Refund & Deduction Estimator */}
        <Reveal as="section" className="cp-card cp-calc-card">
          <div id="calculator" className="cp-anchor" />
          <div className="cp-card-head">
            <span className="cp-icon-badge tone-brand" aria-hidden>
              <Calculator size={20} />
            </span>
            <div>
              <h2>
                {t(
                  "5. Interactive Refund & Deduction Estimator",
                  "5. इंटरैक्टिव रिफंड और कटौती कैलकुलेटर",
                )}
              </h2>
              <p className="muted">
                {t(
                  "Estimate your cancellation fee and net refund instantly based on standard operator slabs.",
                  "मानक ऑपरेटर स्लैब के आधार पर अपने रद्दीकरण शुल्क और रिफंड का तुरंत अनुमान लगाएं।",
                )}
              </p>
            </div>
          </div>

          <div className="cp-calc-grid">
            <div className="cp-calc-inputs">
              <label>
                {t("Ticket Base Fare (₹)", "टिकट मूल किराया (₹)")}
                <input
                  type="number"
                  min={0}
                  max={50000}
                  step={50}
                  value={fareInput || ""}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    setFareInput(Number.isNaN(num) ? 0 : Math.min(50000, num));
                  }}
                />
              </label>

              <div
                className="cp-presets"
                role="group"
                aria-label={t("Fare presets", "किराया विकल्प")}
              >
                {FARE_PRESETS.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    className={
                      fareInput === amt ? "cp-preset active" : "cp-preset"
                    }
                    onClick={() => setFareInput(amt)}
                  >
                    ₹{amt}
                  </button>
                ))}
              </div>

              <label>
                {t("When are you cancelling?", "आप कब रद्द कर रहे हैं?")}
                <select
                  value={timeWindow}
                  onChange={(e) => setTimeWindow(e.target.value as TimeWindow)}
                >
                  {(Object.keys(WINDOW_CONFIG) as TimeWindow[]).map((key) => (
                    <option key={key} value={key}>
                      {t(
                        WINDOW_CONFIG[key].labelEn,
                        WINDOW_CONFIG[key].labelHi,
                      )}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                {t("Original Payment Method", "मूल भुगतान माध्यम")}
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PayMethod)}
                >
                  {(Object.keys(METHOD_CONFIG) as PayMethod[]).map((key) => (
                    <option key={key} value={key}>
                      {t(
                        METHOD_CONFIG[key].labelEn,
                        METHOD_CONFIG[key].labelHi,
                      )}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="cp-estimate-card" aria-live="polite">
              <div className="cp-estimate-head">
                <span>{t("ESTIMATED BREAKDOWN", "अनुमानित विवरण")}</span>
                <span className={`cp-status-pill ${calc.tone}`}>
                  {t(calc.statusEn, calc.statusHi)}
                </span>
              </div>
              <div className="cp-estimate-body">
                <div className="cp-est-row">
                  <span>{t("Gross Ticket Fare", "कुल टिकट किराया")}</span>
                  <strong>{formatINR(calc.gross)}</strong>
                </div>
                <div className="cp-est-row deduct">
                  <span>
                    {t("Cancellation Deduction", "रद्दीकरण कटौती")} (
                    {calc.feePct}%)
                  </span>
                  <strong>− {formatINR(calc.deduction)}</strong>
                </div>
                <div className="cp-est-divider" />
                <div className="cp-est-total">
                  <div>
                    <strong>{t("Estimated Refund", "अनुमानित रिफंड")}</strong>
                    <small className="muted">
                      {calc.refundPct}% {t("of Base Fare", "मूल किराए का")}
                    </small>
                  </div>
                  <span className="cp-est-amount">
                    {formatINR(calc.refund)}
                  </span>
                </div>
                <div className="cp-est-eta">
                  <Clock size={16} aria-hidden />
                  <div>
                    <small>
                      {t("Expected Credit Time", "अपेक्षित रिफंड समय")}
                    </small>
                    <strong>{t(calc.method.etaEn, calc.method.etaHi)}</strong>
                    <small className="muted">{calc.method.noteEn}</small>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Reveal>

        {/* 6. How to Cancel */}
        <Reveal as="section" className="cp-card">
          <div id="how-to-cancel" className="cp-anchor" />
          <div className="cp-card-head">
            <span className="cp-icon-badge tone-blue" aria-hidden>
              <RefreshCw size={20} />
            </span>
            <div>
              <h2>
                {t(
                  "6. How to Cancel Your Ticket Online",
                  "6. ऑनलाइन टिकट रद्द कैसे करें",
                )}
              </h2>
              <p className="muted">
                {t(
                  "Four quick steps with live deduction preview before confirmation.",
                  "पुष्टि से पहले लाइव शुल्क प्रीव्यू के साथ चार आसान चरण।",
                )}
              </p>
            </div>
          </div>

          <div className="cp-steps-grid">
            {[
              {
                num: "01",
                title: t("Open Bookings or Manage", "बुकिंग या प्रबंधन खोलें"),
                desc: t(
                  "Visit My Bookings while signed in, or use Print / Cancel with your Booking # / PNR.",
                  "लॉग इन कर मेरी बुकिंग खोलें, या पीएनआर के साथ प्रिंट / रद्द का उपयोग करें।",
                ),
              },
              {
                num: "02",
                title: t("Select Your Ticket", "अपना टिकट चुनें"),
                desc: t(
                  "Choose your upcoming confirmed bus ticket and click Review Cancellation.",
                  "अपना आगामी पक्का टिकट चुनें और रद्दीकरण समीक्षा पर क्लिक करें।",
                ),
              },
              {
                num: "03",
                title: t("Preview Live Refund", "लाइव रिफंड देखें"),
                desc: t(
                  "Verify the real-time operator cancellation fee and net refund amount before proceeding.",
                  "आगे बढ़ने से पहले सटीक ऑपरेटर शुल्क और रिफंड राशि जांचें।",
                ),
              },
              {
                num: "04",
                title: t("Confirm & Receive Funds", "पुष्टि करें और रिफंड पाएं"),
                desc: t(
                  "Confirm cancellation to initiate immediate wallet or source payment reversal.",
                  "तुरंत वॉलेट या मूल भुगतान माध्यम में रिफंड शुरू करने के लिए पुष्टि करें।",
                ),
              },
            ].map((step) => (
              <article key={step.num} className="cp-step-card">
                <span className="cp-step-num">{step.num}</span>
                <h3>{step.title}</h3>
                <p className="muted">{step.desc}</p>
              </article>
            ))}
          </div>

          <div className="cp-inline-cta">
            <div>
              <h3>
                {t(
                  "Need to cancel an existing bus booking?",
                  "क्या कोई मौजूदा बस बुकिंग रद्द करनी है?",
                )}
              </h3>
              <p>
                {t(
                  "View your tickets and check exact live refund eligibility before confirming.",
                  "पुष्टि करने से पहले अपने टिकट देखें और सटीक लाइव रिफंड राशि जांचें।",
                )}
              </p>
            </div>
            <Link
              href="/manage?mode=cancel"
              className="button primary pill-btn"
            >
              {t("Cancel Ticket Now", "अभी टिकट रद्द करें")}
              <ArrowRight size={16} aria-hidden />
            </Link>
          </div>
        </Reveal>

        {/* 7. Searchable FAQs */}
        <Reveal as="section" className="cp-card">
          <div id="faqs" className="cp-anchor" />
          <div className="cp-card-head">
            <span className="cp-icon-badge tone-purple" aria-hidden>
              <HelpCircle size={20} />
            </span>
            <div>
              <h2>
                {t("7. Frequently Asked Questions", "7. अक्सर पूछे जाने वाले प्रश्न")}
              </h2>
              <p className="muted">
                {t(
                  "Quick answers about UPI timelines, operator deductions, GST, and more.",
                  "UPI समय-सीमा, ऑपरेटर कटौती, जीएसटी आदि से जुड़े त्वरित उत्तर।",
                )}
              </p>
            </div>
          </div>

          <div className="cp-faq-search">
            <Search size={17} aria-hidden />
            <input
              type="search"
              value={faqQuery}
              onChange={(e) => {
                setFaqQuery(e.target.value);
                setOpenFaqIdx(0);
              }}
              aria-label={t("Search cancellation FAQs", "रद्दीकरण FAQ खोजें")}
              placeholder={t(
                "Search frequently asked questions (e.g. UPI, breakdown, GST)...",
                "प्रश्न खोजें (जैसे UPI, बस खराबी, GST)...",
              )}
            />
          </div>

          {visibleFaqs.length ? (
            <div className="cp-faq-list">
              {visibleFaqs.map((item, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <div
                    key={item.q}
                    className={isOpen ? "cp-faq-item open" : "cp-faq-item"}
                  >
                    <button
                      type="button"
                      className="cp-faq-trigger"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    >
                      <span>{item.q}</span>
                      <ChevronDown size={18} aria-hidden />
                    </button>
                    <div className="cp-faq-panel">
                      <p className="muted">{item.a}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="cp-faq-empty">
              <p className="muted">
                {t(
                  `No matching questions found for "${faqQuery}". Please reach out to our 24×7 support desk below.`,
                  `"${faqQuery}" के लिए कोई प्रश्न नहीं मिला। कृपया नीचे हमारे 24×7 सहायता केंद्र से संपर्क करें।`,
                )}
              </p>
            </div>
          )}
        </Reveal>

        {/* Bottom Emergency Support Banner */}
        <Reveal as="section" className="cp-support-banner">
          <div className="cp-support-copy">
            <span className="cp-support-icon" aria-hidden>
              <Headphones size={26} />
            </span>
            <div>
              <h2>
                {t(
                  "Still have questions or facing an emergency?",
                  "क्या कोई और प्रश्न है या आपातकालीन सहायता चाहिए?",
                )}
              </h2>
              <p>
                {t(
                  "Our customer care team is available 24 hours a day, 7 days a week for cancellation, refund, and boarding assistance.",
                  "हमारी ग्राहक सहायता टीम रद्दीकरण, रिफंड और बोर्डिंग सहायता के लिए 24×7 उपलब्ध है।",
                )}
              </p>
            </div>
          </div>
          <div className="cp-support-actions">
            <a href="tel:+918047105555" className="cp-support-btn">
              <Phone size={16} aria-hidden />
              <span>
                {t("Call 24×7: +91 80 4710 5555", "कॉल करें: +91 80 4710 5555")}
              </span>
            </a>
            <a href="mailto:support@aibus.in" className="cp-support-btn">
              <Mail size={16} aria-hidden />
              <span>support@aibus.in</span>
            </a>
            <Link href="/help" className="cp-support-btn primary">
              {t("Raise Support Ticket", "सहायता टिकट दर्ज करें")}
              <ArrowRight size={15} aria-hidden />
            </Link>
          </div>
        </Reveal>
      </div>
    </div>
  );
}

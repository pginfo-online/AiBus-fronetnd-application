"use client";
import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useInfiniteQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  BadgeCheck,
  BadgePercent,
  Bus,
  BusFront,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Headphones,
  Landmark,
  MapPin,
  Percent,
  RefreshCw,
  Route,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  Tag,
  Ticket,
  Zap,
} from "lucide-react";
import { z } from "zod";
import { api } from "@/src/api/client";
import { offer } from "@/src/api/contracts";
import { Problem, Skeleton } from "@/src/components/state";
import { useText, useToast } from "@/src/components/providers";
import {
  AnimatedCounter,
  HorizontalCarousel,
  Reveal,
} from "@/src/components/motion";
import { daysAhead } from "@/src/features/journey";
import { VERIFIED_CITIES } from "@/src/config/navigation";

export function SearchModeHeader() {
  const t = useText();
  return (
    <div className="ab-search-header-stack">
      <nav
        className="ab-mode-tabs"
        aria-label={t("Booking modes", "बुकिंग विकल्प")}
      >
        <Link href="/" aria-current="page" className="ab-mode-tab active">
          <BusFront size={18} aria-hidden />
          <span>{t("Buses", "बस")}</span>
        </Link>
        <Link href="/manage" className="ab-mode-tab">
          <Ticket size={17} aria-hidden />
          <span>{t("Print / Cancel", "प्रिंट / रद्द")}</span>
        </Link>
        <Link href="/offers" className="ab-mode-tab">
          <Percent size={17} aria-hidden />
          <span>{t("Offers", "ऑफ़र")}</span>
        </Link>
        <Link href="/cancellation-policy" className="ab-mode-tab">
          <ShieldCheck size={17} aria-hidden />
          <span>{t("Policy", "नीति")}</span>
        </Link>
      </nav>
      <h1 className="ab-search-headline">
        {t(
          "India’s Smartest Bus Ticket Booking Platform",
          "भारत का सबसे स्मार्ट बस टिकट बुकिंग प्लेटफ़ॉर्म",
        )}
      </h1>
    </div>
  );
}

export function HeroBannerCopy() {
  const t = useText();
  return (
    <div className="ab-hero-copy">
      <span className="rb-hero-kicker">
        <Sparkles size={14} aria-hidden />
        {t(
          "Trusted intercity bus booking across 28,000+ Indian routes",
          "भारत के 28,000+ रूट पर विश्वसनीय इंटरसिटी बस बुकिंग",
        )}
      </span>
      <p className="ab-hero-lead">
        {t(
          "Compare live AC, Sleeper & Volvo operators, choose your exact berth, and download instant e-tickets.",
          "लाइव एसी, स्लीपर और वोल्वो बसों की तुलना करें, अपनी पसंदीदा सीट चुनें और तुरंत ई-टिकट पाएं।",
        )}
      </p>
    </div>
  );
}

export function Offers({ full = false }: { full?: boolean }) {
  const t = useText();
  const showToast = useToast((s) => s.show);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const limit = full ? 20 : 10;

  const query = useInfiniteQuery({
    queryKey: ["offers", limit],
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) =>
      api("offers", z.array(offer), {
        signal,
        query: { category: "Bus", limit, page: pageParam },
      }),
    getNextPageParam: (last, pages) =>
      last.length === limit ? pages.length + 1 : undefined,
  });

  const items = query.data?.pages.flat() ?? [];

  async function copyCoupon(code: string) {
    try {
      await navigator.clipboard.writeText(code);
    } catch {}
    setCopiedCode(code);
    showToast(t("Offer code copied", "ऑफ़र कोड कॉपी हो गया"));
    setTimeout(
      () => setCopiedCode((curr) => (curr === code ? null : curr)),
      2000,
    );
  }

  return (
    <Reveal as="section" className="ab-section">
      <div className="ab-section-head">
        <div>
          <h2 id="offers-heading">
            {t("Bus Booking Discount Offers", "बस बुकिंग डिस्काउंट ऑफ़र")}
          </h2>
          <p className="muted">
            {t(
              "Grab verified promo codes and apply them directly at checkout.",
              "सत्यापित प्रोमो कोड कॉपी करें और चेकआउट पर लागू करें।",
            )}
          </p>
        </div>
        <Link href="/offers" className="ab-view-all">
          {t("View All", "सभी देखें")}
          <ChevronRight size={16} aria-hidden />
        </Link>
      </div>

      {query.isPending ? (
        <Skeleton label={t("Loading offers", "ऑफ़र लोड हो रहे हैं")} rows={2} />
      ) : query.isError ? (
        full ? (
          <Problem error={query.error} retry={() => query.refetch()} />
        ) : (
          <div className="ab-empty-strip">
            <BadgePercent size={20} aria-hidden />
            <span>
              {t(
                "Offers are updating right now. Check all live deals on the Offers page.",
                "ऑफ़र अभी अपडेट हो रहे हैं। लाइव डील के लिए ऑफ़र पेज देखें।",
              )}
            </span>
            <Link href="/offers" className="ab-view-all">
              {t("Browse offers", "ऑफ़र देखें")}
              <ChevronRight size={15} aria-hidden />
            </Link>
          </div>
        )
      ) : items.length ? (
        <HorizontalCarousel label={t("Bus booking offers", "बस बुकिंग ऑफ़र")}>
          {items.map((item, idx) => (
            <article
              key={item.code}
              className={`ab-promo-card tone-${idx % 4}`}
            >
              <Link
                href={`/offers?offerCode=${encodeURIComponent(item.code)}`}
                className="ab-promo-link"
              >
                <div className="ab-promo-top">
                  <span className="ab-promo-cat">{item.category || "Bus"}</span>
                  <span className="ab-promo-badge">
                    <BadgePercent size={13} aria-hidden />
                    {item.discountBadge}
                  </span>
                </div>
                <h3>{item.title}</h3>
                <p className="ab-promo-expiry">{item.formattedExpiry}</p>
              </Link>
              <div className="ab-promo-bottom">
                <button
                  type="button"
                  className="ab-promo-code"
                  onClick={() => copyCoupon(item.code)}
                  aria-label={t(
                    `Copy offer code ${item.code}`,
                    `ऑफ़र कोड ${item.code} कॉपी करें`,
                  )}
                >
                  {copiedCode === item.code ? (
                    <Check size={13} aria-hidden />
                  ) : (
                    <Tag size={13} aria-hidden />
                  )}
                  <span>{item.code}</span>
                  {copiedCode !== item.code && <Copy size={12} aria-hidden />}
                </button>
                <Link
                  href={`/offers?offerCode=${encodeURIComponent(item.code)}`}
                  className="ab-promo-tnc"
                >
                  {t("T&Cs", "नियम")}
                </Link>
              </div>
            </article>
          ))}
        </HorizontalCarousel>
      ) : (
        <div className="ab-empty-strip">
          <BadgePercent size={20} aria-hidden />
          <span>
            {t(
              "Live seasonal coupons appear here as soon as they go active. Compare fares across 28,000+ routes today.",
              "सक्रिय होते ही लाइव कूपन यहां दिखाई देते हैं। आज ही 28,000+ रूट पर किराया तुलना करें।",
            )}
          </span>
          <Link href="/offers" className="ab-view-all">
            {t("Open Offers", "ऑफ़र खोलें")}
            <ChevronRight size={15} aria-hidden />
          </Link>
        </div>
      )}
    </Reveal>
  );
}

export function WhyChooseSection() {
  const t = useText();
  const usps = [
    {
      Icon: Route,
      tone: "mint",
      title: t("28,000+ City Routes", "28,000+ शहर रूट"),
      body: t(
        "Extensive intercity connectivity across metro hubs and regional towns.",
        "मेट्रो शहरों और क्षेत्रीय कस्बों में व्यापक इंटरसिटी कनेक्टिविटी।",
      ),
    },
    {
      Icon: Bus,
      tone: "sky",
      title: t("Verified Bus Partners", "सत्यापित बस ऑपरेटर"),
      body: t(
        "Compare rated AC Sleeper, Seater, Volvo Multi-Axle, and State RTC operators.",
        "एसी स्लीपर, सीटर, वोल्वो मल्टी-एक्सल और राज्य RTC बसों की तुलना करें।",
      ),
    },
    {
      Icon: Zap,
      tone: "peach",
      title: t("Fastest Bus Booking", "सबसे तेज़ बस बुकिंग"),
      body: t(
        "Pick live lower/upper seats and receive instant PDF e-tickets in seconds.",
        "लाइव सीट चुनें और सेकंडों में तुरंत पीडीएफ ई-टिकट प्राप्त करें।",
      ),
    },
    {
      Icon: Headphones,
      tone: "violet",
      title: t("24/7 Customer Support", "24/7 ग्राहक सहायता"),
      body: t(
        "Dedicated help desk and in-app ticket tracking whenever plans change.",
        "योजना बदलने पर समर्पित सहायता डेस्क और इन-ऐप टिकट ट्रैकिंग।",
      ),
    },
    {
      Icon: RefreshCw,
      tone: "amber",
      title: t("Instant Refunds", "तुरंत रिफंड"),
      body: t(
        "Preview exact operator cancellation charges before confirming with fast UPI/Wallet credit.",
        "पुष्टि से पहले सटीक शुल्क देखें और तेज़ UPI/वॉलेट रिफंड पाएं।",
      ),
    },
    {
      Icon: BadgePercent,
      tone: "rose",
      title: t("Exclusive Bus Discounts", "विशेष बस छूट"),
      body: t(
        "Combine verified promo codes with AiBus Wallet cash for maximum savings.",
        "अधिकतम बचत के लिए सत्यापित कूपन कोड और वॉलेट कैश का उपयोग करें।",
      ),
    },
  ];

  return (
    <Reveal as="section" className="ab-section">
      <div className="ab-section-head">
        <div>
          <h2>
            {t(
              "Why Choose AiBus for Bus Ticket Booking?",
              "बस टिकट बुकिंग के लिए AiBus क्यों चुनें?",
            )}
          </h2>
          <p className="muted">
            {t(
              "Built for speed, transparent operator fares, live seat availability, and stress-free intercity travel across India.",
              "तेज़ बुकिंग, पारदर्शी किराए, लाइव सीट मैप और तनाव-मुक्त यात्रा के लिए बनाया गया।",
            )}
          </p>
        </div>
      </div>

      <HorizontalCarousel
        label={t("Why choose AiBus", "AiBus की विशेषताएं")}
        step={300}
      >
        {usps.map(({ Icon, tone, title, body }) => (
          <article key={title} className={`ab-usp-card tone-${tone}`}>
            <span className="ab-usp-icon" aria-hidden>
              <Icon size={22} />
            </span>
            <h3>{title}</h3>
            <p>{body}</p>
          </article>
        ))}
      </HorizontalCarousel>
    </Reveal>
  );
}

const SRTCS = [
  {
    code: "APSRTC",
    name: "Andhra Pradesh State RTC",
    color: "#c2410c",
    fromCityId: VERIFIED_CITIES.Vijayawada,
    toCityId: VERIFIED_CITIES.Hyderabad,
    from: "Vijayawada",
    to: "Hyderabad",
  },
  {
    code: "TGSRTC",
    name: "Telangana State RTC",
    color: "#0369a1",
    fromCityId: VERIFIED_CITIES.Hyderabad,
    toCityId: VERIFIED_CITIES.Bengaluru,
    from: "Hyderabad",
    to: "Bengaluru",
  },
  {
    code: "KSRTC",
    name: "Karnataka State RTC",
    color: "#9f1b24",
    fromCityId: VERIFIED_CITIES.Bengaluru,
    toCityId: VERIFIED_CITIES.Chennai,
    from: "Bengaluru",
    to: "Chennai",
  },
  {
    code: "Kerala RTC",
    name: "Kerala State RTC",
    color: "#15803d",
    fromCityId: VERIFIED_CITIES.Bengaluru,
    toCityId: VERIFIED_CITIES.Coimbatore,
    from: "Bengaluru",
    to: "Coimbatore",
  },
  {
    code: "GSRTC",
    name: "Gujarat State RTC",
    color: "#7c3aed",
    fromCityId: VERIFIED_CITIES.Pune,
    toCityId: VERIFIED_CITIES.Mumbai,
    from: "Pune",
    to: "Mumbai",
  },
  {
    code: "MSRTC",
    name: "Maharashtra State RTC",
    color: "#b91c1c",
    fromCityId: VERIFIED_CITIES.Pune,
    toCityId: VERIFIED_CITIES.Mumbai,
    from: "Pune",
    to: "Mumbai",
  },
  {
    code: "RSRTC",
    name: "Rajasthan State RTC",
    color: "#b45309",
    fromCityId: VERIFIED_CITIES.Hyderabad,
    toCityId: VERIFIED_CITIES.Bengaluru,
    from: "Hyderabad",
    to: "Bengaluru",
  },
  {
    code: "UPSRTC",
    name: "Uttar Pradesh State RTC",
    color: "#0f766e",
    fromCityId: VERIFIED_CITIES.Bengaluru,
    toCityId: VERIFIED_CITIES.Chennai,
    from: "Bengaluru",
    to: "Chennai",
  },
];

export function SrtcSection() {
  const t = useText();
  const tomorrow = daysAhead(1);

  return (
    <Reveal as="section" className="ab-section">
      <div className="ab-section-head">
        <div>
          <h2>
            {t(
              "Book Bus Tickets from State RTCs",
              "राज्य परिवहन निगम (SRTC) बस टिकट बुक करें",
            )}
          </h2>
          <p className="muted">
            {t(
              "State Road Transport Corporations offering dependable government bus services.",
              "विश्वसनीय सरकारी बस सेवाएं प्रदान करने वाले राज्य सड़क परिवहन निगम।",
            )}
          </p>
        </div>
        <Link
          href={`/search?fromCityId=4292&toCityId=4562&from=Bengaluru&to=Chennai&journeyDate=${tomorrow}`}
          className="ab-view-all"
        >
          {t("Explore Buses", "बसें देखें")}
          <ChevronRight size={16} aria-hidden />
        </Link>
      </div>

      <HorizontalCarousel
        label={t("State RTC bus partners", "राज्य RTC पार्टनर")}
        step={280}
      >
        {SRTCS.map((rtc) => (
          <article key={rtc.code} className="ab-srtc-card">
            <div
              className="ab-srtc-banner"
              style={{
                background: `linear-gradient(135deg, ${rtc.color} 0%, #1f2937 100%)`,
              }}
            >
              <span className="ab-srtc-emblem" aria-hidden>
                <Landmark size={20} />
              </span>
              <span className="ab-srtc-pill">GOVT RTC</span>
            </div>
            <div className="ab-srtc-body">
              <h3>{rtc.code}</h3>
              <p className="muted">{rtc.name}</p>
              <Link
                href={`/search?${new URLSearchParams({
                  fromCityId: String(rtc.fromCityId),
                  toCityId: String(rtc.toCityId),
                  from: rtc.from,
                  to: rtc.to,
                  journeyDate: tomorrow,
                })}`}
                className="ab-srtc-btn"
              >
                {t("Book Now", "अभी बुक करें")}
              </Link>
            </div>
          </article>
        ))}
      </HorizontalCarousel>
    </Reveal>
  );
}

export function AssuredBanner() {
  const t = useText();
  const pillars = [
    {
      title: t("Bus cancelled?", "बस रद्द हो गई?"),
      value: t("100% Refund", "100% रिफंड"),
      desc: t(
        "Full eligible fare refunded promptly.",
        "पात्र किराए का पूर्ण रिफंड।",
      ),
    },
    {
      title: t("Service issue?", "सेवा में समस्या?"),
      value: t("24×7 Support", "24×7 सहायता"),
      desc: t(
        "Fast resolution with operator tracking.",
        "त्वरित सहायता और समाधान।",
      ),
    },
    {
      title: t("Changed your plans?", "योजना बदल गई?"),
      value: t("Live Quote", "लाइव रिफंड कोट"),
      desc: t(
        "Preview exact deduction before cancelling.",
        "रद्द करने से पहले शुल्क जानें।",
      ),
    },
    {
      title: t("Secure checkout?", "सुरक्षित भुगतान?"),
      value: t("Instant E-Ticket", "तुरंत ई-टिकट"),
      desc: t(
        "Cashfree + AiBus Wallet with GST PDF.",
        "Cashfree और वॉलेट से तुरंत टिकट।",
      ),
    },
  ];

  return (
    <Reveal as="section" className="ab-assured-banner">
      <div className="ab-assured-top">
        <div>
          <span className="ab-assured-kicker">
            <BadgeCheck size={16} aria-hidden />
            {t("AIBUS ASSURED", "AIBUS एश्योर्ड")}
          </span>
          <h2>{t("Travel with confidence.", "भरोसे के साथ यात्रा करें।")}</h2>
        </div>
        <Link href="/cancellation-policy" className="ab-assured-cta">
          {t("View benefits", "लाभ देखें")}
          <ArrowRight size={16} aria-hidden />
        </Link>
      </div>

      <div className="ab-assured-grid">
        {pillars.map((p) => (
          <div key={p.title} className="ab-assured-cell">
            <small>{p.title}</small>
            <strong>{p.value}</strong>
            <p>{p.desc}</p>
          </div>
        ))}
      </div>

      <div className="ab-assured-footer">
        <ShieldCheck size={18} aria-hidden />
        <span>
          {t(
            "Every trip includes transparent boarding landmarks, operator ratings, and clear cancellation rules.",
            "हर यात्रा में स्पष्ट बोर्डिंग पॉइंट, ऑपरेटर रेटिंग और पारदर्शी रद्दीकरण नियम शामिल हैं।",
          )}
        </span>
        <Link href="/cancellation-policy" className="ab-assured-link">
          {t("Read Cancellation Policy", "रद्दीकरण नीति पढ़ें")}
          <ChevronRight size={15} aria-hidden />
        </Link>
      </div>
    </Reveal>
  );
}

const BUS_TYPES = [
  "AC Buses",
  "Non AC Buses",
  "Ordinary Buses",
  "Mini Buses",
  "Super Luxury",
  "Volvo Buses",
  "Sleeper Buses",
  "Sleeper Cum Seater",
  "Deluxe Buses",
  "Luxury Coaches",
  "AC Sleeper Buses",
  "Non AC Sleeper",
  "Multi-Axle Volvo",
  "Semi-Sleeper Buses",
  "Electric Buses",
];

export function EditorialShowcase() {
  const t = useText();
  const benefits = [
    t(
      "Compare live fares across private & State RTC operators",
      "निजी और राज्य RTC बसों के लाइव किराए की तुलना करें",
    ),
    t(
      "Interactive lower & upper sleeper berth seat maps",
      "लोअर और अपर स्लीपर बर्थ के लाइव सीट मैप",
    ),
    t(
      "Zero printing needed with instant M-ticket & GST PDF",
      "तुरंत एम-टिकट और जीएसटी पीडीएफ डाउनलोड",
    ),
    t(
      "Dedicated women-friendly seat filter & safety cues",
      "महिलाओं के लिए सुरक्षित सीट फ़िल्टर",
    ),
    t(
      "Verified boarding & dropping landmarks with contact details",
      "सत्यापित बोर्डिंग और ड्रॉपिंग पॉइंट",
    ),
    t(
      "Apply verified promo codes directly at checkout",
      "चेकआउट पर सत्यापित कूपन कोड लागू करें",
    ),
    t(
      "Combine AiBus Wallet cash with UPI, Cards, or Net Banking",
      "वॉलेट बैलेंस के साथ UPI/कार्ड भुगतान",
    ),
    t(
      "Transparent live cancellation fee preview before cancelling",
      "रद्द करने से पहले सटीक शुल्क प्रीव्यू",
    ),
    t(
      "Real-time PNR lookup without needing to sign in",
      "बिना लॉग इन किए PNR से टिकट खोजें",
    ),
    t(
      "24×7 customer support & in-app ticket tracking",
      "24×7 ग्राहक सहायता और टिकट ट्रैकिंग",
    ),
  ];

  const steps = [
    {
      n: "1",
      title: t("Enter route & date", "रूट और तिथि दर्ज करें"),
      desc: t(
        "Select departure city, destination city, and journey date.",
        "प्रस्थान, गंतव्य शहर और यात्रा तिथि चुनें।",
      ),
    },
    {
      n: "2",
      title: t("Compare live buses", "लाइव बसों की तुलना करें"),
      desc: t(
        "Filter by AC, Sleeper, timings, amenities, and price.",
        "AC, स्लीपर, समय, सुविधा और किराए से फ़िल्टर करें।",
      ),
    },
    {
      n: "3",
      title: t("Pick seats & stops", "सीट और स्टॉप चुनें"),
      desc: t(
        "Choose your exact berth plus boarding & dropping points.",
        "अपनी पसंदीदा सीट और बोर्डिंग/ड्रॉपिंग पॉइंट चुनें।",
      ),
    },
    {
      n: "4",
      title: t("Add passengers", "यात्री विवरण जोड़ें"),
      desc: t(
        "Autofill saved travellers or enter contact details once.",
        "सहेजे गए यात्री चुनें या नया विवरण दर्ज करें।",
      ),
    },
    {
      n: "5",
      title: t("Apply offers & pay", "ऑफ़र लागू कर भुगतान करें"),
      desc: t(
        "Use coupon code, AiBus Wallet, or Cashfree checkout.",
        "कूपन, वॉलेट या Cashfree से सुरक्षित भुगतान करें।",
      ),
    },
    {
      n: "6",
      title: t("Get instant e-ticket", "तुरंत ई-टिकट पाएं"),
      desc: t(
        "Download your GST ticket PDF or look it up anytime by PNR.",
        "जीएसटी पीडीएफ डाउनलोड करें या PNR से देखें।",
      ),
    },
  ];

  return (
    <>
      {/* Editorial Block 1: Services */}
      <Reveal as="section" className="ab-editorial-grid">
        <div className="ab-editorial-copy">
          <h2>{t("Online Bus Booking Services", "ऑनलाइन बस बुकिंग सेवाएं")}</h2>
          <p className="muted">
            {t(
              "AiBus is built to make intercity bus ticket booking across India effortless, transparent, and fast. Whether you are planning a weekend getaway, daily commute, or festival travel home, compare real-time schedules and seat availability in one place.",
              "AiBus भारत भर में इंटरसिटी बस टिकट बुकिंग को सरल, पारदर्शी और तेज़ बनाने के लिए बनाया गया है।",
            )}
          </p>
          <p className="muted">
            {t(
              "Every listing shows verified operator names, coach types, boarding landmarks, cancellation rules, and full GST fare breakdowns so there are zero last-minute surprises at checkout.",
              "हर बस लिस्टिंग में ऑपरेटर विवरण, बस प्रकार, बोर्डिंग लैंडमार्क और पूरा जीएसटी किराया विवरण स्पष्ट दिखता है।",
            )}
          </p>
          <div className="ab-editorial-actions">
            <Link href="/manage" className="button secondary pill-btn">
              {t("Manage Booking", "बुकिंग प्रबंधित करें")}
            </Link>
            <Link href="/cancellation-policy" className="ab-view-all">
              {t("Cancellation rules", "रद्दीकरण नियम")}
              <ChevronRight size={15} aria-hidden />
            </Link>
          </div>
        </div>
        <div className="ab-editorial-media">
          <Image
            src="/illus-booking.jpg"
            alt={t(
              "Traveller booking a bus ticket online on AiBus",
              "AiBus पर ऑनलाइन बस टिकट बुक करती यात्री",
            )}
            width={520}
            height={390}
            className="ab-illus-img"
          />
        </div>
      </Reveal>

      {/* Editorial Block 2: Bus Types */}
      <Reveal as="section" className="ab-panel-card">
        <div className="ab-section-head">
          <div>
            <h2>
              {t(
                "Online Bus Ticket Booking at Lowest Price",
                "सबसे कम कीमत पर ऑनलाइन बस टिकट बुकिंग",
              )}
            </h2>
            <p className="muted">
              {t(
                "Choose from every major coach category running across Indian highways.",
                "भारतीय राजमार्गों पर चलने वाली सभी प्रमुख बस श्रेणियों में से चुनें।",
              )}
            </p>
          </div>
        </div>
        <ul className="ab-bustypes-grid">
          {BUS_TYPES.map((type) => (
            <li key={type}>
              <CheckCircle2 size={16} aria-hidden />
              <span>{type}</span>
            </li>
          ))}
        </ul>
      </Reveal>

      {/* Offers Promo Banner */}
      <Reveal as="section" className="ab-offers-banner">
        <div className="ab-offers-banner-copy">
          <span className="ab-banner-kicker">
            <Sparkles size={14} aria-hidden />
            {t("LIMITED TIME DEALS", "सीमित समय के ऑफ़र")}
          </span>
          <h2>{t("Offers on Bus Booking", "बस बुकिंग पर शानदार ऑफ़र")}</h2>
          <p>
            {t(
              "Save on your next intercity journey with verified coupon codes, flat cashback deals, and AiBus Wallet rewards. Apply discounts in one tap at checkout.",
              "सत्यापित कूपन कोड, कैशबैक डील और AiBus वॉलेट रिवार्ड्स के साथ अपनी अगली यात्रा पर बचत करें।",
            )}
          </p>
          <Link href="/offers" className="ab-banner-btn">
            {t("Explore All Offers", "सभी ऑफ़र देखें")}
            <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
        <div className="ab-offers-banner-art" aria-hidden>
          <svg viewBox="0 0 260 190" fill="none" className="ab-deals-svg">
            <circle cx="136" cy="96" r="76" fill="rgba(255,255,255,0.12)" />
            <rect
              x="64"
              y="48"
              width="112"
              height="96"
              rx="18"
              fill="#1e3a8a"
            />
            <rect x="74" y="58" width="92" height="76" rx="12" fill="#2563eb" />
            <rect
              x="102"
              y="34"
              width="36"
              height="18"
              rx="6"
              stroke="#fbbf24"
              strokeWidth="6"
            />
            <path
              d="M180 42l14 26-26 6 24 22-14 26-16-22-26 8 18-24-16-24 26 8z"
              fill="#fbbf24"
            />
            <circle cx="52" cy="64" r="10" fill="#fdebed" opacity="0.9" />
            <circle cx="218" cy="134" r="8" fill="#ffffff" opacity="0.7" />
            <rect x="92" y="84" width="56" height="24" rx="12" fill="#ffffff" />
            <text
              x="120"
              y="101"
              textAnchor="middle"
              fill="#b91c2c"
              fontSize="13"
              fontWeight="900"
            >
              % OFF
            </text>
          </svg>
        </div>
      </Reveal>

      {/* Benefits + How to book */}
      <Reveal as="section" className="ab-panel-card">
        <h2>
          {t(
            "Benefits of Booking Bus Tickets Online",
            "ऑनलाइन बस टिकट बुक करने के लाभ",
          )}
        </h2>
        <ul className="ab-benefits-list">
          {benefits.map((line) => (
            <li key={line}>
              <span className="ab-check-dot" aria-hidden>
                <Check size={13} />
              </span>
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </Reveal>

      <Reveal as="section" className="ab-section">
        <div className="ab-section-head">
          <div>
            <h2>
              {t(
                "How to Book Bus Tickets Online on AiBus",
                "AiBus पर ऑनलाइन बस टिकट कैसे बुक करें",
              )}
            </h2>
            <p className="muted">
              {t(
                "From route search to instant GST e-ticket in under 60 seconds.",
                "रूट खोजने से लेकर तुरंत ई-टिकट तक 60 सेकंड से कम समय में।",
              )}
            </p>
          </div>
        </div>
        <div className="ab-how-grid">
          {steps.map((s) => (
            <article key={s.n} className="ab-how-card">
              <span className="ab-how-num">{s.n}</span>
              <h3>{s.title}</h3>
              <p className="muted">{s.desc}</p>
            </article>
          ))}
        </div>
      </Reveal>

      {/* Last Hour Booking */}
      <Reveal as="section" className="ab-editorial-grid reverse">
        <div className="ab-editorial-media">
          <Image
            src="/illus-last-hour.jpg"
            alt={t(
              "Modern red and white AC sleeper bus on highway",
              "हाईवे पर आधुनिक लाल और सफेद एसी स्लीपर बस",
            )}
            width={520}
            height={390}
            className="ab-illus-img"
          />
        </div>
        <div className="ab-editorial-copy">
          <h2>{t("Last Hour Ticket Booking", "अंतिम समय की टिकट बुकिंग")}</h2>
          <p className="muted">
            {t(
              "Need to travel tonight? Check real-time seat inventory across hundreds of overnight AC Sleeper, Volvo, and Express departures. Pick your exact available berth and receive boarding landmark directions instantly.",
              "क्या आज रात यात्रा करनी है? सैकड़ों रात्रिकालीन एसी स्लीपर और वोल्वो बसों की लाइव सीट उपलब्धता तुरंत जांचें।",
            )}
          </p>
          <p className="muted">
            {t(
              "With AiBus instant M-tickets, simply show your e-ticket on your phone at the pickup point — no printout required.",
              "AiBus इंस्टेंट एम-टिकट के साथ, बस बोर्डिंग पॉइंट पर अपने फोन में ई-टिकट दिखाएं।",
            )}
          </p>
        </div>
      </Reveal>
    </>
  );
}

const PRIVATE_OPERATORS = [
  { name: "IntrCity SmartBus", tag: "AC Lounge & Sleeper", color: "#b91c1c" },
  { name: "NueGo", tag: "Electric AC Coaches", color: "#059669" },
  { name: "Zingbus", tag: "Verified Intercity", color: "#2563eb" },
  { name: "VRL Travels", tag: "Pan-India Network", color: "#b45309" },
  { name: "Orange Travels", tag: "Volvo Multi-Axle", color: "#ea580c" },
  { name: "SRS Travels", tag: "South India Express", color: "#7c3aed" },
  { name: "Kallada Travels", tag: "Premium Sleeper", color: "#0f766e" },
  {
    name: "Shyamoli Paribahan",
    tag: "East & North Corridors",
    color: "#dc2626",
  },
  { name: "Fresh Bus", tag: "Zero-Emission EV", color: "#0284c7" },
  { name: "Sugama Tourist", tag: "Trusted Daily Buses", color: "#be123c" },
];

export function PrivateOperatorsSection() {
  const t = useText();
  const tomorrow = daysAhead(1);

  return (
    <Reveal as="section" className="ab-section">
      <div className="ab-section-head">
        <div>
          <h2>{t("Top Private Travels", "शीर्ष निजी बस ऑपरेटर")}</h2>
          <p className="muted">
            {t(
              "Popular private intercity bus brands preferred by Indian travellers.",
              "भारतीय यात्रियों द्वारा पसंद किए जाने वाले प्रमुख निजी बस ऑपरेटर।",
            )}
          </p>
        </div>
      </div>

      <HorizontalCarousel
        label={t("Top private bus operators", "शीर्ष निजी बस ऑपरेटर")}
        step={280}
      >
        {PRIVATE_OPERATORS.map((op) => (
          <Link
            key={op.name}
            href={`/search?fromCityId=4292&toCityId=4562&from=Bengaluru&to=Chennai&journeyDate=${tomorrow}`}
            className="ab-op-card"
          >
            <div
              className="ab-op-visual"
              style={{
                background: `linear-gradient(135deg, ${op.color}18 0%, ${op.color}08 100%)`,
                color: op.color,
              }}
            >
              <BusFront size={34} aria-hidden />
            </div>
            <h3>{op.name}</h3>
            <small className="muted">{op.tag}</small>
          </Link>
        ))}
      </HorizontalCarousel>
    </Reveal>
  );
}

const ALL_ROUTES = [
  {
    fromCityId: VERIFIED_CITIES.Bengaluru,
    toCityId: VERIFIED_CITIES.Chennai,
    from: "Bengaluru",
    to: "Chennai",
    tag: "AC & Volvo Express",
    tone: "0",
  },
  {
    fromCityId: VERIFIED_CITIES.Bengaluru,
    toCityId: VERIFIED_CITIES.Hyderabad,
    from: "Bengaluru",
    to: "Hyderabad",
    tag: "Overnight Sleepers",
    tone: "1",
  },
  {
    fromCityId: VERIFIED_CITIES.Chennai,
    toCityId: VERIFIED_CITIES.Bengaluru,
    from: "Chennai",
    to: "Bengaluru",
    tag: "Daily Frequent Buses",
    tone: "2",
  },
  {
    fromCityId: VERIFIED_CITIES.Hyderabad,
    toCityId: VERIFIED_CITIES.Bengaluru,
    from: "Hyderabad",
    to: "Bengaluru",
    tag: "Multi-Axle Coaches",
    tone: "3",
  },
  {
    fromCityId: VERIFIED_CITIES.Chennai,
    toCityId: VERIFIED_CITIES.Hyderabad,
    from: "Chennai",
    to: "Hyderabad",
    tag: "AC Sleeper Corridor",
    tone: "1",
  },
  {
    fromCityId: VERIFIED_CITIES.Hyderabad,
    toCityId: VERIFIED_CITIES.Chennai,
    from: "Hyderabad",
    to: "Chennai",
    tag: "Comfort Semi-Sleeper",
    tone: "0",
  },
  {
    fromCityId: VERIFIED_CITIES.Bengaluru,
    toCityId: VERIFIED_CITIES.Coimbatore,
    from: "Bengaluru",
    to: "Coimbatore",
    tag: "Morning & Night",
    tone: "3",
  },
  {
    fromCityId: VERIFIED_CITIES.Vijayawada,
    toCityId: VERIFIED_CITIES.Hyderabad,
    from: "Vijayawada",
    to: "Hyderabad",
    tag: "Express Departures",
    tone: "2",
  },
];

export function PopularRoutes() {
  const t = useText();
  const tomorrow = daysAhead(1);
  const [expanded, setExpanded] = useState(false);

  const visibleRoutes = expanded ? ALL_ROUTES : ALL_ROUTES.slice(0, 4);

  return (
    <Reveal as="section" className="ab-section">
      <div className="ab-section-head">
        <div>
          <h2 id="popular-routes-heading">
            {t("Popular Bus Routes", "लोकप्रिय बस रूट")}
          </h2>
          <p className="muted">
            {t(
              "Jump straight into live availability for top intercity corridors.",
              "प्रमुख इंटरसिटी रूट पर तुरंत लाइव बसें देखें।",
            )}
          </p>
        </div>
      </div>

      <div className="ab-routes-grid">
        {visibleRoutes.map((r) => (
          <Link
            key={`${r.from}-${r.to}`}
            href={`/search?${new URLSearchParams({
              fromCityId: String(r.fromCityId),
              toCityId: String(r.toCityId),
              from: r.from,
              to: r.to,
              journeyDate: tomorrow,
            })}`}
            className={`ab-route-tile tone-${r.tone}`}
          >
            <div className="ab-route-tile-bg" aria-hidden>
              <MapPin size={52} />
            </div>
            <div className="ab-route-tile-content">
              <span className="ab-route-tag">{r.tag}</span>
              <h3>
                {r.from} to {r.to}
              </h3>
              <span className="ab-route-cta">
                {t("View buses", "बसें देखें")}
                <ArrowRight size={14} aria-hidden />
              </span>
            </div>
          </Link>
        ))}
      </div>

      <div className="center-row">
        <button
          type="button"
          className="button secondary pill-btn ab-expand-btn"
          onClick={() => setExpanded((v) => !v)}
        >
          <span>
            {expanded
              ? t("Show fewer routes", "कम रूट दिखाएं")
              : t("View more routes", "और रूट देखें")}
          </span>
          <ChevronDown
            size={16}
            aria-hidden
            className={expanded ? "rotated" : undefined}
          />
        </button>
      </div>
    </Reveal>
  );
}

export function TrackBusBanner() {
  const t = useText();
  return (
    <Reveal as="section" className="ab-track-banner">
      <div className="ab-track-copy">
        <span className="ab-banner-kicker">
          <Clock size={14} aria-hidden />
          {t("SELF-SERVICE TRACKER", "स्व-सेवा ट्रैकर")}
        </span>
        <h2>
          {t(
            "Track Your Ticket & Manage Bookings",
            "अपना टिकट ट्रैक करें और बुकिंग प्रबंधित करें",
          )}
        </h2>
        <p>
          {t(
            "Look up any reservation using your AiBus Booking Number, Ticket Number, or PNR with zero login required. Download your GST e-ticket PDF, verify boarding landmarks, or check live cancellation refunds in seconds.",
            "बिना लॉग इन किए अपने बुकिंग नंबर, टिकट नंबर या पीएनआर से बुकिंग खोजें। पीडीएफ टिकट डाउनलोड करें या लाइव रद्दीकरण रिफंड जांचें।",
          )}
        </p>
        <div className="ab-track-actions">
          <Link href="/manage" className="ab-banner-btn">
            {t("Track / Print Ticket", "टिकट ट्रैक / प्रिंट करें")}
            <ArrowRight size={16} aria-hidden />
          </Link>
          <Link href="/manage?mode=cancel" className="ab-banner-ghost">
            {t("Cancel Ticket", "टिकट रद्द करें")}
          </Link>
        </div>
      </div>
      <div className="ab-track-media">
        <Image
          src="/illus-tracking.jpg"
          alt={t(
            "3D illustration of smartphone tracking intercity bus route",
            "इंटरसिटी बस रूट ट्रैक करता स्मार्टफोन",
          )}
          width={420}
          height={315}
          className="ab-track-img"
        />
      </div>
    </Reveal>
  );
}

type FaqCat = "GENERAL" | "TICKET" | "PAYMENT" | "CANCEL" | "INSURANCE";

export function HomeFaq() {
  const t = useText();
  const [faqTab, setFaqTab] = useState<FaqCat>("GENERAL");
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  const tabs: Array<[FaqCat, string]> = [
    ["GENERAL", t("General", "सामान्य")],
    ["TICKET", t("Ticket-related", "टिकट संबंधी")],
    ["PAYMENT", t("Payment", "भुगतान")],
    ["CANCEL", t("Cancellation & Refund", "रद्दीकरण और रिफंड")],
    ["INSURANCE", t("Insurance", "बीमा")],
  ];

  const allFaqs: Array<{ cat: FaqCat; q: string; a: string }> = [
    {
      cat: "GENERAL",
      q: t(
        "How do I book an online bus ticket on AiBus?",
        "मैं AiBus पर ऑनलाइन बस टिकट कैसे बुक करूं?",
      ),
      a: t(
        "Select your departure and destination cities, pick your travel date, compare buses by time, amenities, and fare, select your seat and boarding point, apply any coupon code, and pay securely via UPI, card, netbanking, or AiBus Wallet.",
        "अपना प्रस्थान और गंतव्य शहर चुनें, यात्रा तिथि चुनें, बसों की तुलना करें, सीट और बोर्डिंग पॉइंट चुनें, कूपन लागू करें और सुरक्षित भुगतान करें।",
      ),
    },
    {
      cat: "GENERAL",
      q: t(
        "Why book bus tickets online instead of at the counter?",
        "काउंटर की बजाय ऑनलाइन बस टिकट क्यों बुक करें?",
      ),
      a: t(
        "Booking online lets you compare live seat availability, AC/Sleeper amenities, verified boarding landmarks, GST breakdowns, and exclusive coupon discounts from anywhere in seconds.",
        "ऑनलाइन बुकिंग से आप लाइव सीट उपलब्धता, एसी/स्लीपर सुविधाएं, बोर्डिंग लैंडमार्क और कूपन छूट की तुलना कर सकते हैं।",
      ),
    },
    {
      cat: "TICKET",
      q: t(
        "How can I download or print my bus ticket without logging in?",
        "बिना लॉग इन किए मैं अपना बस टिकट कैसे डाउनलोड या प्रिंट करूं?",
      ),
      a: t(
        "Use the Print / Cancel (Manage Booking) page with your AiBus Booking Number, Ticket Number, or PNR along with your registered phone or email.",
        "अपने बुकिंग नंबर, टिकट नंबर या पीएनआर और पंजीकृत फोन या ईमेल के साथ टिकट प्रबंधन पेज का उपयोग करें।",
      ),
    },
    {
      cat: "TICKET",
      q: t(
        "Do I need a physical printout while boarding?",
        "क्या बस में चढ़ते समय प्रिंटआउट आवश्यक है?",
      ),
      a: t(
        "No! Most operators accept the AiBus M-ticket or downloaded PDF directly on your smartphone along with a valid government photo ID.",
        "नहीं! अधिकांश ऑपरेटर सीधे आपके फोन पर ई-टिकट स्वीकार करते हैं।",
      ),
    },
    {
      cat: "PAYMENT",
      q: t(
        "Can I combine AiBus Wallet balance with coupon discounts?",
        "क्या मैं AiBus वॉलेट बैलेंस को कूपन छूट के साथ उपयोग कर सकता हूँ?",
      ),
      a: t(
        "Yes. Apply your verified promo code at checkout and toggle AiBus Wallet to pay partially or fully with your wallet cash alongside Cashfree UPI, cards, or netbanking.",
        "हाँ। चेकआउट पर प्रोमो कोड लागू करें और वॉलेट बैलेंस से आंशिक या पूर्ण भुगतान करें।",
      ),
    },
    {
      cat: "PAYMENT",
      q: t(
        "Which payment methods are accepted on AiBus?",
        "AiBus पर कौन से भुगतान माध्यम स्वीकार किए जाते हैं?",
      ),
      a: t(
        "You can pay using UPI (GPay, PhonePe, Paytm), Debit & Credit Cards (Visa, Mastercard, RuPay), Net Banking, and AiBus Wallet balance.",
        "आप UPI, डेबिट/क्रेडिट कार्ड, नेट बैंकिंग और AiBus वॉलेट बैलेंस से भुगतान कर सकते हैं।",
      ),
    },
    {
      cat: "CANCEL",
      q: t(
        "How does bus ticket cancellation work?",
        "बस टिकट रद्दीकरण कैसे काम करता है?",
      ),
      a: t(
        "Open your booking details or Print / Cancel page to preview the exact live operator cancellation charge and net refund before confirming. Refunds initiate immediately to your original payment source or AiBus Wallet.",
        "अपनी बुकिंग विवरण खोलें और पुष्टि से पहले सटीक ऑपरेटर रद्दीकरण शुल्क व रिफंड देखें।",
      ),
    },
    {
      cat: "CANCEL",
      q: t(
        "Where can I read full cancellation slabs and refund timelines?",
        "मैं पूर्ण रद्दीकरण स्लैब और रिफंड समय-सीमा कहाँ पढ़ सकता हूँ?",
      ),
      a: t(
        "Visit our dedicated Cancellation & Refund Policy page for operator slab tables, UPI/Card/Wallet timelines, and an interactive Refund Estimator.",
        "ऑपरेटर स्लैब तालिका, समय-सीमा और रिफंड कैलकुलेटर के लिए हमारा रद्दीकरण और रिफंड नीति पेज देखें।",
      ),
    },
    {
      cat: "INSURANCE",
      q: t(
        "What happens if the bus operator cancels my trip?",
        "यदि बस ऑपरेटर मेरी यात्रा रद्द कर दे तो क्या होता है?",
      ),
      a: t(
        "If an operator cancels a scheduled service prior to departure, you receive a 100% refund of the eligible fare. Contact our 24×7 support team with your PNR for prompt assistance.",
        "यदि ऑपरेटर यात्रा रद्द करता है तो आपको पात्र किराए का 100% रिफंड मिलता है।",
      ),
    },
  ];

  const visibleFaqs = allFaqs.filter((item) => item.cat === faqTab);

  return (
    <Reveal as="section" className="ab-section">
      <div className="ab-section-head">
        <h2 id="faq-heading">
          {t("Online Bus Booking FAQ’s", "ऑनलाइन बस बुकिंग FAQ")}
        </h2>
        <Link href="/cancellation-policy#faqs" className="ab-view-all">
          {t("Cancellation FAQs", "रद्दीकरण प्रश्न")}
          <ChevronRight size={15} aria-hidden />
        </Link>
      </div>

      <div
        className="ab-faq-pills"
        role="tablist"
        aria-label={t("FAQ categories", "FAQ श्रेणियाँ")}
      >
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={faqTab === key}
            className={faqTab === key ? "ab-faq-pill active" : "ab-faq-pill"}
            onClick={() => {
              setFaqTab(key);
              setOpenIdx(0);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="cp-faq-list">
        {visibleFaqs.map((item, idx) => {
          const isOpen = openIdx === idx;
          return (
            <div
              key={item.q}
              className={isOpen ? "cp-faq-item open" : "cp-faq-item"}
            >
              <button
                type="button"
                className="cp-faq-trigger"
                aria-expanded={isOpen}
                onClick={() => setOpenIdx(isOpen ? null : idx)}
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
    </Reveal>
  );
}

export function StatsCounterBanner() {
  const t = useText();
  const stats = [
    {
      end: 28000,
      suffix: "+",
      label: t("City routes across India", "भारत भर में शहर रूट"),
    },
    {
      end: 4500,
      suffix: "+",
      label: t("Verified bus partners", "सत्यापित बस ऑपरेटर"),
    },
    {
      end: 10,
      suffix: "L+",
      label: t("Happy traveller journeys", "सफल बस यात्राएं"),
    },
    {
      end: 24,
      suffix: "×7",
      label: t("Dedicated live support", "समर्पित लाइव सहायता"),
    },
  ];

  return (
    <Reveal as="section" className="ab-stats-banner">
      <div className="ab-stats-arc left" aria-hidden />
      <div className="ab-stats-arc right" aria-hidden />
      <div className="ab-stats-grid">
        {stats.map((st) => (
          <div key={st.label} className="ab-stat-cell">
            <AnimatedCounter end={st.end} suffix={st.suffix} />
            <span>{st.label}</span>
          </div>
        ))}
      </div>
    </Reveal>
  );
}

export function AppDownloadAndAbout() {
  const t = useText();
  return (
    <>
      <Reveal as="section" className="ab-app-card">
        <div className="ab-app-left">
          <Image
            src="/logo-mark.png"
            alt="AiBus"
            width={68}
            height={68}
            className="ab-app-icon"
          />
          <div>
            <h2>
              {t(
                "Book Faster & Save More on AiBus",
                "AiBus पर तेज़ बुकिंग और अधिक बचत",
              )}
            </h2>
            <p className="muted">
              {t(
                "Check active coupon codes, store co-passengers, and access instant GST e-tickets from any device.",
                "किसी भी डिवाइस से लाइव कूपन, सहेजे गए यात्री और तुरंत जीएसटी ई-टिकट एक्सेस करें।",
              )}
            </p>
            <div className="ab-app-meta">
              <span className="ab-rating-badge">
                <Star size={14} fill="currentColor" aria-hidden />
                4.8
              </span>
              <span className="ab-code-hint-pill">
                <Smartphone size={14} aria-hidden />
                {t("Mobile-ready M-Tickets", "मोबाइल-रेडी एम-टिकट")}
              </span>
            </div>
          </div>
        </div>
        <div className="ab-app-right">
          <Link href="/offers" className="button primary pill-btn">
            {t("Browse Live Offers", "लाइव ऑफ़र देखें")}
            <ArrowRight size={16} aria-hidden />
          </Link>
          <Link
            href="/cancellation-policy"
            className="button secondary pill-btn"
          >
            {t("Cancellation Policy", "रद्दीकरण नीति")}
          </Link>
        </div>
      </Reveal>

      <Reveal as="section" className="ab-about-strip">
        <h2>{t("About AiBus", "AiBus के बारे में")}</h2>
        <p className="muted">
          {t(
            "AiBus simplifies online bus ticket booking across India by combining real-time seat layouts, verified private and State RTC operators, instant Cashfree & wallet payments, transparent cancellation policies, and 24×7 self-service ticket management.",
            "AiBus रीयल-टाइम सीट लेआउट, सत्यापित निजी और राज्य RTC ऑपरेटरों, सुरक्षित भुगतान और पारदर्शी रद्दीकरण नीति के साथ ऑनलाइन बस बुकिंग को आसान बनाता है।",
          )}
        </p>
        <div className="ab-about-links">
          <Link href="/help" className="ab-view-all">
            {t("Visit Help Center", "सहायता केंद्र खोलें")}
            <ChevronRight size={15} aria-hidden />
          </Link>
          <Link href="/cancellation-policy" className="ab-view-all">
            {t("Read Cancellation & Refund Policy", "रद्दीकरण और रिफंड नीति पढ़ें")}
            <ChevronRight size={15} aria-hidden />
          </Link>
        </div>
      </Reveal>
    </>
  );
}

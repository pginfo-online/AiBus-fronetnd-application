import Image from "next/image";
import {
  AppDownloadAndAbout,
  AssuredBanner,
  EditorialShowcase,
  HeroBannerCopy,
  HomeFaq,
  Offers,
  PopularRoutes,
  PrivateOperatorsSection,
  SearchModeHeader,
  SrtcSection,
  StatsCounterBanner,
  TrackBusBanner,
  WhyChooseSection,
} from "@/src/features/home";
import { daysAhead } from "@/src/features/journey";
import { SearchBox } from "@/src/features/search-box";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: [
      {
        "@type": "Question",
        name: "How do I book an online bus ticket on AiBus?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Select your departure and destination cities, pick your travel date, compare live operator buses, choose your seat and boarding point, apply any active coupon, and complete payment via Cashfree or AiBus Wallet.",
        },
      },
      {
        "@type": "Question",
        name: "How do I cancel a booked bus ticket?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Open your booking details or Print / Cancel page to check live operator cancellation charges and cancel the entire ticket with fast UPI or wallet refund.",
        },
      },
    ],
  };

  return (
    <div className="ab-home">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />

      {/* Full-width AbhiBus-inspired Hero Banner */}
      <section className="ab-hero-banner">
        <Image
          src="/aibus-hero-v2.jpg"
          alt="Luxury intercity AC sleeper coach travelling across an Indian highway at sunset"
          fill
          priority
          sizes="100vw"
          className="rb-hero-img"
        />
        <div className="ab-hero-overlay" />
        <div className="wrap ab-hero-inner">
          <HeroBannerCopy />
        </div>
      </section>

      {/* Overlapping Elevated Search Card with Mode Tabs & Headline */}
      <div className="wrap ab-search-overlap">
        <SearchBox
          defaultDate={daysAhead(0)}
          headerSlot={<SearchModeHeader />}
        />
      </div>

      {/* Main AbhiBus-Ordered Landing Sections */}
      <div className="wrap ab-home-stack">
        <Offers />
        <WhyChooseSection />
        <SrtcSection />
        <AssuredBanner />
        <EditorialShowcase />
        <PrivateOperatorsSection />
        <PopularRoutes />
        <TrackBusBanner />
        <HomeFaq />
        <StatsCounterBanner />
        <AppDownloadAndAbout />
      </div>
    </div>
  );
}

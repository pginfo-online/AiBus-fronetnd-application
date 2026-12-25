import type { Metadata } from "next";
import { Inter, Noto_Sans_Devanagari } from "next/font/google";
import { Providers } from "@/src/components/providers";
import { PageTransition } from "@/src/components/motion";
import { Shell, SiteFooter } from "@/src/components/shell";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});
const notoDeva = Noto_Sans_Devanagari({
  subsets: ["devanagari"],
  variable: "--font-deva",
  display: "swap",
});

const siteUrl = process.env.AIBUS_WEB_ORIGIN || "https://aibus.in";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "AiBus — Book Online Bus Tickets Across India | Lowest Fares",
    template: "%s | AiBus",
  },
  description:
    "Book AC, Sleeper, Volvo, and intercity bus tickets online across India. Compare live bus fares, view real-time seat layouts, apply coupon discounts, and get instant e-tickets on AiBus.",
  keywords: [
    "bus ticket booking",
    "online bus booking",
    "AiBus",
    "AC sleeper bus",
    "intercity bus tickets India",
    "cancel bus ticket",
  ],
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "en_IN",
    siteName: "AiBus",
    title: "AiBus — India's Smart Online Bus Ticket Booking Platform",
    description:
      "Search 28,000+ cities across India, pick your exact seat, apply verified offers, and download instant bus e-tickets.",
  },
  twitter: {
    card: "summary_large_image",
    title: "AiBus — Online Bus Ticket Booking",
    description:
      "Compare bus operators, live seat layouts, and fares across India.",
  },
  icons: {
    icon: "/logo-mark.png",
    apple: "/logo-mark.png",
  },
};

const themeScript = `(function(){try{var t=localStorage.getItem('aibus-theme');var l=localStorage.getItem('aibus-language');var d=t?t==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;document.documentElement.dataset.theme=d?'dark':'light';if(l==='hi')document.documentElement.lang='hi';}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  const orgSchema = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "AiBus",
    url: siteUrl,
    description: "Intercity online bus ticket booking across India.",
    contactPoint: {
      "@type": "ContactPoint",
      telephone: "+91-80-4710-5555",
      contactType: "customer service",
      areaServed: "IN",
      availableLanguage: ["en", "hi"],
    },
  };

  return (
    <html
      lang="en"
      className={`${inter.variable} ${notoDeva.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(orgSchema) }}
        />
      </head>
      <body>
        <Providers>
          <a href="#main" className="skip">
            Skip to content
          </a>
          <Shell />
          <main id="main" tabIndex={-1}>
            <PageTransition>{children}</PageTransition>
          </main>
          <SiteFooter />
        </Providers>
      </body>
    </html>
  );
}

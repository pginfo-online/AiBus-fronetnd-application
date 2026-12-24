"use client";
import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { buildSearchHref, VERIFIED_CITIES } from "@/src/config/navigation";
import { useText } from "@/src/components/providers";
import { daysAhead } from "@/src/features/journey";

export function SiteFooter() {
  const t = useText();
  const tomorrow = daysAhead(1);
  const [dirTab, setDirTab] = useState<"routes" | "cities" | "rtcs" | "quick">(
    "routes",
  );

  const directory: Record<
    "routes" | "cities" | "rtcs" | "quick",
    Array<{ label: string; href: string }>
  > = {
    routes: [
      {
        label: "Bengaluru to Chennai Bus",
        href: buildSearchHref(
          VERIFIED_CITIES.Bengaluru,
          VERIFIED_CITIES.Chennai,
          "Bengaluru",
          "Chennai",
          tomorrow,
        ),
      },
      {
        label: "Bengaluru to Hyderabad Bus",
        href: buildSearchHref(
          VERIFIED_CITIES.Bengaluru,
          VERIFIED_CITIES.Hyderabad,
          "Bengaluru",
          "Hyderabad",
          tomorrow,
        ),
      },
      {
        label: "Chennai to Bengaluru Bus",
        href: buildSearchHref(
          VERIFIED_CITIES.Chennai,
          VERIFIED_CITIES.Bengaluru,
          "Chennai",
          "Bengaluru",
          tomorrow,
        ),
      },
      {
        label: "Hyderabad to Bengaluru Bus",
        href: buildSearchHref(
          VERIFIED_CITIES.Hyderabad,
          VERIFIED_CITIES.Bengaluru,
          "Hyderabad",
          "Bengaluru",
          tomorrow,
        ),
      },
      {
        label: "Chennai to Hyderabad Bus",
        href: buildSearchHref(
          VERIFIED_CITIES.Chennai,
          VERIFIED_CITIES.Hyderabad,
          "Chennai",
          "Hyderabad",
          tomorrow,
        ),
      },
      {
        label: "Hyderabad to Chennai Bus",
        href: buildSearchHref(
          VERIFIED_CITIES.Hyderabad,
          VERIFIED_CITIES.Chennai,
          "Hyderabad",
          "Chennai",
          tomorrow,
        ),
      },
      {
        label: "Bengaluru to Coimbatore Bus",
        href: buildSearchHref(
          VERIFIED_CITIES.Bengaluru,
          VERIFIED_CITIES.Coimbatore,
          "Bengaluru",
          "Coimbatore",
          tomorrow,
        ),
      },
      {
        label: "Vijayawada to Hyderabad Bus",
        href: buildSearchHref(
          VERIFIED_CITIES.Vijayawada,
          VERIFIED_CITIES.Hyderabad,
          "Vijayawada",
          "Hyderabad",
          tomorrow,
        ),
      },
    ],
    cities: [
      {
        label: "Buses from Bengaluru",
        href: buildSearchHref(
          VERIFIED_CITIES.Bengaluru,
          VERIFIED_CITIES.Chennai,
          "Bengaluru",
          "Chennai",
          tomorrow,
        ),
      },
      {
        label: "Buses from Chennai",
        href: buildSearchHref(
          VERIFIED_CITIES.Chennai,
          VERIFIED_CITIES.Bengaluru,
          "Chennai",
          "Bengaluru",
          tomorrow,
        ),
      },
      {
        label: "Buses from Hyderabad",
        href: buildSearchHref(
          VERIFIED_CITIES.Hyderabad,
          VERIFIED_CITIES.Bengaluru,
          "Hyderabad",
          "Bengaluru",
          tomorrow,
        ),
      },
      {
        label: "Buses from Pune",
        href: buildSearchHref(
          VERIFIED_CITIES.Pune,
          VERIFIED_CITIES.Mumbai,
          "Pune",
          "Mumbai",
          tomorrow,
        ),
      },
    ],
    rtcs: [
      {
        label: "APSRTC Bus Booking",
        href: buildSearchHref(
          VERIFIED_CITIES.Vijayawada,
          VERIFIED_CITIES.Hyderabad,
          "Vijayawada",
          "Hyderabad",
          tomorrow,
        ),
      },
      {
        label: "TGSRTC Bus Booking",
        href: buildSearchHref(
          VERIFIED_CITIES.Hyderabad,
          VERIFIED_CITIES.Bengaluru,
          "Hyderabad",
          "Bengaluru",
          tomorrow,
        ),
      },
      {
        label: "KSRTC Bus Booking",
        href: buildSearchHref(
          VERIFIED_CITIES.Bengaluru,
          VERIFIED_CITIES.Chennai,
          "Bengaluru",
          "Chennai",
          tomorrow,
        ),
      },
      {
        label: "SETC Bus Booking",
        href: buildSearchHref(
          VERIFIED_CITIES.Chennai,
          VERIFIED_CITIES.Coimbatore,
          "Chennai",
          "Coimbatore",
          tomorrow,
        ),
      },
    ],
    quick: [
      { label: "Bus Offers & Coupons", href: "/offers" },
      { label: "Cancellation Policy", href: "/cancellation-policy" },
      { label: "Print / Download Ticket", href: "/manage" },
      { label: "Cancel Ticket", href: "/manage?mode=cancel" },
      { label: "My Bookings", href: "/bookings" },
      { label: "AiBus Wallet", href: "/account#wallet" },
      { label: "Help & Support", href: "/help" },
      { label: "My Account", href: "/account" },
    ],
  };

  return (
    <footer className="ab-footer">
      <div className="ab-footer-directory">
        <div className="wrap">
          <div
            className="ab-dir-tabs"
            role="tablist"
            aria-label={t("Footer directory", "फ़ुटर निर्देशिका")}
          >
            {(
              [
                ["routes", t("Top Bus Routes", "प्रमुख बस रूट")],
                ["cities", t("Buses by City", "शहरों से बसें")],
                ["rtcs", t("Top RTC Buses", "शीर्ष RTC बसें")],
                ["quick", t("Quick Links", "त्वरित लिंक")],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={dirTab === key}
                className={dirTab === key ? "ab-dir-tab active" : "ab-dir-tab"}
                onClick={() => setDirTab(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="ab-dir-links">
            {directory[dirTab].map((link) => (
              <Link key={link.label} href={link.href}>
                {link.label}
              </Link>
            ))}
          </div>
        </div>
      </div>

      <div className="wrap ab-footer-main">
        <div className="ab-important-links">
          <Link href="/">{t("Home", "होम")}</Link>
          <Link href="/offers">{t("Offers", "ऑफ़र")}</Link>
          <Link href="/manage">{t("Track Ticket", "टिकट ट्रैक")}</Link>
          <Link href="/cancellation-policy">
            {t("Cancellation Policy", "रद्दीकरण नीति")}
          </Link>
          <Link href="/bookings">{t("My Bookings", "मेरी बुकिंग")}</Link>
          <Link href="/account#wallet">{t("AiBus Wallet", "AiBus वॉलेट")}</Link>
          <Link href="/help">{t("Help & Support", "सहायता केंद्र")}</Link>
          <Link href="/account">{t("My Account", "मेरा खाता")}</Link>
        </div>

        <div className="rb-footer-bottom">
          <div className="ab-footer-brand-row">
            <Image
              src="/logo-mark.png"
              alt="AiBus"
              width={28}
              height={28}
              className="brand-logo-img"
            />
            <strong>AiBus</strong>
            <span className="muted">
              © {new Date().getFullYear()} AiBus.{" "}
              {t("All rights reserved.", "सर्वाधिकार सुरक्षित।")}
            </span>
          </div>
          <span>
            {t(
              "24×7 Customer Support: +91 80 4710 5555",
              "24×7 सहायता: +91 80 4710 5555",
            )}
          </span>
        </div>
      </div>
    </footer>
  );
}

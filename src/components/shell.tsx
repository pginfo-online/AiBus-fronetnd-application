"use client";
import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  Award,
  BusFront,
  ChevronRight,
  CircleHelp,
  FileText,
  Home,
  Languages,
  LogOut,
  Menu,
  Moon,
  Percent,
  Search,
  ShieldAlert,
  Sun,
  Ticket,
  User,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { z } from "zod";
import { api } from "@/src/api/client";
import { usePreferences, useSrpDock, useText } from "@/src/components/providers";
import { SignIn, useProfile } from "@/src/features/auth";
import { daysAhead, fare, shortDateLabel } from "@/src/features/journey";
import { SearchBox } from "@/src/features/search-box";

export function Shell() {
  const path = usePathname();
  const t = useText();
  const client = useQueryClient();
  const { language, dark, womenOnly, setLanguage, setDark, setWomenOnly } =
    usePreferences();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [navSidebarOpen, setNavSidebarOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const profile = useProfile();
  const { docked: srpDocked, journey: srpJourney, today: srpToday, onOpenMobileModify } =
    useSrpDock();
  const isSearchDocked = path.startsWith("/search") && srpDocked && Boolean(srpJourney);

  const user = profile.data;
  const displayName = user
    ? [user.firstName, user.lastName].filter(Boolean).join(" ") ||
      user.phone ||
      "Traveller"
    : null;

  const active = (href: string) =>
    href === "/" ? path === "/" : path.startsWith(href);

  const navItems = [
    { href: "/offers", label: t("Offers", "ऑफ़र"), Icon: Percent },
    { href: "/manage", label: t("Track Ticket", "टिकट ट्रैक"), Icon: Search },
    { href: "/cancellation-policy", label: t("Policy", "नीति"), Icon: FileText },
    { href: "/bookings", label: t("Bookings", "बुकिंग"), Icon: Ticket },
    { href: "/help", label: t("Help", "सहायता"), Icon: CircleHelp },
  ];

  const bottomNavItems = [
    {
      href: "/",
      label: t("Bus tickets", "बस टिकट"),
      Icon: BusFront,
      match: path === "/" || path.startsWith("/search"),
    },
    {
      href: "/bookings",
      label: t("Bookings", "बुकिंग"),
      Icon: Ticket,
      match: active("/bookings"),
    },
    {
      href: "/account",
      label: t("Account", "खाता"),
      Icon: User,
      match: active("/account"),
    },
  ];

  const sidebarItems = [
    { href: "/", label: t("Home", "होम"), Icon: Home, match: path === "/" },
    {
      href: "/search",
      label: t("Bus tickets", "बस टिकट"),
      Icon: BusFront,
      match: path.startsWith("/search"),
    },
    {
      href: "/offers",
      label: t("Offers", "ऑफ़र"),
      Icon: Percent,
      match: active("/offers"),
    },
    {
      href: "/manage",
      label: t("Track / Print / Cancel", "टिकट ट्रैक / प्रिंट / रद्द"),
      Icon: Search,
      match: active("/manage"),
    },
    {
      href: "/cancellation-policy",
      label: t("Cancellation Policy", "रद्दीकरण नीति"),
      Icon: FileText,
      match: active("/cancellation-policy"),
    },
    {
      href: "/bookings",
      label: t("Bookings", "बुकिंग"),
      Icon: Ticket,
      match: active("/bookings"),
    },
    {
      href: "/help",
      label: t("Help", "सहायता"),
      Icon: CircleHelp,
      match: active("/help"),
    },
    {
      href: "/account",
      label: t("Account", "खाता"),
      Icon: User,
      match: active("/account"),
    },
  ];

  async function signOut() {
    try {
      await api("auth/logout", z.null(), { method: "POST", body: {} });
    } finally {
      await client.resetQueries({ queryKey: ["session"] });
      setDrawerOpen(false);
    }
  }

  return (
    <>
      <header className={isSearchDocked ? "topbar rb-topbar-docked" : "topbar"}>
        <div className="wrap topbar-inner">
          <div className="topbar-left">
            <Link href="/" className="brand">
              <Image
                src="/logo-mark.png"
                alt="AiBus"
                width={38}
                height={38}
                className="brand-logo-img"
                priority
              />
              <span className="brand-text">
                <strong>AiBus</strong>
                <small>{t("India", "भारत")}</small>
              </span>
            </Link>

            {!isSearchDocked && (
              <span className="ab-trust-badge">
                <Award size={14} aria-hidden />
                <span>{t("Trusted across India", "भारत भर में विश्वसनीय")}</span>
              </span>
            )}

            {!isSearchDocked && (
              <nav className="lob-tabs" aria-label="Services">
                <Link
                  href="/"
                  className={
                    path === "/" || path.startsWith("/search")
                      ? "lob-tab active"
                      : "lob-tab"
                  }
                >
                  <BusFront size={16} aria-hidden />
                  <span>{t("Bus tickets", "बस टिकट")}</span>
                </Link>
                <Link
                  href="/manage"
                  className={
                    path.startsWith("/manage") ? "lob-tab active" : "lob-tab"
                  }
                >
                  <Ticket size={16} aria-hidden />
                  <span>{t("Print / Cancel", "प्रिंट / रद्द")}</span>
                </Link>
              </nav>
            )}
          </div>

          {isSearchDocked && srpJourney ? (
            <>
              <div className="rb-navbar-docked-search">
                <SearchBox
                  initial={srpJourney}
                  defaultDate={srpToday || daysAhead(0)}
                  compact
                  docked
                />
              </div>
              <div className="rb-navbar-docked-mobile">
                <div className="rb-docked-mobile-route">
                  <strong>
                    {srpJourney.from} → {srpJourney.to}
                  </strong>
                  <small className="muted">
                    {shortDateLabel(srpJourney.journeyDate, language)}
                  </small>
                </div>
                <button
                  type="button"
                  className="button secondary pill-btn rb-docked-modify-btn"
                  onClick={() => onOpenMobileModify?.()}
                >
                  {t("Modify", "बदलें")}
                </button>
              </div>
            </>
          ) : (
            <nav className="desktop-nav" aria-label="Desktop">
              {navItems.map(({ href, label, Icon }) => (
                <Link
                  key={href}
                  href={href}
                  aria-current={active(href) ? "page" : undefined}
                >
                  <Icon size={17} aria-hidden />
                  <span>{label}</span>
                </Link>
              ))}
            </nav>
          )}

          <div className="topbar-controls">
            <button
              type="button"
              className="icon-button"
              onClick={() => setLanguage(language === "en" ? "hi" : "en")}
              aria-label={
                language === "en" ? "हि · Switch to Hindi" : "EN · Switch to English"
              }
            >
              <Languages size={16} aria-hidden />
              <span>{language === "en" ? "हि" : "EN"}</span>
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={() => setDark(!dark)}
              aria-label={dark ? "Use light theme" : "Use dark theme"}
            >
              {dark ? (
                <Sun size={16} aria-hidden />
              ) : (
                <Moon size={16} aria-hidden />
              )}
            </button>
            <button
              type="button"
              className="account-trigger"
              onClick={() => setDrawerOpen(true)}
              aria-label={[displayName?.split(" ")[0], t("Open account menu", "खाता मेनू खोलें")].filter(Boolean).join(" · ")}
            >
              <User size={16} aria-hidden />
              <span className="account-trigger-label">
                {displayName ? displayName.split(" ")[0] : t("Account", "खाता")}
              </span>
            </button>
          </div>
        </div>
        {isSearchDocked && (
          <div className="rb-srp-subbar">
            <div className="wrap rb-srp-subbar-inner">
              <span className="rb-srp-mode-tab active">
                <BusFront size={15} aria-hidden />
                <span>{t("Bus", "बस")}</span>
              </span>
            </div>
          </div>
        )}
      </header>

      {/* Bottom Responsive Navbar with Bottom-Left Floating Menu Button + 3 Nav Links */}
      <div className="rb-bottom-bar">
        <button
          type="button"
          className="rb-fab-menu"
          onClick={() => setNavSidebarOpen(true)}
          aria-label={t("Open navigation menu", "नेविगेशन मेनू खोलें")}
          aria-expanded={navSidebarOpen}
          aria-controls="mobile-nav-sidebar"
        >
          <Menu size={19} aria-hidden />
          <span>{t("Menu", "मेनू")}</span>
        </button>

        <nav className="mobile-nav" aria-label="Primary">
          {bottomNavItems.map(({ href, label, Icon, match }) => (
            <Link
              key={href}
              href={href}
              aria-current={match ? "page" : undefined}
            >
              <Icon size={19} aria-hidden />
              <span>{label}</span>
            </Link>
          ))}
        </nav>
      </div>

      {/* Left Navigation Sidebar for Small & Medium Devices */}
      <Dialog.Root open={navSidebarOpen} onOpenChange={setNavSidebarOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="rb-drawer-backdrop" />
          <Dialog.Content
            id="mobile-nav-sidebar"
            className="rb-nav-sidebar"
            aria-label={t("Navigation menu", "नेविगेशन मेनू")}
            aria-describedby={undefined}
          >
            <div className="rb-drawer-head">
              <div className="rb-sidebar-brand">
                <Image
                  src="/logo-mark.png"
                  alt="AiBus"
                  width={32}
                  height={32}
                  className="brand-logo-img"
                />
                <Dialog.Title>{t("Menu", "मेनू")}</Dialog.Title>
              </div>
              <Dialog.Close
                className="icon-button"
                aria-label={t("Close menu", "मेनू बंद करें")}
              >
                <X size={18} aria-hidden />
              </Dialog.Close>
            </div>

            <div className="rb-drawer-body rb-nav-sidebar-body">
              {!user ? (
                <div className="rb-drawer-guest">
                  <p>
                    {t(
                      "Log in to manage your bookings, wallet cash, and saved travellers.",
                      "अपनी बुकिंग, वॉलेट और यात्रियों को प्रबंधित करने के लिए लॉग इन करें।",
                    )}
                  </p>
                  <button
                    type="button"
                    className="button primary pill-btn full-width"
                    onClick={() => {
                      setNavSidebarOpen(false);
                      setLoginOpen(true);
                    }}
                  >
                    {t("Log in", "लॉग इन करें")}
                  </button>
                </div>
              ) : (
                <Link
                  href="/account"
                  onClick={() => setNavSidebarOpen(false)}
                  className="rb-drawer-user rb-sidebar-user-link"
                >
                  <div className="rb-drawer-avatar" aria-hidden>
                    {(displayName || "T")[0].toUpperCase()}
                  </div>
                  <div>
                    <strong>{displayName}</strong>
                    <small className="muted">
                      {user.phone ? `+91 ${user.phone}` : user.contactEmail}
                    </small>
                  </div>
                </Link>
              )}

              <nav
                className="rb-sidebar-nav-list"
                aria-label={t("Primary", "मुख्य नेविगेशन")}
              >
                {sidebarItems.map(({ href, label, Icon, match }) => (
                  <Link
                    key={label}
                    href={href}
                    aria-current={match ? "page" : undefined}
                    className={
                      match ? "rb-sidebar-link active" : "rb-sidebar-link"
                    }
                    onClick={() => setNavSidebarOpen(false)}
                  >
                    <Icon size={18} aria-hidden />
                    <span>{label}</span>
                    <ChevronRight size={16} aria-hidden />
                  </Link>
                ))}
              </nav>

              <div className="rb-sidebar-prefs">
                <div
                  className="rb-lang-pills"
                  role="group"
                  aria-label={t("Language", "भाषा")}
                >
                  <button
                    type="button"
                    className={
                      language === "en" ? "rb-lang-pill active" : "rb-lang-pill"
                    }
                    onClick={() => setLanguage("en")}
                  >
                    English
                  </button>
                  <button
                    type="button"
                    className={
                      language === "hi" ? "rb-lang-pill active" : "rb-lang-pill"
                    }
                    onClick={() => setLanguage("hi")}
                  >
                    हिंदी
                  </button>
                </div>

                <button
                  type="button"
                  className="rb-drawer-row"
                  onClick={() => setDark(!dark)}
                >
                  {dark ? (
                    <Sun size={17} aria-hidden />
                  ) : (
                    <Moon size={17} aria-hidden />
                  )}
                  <span>
                    {dark
                      ? t("Switch to light mode", "लाइट मोड")
                      : t("Switch to dark mode", "डार्क मोड")}
                  </span>
                </button>

                <label className="rb-drawer-toggle">
                  <span>{t("Booking for women", "महिलाओं के लिए बुकिंग")}</span>
                  <input
                    type="checkbox"
                    checked={womenOnly}
                    onChange={(e) => setWomenOnly(e.target.checked)}
                  />
                </label>

                {user && (
                  <button
                    type="button"
                    className="rb-drawer-row danger-row"
                    onClick={() => {
                      setNavSidebarOpen(false);
                      void signOut();
                    }}
                  >
                    <LogOut size={17} aria-hidden />
                    <span>{t("Logout", "लॉग आउट")}</span>
                  </button>
                )}
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* RedBus Slide-Over Account Drawer */}
      <Dialog.Root open={drawerOpen} onOpenChange={setDrawerOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="rb-drawer-backdrop" />
          <Dialog.Content
            className="rb-drawer"
            aria-label={t("Account", "खाता")}
          >
            <div className="rb-drawer-head">
              <Dialog.Title>{t("Account", "खाता")}</Dialog.Title>
              <Dialog.Close
                className="icon-button"
                aria-label={t("Close", "बंद करें")}
              >
                <X size={18} aria-hidden />
              </Dialog.Close>
            </div>

            <div className="rb-drawer-body">
              {!user ? (
                <div className="rb-drawer-guest">
                  <p>
                    {t(
                      "Log in to manage your bookings, wallet cash, and saved travellers.",
                      "अपनी बुकिंग, वॉलेट और यात्रियों को प्रबंधित करने के लिए लॉग इन करें।",
                    )}
                  </p>
                  <button
                    type="button"
                    className="button primary pill-btn full-width"
                    onClick={() => {
                      setDrawerOpen(false);
                      setLoginOpen(true);
                    }}
                  >
                    {t("Log in", "लॉग इन करें")}
                  </button>
                </div>
              ) : (
                <div className="rb-drawer-user">
                  <div className="rb-drawer-avatar" aria-hidden>
                    {(displayName || "T")[0].toUpperCase()}
                  </div>
                  <div>
                    <strong>{displayName}</strong>
                    <small className="muted">
                      {user.phone ? `+91 ${user.phone}` : user.contactEmail}
                    </small>
                  </div>
                </div>
              )}

              <div
                className="rb-lang-pills"
                role="group"
                aria-label={t("Language", "भाषा")}
              >
                <button
                  type="button"
                  className={
                    language === "en" ? "rb-lang-pill active" : "rb-lang-pill"
                  }
                  onClick={() => setLanguage("en")}
                >
                  English
                </button>
                <button
                  type="button"
                  className={
                    language === "hi" ? "rb-lang-pill active" : "rb-lang-pill"
                  }
                  onClick={() => setLanguage("hi")}
                >
                  हिंदी (Hindi)
                </button>
              </div>

              <div className="rb-drawer-group">
                <span className="rb-drawer-group-title">
                  {t("My details", "मेरा विवरण")}
                </span>
                <Link
                  href="/bookings"
                  onClick={() => setDrawerOpen(false)}
                  className="rb-drawer-row"
                >
                  <Ticket size={17} aria-hidden />
                  <span>{t("Bookings", "बुकिंग")}</span>
                  <ChevronRight size={16} aria-hidden />
                </Link>
                <Link
                  href="/account"
                  onClick={() => setDrawerOpen(false)}
                  className="rb-drawer-row"
                >
                  <User size={17} aria-hidden />
                  <span>{t("Personal information", "व्यक्तिगत जानकारी")}</span>
                  <ChevronRight size={16} aria-hidden />
                </Link>
                <Link
                  href="/account#passengers"
                  onClick={() => setDrawerOpen(false)}
                  className="rb-drawer-row"
                >
                  <Users size={17} aria-hidden />
                  <span>{t("Co-passengers", "सह-यात्री")}</span>
                  <ChevronRight size={16} aria-hidden />
                </Link>
              </div>

              <div className="rb-drawer-group">
                <span className="rb-drawer-group-title">
                  {t("Payments", "भुगतान")}
                </span>
                <Link
                  href="/account#wallet"
                  onClick={() => setDrawerOpen(false)}
                  className="rb-drawer-row"
                >
                  <Wallet size={17} aria-hidden />
                  <span>{t("AiBus Wallet", "AiBus वॉलेट")}</span>
                  {user?.walletBalance !== undefined && (
                    <span className="rb-wallet-badge">
                      {fare(user.walletBalance)}
                    </span>
                  )}
                  <ChevronRight size={16} aria-hidden />
                </Link>
                <Link
                  href="/offers"
                  onClick={() => setDrawerOpen(false)}
                  className="rb-drawer-row"
                >
                  <Percent size={17} aria-hidden />
                  <span>{t("Offers", "ऑफ़र")}</span>
                  <ChevronRight size={16} aria-hidden />
                </Link>
              </div>

              <div className="rb-drawer-group">
                <span className="rb-drawer-group-title">
                  {t("More", "अधिक")}
                </span>
                <Link
                  href="/manage"
                  onClick={() => setDrawerOpen(false)}
                  className="rb-drawer-row"
                >
                  <Search size={17} aria-hidden />
                  <span>
                    {t("Search / Print Ticket", "टिकट खोजें / प्रिंट करें")}
                  </span>
                  <ChevronRight size={16} aria-hidden />
                </Link>
                <Link
                  href="/manage?mode=cancel"
                  onClick={() => setDrawerOpen(false)}
                  className="rb-drawer-row"
                >
                  <ShieldAlert size={17} aria-hidden />
                  <span>{t("Cancel Ticket", "टिकट रद्द करें")}</span>
                  <ChevronRight size={16} aria-hidden />
                </Link>
                <Link
                  href="/cancellation-policy"
                  onClick={() => setDrawerOpen(false)}
                  className="rb-drawer-row"
                >
                  <FileText size={17} aria-hidden />
                  <span>{t("Cancellation Policy", "रद्दीकरण नीति")}</span>
                  <ChevronRight size={16} aria-hidden />
                </Link>
                <Link
                  href="/help"
                  onClick={() => setDrawerOpen(false)}
                  className="rb-drawer-row"
                >
                  <CircleHelp size={17} aria-hidden />
                  <span>{t("Help & Support", "सहायता केंद्र")}</span>
                  <ChevronRight size={16} aria-hidden />
                </Link>
                <label className="rb-drawer-toggle">
                  <span>{t("Booking for women", "महिलाओं के लिए बुकिंग")}</span>
                  <input
                    type="checkbox"
                    checked={womenOnly}
                    onChange={(e) => setWomenOnly(e.target.checked)}
                  />
                </label>
                {user && (
                  <button
                    type="button"
                    className="rb-drawer-row danger-row"
                    onClick={signOut}
                  >
                    <LogOut size={17} aria-hidden />
                    <span>{t("Logout", "लॉग आउट")}</span>
                  </button>
                )}
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* RedBus Login Modal */}
      <Dialog.Root open={loginOpen} onOpenChange={setLoginOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="backdrop" />
          <Dialog.Content className="rb-login-modal">
            <div className="rb-login-modal-head">
              <Dialog.Title className="rb-login-modal-title">
                {t(
                  "Login to get exciting offers",
                  "शानदार ऑफ़र के लिए लॉग इन करें",
                )}
              </Dialog.Title>
              <Dialog.Close
                className="icon-button"
                aria-label={t("Close", "बंद करें")}
              >
                <X size={18} aria-hidden />
              </Dialog.Close>
            </div>
            <SignIn compact onSuccess={() => setLoginOpen(false)} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

export function SiteFooter() {
  const t = useText();
  const tomorrow = daysAhead(1);
  const [dirTab, setDirTab] = useState<"routes" | "cities" | "rtcs" | "quick">("routes");

  const directory: Record<
    "routes" | "cities" | "rtcs" | "quick",
    Array<{ label: string; href: string }>
  > = {
    routes: [
      { label: "Bengaluru to Chennai Bus", href: `/search?fromCityId=4292&toCityId=4562&from=Bengaluru&to=Chennai&journeyDate=${tomorrow}` },
      { label: "Bengaluru to Hyderabad Bus", href: `/search?fromCityId=4292&toCityId=5215&from=Bengaluru&to=Hyderabad&journeyDate=${tomorrow}` },
      { label: "Chennai to Bengaluru Bus", href: `/search?fromCityId=4562&toCityId=4292&from=Chennai&to=Bengaluru&journeyDate=${tomorrow}` },
      { label: "Hyderabad to Bengaluru Bus", href: `/search?fromCityId=5215&toCityId=4292&from=Hyderabad&to=Bengaluru&journeyDate=${tomorrow}` },
      { label: "Chennai to Hyderabad Bus", href: `/search?fromCityId=4562&toCityId=5215&from=Chennai&to=Hyderabad&journeyDate=${tomorrow}` },
      { label: "Hyderabad to Chennai Bus", href: `/search?fromCityId=5215&toCityId=4562&from=Hyderabad&to=Chennai&journeyDate=${tomorrow}` },
      { label: "Bengaluru to Coimbatore Bus", href: `/search?fromCityId=4292&toCityId=4562&from=Bengaluru&to=Coimbatore&journeyDate=${tomorrow}` },
      { label: "Vijayawada to Hyderabad Bus", href: `/search?fromCityId=5215&toCityId=4292&from=Vijayawada&to=Hyderabad&journeyDate=${tomorrow}` },
    ],
    cities: [
      { label: "Buses from Bengaluru", href: `/search?fromCityId=4292&toCityId=4562&from=Bengaluru&to=Chennai&journeyDate=${tomorrow}` },
      { label: "Buses from Chennai", href: `/search?fromCityId=4562&toCityId=4292&from=Chennai&to=Bengaluru&journeyDate=${tomorrow}` },
      { label: "Buses from Hyderabad", href: `/search?fromCityId=5215&toCityId=4292&from=Hyderabad&to=Bengaluru&journeyDate=${tomorrow}` },
      { label: "Buses from Pune", href: `/search?fromCityId=101&toCityId=103&from=Pune&to=Mumbai&journeyDate=${tomorrow}` },
    ],
    rtcs: [
      { label: "APSRTC Bus Booking", href: `/search?fromCityId=4292&toCityId=5215&from=Bengaluru&to=Hyderabad&journeyDate=${tomorrow}` },
      { label: "TGSRTC Bus Booking", href: `/search?fromCityId=5215&toCityId=4292&from=Hyderabad&to=Bengaluru&journeyDate=${tomorrow}` },
      { label: "KSRTC Bus Booking", href: `/search?fromCityId=4292&toCityId=4562&from=Bengaluru&to=Chennai&journeyDate=${tomorrow}` },
      { label: "Kerala RTC Bus Booking", href: `/search?fromCityId=4292&toCityId=4562&from=Bengaluru&to=Chennai&journeyDate=${tomorrow}` },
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
      {/* AbhiBus-inspired Tabbed Directory */}
      <div className="ab-footer-directory">
        <div className="wrap">
          <div className="ab-dir-tabs" role="tablist" aria-label={t("Footer directory", "फ़ुटर निर्देशिका")}>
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

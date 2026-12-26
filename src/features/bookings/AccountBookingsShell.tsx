"use client";
import { useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import {
  BusFront,
  ChevronRight,
  CircleHelp,
  FileText,
  Headphones,
  Languages,
  Search,
  ShieldAlert,
  Tag,
  Ticket,
  User,
  Users,
  Wallet,
  X,
} from "lucide-react";
import type { z } from "zod";
import type { profile } from "@/src/api/contracts";
import { usePreferences, useText } from "@/src/components/providers";
import { SignIn } from "@/src/features/auth";
import { fare } from "@/src/features/journey";

type ProfileData = z.infer<typeof profile>;

export function AccountBookingsShell({
  user,
  activeRoute = "bookings",
  children,
}: {
  user?: ProfileData;
  activeRoute?: "bookings" | "manage" | "cancel";
  children: ReactNode;
}) {
  const t = useText();
  const { language, womenOnly, setLanguage, setWomenOnly } = usePreferences();
  const [loginOpen, setLoginOpen] = useState(false);

  const displayName = user
    ? [user.firstName, user.lastName].filter(Boolean).join(" ") ||
      user.phone ||
      "Traveller"
    : null;

  return (
    <div className="rbb-shell">
      <div className="rbb-layout">
        {/* Desktop RedBus Account Sidebar (hidden on mobile; Mobile uses bottom nav + Account drawer) */}
        <aside className="rbb-sidebar">
          <nav
            className="rbb-sidebar-card"
            aria-label={t("Account navigation", "खाता नेविगेशन")}
          >
            {!user ? (
              <div className="rbo-auth-box">
                <h2>
                  {t(
                    "Log in to manage your bookings",
                    "बुकिंग प्रबंधित करने के लिए लॉग इन करें",
                  )}
                </h2>
                <button
                  type="button"
                  className="button primary pill-btn full-width"
                  onClick={() => setLoginOpen(true)}
                >
                  {t("Log in", "लॉग इन करें")}
                </button>
                <p className="muted rbo-auth-note">
                  {t(
                    "Use OTP to sync upcoming trips, PDF tickets, and wallet refunds.",
                    "आगामी यात्राएँ, पीडीएफ टिकट और वॉलेट रिफंड सिंक करने के लिए OTP से लॉग इन करें।",
                  )}
                </p>
              </div>
            ) : (
              <Link href="/account" className="rbo-user-box rbb-user-link">
                <div className="rbo-avatar" aria-hidden>
                  {(displayName || "T")[0].toUpperCase()}
                </div>
                <div className="rbb-user-meta">
                  <strong>{displayName}</strong>
                  <small className="muted">
                    {user.phone
                      ? `+91 ${user.phone}`
                      : user.contactEmail || user.email}
                  </small>
                </div>
                <ChevronRight size={15} className="muted" aria-hidden />
              </Link>
            )}

            <div className="rbo-nav-group">
              <span className="rbo-nav-title">
                {t("My details", "मेरा विवरण")}
              </span>
              <Link
                href="/bookings"
                aria-current={activeRoute === "bookings" ? "page" : undefined}
                className={
                  activeRoute === "bookings"
                    ? "rbo-nav-row active"
                    : "rbo-nav-row"
                }
              >
                <Ticket size={17} aria-hidden />
                <span>{t("Bookings", "बुकिंग")}</span>
                <ChevronRight size={15} aria-hidden />
              </Link>
              <Link href="/account" className="rbo-nav-row">
                <User size={17} aria-hidden />
                <span>{t("Personal information", "व्यक्तिगत जानकारी")}</span>
                <ChevronRight size={15} aria-hidden />
              </Link>
              <Link href="/account#passengers" className="rbo-nav-row">
                <Users size={17} aria-hidden />
                <span>{t("Co-passengers", "सह-यात्री")}</span>
                <ChevronRight size={15} aria-hidden />
              </Link>
            </div>

            <div className="rbo-nav-group">
              <span className="rbo-nav-title">{t("Payments", "भुगतान")}</span>
              <Link href="/account#wallet" className="rbo-nav-row">
                <Wallet size={17} aria-hidden />
                <span>{t("AiBus Wallet", "AiBus वॉलेट")}</span>
                {user?.walletBalance !== undefined && (
                  <span className="rb-wallet-badge">
                    {fare(user.walletBalance)}
                  </span>
                )}
                <ChevronRight size={15} aria-hidden />
              </Link>
              <Link href="/offers" className="rbo-nav-row">
                <Tag size={17} aria-hidden />
                <span>{t("Offers", "ऑफ़र")}</span>
                <ChevronRight size={15} aria-hidden />
              </Link>
            </div>

            <div className="rbo-nav-group">
              <span className="rbo-nav-title">{t("More", "अधिक")}</span>
              <Link
                href="/manage"
                aria-current={activeRoute === "manage" ? "page" : undefined}
                className={
                  activeRoute === "manage"
                    ? "rbo-nav-row active"
                    : "rbo-nav-row"
                }
              >
                <Search size={17} aria-hidden />
                <span>{t("Search / Print Ticket", "टिकट खोजें / प्रिंट")}</span>
                <ChevronRight size={15} aria-hidden />
              </Link>
              <Link
                href="/manage?mode=cancel"
                aria-current={activeRoute === "cancel" ? "page" : undefined}
                className={
                  activeRoute === "cancel"
                    ? "rbo-nav-row active"
                    : "rbo-nav-row"
                }
              >
                <ShieldAlert size={17} aria-hidden />
                <span>{t("Cancel Ticket", "टिकट रद्द करें")}</span>
                <ChevronRight size={15} aria-hidden />
              </Link>
              <Link href="/cancellation-policy" className="rbo-nav-row">
                <FileText size={17} aria-hidden />
                <span>{t("Cancellation Policy", "रद्दीकरण नीति")}</span>
                <ChevronRight size={15} aria-hidden />
              </Link>
              <Link href="/account#support" className="rbo-nav-row">
                <Headphones size={17} aria-hidden />
                <span>{t("My Support Tickets", "मेरे सहायता टिकट")}</span>
                <ChevronRight size={15} aria-hidden />
              </Link>
              <Link href="/help" className="rbo-nav-row">
                <CircleHelp size={17} aria-hidden />
                <span>{t("Help", "सहायता")}</span>
                <ChevronRight size={15} aria-hidden />
              </Link>
              <button
                type="button"
                className="rbo-nav-row"
                onClick={() => setLanguage(language === "en" ? "hi" : "en")}
              >
                <Languages size={17} aria-hidden />
                <span>
                  {t("Language", "भाषा")}:{" "}
                  {language === "en" ? "English" : "हिंदी"}
                </span>
              </button>
              <label className="rbo-nav-toggle">
                <span>
                  <BusFront size={17} aria-hidden />
                  {t("Booking for women", "महिलाओं के लिए बुकिंग")}
                </span>
                <input
                  type="checkbox"
                  checked={womenOnly}
                  onChange={(e) => setWomenOnly(e.target.checked)}
                />
              </label>
            </div>
          </nav>
        </aside>

        <div className="rbb-main">{children}</div>
      </div>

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
    </div>
  );
}

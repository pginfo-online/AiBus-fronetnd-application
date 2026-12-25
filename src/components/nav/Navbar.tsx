"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BusFront, ChevronDown, User } from "lucide-react";
import { PRIMARY_NAV } from "@/src/config/navigation";
import {
  usePreferences,
  useSrpDock,
  useText,
} from "@/src/components/providers";
import { daysAhead, shortDateLabel } from "@/src/features/journey";
import { SearchBox } from "@/src/features/search-box";

export function Navbar({
  displayName,
  onOpenAccount,
}: {
  displayName: string | null;
  onOpenAccount: () => void;
}) {
  const path = usePathname();
  const t = useText();
  const { language } = usePreferences();
  const {
    docked: srpDocked,
    journey: srpJourney,
    today: srpToday,
    onOpenMobileModify,
  } = useSrpDock();

  const isSearchPage = path.startsWith("/search");
  const isSearchDocked = isSearchPage && srpDocked && Boolean(srpJourney);

  const isRouteActive = (href: string, matchPrefix?: string) => {
    if (href === "/") return path === "/" || path.startsWith("/search");
    return path.startsWith(matchPrefix ?? href);
  };

  const firstName = displayName?.split(" ")[0];

  const headerClasses = [
    "topbar",
    isSearchDocked ? "rb-topbar-docked" : "",
    isSearchPage ? "rb-hide-mobile-srp" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <header className={headerClasses}>
      <div className="wrap topbar-inner">
        <div className="topbar-left">
          <Link href="/" className="brand">
            <Image
              src="/logo-mark.png"
              alt="AiBus"
              width={36}
              height={36}
              className="brand-logo-img"
              priority
            />
            <span className="brand-text">
              <strong>AiBus</strong>
              <small>{t("India", "भारत")}</small>
            </span>
          </Link>

          {!isSearchDocked && (
            <nav className="desktop-nav" aria-label={t("Primary", "मुख्य")}>
              {PRIMARY_NAV.map(
                ({ href, labelEn, labelHi, Icon, matchPrefix }) => {
                  const active = isRouteActive(href, matchPrefix);
                  return (
                    <Link
                      key={href}
                      href={href}
                      aria-current={active ? "page" : undefined}
                      className={active ? "ab-nav-link active" : "ab-nav-link"}
                    >
                      <Icon size={16} aria-hidden />
                      <span>{t(labelEn, labelHi)}</span>
                    </Link>
                  );
                },
              )}
            </nav>
          )}
        </div>

        {isSearchDocked && srpJourney && (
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
        )}

        <div className="topbar-controls">
          <button
            type="button"
            className="account-trigger"
            onClick={onOpenAccount}
            aria-label={[firstName, t("Open account menu", "खाता मेनू खोलें")]
              .filter(Boolean)
              .join(" · ")}
          >
            {firstName ? (
              <span className="ab-account-avatar-sm" aria-hidden>
                {firstName[0].toUpperCase()}
              </span>
            ) : (
              <User size={16} aria-hidden />
            )}
            <span className="account-trigger-label">
              {firstName || t("Account", "खाता")}
            </span>
            <ChevronDown size={14} className="ab-account-chevron" aria-hidden />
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
  );
}

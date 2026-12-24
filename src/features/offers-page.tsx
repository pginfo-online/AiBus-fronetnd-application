"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { useInfiniteQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  BadgePercent,
  BusFront,
  Check,
  ChevronRight,
  CircleHelp,
  Copy,
  FileText,
  Info,
  Languages,
  Percent,
  Search,
  ShieldAlert,
  Sparkles,
  Tag,
  Ticket,
  User,
  Wallet,
  X,
} from "lucide-react";
import { z } from "zod";
import { api } from "@/src/api/client";
import { offer } from "@/src/api/contracts";
import { Problem, Skeleton } from "@/src/components/state";
import { usePreferences, useText, useToast } from "@/src/components/providers";
import { SignIn, useProfile } from "@/src/features/auth";
import { fare } from "@/src/features/journey";

type OfferItem = z.infer<typeof offer>;
type FilterKey = "ALL" | "BUS" | "PERCENTAGE" | "FLAT";

function OfferArtwork({ variant }: { variant: number }) {
  const v = variant % 4;
  if (v === 0) {
    return (
      <svg
        className="rb-offer-art"
        viewBox="0 0 140 120"
        fill="none"
        aria-hidden
      >
        <circle cx="88" cy="60" r="46" fill="currentColor" opacity="0.12" />
        <rect
          x="42"
          y="38"
          width="76"
          height="44"
          rx="10"
          fill="currentColor"
          opacity="0.88"
        />
        <rect
          x="50"
          y="47"
          width="18"
          height="14"
          rx="3"
          fill="#fff"
          opacity="0.85"
        />
        <rect
          x="73"
          y="47"
          width="18"
          height="14"
          rx="3"
          fill="#fff"
          opacity="0.85"
        />
        <rect
          x="96"
          y="47"
          width="14"
          height="14"
          rx="3"
          fill="#fff"
          opacity="0.85"
        />
        <circle cx="60" cy="84" r="9" fill="#1d1d1d" />
        <circle cx="60" cy="84" r="4" fill="#fff" />
        <circle cx="102" cy="84" r="9" fill="#1d1d1d" />
        <circle cx="102" cy="84" r="4" fill="#fff" />
        <path
          d="M28 32l4 9 9 4-9 4-4 9-4-9-9-4 9-4z"
          fill="currentColor"
          opacity="0.45"
        />
      </svg>
    );
  }
  if (v === 1) {
    return (
      <svg
        className="rb-offer-art"
        viewBox="0 0 140 120"
        fill="none"
        aria-hidden
      >
        <circle cx="92" cy="56" r="44" fill="currentColor" opacity="0.14" />
        <rect
          x="36"
          y="36"
          width="84"
          height="50"
          rx="10"
          transform="rotate(-8 78 61)"
          fill="currentColor"
          opacity="0.9"
        />
        <circle cx="52" cy="54" r="8" fill="#fff" opacity="0.9" />
        <path
          d="M46 72l42-6"
          stroke="#fff"
          strokeWidth="4"
          strokeLinecap="round"
          opacity="0.8"
        />
        <path
          d="M68 52l22-3"
          stroke="#fff"
          strokeWidth="4"
          strokeLinecap="round"
          opacity="0.7"
        />
        <circle cx="106" cy="24" r="7" fill="currentColor" opacity="0.4" />
      </svg>
    );
  }
  if (v === 2) {
    return (
      <svg
        className="rb-offer-art"
        viewBox="0 0 140 120"
        fill="none"
        aria-hidden
      >
        <circle cx="88" cy="58" r="46" fill="currentColor" opacity="0.12" />
        <circle cx="84" cy="58" r="30" fill="currentColor" opacity="0.9" />
        <text
          x="84"
          y="69"
          textAnchor="middle"
          fill="#fff"
          fontSize="30"
          fontWeight="800"
        >
          %
        </text>
        <path
          d="M36 28l3 7 7 3-7 3-3 7-3-7-7-3 7-3z"
          fill="currentColor"
          opacity="0.5"
        />
        <circle cx="118" cy="88" r="6" fill="currentColor" opacity="0.45" />
      </svg>
    );
  }
  return (
    <svg className="rb-offer-art" viewBox="0 0 140 120" fill="none" aria-hidden>
      <circle cx="90" cy="60" r="44" fill="currentColor" opacity="0.12" />
      <rect
        x="44"
        y="34"
        width="70"
        height="52"
        rx="12"
        fill="currentColor"
        opacity="0.9"
      />
      <rect
        x="82"
        y="51"
        width="36"
        height="18"
        rx="9"
        fill="#fff"
        opacity="0.9"
      />
      <circle cx="92" cy="60" r="4" fill="currentColor" />
      <path
        d="M56 49h20M56 61h16"
        stroke="#fff"
        strokeWidth="4"
        strokeLinecap="round"
        opacity="0.65"
      />
    </svg>
  );
}

function OfferCardFace({
  item,
  index,
  copied,
  detailMode = false,
  onOpen,
  onCopy,
}: {
  item: OfferItem;
  index: number;
  copied: boolean;
  detailMode?: boolean;
  onOpen?: () => void;
  onCopy: (code: string) => void;
}) {
  const t = useText();
  const categoryLabel = item.category || "Bus";

  const content = (
    <>
      <div className="rbo-card-top">
        <span className="rbo-cat-badge">{categoryLabel}</span>
        <span className="rbo-discount-pill">
          <BadgePercent size={13} aria-hidden />
          {item.discountBadge}
        </span>
      </div>

      <div className="rbo-card-copy">
        <h3>{item.title}</h3>
        {item.formattedExpiry && (
          <p className="rbo-validity">{item.formattedExpiry}</p>
        )}
      </div>

      <div className="rbo-card-bottom">
        <button
          type="button"
          className="rbo-code-pill"
          onClick={(e) => {
            e.stopPropagation();
            onCopy(item.code);
          }}
          aria-label={t(
            `Copy offer code ${item.code}`,
            `ऑफ़र कोड ${item.code} कॉपी करें`,
          )}
        >
          {copied ? (
            <Check size={14} aria-hidden />
          ) : detailMode ? (
            <Copy size={14} aria-hidden />
          ) : (
            <Tag size={14} aria-hidden />
          )}
          <span>{item.code}</span>
        </button>
      </div>

      <OfferArtwork variant={index} />
    </>
  );

  if (detailMode) {
    return (
      <div className={`rbo-card tone-${index % 4} rbo-card-preview`}>
        {content}
      </div>
    );
  }

  return (
    <article
      role="button"
      tabIndex={0}
      className={`rbo-card tone-${index % 4}`}
      aria-label={`${item.title}. ${item.discountBadge}. ${item.formattedExpiry}. ${t("Open terms and conditions", "नियम और शर्तें देखें")}`}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen?.();
        }
      }}
    >
      {content}
    </article>
  );
}

export function OffersAccountView() {
  const t = useText();
  const router = useRouter();
  const searchParams = useSearchParams();
  const showToast = useToast((s) => s.show);
  const { language, womenOnly, setLanguage, setWomenOnly } = usePreferences();
  const profile = useProfile();

  const [filterKey, setFilterKey] = useState<FilterKey>("ALL");
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);

  const selectedCode = searchParams.get("offerCode");
  const limit = 20;

  const query = useInfiniteQuery({
    queryKey: ["offers", "account", limit],
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) =>
      api("offers", z.array(offer), {
        signal,
        query: { category: "Bus", limit, page: pageParam },
      }),
    getNextPageParam: (last, pages) =>
      last.length === limit ? pages.length + 1 : undefined,
  });

  const allItems = useMemo(() => query.data?.pages.flat() ?? [], [query.data]);

  const visibleItems = useMemo(() => {
    if (filterKey === "ALL" || filterKey === "BUS") return allItems;
    return allItems.filter((item) => item.type === filterKey);
  }, [allItems, filterKey]);

  const selectedOffer = useMemo(() => {
    if (!selectedCode) return null;
    const idx = allItems.findIndex(
      (i) => i.code.toUpperCase() === selectedCode.toUpperCase(),
    );
    return idx >= 0 ? { item: allItems[idx], index: idx } : null;
  }, [allItems, selectedCode]);

  async function copyCoupon(code: string) {
    try {
      await navigator.clipboard.writeText(code);
    } catch {}
    setCopiedCode(code);
    showToast(t("Offer code copied", "ऑफ़र कोड कॉपी हो गया"));
    setTimeout(
      () => setCopiedCode((curr) => (curr === code ? null : curr)),
      2200,
    );
  }

  function openOffer(code: string) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("offerCode", code);
    router.push(`/offers?${params.toString()}`, { scroll: false });
  }

  function closeOffer() {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("offerCode");
    const qs = params.toString();
    router.push(qs ? `/offers?${qs}` : "/offers", { scroll: false });
  }

  const user = profile.data;
  const displayName = user
    ? [user.firstName, user.lastName].filter(Boolean).join(" ") ||
      user.phone ||
      "Traveller"
    : null;

  const chips: Array<[FilterKey, string]> = [
    ["ALL", t("All", "सभी")],
    ["BUS", t("Bus", "बस")],
    ["PERCENTAGE", t("% Discount", "% छूट")],
    ["FLAT", t("Flat ₹ Off", "सीधी ₹ छूट")],
  ];

  return (
    <div className="wrap rbo-page">
      <div className="rbo-layout">
        {/* Left Account Sidebar — mirrors redBus myaccount#offers */}
        <aside
          className="rbo-sidebar"
          aria-label={t("Account navigation", "खाता नेविगेशन")}
        >
          <div className="rbo-sidebar-card">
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
                    "Use OTP to unlock wallet balance & saved passengers.",
                    "वॉलेट बैलेंस और सहेजे गए यात्रियों के लिए OTP का उपयोग करें।",
                  )}
                </p>
              </div>
            ) : (
              <div className="rbo-user-box">
                <div className="rbo-avatar" aria-hidden>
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

            <div className="rbo-nav-group">
              <span className="rbo-nav-title">
                {t("My details", "मेरा विवरण")}
              </span>
              <Link href="/bookings" className="rbo-nav-row">
                <Ticket size={17} aria-hidden />
                <span>{t("Bookings", "बुकिंग")}</span>
                <ChevronRight size={15} aria-hidden />
              </Link>
              <Link href="/account" className="rbo-nav-row">
                <User size={17} aria-hidden />
                <span>{t("Personal information", "व्यक्तिगत जानकारी")}</span>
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
              <Link
                href="/offers"
                aria-current="page"
                className="rbo-nav-row active"
              >
                <Tag size={17} aria-hidden />
                <span>{t("Offers", "ऑफ़र")}</span>
                <ChevronRight size={15} aria-hidden />
              </Link>
            </div>

            <div className="rbo-nav-group">
              <span className="rbo-nav-title">{t("More", "अधिक")}</span>
              <Link href="/manage" className="rbo-nav-row">
                <Search size={17} aria-hidden />
                <span>{t("Search / Print Ticket", "टिकट खोजें / प्रिंट")}</span>
                <ChevronRight size={15} aria-hidden />
              </Link>
              <Link href="/manage?mode=cancel" className="rbo-nav-row">
                <ShieldAlert size={17} aria-hidden />
                <span>{t("Cancel Ticket", "टिकट रद्द करें")}</span>
                <ChevronRight size={15} aria-hidden />
              </Link>
              <Link href="/cancellation-policy" className="rbo-nav-row">
                <FileText size={17} aria-hidden />
                <span>{t("Cancellation Policy", "रद्दीकरण नीति")}</span>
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
          </div>
        </aside>

        {/* Right White Pane — Grid OR In-Pane Offer Detail / T&C View */}
        <section className="rbo-pane" aria-labelledby="offers-page-heading">
          {selectedOffer ? (
            <div className="rbo-detail-view">
              <div className="rbo-detail-head">
                <button
                  type="button"
                  className="icon-button"
                  onClick={closeOffer}
                  aria-label={t("Back to all offers", "सभी ऑफ़र पर वापस जाएं")}
                >
                  <ArrowLeft size={18} aria-hidden />
                </button>
                <h1 id="offers-page-heading">{selectedOffer.item.title}</h1>
              </div>

              <div className="rbo-detail-body">
                <OfferCardFace
                  item={selectedOffer.item}
                  index={selectedOffer.index}
                  copied={copiedCode === selectedOffer.item.code}
                  detailMode
                  onCopy={copyCoupon}
                />

                {selectedOffer.item.description && (
                  <p className="rbo-detail-desc muted">
                    {selectedOffer.item.description}
                  </p>
                )}

                <div className="rbo-info-pill">
                  <Info size={16} aria-hidden />
                  <span>
                    {t(
                      "Apply the offer code on the checkout screen before paying.",
                      "भुगतान करने से पहले चेकआउट स्क्रीन पर ऑफ़र कोड लागू करें।",
                    )}
                  </span>
                </div>

                <div className="rbo-terms-block">
                  <h2>{t("Terms & conditions", "नियम और शर्तें")}</h2>
                  {selectedOffer.item.termsAndConditions.length > 0 ? (
                    <ul className="rbo-terms-list">
                      {selectedOffer.item.termsAndConditions.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  ) : (
                    <ul className="rbo-terms-list">
                      <li>
                        {t(
                          "Valid on eligible bus ticket bookings made on AiBus.",
                          "AiBus पर पात्र बस टिकट बुकिंग पर मान्य।",
                        )}
                      </li>
                      <li>
                        {t(
                          "Cannot be combined with other promotional coupon codes.",
                          "अन्य प्रोमोशनल कूपन कोड के साथ नहीं जोड़ा जा सकता।",
                        )}
                      </li>
                    </ul>
                  )}
                </div>
              </div>

              <div className="rbo-detail-footer">
                <button
                  type="button"
                  className="button primary pill-btn full-width"
                  onClick={() => copyCoupon(selectedOffer.item.code)}
                >
                  {copiedCode === selectedOffer.item.code ? (
                    <>
                      <Check size={18} aria-hidden />
                      <span>
                        {t("Offer code copied", "ऑफ़र कोड कॉपी हो गया")}
                      </span>
                    </>
                  ) : (
                    <>
                      <Copy size={18} aria-hidden />
                      <span>{t("Copy offer code", "ऑफ़र कोड कॉपी करें")}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="rbo-pane-head">
                <div>
                  <h1 id="offers-page-heading">{t("Offers", "ऑफ़र")}</h1>
                  <p className="muted">
                    {t(
                      "Tap any offer card to read Terms & Conditions, or copy its promo code directly.",
                      "नियम और शर्तें पढ़ने के लिए किसी भी कार्ड पर टैप करें, या सीधे कोड कॉपी करें।",
                    )}
                  </p>
                </div>
                <span className="rbo-count-pill">
                  <Sparkles size={14} aria-hidden />
                  {visibleItems.length}{" "}
                  {visibleItems.length === 1
                    ? t("offer", "ऑफ़र")
                    : t("offers", "ऑफ़र")}
                </span>
              </div>

              {/* Filter Chips */}
              <div
                className="rbo-chips"
                role="tablist"
                aria-label={t("Offer category filters", "ऑफ़र श्रेणी फ़िल्टर")}
              >
                {chips.map(([key, label]) => {
                  const selected = filterKey === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      className={selected ? "rbo-chip active" : "rbo-chip"}
                      onClick={() => setFilterKey(key)}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {query.isPending ? (
                <Skeleton
                  label={t("Loading offers", "ऑफ़र लोड हो रहे हैं")}
                  rows={3}
                />
              ) : query.isError ? (
                <Problem error={query.error} retry={() => query.refetch()} />
              ) : visibleItems.length > 0 ? (
                <div className="rbo-grid">
                  {visibleItems.map((item, idx) => (
                    <OfferCardFace
                      key={item.code}
                      item={item}
                      index={idx}
                      copied={copiedCode === item.code}
                      onOpen={() => openOffer(item.code)}
                      onCopy={copyCoupon}
                    />
                  ))}
                </div>
              ) : (
                <div className="rbo-empty">
                  <span className="tile-icon" aria-hidden>
                    <Percent size={22} />
                  </span>
                  <h2>
                    {t(
                      "No active offers in this category right now",
                      "इस श्रेणी में अभी कोई सक्रिय ऑफ़र नहीं है",
                    )}
                  </h2>
                  <p className="muted">
                    {t(
                      "New bus booking coupons and seasonal discounts appear here automatically as soon as they go live.",
                      "नए बस बुकिंग कूपन और मौसमी छूट लाइव होते ही यहां दिखाई देती हैं।",
                    )}
                  </p>
                  <div className="center-row">
                    {filterKey !== "ALL" && (
                      <button
                        type="button"
                        className="button secondary pill-btn"
                        onClick={() => setFilterKey("ALL")}
                      >
                        {t("View all categories", "सभी श्रेणियाँ देखें")}
                      </button>
                    )}
                    <Link href="/" className="button primary pill-btn">
                      {t("Search buses", "बस खोजें")}
                    </Link>
                  </div>
                </div>
              )}

              {query.hasNextPage && (
                <div className="center-row rbo-load-more">
                  <button
                    type="button"
                    className="button secondary pill-btn"
                    disabled={query.isFetchingNextPage}
                    onClick={() => query.fetchNextPage()}
                  >
                    {query.isFetchingNextPage
                      ? t("Loading…", "लोड हो रहा है…")
                      : t("Load more offers", "और ऑफ़र लोड करें")}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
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

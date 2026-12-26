"use client";
import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import {
  ArrowLeft,
  BadgePercent,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  CreditCard,
  Landmark,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tag,
  Wallet,
  X,
} from "lucide-react";
import { z } from "zod";
import { api, ApiError } from "@/src/api/client";
import {
  couponValidation,
  offer,
  profile,
  type Bus,
  type Seat,
  type dropoff,
  type pickup,
} from "@/src/api/contracts";
import { Problem } from "@/src/components/state";
import { useText } from "@/src/components/providers";
import { resolveHostedCheckoutUrl } from "./cashfree";
import type { ContactData } from "./checkout-form";
import {
  fetchPaymentOptions,
  type HoldReservation,
  type Order,
  type PaymentMode,
} from "./checkout-requests";
import {
  dateLabel,
  departureTime,
  fare,
  formatDuration,
  sumFares,
  type Journey,
} from "./journey";

export type PaymentPhase =
  | "idle"
  | "starting"
  | "gateway"
  | "verifying"
  | "check"
  | "verify_failed"
  | "dismissed"
  | "failed"
  | "expired";

export function PaymentScreen({
  bus,
  trip,
  seats,
  pickup: boarding,
  dropoff: dropping,
  contactData,
  hold,
  account,
  order,
  payment,
  paymentFailureReason,
  error,
  uncertain,
  holdSecondsLeft,
  onBackToPassengers,
  onPayWithMode,
  onStartQr,
  onRetryOrder,
  onVerifyOrder,
  onResetExpired,
}: {
  bus: Bus;
  trip: Journey;
  seats: Seat[];
  pickup: z.infer<typeof pickup>;
  dropoff: z.infer<typeof dropoff>;
  contactData: ContactData;
  hold: HoldReservation;
  account: z.infer<typeof profile>;
  order?: Order;
  payment: PaymentPhase;
  paymentFailureReason: string;
  error: unknown;
  uncertain: boolean;
  holdSecondsLeft: number | null;
  onBackToPassengers: () => void;
  onPayWithMode: (opts: {
    paymentMode: PaymentMode;
    upiFlow?: "intent" | "collect" | "qr";
    couponCode: string;
    useWallet: boolean;
    expectedPayable: number;
  }) => Promise<void>;
  onStartQr?: () => Promise<void>;
  onRetryOrder: (target?: "_modal" | "_self") => Promise<void>;
  onVerifyOrder: () => Promise<unknown>;
  onResetExpired: () => void;
}) {
  const t = useText();

  const [detailsOpen, setDetailsOpen] = useState(false);
  const [couponAccordionOpen, setCouponAccordionOpen] = useState(false);
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discountAmount: number;
  } | null>(null);
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [useWallet, setUseWallet] = useState(false);
  const [selectedMode, setSelectedMode] = useState<PaymentMode>("UPI");
  const [selectedUpiFlow, setSelectedUpiFlow] = useState<
    "intent" | "collect" | "qr"
  >("intent");

  // Authoritative breakdown WITH applicable taxes — displayed ONLY here at final stage!
  const baseFare =
    hold.baseFare ?? sumFares(seats.map((seat) => seat.base_fare));
  const grossTotal = hold.totalFare;
  const serviceTax =
    hold.serviceTax ??
    Math.max(0, Math.round((grossTotal - baseFare) * 100) / 100);

  const discount = appliedCoupon?.discountAmount ?? 0;
  const afterCoupon = Math.max(
    0,
    Math.round((grossTotal - discount) * 100) / 100,
  );
  const walletBalance = Number(account.walletBalance ?? 0);
  let walletUsed = 0;
  if (useWallet && walletBalance > 0) {
    walletUsed = Math.min(walletBalance, afterCoupon);
    if (afterCoupon - walletUsed > 0 && afterCoupon - walletUsed < 1) {
      walletUsed = Math.max(0, afterCoupon - 1);
    }
    walletUsed = Math.round(walletUsed * 100) / 100;
  }
  const payable = Math.max(
    0,
    Math.round((afterCoupon - walletUsed) * 100) / 100,
  );

  const optionsQuery = useQuery({
    queryKey: ["payment-options", payable || grossTotal],
    staleTime: 60_000,
    queryFn: ({ signal }) =>
      fetchPaymentOptions(
        { amount: Math.max(1, payable || grossTotal) },
        signal,
      ),
  });

  const offersQuery = useQuery({
    queryKey: ["offers", "payment", 6],
    staleTime: 60_000,
    queryFn: ({ signal }) =>
      api("offers", z.array(offer), {
        signal,
        query: { category: "Bus", limit: 6, page: 1 },
      }),
  });

  const locked =
    Boolean(order) || payment === "starting" || payment === "verifying";
  const busy = payment === "starting" || payment === "verifying";
  const isExpired = payment === "expired" || holdSecondsLeft === 0;

  const timerText =
    holdSecondsLeft !== null
      ? `${String(Math.floor(holdSecondsLeft / 60)).padStart(2, "0")}:${String(
          holdSecondsLeft % 60,
        ).padStart(2, "0")}`
      : "10:00";

  async function applyCoupon(codeOverride?: string) {
    if (locked) return;
    const code = (codeOverride ?? couponInput).trim().toUpperCase();
    if (!code) return;
    setCouponInput(code);
    setCouponBusy(true);
    setCouponError(null);
    try {
      const res = await api("coupons/validate", couponValidation, {
        method: "POST",
        body: {
          code,
          totalFare: grossTotal,
          operatorName: bus.CompanyName,
          fromCityId: trip.fromCityId,
          toCityId: trip.toCityId,
          busId: bus.RouteBusId,
        },
      });
      setAppliedCoupon({
        code: res.coupon.code,
        discountAmount: res.discountAmount,
      });
    } catch (err) {
      setAppliedCoupon(null);
      setCouponError(
        err instanceof ApiError
          ? err.message ||
              t(
                "Coupon is invalid or not eligible for this trip.",
                "यह कूपन इस यात्रा के लिए मान्य नहीं है।",
              )
          : t("Could not verify coupon right now.", "कूपन सत्यापित नहीं हो सका।"),
      );
    } finally {
      setCouponBusy(false);
    }
  }

  function removeCoupon() {
    if (locked) return;
    setAppliedCoupon(null);
    setCouponInput("");
    setCouponError(null);
  }

  function triggerPay(modeOverride?: PaymentMode) {
    if (busy || uncertain || isExpired) return;
    const mode = modeOverride ?? selectedMode;
    if (order) {
      if (mode === "UPI" && selectedUpiFlow === "qr" && onStartQr) {
        void onStartQr();
        return;
      }
      void onRetryOrder("_modal");
      return;
    }
    void onPayWithMode({
      paymentMode: payable === 0 ? "ALL" : mode,
      upiFlow: mode === "UPI" ? selectedUpiFlow : undefined,
      couponCode: appliedCoupon?.code ?? "",
      useWallet,
      expectedPayable: afterCoupon,
    });
  }

  const enabledModes = optionsQuery.data?.enabledModes ?? [
    "UPI",
    "CARD",
    "NETBANKING",
    "WALLET",
    "PAY_LATER",
  ];
  const walletsCatalog = optionsQuery.data?.wallets ?? [];
  const payLaterCatalog = optionsQuery.data?.payLater ?? [];
  const availableOffers = offersQuery.data ?? [];

  const duration = formatDuration(
    bus.DepartureTime,
    bus.ArrivalTime,
    bus.Duration,
  );

  const fareBreakupBlock = (
    <div className="rbp-fare-breakup">
      <div className="rbp-fare-row">
        <span>{t("Base Fare", "मूल किराया")}</span>
        <span>{fare(baseFare)}</span>
      </div>
      <div className="rbp-fare-row">
        <span>{t("GST & Operator Taxes", "जीएसटी और कर")}</span>
        <span>{fare(serviceTax)}</span>
      </div>
      {discount > 0 && appliedCoupon && (
        <div className="rbp-fare-row rbp-fare-green">
          <span>
            {t("Coupon", "कूपन")} ({appliedCoupon.code})
          </span>
          <span>− {fare(discount)}</span>
        </div>
      )}
      {walletUsed > 0 && (
        <div className="rbp-fare-row rbp-fare-green">
          <span>{t("AiBus Wallet", "AiBus वॉलेट")}</span>
          <span>− {fare(walletUsed)}</span>
        </div>
      )}
      <div className="rbp-fare-row rbp-fare-total">
        <strong>{t("Total", "कुल देय राशि")}</strong>
        <strong>{fare(payable)}</strong>
      </div>
    </div>
  );

  return (
    <div className="rbp-root">
      {/* RedBus Payments Sticky Sub-Header */}
      <header className="rbp-header">
        <div className="rbp-header-inner">
          <div className="rbp-header-left">
            <button
              type="button"
              className="icon-btn"
              disabled={busy || payment === "gateway"}
              onClick={onBackToPassengers}
              aria-label={t("Back to passenger details", "वापस यात्री विवरण पर")}
            >
              <ArrowLeft size={19} aria-hidden />
            </button>
            <div className="rbp-header-pay-title">
              <strong>
                {payable === 0
                  ? t("Pay via Wallet", "वॉलेट से भुगतान")
                  : `${t("Pay", "भुगतान करें")} ${fare(payable)}`}
              </strong>
              <small className="muted">
                {trip.from} → {trip.to}
              </small>
            </div>
          </div>

          <div
            className={
              holdSecondsLeft !== null && holdSecondsLeft <= 90
                ? "rbp-timer urgent"
                : "rbp-timer"
            }
            role="timer"
            aria-live="off"
            aria-label={t("Seat hold countdown", "सीट होल्ड समय")}
          >
            <Clock size={14} aria-hidden />
            <span>{isExpired ? t("Expired", "समाप्त") : timerText}</span>
          </div>
        </div>
      </header>

      <div className="rbp-scroll-body">
        <div className="rbp-container">
          {/* Mobile Review Booking Compact Card */}
          <section className="rbp-mobile-review-card">
            <div className="rbp-review-top">
              <div>
                <span className="rbp-review-kicker">
                  {t("Review booking", "बुकिंग समीक्षा")}
                </span>
                <strong>
                  {seats.length}{" "}
                  {seats.length === 1 ? t("Seat", "सीट") : t("Seats", "सीटें")} ·{" "}
                  {bus.CompanyName}
                </strong>
                <p>
                  {trip.from} → {trip.to} · {dateLabel(trip.journeyDate)} ·{" "}
                  {departureTime(boarding.PickupTime)}
                </p>
              </div>
              <button
                type="button"
                className="rb-link-cta"
                onClick={() => setDetailsOpen(true)}
              >
                {t("View details", "विवरण देखें")}
              </button>
            </div>
          </section>

          {/* RedBus Green Savings Banner when coupon applied */}
          {discount > 0 && appliedCoupon && (
            <div className="rbp-deal-banner" role="status">
              <Sparkles size={15} aria-hidden />
              <span>
                {t(
                  `deal applied · ${fare(discount)} saved`,
                  `ऑफ़र लागू · ${fare(discount)} की बचत`,
                )}
              </span>
            </div>
          )}

          {/* 3 Trust Badges */}
          <div className="rbp-trust-row">
            <span>
              <ShieldCheck size={15} aria-hidden />
              {t("Secure Payment", "सुरक्षित भुगतान")}
            </span>
            <span>
              <Wallet size={15} aria-hidden />
              {t("Superfast Refunds", "तुरंत रिफंड")}
            </span>
            <span>
              <CheckCircle2 size={15} aria-hidden />
              {t("Trusted Platform", "विश्वसनीय सेवा")}
            </span>
          </div>

          <div className="rbp-grid">
            {/* Left Column: Wallet, Coupon & Payment Methods */}
            <div className="rbp-left-col">
              {/* AiBus Wallet Card */}
              {walletBalance > 0 && (
                <label
                  className={
                    useWallet
                      ? "rbp-card rbp-wallet-card active"
                      : "rbp-card rbp-wallet-card"
                  }
                >
                  <div className="rbp-wallet-left">
                    <span className="rbp-wallet-icon" aria-hidden>
                      <Wallet size={19} />
                    </span>
                    <div>
                      <strong>{t("AiBus wallet", "AiBus वॉलेट")}</strong>
                      <small className="muted">
                        {t(
                          `Available ${fare(walletBalance)}`,
                          `उपलब्ध ${fare(walletBalance)}`,
                        )}
                        {useWallet && walletUsed > 0
                          ? ` · ${t("Using", "उपयोग")} ${fare(walletUsed)}`
                          : ""}
                      </small>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={useWallet}
                    disabled={locked || isExpired}
                    onChange={(e) => setUseWallet(e.target.checked)}
                  />
                </label>
              )}

              {/* Have a coupon code Accordion */}
              <div className="rbp-card rbp-coupon-card">
                <button
                  type="button"
                  className="rbp-coupon-toggle"
                  aria-expanded={couponAccordionOpen || Boolean(appliedCoupon)}
                  onClick={() => setCouponAccordionOpen((v) => !v)}
                >
                  <span className="rbp-coupon-title">
                    <BadgePercent size={18} aria-hidden />
                    <span>
                      {t("Have a coupon code", "क्या आपके पास कूपन कोड है?")}
                    </span>
                  </span>
                  <ChevronDown
                    size={17}
                    aria-hidden
                    className={couponAccordionOpen ? "rotated" : undefined}
                  />
                </button>

                {(couponAccordionOpen || Boolean(appliedCoupon)) && (
                  <div className="rbp-coupon-body">
                    {appliedCoupon ? (
                      <div className="rb-coupon-applied">
                        <div>
                          <strong>{appliedCoupon.code}</strong>
                          <small>
                            {t(
                              `Saved ${fare(discount)} on this booking`,
                              `${fare(discount)} की बचत`,
                            )}
                          </small>
                        </div>
                        {!locked && (
                          <button
                            type="button"
                            className="icon-button"
                            onClick={removeCoupon}
                            aria-label={t("Remove coupon", "कूपन हटाएँ")}
                          >
                            <X size={15} aria-hidden />
                          </button>
                        )}
                      </div>
                    ) : (
                      <>
                        <div className="rb-coupon-row">
                          <input
                            value={couponInput}
                            onChange={(e) => {
                              setCouponInput(e.target.value.toUpperCase());
                              setCouponError(null);
                            }}
                            placeholder={t("Coupon code", "कूपन कोड")}
                            maxLength={40}
                            disabled={locked || couponBusy || isExpired}
                          />
                          <button
                            type="button"
                            className="button secondary pill-btn"
                            disabled={
                              locked ||
                              couponBusy ||
                              isExpired ||
                              !couponInput.trim()
                            }
                            onClick={() => void applyCoupon()}
                          >
                            {couponBusy
                              ? t("Checking…", "जाँच…")
                              : t("Apply", "लागू करें")}
                          </button>
                        </div>

                        {availableOffers.length > 0 && (
                          <div className="ab-checkout-offers">
                            <small className="muted">
                              <Tag size={12} aria-hidden />{" "}
                              {t("Available offers:", "उपलब्ध ऑफ़र:")}
                            </small>
                            <div className="ab-checkout-offer-chips">
                              {availableOffers.map((item) => (
                                <button
                                  key={item.code}
                                  type="button"
                                  className="ab-offer-quick-chip"
                                  disabled={locked || couponBusy || isExpired}
                                  onClick={() => void applyCoupon(item.code)}
                                  title={item.title}
                                >
                                  <strong>{item.code}</strong>
                                  <span>{item.discountBadge}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                    {couponError && (
                      <small className="field-error" role="alert">
                        {couponError}
                      </small>
                    )}
                  </div>
                )}
              </div>

              {/* Payment Status / Order Recovery Banners */}
              {busy && (
                <p role="status" className="notice">
                  <RefreshCw size={16} className="rb-spin" aria-hidden />
                  <span>
                    {payment === "verifying"
                      ? t(
                          "Verifying payment with Cashfree… This can take a few seconds.",
                          "Cashfree से भुगतान सत्यापित किया जा रहा है…",
                        )
                      : t(
                          "Preparing Cashfree secure checkout…",
                          "Cashfree सुरक्षित चेकआउट तैयार हो रहा है…",
                        )}
                  </span>
                </p>
              )}
              {Boolean(error) && <Problem error={error} />}
              {uncertain && (
                <div className="notice" role="status">
                  {t(
                    "The request may have reached AiBus. Check Bookings before attempting another payment.",
                    "अनुरोध AiBus तक पहुँच गया हो सकता है। दोबारा प्रयास से पहले बुकिंग जांचें।",
                  )}{" "}
                  <Link href="/bookings">{t("Open Bookings", "बुकिंग खोलें")}</Link>
                </div>
              )}

              {order && (
                <div className="rbp-card rbp-order-status-card stack">
                  <div className="rbp-order-head">
                    <strong>
                      {t("Booking", "बुकिंग")} {order.booking.bookingNumber}
                    </strong>
                    {order.paymentIntent && (
                      <strong>{fare(order.paymentIntent.amount)}</strong>
                    )}
                  </div>

                  {payment === "gateway" && (
                    <div className="stack">
                      <p className="notice" role="status">
                        <ShieldCheck size={17} aria-hidden />
                        <span>
                          {t(
                            "Cashfree secure payment window is open. Complete payment there or switch to full-page checkout.",
                            "Cashfree सुरक्षित भुगतान विंडो खुली है। भुगतान पूरा करें या फुल-पेज पर जाएँ।",
                          )}
                        </span>
                      </p>
                      <div className="ab-resume-actions">
                        <button
                          type="button"
                          className="button secondary pill-btn"
                          disabled={isExpired}
                          onClick={() => void onRetryOrder("_self")}
                        >
                          {t("Switch to full-page checkout", "फुल-पेज चेकआउट खोलें")}
                        </button>
                        {(() => {
                          const hosted = resolveHostedCheckoutUrl(
                            order.paymentIntent?.paymentUrl,
                          );
                          return hosted ? (
                            <a
                              className="button secondary pill-btn"
                              href={hosted}
                            >
                              {t("Hosted Cashfree page", "होस्टेड भुगतान पेज")}
                            </a>
                          ) : null;
                        })()}
                        <button
                          type="button"
                          className="button secondary pill-btn"
                          onClick={() => void onVerifyOrder()}
                        >
                          {t("Check payment status", "भुगतान स्थिति जांचें")}
                        </button>
                        {onStartQr && (
                          <button
                            type="button"
                            className="button secondary pill-btn"
                            disabled={isExpired}
                            onClick={() => void onStartQr()}
                          >
                            {t("Show UPI QR Code", "UPI QR कोड दिखाएँ")}
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {payment === "verify_failed" && (
                    <div className="stack">
                      <p className="muted">
                        {t(
                          "Your Cashfree payment is still confirming or pending verification.",
                          "आपका Cashfree भुगतान अभी सत्यापन के लिए लंबित है।",
                        )}
                      </p>
                      <button
                        type="button"
                        className="button secondary pill-btn"
                        onClick={() => void onVerifyOrder()}
                      >
                        {t("Check payment status", "भुगतान स्थिति जांचें")}
                      </button>
                    </div>
                  )}

                  {payment === "failed" && (
                    <div className="stack">
                      <p className="field-error" role="alert">
                        {paymentFailureReason ||
                          t(
                            "Payment failed. Check the original order before retrying.",
                            "भुगतान विफल हुआ। दोबारा प्रयास से पहले स्थिति जाँचें।",
                          )}
                      </p>
                      <button
                        type="button"
                        className="button primary pill-btn"
                        disabled={isExpired}
                        onClick={() => void onRetryOrder("_modal")}
                      >
                        {t(
                          "Retry Cashfree payment",
                          "Cashfree भुगतान पुनः प्रयास करें",
                        )}
                      </button>
                    </div>
                  )}

                  {payment === "dismissed" && (
                    <div className="stack">
                      <p className="muted">
                        {t(
                          "Cashfree checkout closed before completion. You can reopen the same order before the seat hold expires.",
                          "Cashfree चेकआउट बंद हो गया। सीट होल्ड समाप्त होने से पहले आप इसे फिर खोल सकते हैं।",
                        )}
                      </p>
                      <button
                        type="button"
                        className="button secondary pill-btn"
                        disabled={isExpired}
                        onClick={() => void onRetryOrder("_modal")}
                      >
                        {t(
                          "Reopen Cashfree checkout",
                          "Cashfree चेकआउट फिर से खोलें",
                        )}
                      </button>
                    </div>
                  )}

                  <Link
                    className="button secondary pill-btn"
                    href={"/bookings/" + order.booking.id}
                  >
                    {t("View booking status", "बुकिंग स्थिति देखें")}
                  </Link>
                </div>
              )}

              {isExpired && (
                <div className="rbp-card stack">
                  <p className="field-error" role="alert">
                    {t(
                      "Your seat hold expired before payment completed.",
                      "भुगतान पूरा होने से पहले आपका सीट होल्ड समाप्त हो गया।",
                    )}
                  </p>
                  <button
                    type="button"
                    className="button primary pill-btn"
                    onClick={onResetExpired}
                  >
                    {t("Select seats again", "फिर से सीट चुनें")}
                  </button>
                </div>
              )}

              {/* Payment Methods (disabled if 100% wallet covered or expired) */}
              {payable > 0 && !isExpired && (
                <div className="rbp-methods-stack">
                  {/* UPI Payments */}
                  {enabledModes.includes("UPI") && (
                    <section className="rbp-card rbp-method-card">
                      <div className="rbp-method-head">
                        <strong>{t("UPI Payments", "UPI भुगतान")}</strong>
                        <span className="rbp-instant-tag">
                          {t("Instant Refunds", "तुरंत रिफंड")}
                        </span>
                      </div>
                      <label
                        className={
                          selectedMode === "UPI" && selectedUpiFlow === "intent"
                            ? "rbp-method-row active"
                            : "rbp-method-row"
                        }
                      >
                        <span className="rbp-method-icon">
                          <QrCode size={18} aria-hidden />
                        </span>
                        <span className="rbp-method-copy">
                          <strong>
                            {t("Pay by any UPI App", "किसी भी UPI ऐप से भुगतान")}
                          </strong>
                          <small className="muted">
                            GPay, PhonePe, Paytm, BHIM
                          </small>
                        </span>
                        <input
                          type="radio"
                          name="pay-method"
                          checked={
                            selectedMode === "UPI" &&
                            selectedUpiFlow === "intent"
                          }
                          disabled={busy}
                          onChange={() => {
                            setSelectedMode("UPI");
                            setSelectedUpiFlow("intent");
                          }}
                        />
                      </label>
                      <label
                        className={
                          selectedMode === "UPI" &&
                          selectedUpiFlow === "collect"
                            ? "rbp-method-row active"
                            : "rbp-method-row"
                        }
                      >
                        <span className="rbp-method-icon">
                          <Smartphone size={18} aria-hidden />
                        </span>
                        <span className="rbp-method-copy">
                          <strong>
                            {t("Enter UPI ID / VPA", "UPI ID दर्ज करें")}
                          </strong>
                          <small className="muted">
                            {t("Verified Cashfree UPI collect", "सत्यापित UPI")}
                          </small>
                        </span>
                        <input
                          type="radio"
                          name="pay-method"
                          checked={
                            selectedMode === "UPI" &&
                            selectedUpiFlow === "collect"
                          }
                          disabled={busy}
                          onChange={() => {
                            setSelectedMode("UPI");
                            setSelectedUpiFlow("collect");
                          }}
                        />
                      </label>
                      <label
                        className={
                          selectedMode === "UPI" && selectedUpiFlow === "qr"
                            ? "rbp-method-row active"
                            : "rbp-method-row"
                        }
                      >
                        <span className="rbp-method-icon">
                          <QrCode size={18} aria-hidden />
                        </span>
                        <span className="rbp-method-copy">
                          <strong>
                            {t(
                              "Scan & Pay via UPI QR Code",
                              "UPI QR कोड से स्कैन और भुगतान",
                            )}
                          </strong>
                          <small className="muted">
                            {t(
                              "Scan with GPay, PhonePe, Paytm or any UPI app",
                              "GPay, PhonePe, Paytm या किसी भी UPI ऐप से स्कैन करें",
                            )}
                          </small>
                        </span>
                        <input
                          type="radio"
                          name="pay-method"
                          checked={
                            selectedMode === "UPI" && selectedUpiFlow === "qr"
                          }
                          disabled={busy}
                          onChange={() => {
                            setSelectedMode("UPI");
                            setSelectedUpiFlow("qr");
                          }}
                        />
                      </label>
                    </section>
                  )}

                  {/* Credit/Debit Card */}
                  {enabledModes.includes("CARD") && (
                    <section className="rbp-card rbp-method-card">
                      <div className="rbp-method-head">
                        <strong>
                          {t("Credit/Debit card", "क्रेडिट / डेबिट कार्ड")}
                        </strong>
                      </div>
                      <button
                        type="button"
                        className={
                          selectedMode === "CARD"
                            ? "rbp-method-action-row active"
                            : "rbp-method-action-row"
                        }
                        disabled={busy}
                        onClick={() => {
                          setSelectedMode("CARD");
                          triggerPay("CARD");
                        }}
                      >
                        <span className="rbp-method-icon">
                          <CreditCard size={18} aria-hidden />
                        </span>
                        <span className="rbp-method-copy">
                          <strong>
                            {t("Add credit/debit card", "कार्ड से भुगतान करें")}
                          </strong>
                          <small className="muted">
                            VISA, MasterCard, RuPay & more
                          </small>
                        </span>
                        <ChevronRight size={17} aria-hidden />
                      </button>
                    </section>
                  )}

                  {/* Netbanking */}
                  {enabledModes.includes("NETBANKING") && (
                    <section className="rbp-card rbp-method-card">
                      <div className="rbp-method-head">
                        <strong>{t("Netbanking", "नेटबैंकिंग")}</strong>
                      </div>
                      <button
                        type="button"
                        className={
                          selectedMode === "NETBANKING"
                            ? "rbp-method-action-row active"
                            : "rbp-method-action-row"
                        }
                        disabled={busy}
                        onClick={() => {
                          setSelectedMode("NETBANKING");
                          triggerPay("NETBANKING");
                        }}
                      >
                        <span className="rbp-method-icon">
                          <Landmark size={18} aria-hidden />
                        </span>
                        <span className="rbp-method-copy">
                          <strong>{t("Search all banks", "सभी बैंक देखें")}</strong>
                          <small className="muted">
                            {t(
                              "All major Indian banks supported",
                              "सभी प्रमुख बैंक उपलब्ध",
                            )}
                          </small>
                        </span>
                        <ChevronRight size={17} aria-hidden />
                      </button>
                    </section>
                  )}

                  {/* Wallets & Pay Later (only when enabled in Cashfree options) */}
                  {(walletsCatalog.length > 0 ||
                    payLaterCatalog.length > 0) && (
                    <section className="rbp-card rbp-method-card">
                      <div className="rbp-method-head">
                        <strong>
                          {t("Wallets & Pay Later", "वॉलेट और पे लेटर")}
                        </strong>
                      </div>
                      {walletsCatalog.length > 0 && (
                        <button
                          type="button"
                          className={
                            selectedMode === "WALLET"
                              ? "rbp-method-action-row active"
                              : "rbp-method-action-row"
                          }
                          disabled={busy}
                          onClick={() => {
                            setSelectedMode("WALLET");
                            triggerPay("WALLET");
                          }}
                        >
                          <span className="rbp-method-icon">
                            <Wallet size={18} aria-hidden />
                          </span>
                          <span className="rbp-method-copy">
                            <strong>
                              {t("Mobile Wallets", "मोबाइल वॉलेट")}
                            </strong>
                            <small className="muted">
                              {walletsCatalog
                                .slice(0, 4)
                                .map((w) => w.displayName)
                                .join(", ")}
                            </small>
                          </span>
                          <ChevronRight size={17} aria-hidden />
                        </button>
                      )}
                      {payLaterCatalog.length > 0 && (
                        <button
                          type="button"
                          className={
                            selectedMode === "PAY_LATER"
                              ? "rbp-method-action-row active"
                              : "rbp-method-action-row"
                          }
                          disabled={busy}
                          onClick={() => {
                            setSelectedMode("PAY_LATER");
                            triggerPay("PAY_LATER");
                          }}
                        >
                          <span className="rbp-method-icon">
                            <Building2 size={18} aria-hidden />
                          </span>
                          <span className="rbp-method-copy">
                            <strong>{t("Pay Later", "पे लेटर")}</strong>
                            <small className="muted">
                              {payLaterCatalog
                                .slice(0, 3)
                                .map((p) => p.displayName)
                                .join(", ")}
                            </small>
                          </span>
                          <ChevronRight size={17} aria-hidden />
                        </button>
                      )}
                    </section>
                  )}
                </div>
              )}
            </div>

            {/* Right Sticky Booking Summary + Full Tax Breakup (Desktop) */}
            <aside className="rbp-right-col">
              <div className="rbp-summary-card">
                <div className="rbp-summary-head">
                  <strong>{bus.CompanyName}</strong>
                  <small className="muted">
                    {seats.length}{" "}
                    {seats.length === 1 ? t("Seat", "सीट") : t("Seats", "सीटें")}{" "}
                    · {bus.BusTypeName}
                  </small>
                </div>

                <div className="rbp-summary-timeline">
                  <div className="rbp-tl-row">
                    <span className="rbp-tl-time-col">
                      <strong>{departureTime(boarding.PickupTime)}</strong>
                      <small className="muted">
                        {dateLabel(trip.journeyDate)}
                      </small>
                    </span>
                    <span className="rbp-tl-dot" aria-hidden />
                    <div className="rbp-tl-place">
                      <strong>{boarding.PickupName}</strong>
                      {(boarding.Address || boarding.Landmark) && (
                        <small className="muted">
                          {boarding.Address || boarding.Landmark}
                        </small>
                      )}
                    </div>
                  </div>
                  {duration && (
                    <div className="rbp-tl-dur">
                      <span>{duration}</span>
                    </div>
                  )}
                  <div className="rbp-tl-row">
                    <span className="rbp-tl-time-col">
                      <strong>{departureTime(dropping.DropoffTime)}</strong>
                    </span>
                    <span className="rbp-tl-dot drop" aria-hidden />
                    <div className="rbp-tl-place">
                      <strong>{dropping.DropoffName}</strong>
                      {(dropping.Address || dropping.Landmark) && (
                        <small className="muted">
                          {dropping.Address || dropping.Landmark}
                        </small>
                      )}
                    </div>
                  </div>
                </div>

                <div className="rbp-summary-section">
                  <span className="rbp-sec-label">
                    {t("Passengers", "यात्री")}
                  </span>
                  <div className="rbp-pax-list">
                    {contactData.passengers.map((pax, idx) => (
                      <div
                        key={seats[idx]?.seat_no ?? idx}
                        className="rbp-pax-row"
                      >
                        <div>
                          <strong>{pax.name}</strong>
                          <small className="muted">
                            {pax.gender === "F" ? "FEMALE" : "MALE"} · {pax.age}{" "}
                            {t("years", "वर्ष")}
                          </small>
                        </div>
                        <span className="rbp-seat-no-tag">
                          {t("Seat No.", "सीट")} {seats[idx]?.seat_no}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rbp-summary-section">
                  <span className="rbp-sec-label">
                    {t("Your ticket will be sent to", "आपका टिकट भेजा जाएगा")}
                  </span>
                  <div className="rbp-contact-lines">
                    <span>{contactData.email}</span>
                    <span>+91 {contactData.phone}</span>
                  </div>
                </div>

                <div className="rbp-summary-section">
                  <span className="rbp-sec-label">
                    {t("Fare breakup", "किराया विवरण")}
                  </span>
                  {fareBreakupBlock}
                </div>
              </div>
            </aside>
          </div>
        </div>
      </div>

      {/* Sticky Bottom Pay CTA */}
      {!isExpired && (
        <div className="rbp-footer">
          <div className="rbp-footer-inner">
            <div className="rbp-footer-amount">
              <small className="muted">
                {t("Total (incl. taxes)", "कुल राशि (कर सहित)")}
              </small>
              <div className="rbp-footer-price-line">
                <strong>{fare(payable)}</strong>
                <button
                  type="button"
                  className="rb-link-cta rbp-mobile-breakup-btn"
                  onClick={() => setDetailsOpen(true)}
                >
                  {t("Fare breakup", "विवरण")}
                </button>
              </div>
            </div>
            <button
              type="button"
              className="button primary pill-btn rbp-pay-cta"
              disabled={busy || uncertain}
              onClick={() => triggerPay()}
            >
              {busy
                ? t("Processing…", "प्रक्रिया जारी…")
                : payable === 0
                  ? t("Complete booking", "बुकिंग पूरी करें")
                  : `${t("Pay", "भुगतान करें")} ${fare(payable)}`}
            </button>
          </div>
        </div>
      )}

      {/* Mobile "Bus booking details" Modal (exact RedBus Fare Breakup WITH Taxes) */}
      <Dialog.Root open={detailsOpen} onOpenChange={setDetailsOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content
            className="rb-bottom-sheet rbp-details-sheet"
            aria-label={t("Bus booking details", "बस बुकिंग विवरण")}
          >
            <div className="rb-sheet-head">
              <Dialog.Title>
                {t("Bus booking details", "बस बुकिंग विवरण")}
              </Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={t("Close", "बंद करें")}
                >
                  <X size={18} aria-hidden />
                </button>
              </Dialog.Close>
            </div>

            {discount > 0 && appliedCoupon && (
              <div className="rbp-deal-banner">
                <Sparkles size={14} aria-hidden />
                <span>
                  {t(
                    `deal applied · ${fare(discount)} saved`,
                    `ऑफ़र लागू · ${fare(discount)} की बचत`,
                  )}
                </span>
              </div>
            )}

            <div className="rbp-details-body">
              <section className="rbp-details-block">
                <div className="rbp-details-head-sm">
                  <strong>{t("Fare breakup", "किराया विवरण")}</strong>
                  <small className="muted">
                    {seats.length}{" "}
                    {seats.length === 1 ? t("Seat", "सीट") : t("Seats", "सीटें")}
                  </small>
                </div>
                {fareBreakupBlock}
              </section>

              <section className="rbp-details-block">
                <strong>{bus.CompanyName}</strong>
                <small className="muted">
                  {seats.length}{" "}
                  {seats.length === 1 ? t("Seat", "सीट") : t("Seats", "सीटें")} ·{" "}
                  {bus.BusTypeName}
                </small>
                <div className="rbp-summary-timeline">
                  <div className="rbp-tl-row">
                    <span className="rbp-tl-time-col">
                      <strong>{departureTime(boarding.PickupTime)}</strong>
                      <small className="muted">
                        {dateLabel(trip.journeyDate)}
                      </small>
                    </span>
                    <span className="rbp-tl-dot" aria-hidden />
                    <div className="rbp-tl-place">
                      <strong>{boarding.PickupName}</strong>
                      {(boarding.Address || boarding.Landmark) && (
                        <small className="muted">
                          {boarding.Address || boarding.Landmark}
                        </small>
                      )}
                    </div>
                  </div>
                  <div className="rbp-tl-row">
                    <span className="rbp-tl-time-col">
                      <strong>{departureTime(dropping.DropoffTime)}</strong>
                    </span>
                    <span className="rbp-tl-dot drop" aria-hidden />
                    <div className="rbp-tl-place">
                      <strong>{dropping.DropoffName}</strong>
                      {(dropping.Address || dropping.Landmark) && (
                        <small className="muted">
                          {dropping.Address || dropping.Landmark}
                        </small>
                      )}
                    </div>
                  </div>
                </div>
              </section>

              <section className="rbp-details-block">
                <strong>{t("Passengers", "यात्री")}</strong>
                <div className="rbp-pax-list">
                  {contactData.passengers.map((pax, idx) => (
                    <div
                      key={seats[idx]?.seat_no ?? idx}
                      className="rbp-pax-row"
                    >
                      <div>
                        <strong>{pax.name}</strong>
                        <small className="muted">
                          {pax.gender === "F" ? "FEMALE" : "MALE"} · {pax.age}{" "}
                          {t("years", "वर्ष")}
                        </small>
                      </div>
                      <span className="rbp-seat-no-tag">
                        {t("Seat No.", "सीट")} {seats[idx]?.seat_no}
                      </span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="rbp-details-block">
                <strong>
                  {t("Your ticket will be sent to", "आपका टिकट भेजा जाएगा")}
                </strong>
                <div className="rbp-contact-lines">
                  <span>{contactData.email}</span>
                  <span>+91 {contactData.phone}</span>
                </div>
              </section>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

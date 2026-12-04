import { useEffect, useState, useCallback, useRef } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import {
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Home,
  ShieldCheck,
  CreditCard,
  Ticket,
  Download,
  Copy,
  Check,
  MapPin,
  Clock,
  Bus,
  ArrowRight,
  User,
  Armchair,
  Receipt,
  PhoneCall,
  Sparkles,
  Lock,
  Loader2,
} from "lucide-react";
import paymentService from "../../services/paymentService";
import bookingService from "../../services/bookingService";
import BookingStepper from "../../components/BookingStepper/BookingStepper";
import { formatPointTime, getPointDayBadge } from "../../components/BoardingDroppingSelector/BoardingDroppingSelector";
import "./PaymentResult.css";

const BACKOFF_DELAYS = [2000, 3000, 4500, 6000, 8000];

function formatTripDate(dateStr) {
  if (!dateStr) return "Upcoming Journey";
  try {
    const parts = String(dateStr).split("T")[0].split("-");
    if (parts.length === 3 && parts[0].length === 4) {
      const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      return d.toLocaleDateString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      });
    }
    return String(dateStr);
  } catch {
    return String(dateStr);
  }
}

function getArrivalDateDisplay(dateStr, depTime, arrTime) {
  const baseFormatted = formatTripDate(dateStr);
  if (!dateStr) return baseFormatted;
  try {
    const parts = String(dateStr).split("T")[0].split("-");
    if (parts.length === 3 && parts[0].length === 4) {
      const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      const dep24 = formatPointTime(depTime);
      const arr24 = formatPointTime(arrTime);
      const [dh, dm] = dep24.split(":").map(Number);
      const [ah, am] = arr24.split(":").map(Number);
      if (!isNaN(dh) && !isNaN(ah) && ah * 60 + (am || 0) < dh * 60 + (dm || 0)) {
        d.setDate(d.getDate() + 1);
      }
      return d.toLocaleDateString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      });
    }
  } catch {
    // fallback
  }
  return baseFormatted;
}

function PaymentResult() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [step, setStep] = useState(1);
  const [statusNote, setStatusNote] = useState("Connecting to payment gateway...");
  const [isVerifying, setIsVerifying] = useState(true);
  const [resultStatus, setResultStatus] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);
  const [bookingData, setBookingData] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const isCancelledRef = useRef(false);

  const handleCopy = (text, type) => {
    if (!text) return;
    navigator.clipboard?.writeText(String(text));
    setCopiedId(type);
    setTimeout(() => setCopiedId(null), 2200);
  };

  const executeVerification = useCallback(async () => {
    isCancelledRef.current = false;
    setIsVerifying(true);
    setResultStatus(null);
    setErrorMessage(null);
    setStep(1);
    setStatusNote("Initiating transaction verification...");

    const checkoutStatus = searchParams.get("status")?.toUpperCase();
    if (checkoutStatus === "FAILED") {
      localStorage.removeItem("aibus_pending_payment");
      setIsVerifying(false);
      setResultStatus("FAILED");
      setErrorMessage(
        searchParams.get("reason") ||
          "Your payment was not completed. Please check your payment method before trying again."
      );
      return;
    }

    let bookingId = searchParams.get("bookingId");
    let merchantTxnId = searchParams.get("merchantTxnId") || searchParams.get("merchantOrderId");
    let gatewayOrderId = searchParams.get("gatewayOrderId") || searchParams.get("razorpay_order_id") || searchParams.get("orderId");
    let gatewayPaymentId = searchParams.get("gatewayPaymentId") || searchParams.get("razorpay_payment_id");
    let gatewaySignature = searchParams.get("gatewaySignature") || searchParams.get("razorpay_signature");

    if (!bookingId || !merchantTxnId) {
      try {
        const pendingRaw = localStorage.getItem("aibus_pending_payment");
        if (pendingRaw) {
          const pending = JSON.parse(pendingRaw);
          if (!bookingId) bookingId = pending.bookingId;
          if (!merchantTxnId) merchantTxnId = pending.merchantTxnId;
        }
      } catch {
        // Ignore read error
      }
    }

    if (!bookingId && !merchantTxnId) {
      setIsVerifying(false);
      setErrorMessage(
        "Missing transaction reference. If an amount was deducted, please check your bookings or contact support."
      );
      return;
    }

    try {
      await new Promise((resolve) => setTimeout(resolve, 800));
      if (isCancelledRef.current) return;

      setStep(2);
      setStatusNote("Verifying transaction status with Razorpay & banking partner...");

      let verifiedSuccess = false;
      let finalStatus = "PENDING";
      let lastError = null;
      let finalResponse = null;

      for (let i = 0; i < BACKOFF_DELAYS.length; i++) {
        if (isCancelledRef.current) return;

        try {
          const res = await paymentService.verifyPayment({
            bookingId,
            merchantTxnId,
            gatewayOrderId,
            gatewayPaymentId,
            gatewaySignature,
          });

          finalResponse = res;
          finalStatus = res?.status;

          if (res?.status === "SUCCESS") {
            verifiedSuccess = true;
            break;
          } else if (res?.status === "FAILED") {
            break;
          } else {
            setStatusNote(
              `Awaiting final confirmation from bank (attempt ${i + 1}/${BACKOFF_DELAYS.length})...`
            );
            await new Promise((r) => setTimeout(r, BACKOFF_DELAYS[i]));
          }
        } catch (err) {
          lastError = err;
          if (i < BACKOFF_DELAYS.length - 1) {
            await new Promise((r) => setTimeout(r, BACKOFF_DELAYS[i]));
          }
        }
      }

      if (isCancelledRef.current) return;

      if (verifiedSuccess) {
        setStep(3);
        setStatusNote("Payment confirmed! Your booking is complete.");

        const resolvedBooking = finalResponse?.booking || null;
        if (resolvedBooking) {
          const mapped = bookingService.mapBackendBooking
            ? bookingService.mapBackendBooking(resolvedBooking)
            : resolvedBooking;
          bookingService.saveGuestBooking(mapped);
          setBookingData(mapped);
        } else if (bookingId) {
          try {
            const fetched = await bookingService.getBookingById(bookingId);
            if (fetched) {
              setBookingData(fetched);
              bookingService.saveGuestBooking(fetched);
            }
          } catch {
            // Ignore prefetch error
          }
        }

        localStorage.removeItem("aibus_pending_payment");
        setResultStatus("SUCCESS");
        setIsVerifying(false);
      } else if (finalStatus === "FAILED") {
        localStorage.removeItem("aibus_pending_payment");
        setIsVerifying(false);
        setResultStatus("FAILED");
        setErrorMessage(
          "Your payment could not be confirmed. Check your bank or payment app before trying again. If you were charged, contact support with your booking details."
        );
      } else {
        setIsVerifying(false);
        setResultStatus("PENDING");
        setErrorMessage(
          lastError?.response?.data?.message ||
            "Payment confirmation is taking longer than expected. Check My Bookings before making another payment. If you were charged but the booking is not confirmed, contact support."
        );
      }
    } catch (err) {
      if (isCancelledRef.current) return;
      setIsVerifying(false);
      setResultStatus("PENDING");
      setErrorMessage(
        err.response?.data?.message ||
          "Payment could not be verified. Check My Bookings before making another payment. If you were charged but the booking is not confirmed, contact support."
      );
    }
  }, [searchParams]);

  useEffect(() => {
    executeVerification();
    return () => {
      isCancelledRef.current = true;
    };
  }, [executeVerification]);

  const effectiveBookingId =
    bookingData?.id ||
    bookingData?.bookingId ||
    searchParams.get("bookingId") ||
    "AIB-CONFIRMED";

  const pnrNumber =
    bookingData?.pnr ||
    bookingData?.pnrNumber ||
    bookingData?.providerPnrNo ||
    `PNR-${String(effectiveBookingId).slice(0, 8).toUpperCase()}`;

  const operatorName =
    bookingData?.bus?.operator ||
    bookingData?.operatorName ||
    "GDS Certified Partner";

  const busType =
    bookingData?.bus?.busType ||
    bookingData?.busType ||
    "AC Luxury Coach";

  const fromCity =
    bookingData?.bus?.from ||
    bookingData?.fromCityName ||
    bookingData?.from ||
    "Departure City";

  const toCity =
    bookingData?.bus?.to ||
    bookingData?.toCityName ||
    bookingData?.to ||
    "Arrival City";

  const departureTime = formatPointTime(
    bookingData?.bus?.departureTime ||
      bookingData?.pickupTime ||
      "21:30"
  );

  const arrivalTime = formatPointTime(
    bookingData?.bus?.arrivalTime ||
      bookingData?.dropoffTime ||
      "06:30"
  );

  const rawDate =
    bookingData?.bus?.date ||
    bookingData?.journeyDate ||
    new Date().toISOString().split("T")[0];

  const journeyDate = formatTripDate(rawDate);
  const arrivalDate = getArrivalDateDisplay(rawDate, departureTime, arrivalTime);

  const duration = bookingData?.bus?.duration || "Highway Express";

  const pickupPointName =
    bookingData?.bus?.pickupLocation ||
    bookingData?.pickupLocation ||
    `${fromCity} Main Boarding Point`;

  const dropoffPointName =
    bookingData?.bus?.dropoffLocation ||
    bookingData?.dropoffLocation ||
    `${toCity} Main Drop Point`;

  const pickupPointDate = getPointDayBadge(
    bookingData?.pickupTime || departureTime,
    rawDate,
    departureTime,
    false
  );
  const dropoffPointDate = getPointDayBadge(
    bookingData?.dropoffTime || arrivalTime,
    rawDate,
    departureTime,
    true
  );

  const seatsList = Array.isArray(bookingData?.seats)
    ? bookingData.seats.map((s) => (typeof s === "object" ? s.seatNo || s.seat_no || s.seat : s))
    : typeof bookingData?.seats === "string"
      ? bookingData.seats.split(",").map((s) => s.trim())
      : ["Confirmed"];

  const passengerName =
    bookingData?.traveller?.name ||
    bookingData?.contactName ||
    bookingData?.passengers?.[0]?.name ||
    "Traveler";

  const totalPaid = Number(
    bookingData?.totalAmount ||
      bookingData?.totalFare ||
      searchParams.get("amount") ||
      0
  );

  const baseFare = Number(
    bookingData?.baseFare ||
      (totalPaid > 10 ? totalPaid - 10 : totalPaid)
  );

  const tax = Number(
    bookingData?.serviceTax ??
      Math.max(0, totalPaid - baseFare)
  );

  const progressPercent = step === 1 ? 33 : step === 2 ? 68 : 100;

  return (
    <main className="payment-result-page">
      <div className="payment-result-container">
        <BookingStepper currentStep={4} />

        {isVerifying ? (
          /* ====================================================
             1. MODERN VERIFYING PAYMENT CARD
             ==================================================== */
          <section className="modern-verifying-shell" aria-live="polite">
            <div className="verifying-accent-bar" />

            <div className="verifying-top-badge">
              <span className="live-pulse-dot" />
              <span>LIVE BANK VERIFICATION</span>
            </div>

            <div className="verifying-hero-ring">
              <div className="verifying-orbit-ring" />
              <div className="verifying-core-circle">
                <CreditCard size={30} className="verifying-card-icon" />
              </div>
            </div>

            <h1 className="verifying-headline">Verifying Your Payment</h1>
            <p className="verifying-subnote">{statusNote}</p>

            {/* Smooth Progress Meter */}
            <div className="verifying-progress-wrap">
              <div className="verifying-progress-track">
                <div
                  className="verifying-progress-fill"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <span className="verifying-progress-pct">Step {step} of 3</span>
            </div>

            {/* Clean Step Cards */}
            <div className="verifying-steps-stack">
              <div className={`vstep-row ${step > 1 ? "done" : step === 1 ? "active" : "waiting"}`}>
                <div className="vstep-badge">
                  {step > 1 ? (
                    <CheckCircle2 size={18} />
                  ) : (
                    <Loader2 size={17} className="vstep-spin" />
                  )}
                </div>
                <div className="vstep-body">
                  <div className="vstep-title-row">
                    <strong>Payment Gateway Handshake</strong>
                    <span className="vstep-pill">{step > 1 ? "Done" : "In Progress"}</span>
                  </div>
                  <span>Razorpay encrypted transaction session initiated</span>
                </div>
              </div>

              <div className={`vstep-row ${step > 2 ? "done" : step === 2 ? "active" : "waiting"}`}>
                <div className="vstep-badge">
                  {step > 2 ? (
                    <CheckCircle2 size={18} />
                  ) : step === 2 ? (
                    <Loader2 size={17} className="vstep-spin" />
                  ) : (
                    <span className="vstep-dot" />
                  )}
                </div>
                <div className="vstep-body">
                  <div className="vstep-title-row">
                    <strong>Bank & Settlement Verification</strong>
                    <span className="vstep-pill">
                      {step > 2 ? "Done" : step === 2 ? "Verifying" : "Queued"}
                    </span>
                  </div>
                  <span>Validating payment signature and settlement status</span>
                </div>
              </div>

              <div className={`vstep-row ${step >= 3 ? "active" : "waiting"}`}>
                <div className="vstep-badge">
                  {step >= 3 ? (
                    <Loader2 size={17} className="vstep-spin" />
                  ) : (
                    <span className="vstep-dot" />
                  )}
                </div>
                <div className="vstep-body">
                  <div className="vstep-title-row">
                    <strong>Issuing Confirmed E-Ticket</strong>
                    <span className="vstep-pill">{step >= 3 ? "Generating" : "Next"}</span>
                  </div>
                  <span>Allocating official PNR and digital boarding pass</span>
                </div>
              </div>
            </div>

            <div className="verifying-security-banner">
              <Lock size={15} className="sec-lock-icon" />
              <span>
                <strong>256-Bit SSL Protected:</strong> Please do not refresh or close this tab while we finalize your ticket.
              </span>
            </div>
          </section>
        ) : resultStatus === "SUCCESS" ? (
          /* ====================================================
             2. MODERN CONFIRMATION HUB
             ==================================================== */
          <div className="payment-success-hub">
            <header className="success-hero-banner">
              <div className="celebration-badge-wrap">
                <div className="celebration-glow-ring" />
                <div className="celebration-check-icon">
                  <CheckCircle2 size={42} />
                </div>
              </div>

              <div className="hero-text-content">
                <div className="guaranteed-status-pill">
                  <ShieldCheck size={13} />
                  <span>100% Guaranteed Booking</span>
                </div>
                <h1 className="success-headline">Payment Successful!</h1>
                <p className="success-subheading">
                  Your seat reservation is confirmed. Official e-ticket and tracking updates have been dispatched via SMS & WhatsApp.
                </p>
              </div>

              <div className="reference-badges-row">
                <div
                  className="ref-pill"
                  title="Click to copy PNR Number"
                  onClick={() => handleCopy(pnrNumber, "pnr")}
                >
                  <span className="ref-pill-label">PNR NUMBER</span>
                  <strong className="ref-pill-value">{pnrNumber}</strong>
                  <button type="button" className="ref-copy-btn" aria-label="Copy PNR">
                    {copiedId === "pnr" ? <Check size={12} className="copy-ok" /> : <Copy size={12} />}
                  </button>
                  {copiedId === "pnr" && <span className="copy-toast">Copied!</span>}
                </div>

                <div
                  className="ref-pill"
                  title="Click to copy Booking ID"
                  onClick={() => handleCopy(effectiveBookingId, "bookingId")}
                >
                  <span className="ref-pill-label">BOOKING ID</span>
                  <strong className="ref-pill-value">
                    {String(effectiveBookingId).length > 18
                      ? `${String(effectiveBookingId).slice(0, 14)}...`
                      : effectiveBookingId}
                  </strong>
                  <button type="button" className="ref-copy-btn" aria-label="Copy Booking ID">
                    {copiedId === "bookingId" ? <Check size={12} className="copy-ok" /> : <Copy size={12} />}
                  </button>
                  {copiedId === "bookingId" && <span className="copy-toast">Copied!</span>}
                </div>
              </div>
            </header>

            <section className="confirmed-ticket-card">
              <div className="card-operator-header">
                <div className="operator-branding">
                  <div className="operator-initials-badge">
                    {operatorName.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div className="operator-title-line">
                      <h2 className="operator-name-heading">{operatorName}</h2>
                      <span className="certified-partner-pill">
                        <ShieldCheck size={12} />
                        <span>Verified Partner</span>
                      </span>
                    </div>
                    <span className="bus-coach-badge">{busType}</span>
                  </div>
                </div>

                <div className="confirmed-status-tag">
                  <span className="live-dot" />
                  <span>CONFIRMED</span>
                </div>
              </div>

              <div className="route-timeline-grid">
                <div className="station-node departure">
                  <span className="node-time-big">{departureTime}</span>
                  <div className="node-city-wrap">
                    <MapPin size={13} className="pin-icon departure" />
                    <span className="node-city-title">{fromCity}</span>
                  </div>
                  <span className="node-point-desc" title={pickupPointName}>
                    {pickupPointName}{pickupPointDate ? ` • ${pickupPointDate}` : ""}
                  </span>
                  <span className="node-date-tag">{journeyDate}</span>
                </div>

                <div className="transit-track-col">
                  <span className="transit-duration-tag">
                    <Clock size={11} />
                    <span>{duration}</span>
                  </span>
                  <div className="transit-track-line">
                    <div className="pulse-point" />
                    <div className="bus-glyph-wrap">
                      <Bus size={15} />
                    </div>
                    <div className="pulse-point" />
                  </div>
                  <span className="transit-mode-label">Direct Service</span>
                </div>

                <div className="station-node arrival">
                  <span className="node-time-big">{arrivalTime}</span>
                  <div className="node-city-wrap">
                    <MapPin size={13} className="pin-icon arrival" />
                    <span className="node-city-title">{toCity}</span>
                  </div>
                  <span className="node-point-desc" title={dropoffPointName}>
                    {dropoffPointName}{dropoffPointDate ? ` • ${dropoffPointDate}` : ""}
                  </span>
                  <span className="node-date-tag">{arrivalDate}</span>
                </div>
              </div>

              <div className="booking-summary-strip">
                <div className="strip-cell">
                  <span className="strip-label">
                    <User size={12} />
                    <span>PASSENGER</span>
                  </span>
                  <strong className="strip-value">{passengerName}</strong>
                  <span className="strip-subnote">Primary Traveler</span>
                </div>

                <div className="strip-cell">
                  <span className="strip-label">
                    <Armchair size={12} />
                    <span>SEAT BERTH(S)</span>
                  </span>
                  <div className="confirmed-seats-pills">
                    {seatsList.map((s, idx) => (
                      <span key={idx} className="seat-badge-pill">
                        Seat {s}
                      </span>
                    ))}
                  </div>
                  <span className="strip-subnote">Confirmed Reservation</span>
                </div>

                {totalPaid > 0 && (
                  <div className="strip-cell fare-cell">
                    <span className="strip-label">
                      <Receipt size={12} />
                      <span>TOTAL PAID</span>
                    </span>
                    <strong className="strip-value fare-value">₹{totalPaid}</strong>
                    <span className="strip-subnote">
                      {tax > 0 ? `Base ₹${baseFare} + ₹${tax} Tax` : "All Taxes Included"}
                    </span>
                  </div>
                )}
              </div>

              <div className="travel-essentials-row">
                <div className="essential-item">
                  <Sparkles size={14} className="essential-icon gold" />
                  <span><strong>M-Ticket:</strong> Show this confirmation or PDF to conductor</span>
                </div>
                <div className="essential-item">
                  <Clock size={14} className="essential-icon blue" />
                  <span><strong>Reporting Time:</strong> Arrive 15 mins prior to departure</span>
                </div>
                <div className="essential-item">
                  <PhoneCall size={14} className="essential-icon green" />
                  <span><strong>24x7 Help:</strong> 040-61656789 or chat at aibus.in</span>
                </div>
              </div>

              <div className="confirmation-action-buttons">
                <button
                  type="button"
                  className="hub-cta-btn primary-download"
                  onClick={() => navigate(`/booking-details?bookingId=${effectiveBookingId}`)}
                >
                  <Download size={16} />
                  <span>Download E-Ticket (PDF)</span>
                </button>

                <button
                  type="button"
                  className="hub-cta-btn secondary-view"
                  onClick={() => navigate(`/booking-details?bookingId=${effectiveBookingId}`)}
                >
                  <Ticket size={16} />
                  <span>View Ticket Details</span>
                </button>

                <button
                  type="button"
                  className="hub-cta-btn outline-bookings"
                  onClick={() => navigate("/my-bookings", { replace: true })}
                >
                  <Bus size={15} />
                  <span>Go to My Bookings</span>
                </button>
              </div>

              <div className="bottom-home-link-wrap">
                <button
                  type="button"
                  className="subtle-home-btn"
                  onClick={() => navigate("/", { replace: true })}
                >
                  <Home size={14} />
                  <span>Book Another Journey or Return Home</span>
                  <ArrowRight size={13} />
                </button>
              </div>
            </section>
          </div>
        ) : (
          /* ====================================================
             3. FAILED / UNCONFIRMED STATE VIEW
             ==================================================== */
          <div className="payment-result-card failed-card">
            <div className="result-alert-box">
              <div className="result-icon-circle warning">
                <AlertCircle size={44} />
              </div>

              <h1 className="payment-result-title">
                {resultStatus === "FAILED" ? "Payment Not Completed" : "Payment Status Unconfirmed"}
              </h1>
              <p className="payment-result-desc">{errorMessage}</p>

              <div className="result-guarantee-card">
                <ShieldCheck size={22} className="guarantee-shield" />
                <div className="guarantee-text">
                  <strong>Your Money Is Safe</strong>
                  <span>
                    If any amount was deducted from your bank or wallet, it will automatically refund within 3–5 business days as per RBI guidelines.
                  </span>
                </div>
              </div>

              <div className="result-actions-group">
                <button
                  type="button"
                  className="result-btn primary"
                  onClick={() => executeVerification()}
                >
                  <RefreshCw size={16} />
                  <span>Check Payment Status Again</span>
                </button>

                <button
                  type="button"
                  className="result-btn secondary"
                  onClick={() => navigate("/my-bookings", { replace: true })}
                >
                  <Ticket size={16} />
                  <span>Check My Bookings</span>
                </button>

                <button
                  type="button"
                  className="result-btn text"
                  onClick={() => navigate("/", { replace: true })}
                >
                  <Home size={15} />
                  <span>Return to Home</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

export default PaymentResult;

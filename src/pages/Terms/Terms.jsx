import { useNavigate } from "react-router-dom";
import {
  ShieldCheck,
  FileText,
  Clock,
  CreditCard,
  RefreshCw,
  AlertTriangle,
  PhoneCall,
  ArrowLeft,
  Bus,
  Scale,
} from "lucide-react";
import "./Terms.css";

const SECTIONS = [
  {
    id: "role",
    icon: Bus,
    title: "1. Role of AiBus & Platform Scope",
    points: [
      "AiBus (accessible at https://aibus.in) is an online bus ticketing platform operated by WorknAi Technologies Ltd.",
      "AiBus acts solely as a booking facilitator between passengers and verified bus operators/GDS partners. Bus schedules, seat inventory, amenities, and route operations are managed directly by the respective bus operators.",
      "By accessing aibus.in or completing a ticket booking, you agree to be bound by these Terms and Conditions as well as the specific operator policies displayed during checkout.",
    ],
  },
  {
    id: "boarding",
    icon: Clock,
    title: "2. Booking, Reporting & Boarding Guidelines",
    points: [
      "The arrival and departure times mentioned on the e-ticket are tentative timings and may vary due to traffic, weather, or operational conditions.",
      "Passengers are requested to arrive at the designated boarding point at least 15 minutes before the scheduled departure time.",
      "Passengers must carry a valid government-issued photo ID (Aadhaar, PAN, Passport, Driving Licence, or Voter ID) along with their digital M-Ticket or printed PDF copy.",
      "Boarding may be denied by the bus operator if passenger details do not match the valid ID or if the passenger fails to report on time.",
    ],
  },
  {
    id: "payments",
    icon: CreditCard,
    title: "3. Fares, Taxes & Payment Terms",
    points: [
      "Ticket fares include base fare and applicable bus partner GST or service taxes as shown in the fare breakdown prior to payment.",
      "Payments are processed securely via authorized payment gateways (UPI, Cards, NetBanking, Wallets). Never share OTPs or PINs with anyone.",
      "In case an amount is debited from your bank/wallet without ticket confirmation, the unconfirmed transaction is automatically refunded to the original payment source within 3–5 business days as per RBI guidelines.",
    ],
  },
  {
    id: "cancellation",
    icon: RefreshCw,
    title: "4. Cancellation & Refund Policy",
    points: [
      "Cancellation charges depend on the bus operator's cancellation slab and the time remaining before scheduled departure, as shown on your ticket and in the Cancellation Policy.",
      "Cancellation charges are calculated on the Original Fare and not on the Discounted Fare.",
      "An additional cancellation charge of Rs. 15 per seat may apply where specified on the ticket.",
      "If a bus service is cancelled by the operator, for tickets booked through AiBus, the eligible refund amount is transferred back to the passenger's Credit/Debit card or Bank Account used for booking.",
    ],
  },
  {
    id: "liability",
    icon: AlertTriangle,
    title: "5. Operator Responsibility & Liability",
    points: [
      "AiBus (WorknAi Technologies Ltd.) is not responsible for any accidents, injuries, or loss/theft of passenger baggage or personal belongings during transit.",
      "AiBus is not liable for delays, route diversions, or inconvenience caused by vehicle breakdown, traffic congestion, weather, or any force majeure events beyond the control of AiBus.",
      "Bus operators reserve the right to change seat numbers or vehicle type in case of unforeseen operational requirements.",
    ],
  },
  {
    id: "grievance",
    icon: PhoneCall,
    title: "6. Customer Support & Grievances",
    points: [
      "Any complaints or grievances related to your journey must be reported within 7 days (one week) from the date of journey.",
      "If the bus operator is unreachable at the boarding point, please contact AiBus Customer Support at 040-61656789 or chat with us at https://aibus.in.",
      "All disputes are subject to the applicable laws of India and the jurisdiction of competent courts.",
    ],
  },
];

function Terms() {
  const navigate = useNavigate();

  return (
    <main className="terms-page">
      <div className="terms-container">
        <div className="terms-top-bar">
          <button
            type="button"
            className="terms-back-btn"
            onClick={() => navigate(-1)}
          >
            <ArrowLeft size={16} />
            <span>Back</span>
          </button>
          <span className="terms-domain-pill">aibus.in • Official Legal Terms</span>
        </div>

        {/* Hero Banner */}
        <header className="terms-hero-card">
          <div className="terms-hero-badge">
            <Scale size={14} />
            <span>WorknAi Technologies Ltd.</span>
          </div>
          <h1 className="terms-hero-title">Terms & Conditions</h1>
          <p className="terms-hero-subtitle">
            Please read these terms carefully before booking your bus journey on{" "}
            <strong>aibus.in</strong>. These guidelines govern ticket reservations, boarding, cancellations, and passenger support.
          </p>
          <div className="terms-hero-meta">
            <span>
              <FileText size={14} /> Effective for all bookings on aibus.in
            </span>
            <span>
              <ShieldCheck size={14} /> 24x7 Support: 040-61656789
            </span>
          </div>
        </header>

        {/* Sections Grid */}
        <div className="terms-sections-list">
          {SECTIONS.map((sec) => {
            const Icon = sec.icon;
            return (
              <section key={sec.id} id={sec.id} className="terms-section-card">
                <div className="terms-section-head">
                  <div className="terms-section-icon">
                    <Icon size={18} />
                  </div>
                  <h2>{sec.title}</h2>
                </div>
                <ul className="terms-section-points">
                  {sec.points.map((pt, idx) => (
                    <li key={idx}>{pt}</li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>

        {/* Footer Legal Box */}
        <footer className="terms-legal-footer">
          <p>
            Need help with an active booking or cancellation? Visit our{" "}
            <button
              type="button"
              className="terms-inline-link"
              onClick={() => navigate("/cancellation-policy")}
            >
              Cancellation & Refund Policy
            </button>{" "}
            or reach out at <strong>040-61656789</strong>.
          </p>
          <span className="terms-copyright">
            Copyright © WorknAi Technologies Ltd. (aibus.in). All Rights Reserved.
          </span>
        </footer>
      </div>
    </main>
  );
}

export default Terms;


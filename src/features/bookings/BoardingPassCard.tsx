"use client";
import { Check, Copy, Ticket } from "lucide-react";
import { useText } from "@/src/components/providers";
import { fare } from "@/src/features/journey";
import { Stops } from "@/src/features/ticket-view";
import { formatBusType, statusLabel, statusTone, type Trip } from "./utils";

export function BoardingPassCard({
  trip,
  copiedField,
  onCopy,
}: {
  trip: Trip;
  copiedField: string | null;
  onCopy: (label: string, val: string) => void;
}) {
  const t = useText();
  const pnr = trip.ticket?.pnrNumber || trip.providerPnrNo;
  const ticketNo = trip.ticket?.ticketNumber || trip.providerTicketNo;
  const seatCount = trip.passengers?.length || trip.seats?.length || 0;
  const walletUsed = Number(trip.walletAmount ?? 0);
  const cashfreePaid = Math.max(0, Number(trip.totalFare) - walletUsed);
  const cancelledSeatSet = new Set(
    (trip.seats ?? []).filter((s) => s.cancelledAt).map((s) => s.seatNo),
  );

  return (
    <article className="rb-boarding-pass rbb-pass">
      <div className="rb-bp-dark rbb-pass-dark">
        <div className="rb-bp-top rbb-pass-top-bar">
          <span className="rb-bp-tag">
            <Ticket size={14} aria-hidden />
            {trip.bookingNumber}
          </span>
          <span
            className="status-pill"
            data-status={trip.status}
            data-tone={statusTone(trip.status)}
          >
            {statusLabel(trip.status)}
          </span>
        </div>
        <Stops trip={trip} />
      </div>

      <div className="rb-bp-stub rbb-pass-stub stack">
        <div className="rbb-pass-operator">
          <strong>{trip.operatorName}</strong>
          <p className="muted">
            {formatBusType(trip.busType)}
            {seatCount > 0
              ? ` · ${seatCount} ${seatCount === 1 ? t("Seat", "सीट") : t("Seats", "सीटें")}`
              : ""}
          </p>
        </div>

        {trip.passengers && trip.passengers.length > 0 ? (
          <div className="stack">
            {trip.passengers.map((p) => {
              const isSeatCancelled = cancelledSeatSet.has(p.seatNo);
              return (
                <div key={p.seatNo} className="rb-bp-pax-row">
                  <span>
                    <strong
                      className={isSeatCancelled ? "rbb-strike" : undefined}
                    >
                      {p.name}
                    </strong>{" "}
                    <span className="muted">
                      ·{" "}
                      {p.gender === "F"
                        ? "Female"
                        : p.gender === "M"
                          ? "Male"
                          : p.gender}
                      , {p.age}y
                    </span>
                  </span>
                  <span
                    className={
                      isSeatCancelled
                        ? "rbb-seat-pill cancelled"
                        : "rbb-seat-pill"
                    }
                  >
                    {p.seatNo}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          !!trip.seats?.length && (
            <div className="rb-chip-wrap">
              {trip.seats.map((seat) => (
                <span key={seat.seatNo} className="rbb-seat-pill">
                  {t("Seat", "सीट")} {seat.seatNo}
                </span>
              ))}
            </div>
          )
        )}

        <div className="rb-bp-divider rbb-pass-divider" aria-hidden />

        {(ticketNo || pnr) && (
          <div className="rbb-pass-meta-rows">
            {ticketNo && (
              <div className="rbb-pass-meta-row">
                <span className="muted">{t("Ticket #", "टिकट #")}</span>
                <div className="rbb-pass-meta-val">
                  <button
                    type="button"
                    className="ab-copy-mini"
                    onClick={() => onCopy("Ticket #", ticketNo)}
                    aria-label={t("Copy ticket number", "टिकट नंबर कॉपी करें")}
                  >
                    {copiedField === "Ticket #" ? (
                      <Check size={12} />
                    ) : (
                      <Copy size={12} />
                    )}
                  </button>
                  <strong>{ticketNo}</strong>
                </div>
              </div>
            )}
            {pnr && (
              <div className="rbb-pass-meta-row">
                <span className="muted">{t("PNR #", "पीएनआर #")}</span>
                <div className="rbb-pass-meta-val">
                  <button
                    type="button"
                    className="ab-copy-mini"
                    onClick={() => onCopy("PNR", pnr)}
                    aria-label={t("Copy PNR", "पीएनआर कॉपी करें")}
                  >
                    {copiedField === "PNR" ? (
                      <Check size={12} />
                    ) : (
                      <Copy size={12} />
                    )}
                  </button>
                  <strong>PNR {pnr}</strong>
                </div>
              </div>
            )}
          </div>
        )}

        {(trip.contactEmail || trip.contactPhone) && (
          <div className="ab-bp-contact-row">
            <small className="muted">
              {t("Booking contact", "संपर्क विवरण")}
            </small>
            <small>
              {[trip.contactEmail, trip.contactPhone]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </div>
        )}

        <div className="rb-fare-summary-box">
          {Number(trip.baseFare ?? 0) > 0 && (
            <div className="rb-fare-line">
              <span>{t("Base fare", "मूल किराया")}</span>
              <span>{fare(trip.baseFare ?? 0)}</span>
            </div>
          )}
          {Number(trip.serviceTax ?? 0) > 0 && (
            <div className="rb-fare-line">
              <span>{t("Taxes & operator GST", "कर और जीएसटी")}</span>
              <span>{fare(trip.serviceTax ?? 0)}</span>
            </div>
          )}
          {Number(trip.convenienceFee ?? 0) > 0 && (
            <div className="rb-fare-line">
              <span>{t("Convenience fee", "सुविधा शुल्क")}</span>
              <span>{fare(trip.convenienceFee ?? 0)}</span>
            </div>
          )}
          {Number(trip.discountAmount ?? 0) > 0 && (
            <div className="rb-fare-line green">
              <span>{t("Coupon savings", "कूपन बचत")}</span>
              <span>-{fare(trip.discountAmount ?? 0)}</span>
            </div>
          )}
          {walletUsed > 0 && (
            <div className="rb-fare-line">
              <span>{t("Paid via AiBus Wallet", "AiBus वॉलेट से भुगतान")}</span>
              <span>{fare(walletUsed)}</span>
            </div>
          )}
          {cashfreePaid > 0 && (
            <div className="rb-fare-line">
              <span>{t("Paid via Cashfree", "Cashfree से भुगतान")}</span>
              <span>{fare(cashfreePaid)}</span>
            </div>
          )}
          <div className="rb-fare-line total">
            <strong>{t("Fare", "कुल किराया")}</strong>
            <strong>{fare(trip.totalFare)}</strong>
          </div>
        </div>
      </div>
    </article>
  );
}

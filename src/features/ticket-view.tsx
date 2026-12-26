"use client";

import * as Dialog from "@radix-ui/react-dialog";
import {
  ArrowDownRight,
  ArrowUpRight,
  BusFront,
  CalendarPlus,
  Clock,
  MapPin,
  Phone,
  Share2,
  X,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import type { z } from "zod";
import type { booking } from "@/src/api/contracts";
import { useText, useToast } from "@/src/components/providers";
import {
  computeTripDuration,
  formatReportingTime,
  resolveDropoffDate,
} from "@/src/features/bookings/utils";
import { departureTime, shortDateLabel, travelDay } from "./journey";
import { tripCalendar } from "./trip-tools";

type Trip = z.infer<typeof booking>;

export function Stops({ trip }: { trip: Trip }) {
  const t = useText();
  const duration = computeTripDuration(
    trip.pickupTime,
    trip.dropoffTime,
    trip.journeyDate,
  );
  const pickupDate = travelDay(trip.pickupTime || "") || trip.journeyDate;
  const dropoffDate =
    travelDay(trip.dropoffTime || "") ||
    resolveDropoffDate(trip.journeyDate, trip.pickupTime, trip.dropoffTime);

  return (
    <div className="rbb-pass-timeline">
      <div className="rbb-pass-stop">
        <div className="rbb-pass-stop-left">
          <span className="rbb-pass-node" aria-hidden>
            <ArrowUpRight size={13} />
          </span>
          <div>
            <strong>{trip.fromCityName}</strong>
            <span>{trip.pickupLocation || trip.fromCityName}</span>
          </div>
        </div>
        <div className="rbb-pass-stop-time">
          <strong>
            {trip.pickupTime ? departureTime(trip.pickupTime) : "—"}
          </strong>
          <span>{pickupDate ? shortDateLabel(pickupDate) : ""}</span>
        </div>
      </div>

      <div className="rbb-pass-connector" aria-hidden="true" />

      <div className="pass-duration">
        <BusFront aria-hidden size={16} />
        <span>
          {duration ||
            (trip.status === "CONFIRMED"
              ? t("Trip details", "यात्रा विवरण")
              : trip.status.replace(/_/g, " ").toLowerCase())}
        </span>
      </div>

      <div className="rbb-pass-connector" aria-hidden="true" />

      <div className="rbb-pass-stop">
        <div className="rbb-pass-stop-left">
          <span className="rbb-pass-node" aria-hidden>
            <ArrowDownRight size={13} />
          </span>
          <div>
            <strong>{trip.toCityName}</strong>
            <span>{trip.dropoffLocation || trip.toCityName}</span>
          </div>
        </div>
        <div className="rbb-pass-stop-time">
          <strong>
            {trip.dropoffTime ? departureTime(trip.dropoffTime) : "—"}
          </strong>
          <span>{dropoffDate ? shortDateLabel(dropoffDate) : ""}</span>
        </div>
      </div>
    </div>
  );
}

export function Boarding({ trip }: { trip: Trip }) {
  const t = useText();
  const boardingPlace = [trip.pickupLocation, trip.fromCityName]
    .filter(Boolean)
    .join(", ");
  const droppingPlace = [trip.dropoffLocation, trip.toCityName]
    .filter(Boolean)
    .join(", ");
  const pickupDate = travelDay(trip.pickupTime || "") || trip.journeyDate;
  const dropoffDate =
    travelDay(trip.dropoffTime || "") ||
    resolveDropoffDate(trip.journeyDate, trip.pickupTime, trip.dropoffTime);
  const reportingTime = formatReportingTime(trip.pickupTime);

  return (
    <div className="stack trip-enter">
      <section className="panel padded stack">
        <div className="rbb-stop-card-head">
          <span className="rbb-stop-badge pickup">
            {t("Boarding point", "बोर्डिंग पॉइंट")}
          </span>
          {trip.pickupTime && (
            <strong>
              {shortDateLabel(pickupDate)} · {departureTime(trip.pickupTime)}
            </strong>
          )}
        </div>
        <strong className="rbb-stop-name">{boardingPlace}</strong>
        {trip.pickupSnapshot?.address && (
          <p className="muted rbb-stop-detail">{trip.pickupSnapshot.address}</p>
        )}
        {trip.pickupSnapshot?.landmark && (
          <p className="muted rbb-stop-detail">
            {t("Landmark:", "लैंडमार्क:")} {trip.pickupSnapshot.landmark}
          </p>
        )}
        {reportingTime && (
          <p className="rbb-reporting-note">
            <Clock size={14} aria-hidden />
            <span>
              {t(
                `Reporting time: ${reportingTime} (15 mins prior to departure)`,
                `रिपोर्टिंग समय: ${reportingTime} (प्रस्थान से 15 मिनट पहले)`,
              )}
            </span>
          </p>
        )}
        <div className="rb-action-btns">
          <a
            className="button secondary pill-btn"
            target="_blank"
            rel="noreferrer"
            href={
              "https://www.google.com/maps/search/?api=1&query=" +
              encodeURIComponent(boardingPlace)
            }
          >
            <MapPin size={16} aria-hidden />
            {t("Find on map", "नक्शे पर देखें")}
          </a>
          {trip.pickupSnapshot?.contact && (
            <a
              className="button secondary pill-btn"
              href={`tel:${trip.pickupSnapshot.contact}`}
            >
              <Phone size={15} aria-hidden />
              {trip.pickupSnapshot.contact}
            </a>
          )}
        </div>
      </section>

      {(trip.dropoffLocation || trip.dropoffTime || trip.dropoffSnapshot) && (
        <section className="panel padded stack">
          <div className="rbb-stop-card-head">
            <span className="rbb-stop-badge dropoff">
              {t("Dropping point", "ड्रॉपिंग पॉइंट")}
            </span>
            {trip.dropoffTime && (
              <strong>
                {shortDateLabel(dropoffDate)} ·{" "}
                {departureTime(trip.dropoffTime)}
              </strong>
            )}
          </div>
          <strong className="rbb-stop-name">{droppingPlace}</strong>
          {trip.dropoffSnapshot?.address && (
            <p className="muted rbb-stop-detail">
              {trip.dropoffSnapshot.address}
            </p>
          )}
          {trip.dropoffSnapshot?.landmark && (
            <p className="muted rbb-stop-detail">
              {t("Landmark:", "लैंडमार्क:")} {trip.dropoffSnapshot.landmark}
            </p>
          )}
          <div className="rb-action-btns">
            <a
              className="button secondary pill-btn"
              target="_blank"
              rel="noreferrer"
              href={
                "https://www.google.com/maps/search/?api=1&query=" +
                encodeURIComponent(droppingPlace)
              }
            >
              <MapPin size={16} aria-hidden />
              {t("View drop point on map", "ड्रॉप पॉइंट नक्शे पर देखें")}
            </a>
            {trip.dropoffSnapshot?.contact && (
              <a
                className="button secondary pill-btn"
                href={`tel:${trip.dropoffSnapshot.contact}`}
              >
                <Phone size={15} aria-hidden />
                {trip.dropoffSnapshot.contact}
              </a>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

export function TicketActions({
  trip,
  children,
}: {
  trip: Trip;
  children: ReactNode;
}) {
  const t = useText();
  const showToast = useToast((s) => s.show);
  const [fallback, setFallback] = useState("");
  const calendar = tripCalendar(trip);

  async function share() {
    const text = [
      trip.operatorName,
      `${trip.fromCityName} → ${trip.toCityName}`,
      trip.pickupTime || trip.journeyDate,
      trip.pickupLocation,
      trip.ticket?.ticketNumber || trip.providerTicketNo,
      "PNR " + (trip.ticket?.pnrNumber || trip.providerPnrNo || "—"),
      trip.seats?.map((s) => s.seatNo).join(", "),
    ]
      .filter(Boolean)
      .join("\n");
    try {
      if (navigator.share) await navigator.share({ title: "AiBus", text });
      else {
        await navigator.clipboard.writeText(text);
        showToast(t("Ticket copied", "टिकट कॉपी हुआ"));
      }
    } catch (e) {
      if (!(e instanceof Error && e.name === "AbortError")) setFallback(text);
    }
  }

  return (
    <>
      <Dialog.Root>
        <Dialog.Trigger className="button secondary pill-btn">
          <Share2 size={17} aria-hidden />
          {t("View ticket details", "टिकट विवरण देखें")}
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay rbb-ticket-overlay" />
          <Dialog.Content
            className="confirm-dialog ticket-dialog stack"
            aria-describedby={undefined}
          >
            <div className="rb-bp-top">
              <Dialog.Title>{t("Ticket details", "टिकट विवरण")}</Dialog.Title>
              <Dialog.Close
                className="icon-button"
                aria-label={t("Close ticket", "बंद करें")}
              >
                <X size={18} aria-hidden />
              </Dialog.Close>
            </div>
            {children}
            {fallback && (
              <textarea
                readOnly
                aria-label={t("Copy ticket", "टिकट कॉपी करें")}
                value={fallback}
                onFocus={(e) => e.target.select()}
              />
            )}
            <button
              type="button"
              className="button primary pill-btn"
              onClick={share}
            >
              <Share2 size={17} aria-hidden />
              {t("Share your ticket", "टिकट साझा करें")}
            </button>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      {calendar && (
        <a
          className="button secondary pill-btn"
          download="aibus-trip.ics"
          href={
            "data:text/calendar;charset=utf-8," + encodeURIComponent(calendar)
          }
        >
          <CalendarPlus size={17} aria-hidden />
          {t("Add trip to calendar", "कैलेंडर में जोड़ें")}
        </a>
      )}
    </>
  );
}

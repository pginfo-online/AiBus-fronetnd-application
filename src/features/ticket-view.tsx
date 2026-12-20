"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { BusFront, CalendarPlus, MapPin, Share2, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { z } from "zod";
import type { booking } from "@/src/api/contracts";
import { useText, useToast } from "@/src/components/providers";
import {
  departureTime,
  formatDuration,
  shortDateLabel,
  travelDay,
} from "./journey";
import { tripCalendar } from "./trip-tools";

type Trip = z.infer<typeof booking>;

export function Stops({ trip }: { trip: Trip }) {
  const duration = formatDuration(
    trip.pickupTime || "",
    trip.dropoffTime || "",
  );
  function stop(
    city: string,
    place?: string | null,
    time?: string | null,
    fallback?: string,
  ) {
    const date = travelDay(time || "") || fallback;
    return (
      <div className="pass-stop">
        <div>
          <strong>{city}</strong>
          <span>{place}</span>
        </div>
        <div>
          <strong>{time && departureTime(time)}</strong>
          <span>{date && shortDateLabel(date)}</span>
        </div>
      </div>
    );
  }
  return (
    <>
      {stop(
        trip.fromCityName,
        trip.pickupLocation,
        trip.pickupTime,
        trip.journeyDate,
      )}
      <div className="pass-duration">
        <BusFront aria-hidden size={17} />
        {duration}
      </div>
      {stop(trip.toCityName, trip.dropoffLocation, trip.dropoffTime)}
    </>
  );
}

export function Boarding({ trip }: { trip: Trip }) {
  const t = useText();
  const place = [trip.pickupLocation, trip.fromCityName]
    .filter(Boolean)
    .join(", ");
  return (
    <section className="panel padded stack trip-enter">
      <h2>{t("Boarding point", "बोर्डिंग पॉइंट")}</h2>
      <strong>{place}</strong>
      {trip.pickupSnapshot?.address && <p>{trip.pickupSnapshot.address}</p>}
      {trip.pickupSnapshot?.landmark && <p>{trip.pickupSnapshot.landmark}</p>}
      <p>
        {shortDateLabel(travelDay(trip.pickupTime || "") || trip.journeyDate)} ·{" "}
        {departureTime(trip.pickupTime || "")}
      </p>
      <a
        className="button secondary pill-btn"
        target="_blank"
        rel="noreferrer"
        href={
          "https://www.google.com/maps/search/?api=1&query=" +
          encodeURIComponent(place)
        }
      >
        <MapPin size={17} />
        {t("Find on map", "नक्शे पर देखें")}
      </a>
    </section>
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
      trip.fromCityName + " → " + trip.toCityName,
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
          <Share2 size={17} />
          {t("View ticket details", "टिकट विवरण देखें")}
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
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
                <X />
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
              <Share2 size={17} />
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
          <CalendarPlus size={17} />
          {t("Add trip to calendar", "कैलेंडर में जोड़ें")}
        </a>
      )}
    </>
  );
}

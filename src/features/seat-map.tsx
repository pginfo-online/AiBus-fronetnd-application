"use client";
import { useState } from "react";
import { Armchair, Check, Disc, User } from "lucide-react";
import type { Seat } from "@/src/api/contracts";
import { usePreferences, useText } from "@/src/components/providers";
import { available, displaySeatFare, fare } from "./journey";

function GenderSilhouette({ kind }: { kind: "F" | "M" }) {
  return (
    <span
      className={
        kind === "F" ? "rb-seat-gender-icon women" : "rb-seat-gender-icon men"
      }
      aria-hidden
    >
      <User size={13} strokeWidth={2.3} />
    </span>
  );
}

export function SeatMap({
  seats,
  selected,
  toggle,
}: {
  seats: Seat[];
  selected: Seat[];
  uniqFares?: number[];
  toggle: (seat: Seat) => void;
}) {
  const t = useText();
  const womenOnly = usePreferences((s) => s.womenOnly);
  const decks = [...new Set(seats.map((seat) => seat.deck))].sort(
    (a, b) => a - b,
  );
  const [fareFilter, setFareFilter] = useState<number | "ALL">("ALL");

  // Always derive price pills from tax-excluded base fare so no taxes appear in Seat Selection
  const distinctFares = [
    ...new Set(seats.filter(available).map((s) => displaySeatFare(s))),
  ]
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => a - b);

  return (
    <div className="rb-seat-decks-wrap">
      {distinctFares.length > 1 && (
        <div
          className="ab-seat-fare-pills"
          role="group"
          aria-label={t("Filter seats by price", "कीमत के अनुसार सीटें फ़िल्टर करें")}
        >
          <button
            type="button"
            className={
              fareFilter === "ALL" ? "rb-pill-tab active" : "rb-pill-tab"
            }
            onClick={() => setFareFilter("ALL")}
          >
            {t("All prices", "सभी कीमतें")}
          </button>
          {distinctFares.map((price) => (
            <button
              key={price}
              type="button"
              className={
                fareFilter === price ? "rb-pill-tab active" : "rb-pill-tab"
              }
              onClick={() =>
                setFareFilter((curr) => (curr === price ? "ALL" : price))
              }
            >
              {fare(price)}
            </button>
          ))}
        </div>
      )}

      {womenOnly && (
        <div className="ab-women-seat-hint" role="status">
          {t(
            "Women-friendly filter active — women-only seats are highlighted.",
            "महिला-अनुकूल फ़िल्टर सक्रिय — महिला सीटें हाइलाइट की गई हैं।",
          )}
        </div>
      )}

      <div className="seat-decks-scroller">
        <div
          className={
            decks.length > 1 ? "seat-decks seat-decks-dual" : "seat-decks"
          }
        >
          {decks.map((deck) => {
            const places = seats
              .filter((seat) => seat.deck === deck && seat.seat_no)
              .sort((a, b) => a.row - b.row || a.column - b.column);
            if (!places.length) return null;
            const minRow = Math.min(...places.map((seat) => seat.row));
            const minColumn = Math.min(...places.map((seat) => seat.column));

            return (
              <section
                key={deck}
                className="coach"
                aria-label={deck === 2 ? "Upper deck" : "Lower deck"}
              >
                <div className="coach-head">
                  <h3>
                    {deck === 2
                      ? t("Upper deck", "ऊपरी डेक")
                      : t("Lower deck", "निचला डेक")}
                  </h3>
                  {deck !== 2 && (
                    <span
                      className="coach-wheel"
                      title={t("Driver front", "ड्राइवर")}
                    >
                      <Disc size={18} aria-hidden />
                    </span>
                  )}
                </div>

                <div className="seat-grid">
                  {places.map((seat) => {
                    const active = selected.some(
                      (item) => item.seat_no === seat.seat_no,
                    );
                    const isAvailable = available(seat);
                    const seatBaseFare = displaySeatFare(seat);
                    const isBerth =
                      seat.seat_type === 2 || seat.width > 1 || seat.length > 1;
                    const isHorizontal = isBerth && seat.width > seat.length;
                    const isSemiSleeper = !isBerth && seat.seat_type === 4;
                    const dimmedByFare =
                      fareFilter !== "ALL" &&
                      isAvailable &&
                      seatBaseFare !== fareFilter;
                    const womenHighlight =
                      womenOnly && isAvailable && seat.seat_status === 3;
                    const status =
                      seat.seat_status === 3
                        ? "Women only"
                        : seat.seat_status === 2
                          ? "Men only"
                          : "Available";

                    const genderMarker: "F" | "M" | null =
                      seat.seat_status === 3 || seat.seat_status === -3
                        ? "F"
                        : seat.seat_status === 2 || seat.seat_status === -2
                          ? "M"
                          : null;

                    const cls = [
                      "seat",
                      isBerth
                        ? isHorizontal
                          ? "seat-berth seat-berth-horizontal"
                          : "seat-berth"
                        : isSemiSleeper
                          ? "seat-chair seat-semi"
                          : "seat-chair",
                      dimmedByFare ? "seat-dimmed" : "",
                      womenHighlight ? "seat-women-focus" : "",
                    ]
                      .filter(Boolean)
                      .join(" ");

                    return (
                      <button
                        key={seat.seat_no}
                        type="button"
                        className={cls}
                        data-status={seat.seat_status}
                        data-berth={isBerth}
                        aria-pressed={active}
                        disabled={!isAvailable}
                        style={{
                          gridRow:
                            seat.row -
                            minRow +
                            1 +
                            " / span " +
                            Math.max(1, Math.min(2, seat.length)),
                          gridColumn:
                            seat.column -
                            minColumn +
                            1 +
                            " / span " +
                            Math.max(1, Math.min(2, seat.width)),
                        }}
                        onClick={() => toggle(seat)}
                      >
                        {active && (
                          <span className="rb-seat-tooltip" aria-hidden>
                            {seat.seat_no} · {fare(seatBaseFare)}
                          </span>
                        )}
                        <span className="seat-shape" aria-hidden>
                          {isBerth ? (
                            isHorizontal ? (
                              <span className="seat-horizontal-inner">
                                <span className="seat-pillow seat-pillow-vert" />
                                <span className="seat-label-in">
                                  {active ? (
                                    <>
                                      <Check size={11} aria-hidden />
                                      <span>{seat.seat_no}</span>
                                    </>
                                  ) : genderMarker ? (
                                    <GenderSilhouette kind={genderMarker} />
                                  ) : (
                                    seat.seat_no
                                  )}
                                </span>
                              </span>
                            ) : (
                              <>
                                <span className="seat-label-in">
                                  {active ? (
                                    <>
                                      <Check size={11} aria-hidden />
                                      <span>{seat.seat_no}</span>
                                    </>
                                  ) : genderMarker ? (
                                    <GenderSilhouette kind={genderMarker} />
                                  ) : (
                                    seat.seat_no
                                  )}
                                </span>
                                <span className="seat-pillow" />
                              </>
                            )
                          ) : (
                            <>
                              {active ? (
                                <Check size={14} />
                              ) : genderMarker ? (
                                <GenderSilhouette kind={genderMarker} />
                              ) : (
                                <Armchair size={15} />
                              )}
                              <span className="seat-code-sm">
                                {seat.seat_no}
                              </span>
                            </>
                          )}
                        </span>
                        <small className="seat-fare-tag">
                          {isAvailable ? fare(seatBaseFare) : t("Sold", "बिक")}
                        </small>
                        <span className="sr-only">
                          {seat.seat_no} {isAvailable ? status : "Unavailable"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}

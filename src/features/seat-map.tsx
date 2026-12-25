"use client";
import { useState } from "react";
import { Armchair, Check, Disc } from "lucide-react";
import type { Seat } from "@/src/api/contracts";
import { usePreferences, useText } from "@/src/components/providers";
import { available, fare } from "./journey";

export function SeatMap({
  seats,
  selected,
  uniqFares,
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
  const [mobileDeck, setMobileDeck] = useState(decks[0] ?? 1);
  const [fareFilter, setFareFilter] = useState<number | "ALL">("ALL");

  const distinctFares = (
    uniqFares?.length
      ? uniqFares
      : [...new Set(seats.filter(available).map((s) => s.total_fare))]
  )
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

      {decks.length > 1 && (
        <div
          className="rb-mobile-deck-tabs"
          role="tablist"
          aria-label={t("Bus decks", "बस डेक")}
        >
          {decks.map((d) => (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={mobileDeck === d}
              className={
                mobileDeck === d ? "rb-deck-tab active" : "rb-deck-tab"
              }
              onClick={() => setMobileDeck(d)}
            >
              {d === 2
                ? t("Upper deck", "ऊपरी डेक")
                : t("Lower deck", "निचला डेक")}
            </button>
          ))}
        </div>
      )}

      <div className="seat-decks">
        {decks.map((deck) => {
          const places = seats
            .filter((seat) => seat.deck === deck && seat.seat_no)
            .sort((a, b) => a.row - b.row || a.column - b.column);
          if (!places.length) return null;
          const minRow = Math.min(...places.map((seat) => seat.row));
          const minColumn = Math.min(...places.map((seat) => seat.column));
          const hiddenOnMobile = decks.length > 1 && mobileDeck !== deck;

          return (
            <section
              key={deck}
              className={hiddenOnMobile ? "coach mobile-hidden" : "coach"}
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
                  const isBerth =
                    seat.seat_type === 2 || seat.width > 1 || seat.length > 1;
                  const isHorizontal = isBerth && seat.width > seat.length;
                  const isSemiSleeper = !isBerth && seat.seat_type === 4;
                  const dimmedByFare =
                    fareFilter !== "ALL" &&
                    isAvailable &&
                    seat.total_fare !== fareFilter;
                  const womenHighlight =
                    womenOnly && isAvailable && seat.seat_status === 3;
                  const status =
                    seat.seat_status === 3
                      ? "Women only"
                      : seat.seat_status === 2
                        ? "Men only"
                        : "Available";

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
                            ) : (
                              <Armchair size={16} />
                            )}
                            <span className="seat-code-sm">{seat.seat_no}</span>
                          </>
                        )}
                      </span>
                      <small className="seat-fare-tag">
                        {isAvailable ? fare(seat.total_fare) : t("Sold", "बिक")}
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
  );
}

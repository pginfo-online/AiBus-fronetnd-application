import { useState } from "react";
import { User, Check, Sparkles, Info } from "lucide-react";
import SeatLegend from "../SeatLegend/SeatLegend";
import "./SeatLayout.css";

// Standard 3-spoke bus steering wheel icon matching Image 1
function SteeringWheelIcon() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#64748b"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="steering-wheel-svg"
      aria-label="Driver Steering Wheel"
    >
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="12" r="3" />
      <line x1="12" y1="2" x2="12" y2="9" />
      <line x1="4.93" y1="16.5" x2="9.8" y2="13.5" />
      <line x1="19.07" y1="16.5" x2="14.2" y2="13.5" />
    </svg>
  );
}

// Uniform berth price calculator ensuring consistent pricing across coach layout
export function getSeatPrice(baseFare = 1700, isUpper = false, isSingle = false) {
  return Number(baseFare) || 1700;
}

// Generate deterministic seat grid data based on bus layoutType and deck
function getSeatGridData(layoutType = "SLEEPER_2_1", deck = "LOWER", basePrice = 1700) {
  const isUpper = deck === "UPPER";
  const deckSuffix = isUpper ? "U" : "L";

  // Standard Sleeper (1+2): 1 berth on LEFT, 2 berths on RIGHT
  const rows = [];
  const numRows = 5;

  for (let r = 1; r <= numRows; r++) {
    const singlePrice = getSeatPrice(basePrice, isUpper, true);
    const doublePrice = getSeatPrice(basePrice, isUpper, false);

    // Numbering: Lower e.g. 1A, 1B, 1C or sequential; Upper e.g. U1A, U1B, U1C
    const singleSeatNo = isUpper ? `${r * 3 - 2 + 18}` : `${r * 3 - 2}`;
    const doubleSeatNo1 = isUpper ? `${r * 3 - 1 + 18}` : `${r * 3 - 1}`;
    const doubleSeatNo2 = isUpper ? `${r * 3 + 18}` : `${r * 3}`;

    rows.push({
      rowNum: r,
      left: [
        {
          id: `${r}A-${deckSuffix}`,
          display: singleSeatNo,
          seatNo: singleSeatNo,
          label: `${r}A`,
          price: singlePrice,
          rowNum: r,
          isWindow: true,
          deck: deck,
          typeLbl: "Single Sleeper",
        },
      ],
      right: [
        {
          id: `${r}B-${deckSuffix}`,
          display: doubleSeatNo1,
          seatNo: doubleSeatNo1,
          label: `${r}B`,
          price: doublePrice,
          rowNum: r,
          isWindow: false,
          deck: deck,
          typeLbl: "Double Sleeper (Aisle)",
        },
        {
          id: `${r}C-${deckSuffix}`,
          display: doubleSeatNo2,
          seatNo: doubleSeatNo2,
          label: `${r}C`,
          price: doublePrice,
          rowNum: r,
          isWindow: true,
          deck: deck,
          typeLbl: "Double Sleeper (Window)",
        },
      ],
    });
  }

  return { type: "SLEEPER", columns: "1+2", rows };
}

// Status assignment for berths matching Image 1
function getSeatStatus(seatId, deck, rowNum, col, seatsLayout) {
  // If backend provided live seats status
  if (Array.isArray(seatsLayout) && seatsLayout.length > 0) {
    const seatNumber = seatId.split("-")[0];
    const found = seatsLayout.find((s) => s.seatNumber === seatNumber || s.seatNumber === seatId);
    if (found) {
      if (found.status === "BOOKED") return "BOOKED_MALE";
      if (found.status === "BLOCKED") return "BLOCKED";
      if (found.status === "AVAILABLE") return "AVAILABLE";
    }
  }

  // Exact Sold status pattern shown in Image 1:
  // Lower deck: all front rows available
  // Upper deck: Row 2 left sold (male), Row 3 left sold (female), Row 4 left & right sold
  if (deck === "UPPER") {
    if (rowNum === 2 && col === "left") return "BOOKED_MALE";
    if (rowNum === 3 && col === "left") return "BOOKED_FEMALE";
    if (rowNum === 4) return "BOOKED_MALE";
  }

  return "AVAILABLE";
}

function SingleDeckCard({ deckTitle, gridData, selectedSeats, onSeatClick, seatsLayout, isLower, isSingleDeck }) {
  return (
    <div className={`bus-deck-card-container ${isSingleDeck ? "is-single-deck" : ""}`}>
      {/* Deck Card Header (Matches Image 1) */}
      <div className="deck-card-header-bar">
        <div className="deck-title-group">
          <h4 className="deck-card-title">{deckTitle}</h4>
          {isSingleDeck && (
            <span className="single-deck-status-badge">Single Deck</span>
          )}
        </div>
        {isLower && (
          <div className="steering-wheel-wrap" title="Driver Cabin (Front)">
            <span className="deck-front-label">Front</span>
            <SteeringWheelIcon />
          </div>
        )}
      </div>

      {/* Interior Grid of Sleeper Berths */}
      <div className="deck-berths-flow">
        {gridData.rows.map((row) => (
          <div key={row.rowNum} className="deck-row-layout">
            {/* Left Column (Single Berth) */}
            <div className="berth-col left-col">
              {row.left.map((seat) => {
                const status = getSeatStatus(seat.id, gridData.rows[0].left[0].deck, row.rowNum, "left", seatsLayout);
                const isSelected = selectedSeats.some(
                  (s) => (typeof s === "string" ? s === seat.id : s.id === seat.id || s.seatNo === seat.seatNo)
                );
                const isOccupied = status === "BOOKED_MALE" || status === "BOOKED_FEMALE" || status === "BLOCKED";

                let berthClasses = "sleeper-berth-capsule";
                if (isSelected) berthClasses += " selected";
                else if (status === "BOOKED_MALE") berthClasses += " booked-male";
                else if (status === "BOOKED_FEMALE") berthClasses += " booked-female";
                else if (status === "BLOCKED") berthClasses += " blocked";
                else berthClasses += " available";

                return (
                  <div key={seat.id} className="berth-wrapper-node">
                    <button
                      type="button"
                      disabled={isOccupied}
                      className={berthClasses}
                      onClick={() => onSeatClick(seat)}
                      title={`Berth ${seat.display} • ₹${seat.price}`}
                    >
                      {/* Pillow Indicator at Top */}
                      <span className="berth-pillow-bar" />

                      {/* Content inside berth */}
                      <div className="berth-inner-center">
                        {isSelected ? (
                          <Check size={14} className="berth-check-icon" strokeWidth={3} />
                        ) : status === "BOOKED_MALE" ? (
                          <User size={15} className="berth-silhouette-icon male" />
                        ) : status === "BOOKED_FEMALE" ? (
                          <User size={15} className="berth-silhouette-icon female" />
                        ) : status === "BLOCKED" ? (
                          <span className="berth-cross">×</span>
                        ) : (
                          <span className="berth-seat-num">{seat.display}</span>
                        )}
                      </div>
                    </button>

                    {/* Price or Sold Label Below Berth */}
                    <span className={`berth-footer-tag ${isSelected ? "selected-text" : isOccupied ? "sold-text" : ""}`}>
                      {isOccupied ? "Sold" : `₹${seat.price}`}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Central Walking Aisle */}
            <div className="deck-aisle-channel" />

            {/* Right Columns (Double Berths) */}
            <div className="berth-col right-col">
              {row.right.map((seat, colIdx) => {
                const status = getSeatStatus(seat.id, gridData.rows[0].left[0].deck, row.rowNum, `right-${colIdx}`, seatsLayout);
                const isSelected = selectedSeats.some(
                  (s) => (typeof s === "string" ? s === seat.id : s.id === seat.id || s.seatNo === seat.seatNo)
                );
                const isOccupied = status === "BOOKED_MALE" || status === "BOOKED_FEMALE" || status === "BLOCKED";

                let berthClasses = "sleeper-berth-capsule";
                if (isSelected) berthClasses += " selected";
                else if (status === "BOOKED_MALE") berthClasses += " booked-male";
                else if (status === "BOOKED_FEMALE") berthClasses += " booked-female";
                else if (status === "BLOCKED") berthClasses += " blocked";
                else berthClasses += " available";

                return (
                  <div key={seat.id} className="berth-wrapper-node">
                    <button
                      type="button"
                      disabled={isOccupied}
                      className={berthClasses}
                      onClick={() => onSeatClick(seat)}
                      title={`Berth ${seat.display} • ₹${seat.price}`}
                    >
                      {/* Pillow Indicator at Top */}
                      <span className="berth-pillow-bar" />

                      {/* Content inside berth */}
                      <div className="berth-inner-center">
                        {isSelected ? (
                          <Check size={14} className="berth-check-icon" strokeWidth={3} />
                        ) : status === "BOOKED_MALE" ? (
                          <User size={15} className="berth-silhouette-icon male" />
                        ) : status === "BOOKED_FEMALE" ? (
                          <User size={15} className="berth-silhouette-icon female" />
                        ) : status === "BLOCKED" ? (
                          <span className="berth-cross">×</span>
                        ) : (
                          <span className="berth-seat-num">{seat.display}</span>
                        )}
                      </div>
                    </button>

                    {/* Price or Sold Label Below Berth */}
                    <span className={`berth-footer-tag ${isSelected ? "selected-text" : isOccupied ? "sold-text" : ""}`}>
                      {isOccupied ? "Sold" : `₹${seat.price}`}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Rear Exit & Emergency Area (Matches Image 2) */}
      <div className="deck-rear-exit-area">
        <div className="rear-dashed-divider" />
        <span className="rear-exit-label">REAR / EMERGENCY EXIT</span>
      </div>
    </div>
  );
}

// Live GDS / Mantis API Layout
// Live GDS / Mantis API Layout
function ApiChartDeckLayout({ chartData, selectedSeats, onSeatClick, isSingleDeck, activeFilter = "all", busType = "" }) {
  const decks = chartData.ChartLayout?.Info?.Decks || 1;
  const singleDeckMode = isSingleDeck !== undefined ? isSingleDeck : decks <= 1;

  const renderDeck = (deckName) => {
    const layoutInfo = chartData.ChartLayout?.Info?.[deckName];
    const layoutArray = chartData.ChartLayout?.Layout?.[deckName];
    if (!layoutInfo || !layoutArray) return null;

    const maxRows = Math.max(
      Number(layoutInfo.MaxRows ?? 0),
      ...layoutArray.map((s) => Math.max(0, Number(s[1] ?? 0)) + Math.max(1, Number(s[4] ?? 1)) - 1)
    );
    const maxCols = Math.max(
      Number(layoutInfo.MaxCols ?? 0),
      ...layoutArray.map((s) => Math.max(0, Number(s[2] ?? 0)) + Math.max(1, Number(s[3] ?? 1)) - 1)
    );
    const isLower = deckName.toLowerCase().includes("lower") || deckName === "1";

    // Detect occupied columns so empty gangway columns don't collapse to 0px in CSS Grid
    const occupiedCols = new Set();
    layoutArray.forEach((seatData) => {
      const col = Number(seatData[2] ?? 0);
      const width = Math.max(1, Number(seatData[3] ?? 1));
      for (let c = col; c < col + width; c++) {
        occupiedCols.add(c);
      }
    });

    const minOccupiedCol = occupiedCols.size > 0 ? Math.min(...occupiedCols) : 0;
    const maxOccupiedCol = occupiedCols.size > 0 ? Math.max(...occupiedCols) : maxCols;
    const emptyCols = [];
    for (let c = 0; c <= maxCols; c++) {
      // Only treat empty columns BETWEEN occupied seat columns as gangways
      if (!occupiedCols.has(c) && c > minOccupiedCol && c < maxOccupiedCol) {
        emptyCols.push(c);
      }
    }

    // If the API omitted an empty gangway column (all interior cols occupied), insert a virtual gangway
    let virtualGapAfterCol = null;
    if (emptyCols.length === 0) {
      const normalizedType = String(busType || "").toLowerCase();
      if (maxOccupiedCol - minOccupiedCol === 2) {
        virtualGapAfterCol =
          normalizedType.includes("1x2") || normalizedType.includes("1+2")
            ? minOccupiedCol
            : minOccupiedCol + 1;
      } else if (maxOccupiedCol - minOccupiedCol === 3) {
        virtualGapAfterCol = minOccupiedCol + 1;
      }
    }

    const colTracks = [];
    const aisleGridColumns = [];
    for (let c = 0; c <= maxCols; c++) {
      if (emptyCols.includes(c)) {
        colTracks.push("26px");
        aisleGridColumns.push(c + 1);
      } else if (occupiedCols.has(c)) {
        colTracks.push("auto");
        if (virtualGapAfterCol === c) {
          colTracks.push("26px");
          aisleGridColumns.push(colTracks.length);
        }
      } else {
        colTracks.push("0px");
      }
    }

    return (
      <div className={`bus-deck-card-container realistic-bus-chassis ${singleDeckMode ? "is-single-deck" : ""}`} key={deckName}>
        {/* Bus Side Mirrors & Wheels */}
        <span className="bus-mirror mirror-left" aria-hidden="true" />
        <span className="bus-mirror mirror-right" aria-hidden="true" />
        <span className="bus-wheel wheel-fl" aria-hidden="true" />
        <span className="bus-wheel wheel-fr" aria-hidden="true" />
        <span className="bus-wheel wheel-rl" aria-hidden="true" />
        <span className="bus-wheel wheel-rr" aria-hidden="true" />

        {/* Realistic Front Windshield & Cabin Header */}
        <div className="coach-front-windshield">
          <div className="windshield-glass-arc" aria-hidden="true" />
          <div className="coach-cabin-left">
            <div className="coach-door-indicator">
              <span className="door-swing-arc" aria-hidden="true" />
              <span className="door-step-text">ENTRY</span>
            </div>
          </div>

          <div className="coach-cabin-center">
            <h4 className="deck-card-title">{deckName} deck</h4>
            {singleDeckMode && (
              <span className="single-deck-status-badge">Single Deck</span>
            )}
          </div>

          <div className="coach-cabin-right">
            {isLower && (
              <div className="coach-driver-badge" title="Driver Cabin (Front)">
                <span className="driver-seat-icon" aria-hidden="true" />
                <SteeringWheelIcon />
              </div>
            )}
          </div>
        </div>

        {/* Interior Grid of Seats / Berths */}
        <div
          className={`api-grid-berths ${singleDeckMode ? "is-single-deck" : ""}`}
          style={{
            display: "grid",
            gridTemplateRows: `repeat(${maxRows + 1}, auto)`,
            gridTemplateColumns: colTracks.join(" "),
            gap: "10px 10px",
            justifyContent: "center",
            padding: "20px 16px",
          }}
        >
          {aisleGridColumns.map((aisleCol) => (
            <div
              key={`aisle-${aisleCol}`}
              className="deck-aisle-channel api-aisle-lane"
              style={{
                gridRow: `1 / span ${maxRows + 1}`,
                gridColumn: aisleCol,
              }}
              aria-hidden="true"
            />
          ))}
          {layoutArray.map((seatData) => {
            const seq_no = seatData[0];
            const row = Math.max(0, Number(seatData[1] ?? 0));
            const col = Math.max(0, Number(seatData[2] ?? 0));
            const width = Math.max(1, Number(seatData[3] ?? 1));
            const height = Math.max(1, Number(seatData[4] ?? 1));
            const seat_type = seatData[5];

            const rawChartSeat = String(chartData.ChartSeats?.Seats?.[seq_no] ?? "").trim();
            const foundLayoutItem = Array.isArray(chartData.Layout)
              ? chartData.Layout.find((s) => s.seq_no === seq_no || (rawChartSeat && s.seat_no === rawChartSeat))
              : null;
            const display = rawChartSeat || String(foundLayoutItem?.seat_no || seq_no);

            const statusVal = chartData.SeatsStatus?.Status?.[seq_no] ?? 1;
            const fareArray = chartData.SeatsStatus?.Fares?.[seq_no];
            const price = fareArray ? fareArray[0] : 11;

            const totalFare = Number(foundLayoutItem?.total_fare || (fareArray ? fareArray[0] : null) || price);
            const baseFare = Number(foundLayoutItem?.base_fare || (fareArray && fareArray.length > 1 ? fareArray[1] : null) || totalFare);
            const serviceTax = Number(foundLayoutItem?.service_tax ?? Math.max(0, totalFare - baseFare));

            const isSleeper = height >= 2 || width >= 2 || seat_type === 2;
            const isWindow = col === 0 || col === maxCols;
            const isAisle = !isWindow && col !== 2;

            const seatObj = {
              id: String(display),
              display: String(display),
              seatNo: String(display),
              seq_no,
              price: totalFare,
              total_fare: totalFare,
              base_fare: baseFare,
              service_tax: serviceTax,
              statusVal,
              seat_type,
              isSleeper,
              isWindow,
              isAisle,
              deck: deckName,
            };

            const isSelected = selectedSeats.some(
              (s) =>
                (typeof s === "string" ? s === seatObj.id || s === seatObj.display : s.id === seatObj.id || s.display === seatObj.display || s.seatNo === seatObj.seatNo)
            );

            let isOccupied = false;
            let statusClass = "available";

            if (statusVal === 0 || statusVal === "0") {
              statusClass = "blocked";
              isOccupied = true;
            } else if (statusVal === -2 || statusVal === "-2") {
              statusClass = "booked-male";
              isOccupied = true;
            } else if (statusVal === -3 || statusVal === "-3") {
              statusClass = "booked-female";
              isOccupied = true;
            } else if (statusVal === 2 || statusVal === "2") {
              statusClass = "available-male";
            } else if (statusVal === 3 || statusVal === "3") {
              statusClass = "available-female";
            }

            if (isSelected) {
              statusClass = "selected";
            }

            // Filtering opacity
            let isDimmed = false;
            if (activeFilter === "window" && !isWindow) isDimmed = true;
            if (activeFilter === "aisle" && !isAisle) isDimmed = true;

            return (
              <div
                key={seq_no}
                className={`redbus-seat-wrapper ${isSleeper ? "sleeper-wrapper" : "seater-wrapper"} ${isDimmed ? "filter-dimmed" : ""}`}
                style={{
                  gridRow: `${row + 1} / span ${height}`,
                  gridColumn: `${virtualGapAfterCol !== null && col > virtualGapAfterCol ? col + 2 : col + 1} / span ${width}`,
                }}
              >
                {isSleeper ? (
                  /* RedBus Sleeper Berth */
                  <div className="berth-wrapper-node">
                    <button
                      type="button"
                      disabled={isOccupied}
                      className={`sleeper-berth-capsule ${statusClass}`}
                      onClick={() => onSeatClick(seatObj)}
                      title={`Berth ${display} • ${isWindow ? "Window" : "Aisle"} • ₹${price}`}
                    >
                      <span className="berth-pillow-bar" />
                      <div className="berth-inner-center">
                        {isSelected ? (
                          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "2px" }}>
                            <Check size={13} className="berth-check-icon" strokeWidth={3} />
                            <span className="berth-seat-num selected-num">{display}</span>
                          </div>
                        ) : statusVal === -2 ? (
                          <User size={14} className="berth-silhouette-icon male" />
                        ) : statusVal === -3 ? (
                          <User size={14} className="berth-silhouette-icon female" />
                        ) : statusVal === 0 ? (
                          <span className="berth-cross">×</span>
                        ) : (
                          <span className="berth-seat-num">{display}</span>
                        )}
                      </div>
                    </button>
                    <span className={`berth-footer-tag ${isSelected ? "selected-text" : isOccupied ? "sold-text" : ""}`}>
                      {isOccupied ? "Sold" : `₹${price}`}
                    </span>
                  </div>
                ) : (
                  /* RedBus Seater Chair */
                  <div className="seater-wrapper-node">
                    <button
                      type="button"
                      disabled={isOccupied}
                      className={`seater-chair-button ${statusClass}`}
                      onClick={() => onSeatClick(seatObj)}
                      title={`Seat ${display} • ${isWindow ? "Window" : "Aisle"} • ₹${price}`}
                    >
                      <span className="seater-headrest-pip" />
                      <div className="seater-seat-inner">
                        {isSelected ? (
                          <Check size={14} className="seater-check-icon" strokeWidth={3} />
                        ) : statusVal === -2 ? (
                          <User size={13} className="seater-silhouette-icon male" />
                        ) : statusVal === -3 ? (
                          <User size={13} className="seater-silhouette-icon female" />
                        ) : statusVal === 0 ? (
                          <span className="seater-cross">×</span>
                        ) : (
                          <span className="seater-seat-num">{display}</span>
                        )}
                      </div>
                    </button>
                    <span className={`seater-price-tag ${isSelected ? "selected-text" : isOccupied ? "sold-text" : ""}`}>
                      {isOccupied ? "Sold" : `₹${price}`}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Rear Exit & Tail-lights */}
        <div className="deck-rear-exit-area">
          <div className="rear-dashed-divider" />
          <div className="rear-bumper-row">
            <span className="rear-tail-light" aria-hidden="true" />
            <span className="rear-exit-label">REAR / EMERGENCY EXIT</span>
            <span className="rear-tail-light" aria-hidden="true" />
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className={`decks-side-by-side-row ${singleDeckMode ? "is-single-deck" : ""}`}>
      {renderDeck("Lower")}
      {decks > 1 && renderDeck("Upper")}
    </div>
  );
}

function SeatLayout({ bus, selectedSeats = [], onSeatClick, isSingleDeck }) {
  const [seatFilter, setSeatFilter] = useState("all"); // "all" | "window" | "aisle"
  const chartData = bus?.seatsLayout;
  const hasApiChart =
    chartData &&
    chartData.success !== false &&
    chartData.ChartLayout &&
    chartData.ChartSeats &&
    chartData.SeatsStatus;

  const resolvedSingleDeck =
    isSingleDeck !== undefined
      ? isSingleDeck
      : hasApiChart
      ? (Number(chartData.ChartLayout?.Info?.Decks) || 1) <= 1
      : (bus?.decks === 1 || ((bus?.busType || "").toLowerCase().includes("seater") && !(bus?.busType || "").toLowerCase().includes("sleeper")));

  const layoutType = bus?.layoutType || (bus?.isSleeper === false ? "SEATER_2_2" : "SLEEPER_2_1");
  const basePrice = bus?.price || 11;

  const lowerGrid = getSeatGridData(layoutType, "LOWER", basePrice);
  const upperGrid = getSeatGridData(layoutType, "UPPER", basePrice);

  return (
    <div className={`clean-seat-layout-section ${resolvedSingleDeck ? "is-single-deck" : ""}`}>
      {/* RedBus-Style Top Control Bar: Quick Filters & Legend */}
      <div className="redbus-top-controls-bar">
        {/* Left Section: Seat Filters */}
        <div className="redbus-filter-section">
          <span className="filter-title-label">Filter Seats:</span>
          <div className="redbus-filter-chips">
            <button
              type="button"
              className={`redbus-filter-pill ${seatFilter === "all" ? "active" : ""}`}
              onClick={() => setSeatFilter("all")}
            >
              All
            </button>
            <button
              type="button"
              className={`redbus-filter-pill ${seatFilter === "window" ? "active" : ""}`}
              onClick={() => setSeatFilter("window")}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="3" />
                <line x1="12" y1="3" x2="12" y2="21" />
                <line x1="3" y1="12" x2="21" y2="12" />
              </svg>
              <span>Window</span>
            </button>
            <button
              type="button"
              className={`redbus-filter-pill ${seatFilter === "aisle" ? "active" : ""}`}
              onClick={() => setSeatFilter("aisle")}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M6 3v18" />
                <path d="M18 3v18" />
                <circle cx="12" cy="7" r="1.5" fill="currentColor" />
                <path d="M12 11v6" />
                <path d="M9.5 14h5" />
              </svg>
              <span>Aisle</span>
            </button>
          </div>
        </div>

        <div className="controls-bar-divider" />

        {/* Right Section: Status Legend */}
        <div className="redbus-inline-legend">
          <div className="legend-chip">
            <span className="legend-indicator available" />
            <span>Available</span>
          </div>
          <div className="legend-chip">
            <span className="legend-indicator selected" />
            <span>Selected</span>
          </div>
          <div className="legend-chip">
            <span className="legend-indicator booked-male" />
            <span>Booked (M)</span>
          </div>
          <div className="legend-chip">
            <span className="legend-indicator booked-female" />
            <span>Booked (F)</span>
          </div>
        </div>
      </div>

      {/* Coach Chassis Container */}
      <div className={`bus-visual-chassis-container ${resolvedSingleDeck ? "is-single-deck" : ""}`}>
        {hasApiChart ? (
          <ApiChartDeckLayout
            chartData={chartData}
            selectedSeats={selectedSeats}
            onSeatClick={onSeatClick}
            isSingleDeck={resolvedSingleDeck}
            activeFilter={seatFilter}
            busType={bus?.busType}
          />
        ) : (
          <div className={`decks-side-by-side-row ${resolvedSingleDeck ? "is-single-deck" : ""}`}>
            <SingleDeckCard
              deckTitle="Lower deck"
              gridData={lowerGrid}
              selectedSeats={selectedSeats}
              onSeatClick={onSeatClick}
              seatsLayout={bus?.seatsLayout}
              isLower={true}
              isSingleDeck={resolvedSingleDeck}
            />

            {!resolvedSingleDeck && (
              <SingleDeckCard
                deckTitle="Upper deck"
                gridData={upperGrid}
                selectedSeats={selectedSeats}
                onSeatClick={onSeatClick}
                seatsLayout={bus?.seatsLayout}
                isLower={false}
                isSingleDeck={false}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default SeatLayout;

"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Armchair,
  ArrowRight,
  BedDouble,
  BusFront,
  ChevronLeft,
  ChevronRight,
  Filter,
  Landmark,
  MapPin,
  Navigation,
  Pencil,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  Star,
  Ticket,
  Wallet,
  Wind,
  X,
} from "lucide-react";
import { api } from "@/src/api/client";
import { results, type Bus } from "@/src/api/contracts";
import { Empty, Problem, SearchResultsSkeleton } from "@/src/components/state";
import {
  usePreferences,
  useSrpDock,
  useText,
} from "@/src/components/providers";
import { useProfile } from "@/src/features/auth";
import {
  dateLabel,
  departureTime,
  displayBusFare,
  fare,
  formatDuration,
  journeyQuery,
  shiftDate,
  shortDateLabel,
  sortOptions,
  timeBucket,
  travelDay,
  type Journey,
  type TimeBucket,
} from "@/src/features/journey";
import { CalendarPopover, SearchBox } from "@/src/features/search-box";

const SeatDialog = dynamic(() => import("@/src/features/seat-dialog"), {
  ssr: false,
});

type Filters = {
  isAC?: string;
  isSleeper?: string;
  operator?: string;
  minFare?: string;
  maxFare?: string;
  sortBy?: (typeof sortOptions)[number];
};

type ClientFilters = {
  depBuckets: TimeBucket[];
  arrBuckets: TimeBucket[];
  amenities: string[];
  operators: string[];
  boardings: string[];
  droppings: string[];
  onlyFreeCancel: boolean;
  onlyGps: boolean;
  onlyMTicket: boolean;
  onlyPrimo: boolean;
};

const emptyClientFilters: ClientFilters = {
  depBuckets: [],
  arrBuckets: [],
  amenities: [],
  operators: [],
  boardings: [],
  droppings: [],
  onlyFreeCancel: false,
  onlyGps: false,
  onlyMTicket: false,
  onlyPrimo: false,
};

const bucketLabels: Record<
  TimeBucket,
  { en: string; hi: string; range: string }
> = {
  NIGHT: { en: "Before 6 am", hi: "सुबह 6 से पहले", range: "00:00 – 06:00" },
  MORNING: {
    en: "6 am to 12 pm",
    hi: "सुबह 6 से दोपहर 12",
    range: "06:00 – 12:00",
  },
  AFTERNOON: {
    en: "12 pm to 6 pm",
    hi: "दोपहर 12 से शाम 6",
    range: "12:00 – 18:00",
  },
  EVENING: { en: "After 6 pm", hi: "शाम 6 के बाद", range: "18:00 – 24:00" },
};

function readFilters(params: URLSearchParams): Filters {
  const sort = params.get("sortBy");
  const flag = (key: string) => {
    const value = params.get(key);
    return value === "true" || value === "false" ? value : undefined;
  };
  const num = (key: string) => {
    const value = params.get(key);
    return value && /^\d+$/.test(value) ? value : undefined;
  };
  return {
    isAC: flag("isAC"),
    isSleeper: flag("isSleeper"),
    operator: params.get("operator")?.trim() || undefined,
    minFare: num("minFare"),
    maxFare: num("maxFare"),
    sortBy: sortOptions.includes(sort as (typeof sortOptions)[number])
      ? (sort as (typeof sortOptions)[number])
      : undefined,
  };
}

function toggleItem<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

function BusCard({
  bus,
  womenOnly,
  onPick,
}: {
  bus: Bus;
  womenOnly: boolean;
  onPick: (button: HTMLButtonElement) => void;
}) {
  const t = useText();
  const [tab, setTab] = useState<"amenities" | "stops" | "cancel" | null>(null);
  const depDay = travelDay(bus.DepartureTime);
  const arrDay = travelDay(bus.ArrivalTime);
  const overnight = depDay && arrDay && depDay !== arrDay;
  const duration = formatDuration(
    bus.DepartureTime,
    bus.ArrivalTime,
    bus.Duration,
  );
  const closed = bus.IsBookingOpen === false;
  const lowSeats = bus.AvailableSeats > 0 && bus.AvailableSeats <= 7;
  const rating =
    bus.SuretyScore && bus.SuretyScore > 0
      ? Math.min(5, Math.max(3.6, bus.SuretyScore / 20)).toFixed(1)
      : null;

  const busFare = displayBusFare(bus);
  const viewSeatsBtn = useRef<HTMLButtonElement | null>(null);

  return (
    <article
      className="rb-bus-card"
      onClick={(event) => {
        const target = event.target as HTMLElement | null;
        if (target?.closest("button, a, summary, details, input, label"))
          return;
        if (!closed && bus.AvailableSeats > 0 && viewSeatsBtn.current) {
          onPick(viewSeatsBtn.current);
        }
      }}
    >
      <div className="rb-bus-top-row">
        <div className="rb-bus-card-badges">
          <span className="rb-badge direct">{t("Direct Bus", "सीधी बस")}</span>
          {bus.IsPremium && (
            <span className="rb-badge primo">
              <Sparkles size={11} aria-hidden />
              Primo
            </span>
          )}
          {womenOnly && (
            <span className="rb-badge women">
              {t("Women seats", "महिला सीटें")}
            </span>
          )}
        </div>
        {bus.HasDiscount && (bus.DiscountPct ?? 0) > 0 && (
          <span className="rb-bus-offer-ribbon">
            {t(`Save ${bus.DiscountPct}%`, `${bus.DiscountPct}% छूट`)}
          </span>
        )}
      </div>

      <div className="rb-bus-main">
        <div className="rb-bus-op">
          <div className="rb-bus-op-head">
            <h3>{bus.CompanyName}</h3>
            {bus.IsGPS && (
              <span
                className="rb-gps-inline"
                title={t("Live GPS Tracking", "लाइव ट्रैकिंग")}
                aria-label={t("Live GPS Tracking", "लाइव ट्रैकिंग")}
              >
                <Navigation size={13} aria-hidden />
              </span>
            )}
          </div>
          <p className="muted rb-bus-type">{bus.BusTypeName}</p>
        </div>

        <div className="rb-bus-rating-col">
          {rating && (
            <span
              className="rb-rating-badge-dual"
              title={t("Operator reliability score", "ऑपरेटर स्कोर")}
            >
              <span className="rb-rating-top">
                <Star size={11} fill="currentColor" aria-hidden />
                {rating}
              </span>
              <span className="rb-rating-sub">
                {bus.IsPremium ? "Primo" : `${Math.round(bus.SuretyScore!)}%`}
              </span>
            </span>
          )}
        </div>

        <div className="rb-bus-timeline">
          <div className="rb-bus-times-inline">
            <strong className="rb-time-big">
              {departureTime(bus.DepartureTime)}
            </strong>
            <span className="rb-time-dash" aria-hidden />
            <strong className="rb-time-big rb-time-arr">
              {departureTime(bus.ArrivalTime)}
            </strong>
            {overnight && arrDay && (
              <span className="rb-next-day">+{shortDateLabel(arrDay)}</span>
            )}
          </div>
          <div className="rb-duration-seats-line">
            <span className="rb-duration-text">{duration || "—"}</span>
            <span aria-hidden>·</span>
            <span className={lowSeats ? "rb-seats-left low" : "rb-seats-left"}>
              {bus.AvailableSeats}{" "}
              {bus.AvailableSeats === 1 ? t("Seat", "सीट") : t("Seats", "सीटें")}
            </span>
          </div>
        </div>

        <div className="rb-bus-price-col">
          <div className="rb-fare-wrap">
            {bus.HasDiscount && (bus.DiscountAmt ?? 0) > 0 && (
              <del className="muted">
                {fare(busFare + (bus.DiscountAmt ?? 0))}
              </del>
            )}
            <strong className="rb-fare-big">{fare(busFare)}</strong>
          </div>
          <small className="muted rb-fare-onwards">
            {t("Onwards", "शुरुआती")}
          </small>
        </div>
      </div>

      <div className="rb-bus-actions-row">
        <div className="rb-bus-feature-chips">
          {bus.SuretyScore && bus.SuretyScore >= 80 ? (
            <span className="rb-chip-feature comfort">
              <Sparkles size={11} aria-hidden />
              {t(
                `Comfort ${(bus.SuretyScore / 10).toFixed(1)}/10`,
                `स्कोर ${(bus.SuretyScore / 10).toFixed(1)}/10`,
              )}
            </span>
          ) : null}
          {bus.NonRefundable === false && (
            <span className="rb-chip-feature green">
              <ShieldCheck size={11} aria-hidden />
              {t("Refundable", "रिफंड योग्य")}
            </span>
          )}
          {bus.MTicket && (
            <span className="rb-chip-feature neutral">
              <Ticket size={11} aria-hidden />
              {t("M-Ticket", "एम-टिकट")}
            </span>
          )}
        </div>
        <button
          ref={viewSeatsBtn}
          type="button"
          className="button primary pill-btn rb-view-seats-btn"
          disabled={closed || bus.AvailableSeats === 0}
          aria-label={
            closed ? t("Booking closed", "बुकिंग बंद") : t("View seats", "सीट देखें")
          }
          onClick={(e) => onPick(e.currentTarget)}
        >
          <span className="rb-view-seats-text">
            {closed
              ? t("Booking closed", "बुकिंग बंद")
              : t("View seats", "सीट देखें")}
          </span>
          <ChevronRight
            size={16}
            className="rb-view-seats-chevron"
            aria-hidden
          />
        </button>
      </div>

      <div className="rb-bus-card-footer">
        <div className="rb-card-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "amenities"}
            className={
              tab === "amenities" ? "rb-card-tab active" : "rb-card-tab"
            }
            onClick={() => setTab(tab === "amenities" ? null : "amenities")}
          >
            {t("Amenities", "सुविधाएँ")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "stops"}
            className={tab === "stops" ? "rb-card-tab active" : "rb-card-tab"}
            onClick={() => setTab(tab === "stops" ? null : "stops")}
          >
            {t("Boarding & Dropping", "बोर्डिंग और ड्रॉपिंग")} (
            {bus.BoardingPoints.length}/{bus.DroppingPoints.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "cancel"}
            className={tab === "cancel" ? "rb-card-tab active" : "rb-card-tab"}
            onClick={() => setTab(tab === "cancel" ? null : "cancel")}
          >
            {t("Cancellation policy", "रद्दीकरण नीति")}
          </button>
        </div>
      </div>

      {tab === "amenities" && (
        <div className="rb-card-drawer">
          {bus.Amenities?.length ? (
            <div className="rb-chip-wrap">
              {bus.Amenities.map((item) => (
                <span key={item} className="rb-mini-chip">
                  {item}
                </span>
              ))}
            </div>
          ) : (
            <p className="muted">
              {t(
                "Standard coach amenities provided by operator.",
                "ऑपरेटर द्वारा मानक बस सुविधाएँ।",
              )}
            </p>
          )}
        </div>
      )}

      {tab === "stops" && (
        <div className="rb-card-drawer rb-stops-preview">
          <div>
            <strong>{t("Boarding points", "बोर्डिंग पॉइंट")}</strong>
            <ul>
              {bus.BoardingPoints.slice(0, 6).map((p) => (
                <li key={p.PickupCode}>
                  <span>{departureTime(p.PickupTime)}</span>
                  <span>{p.PickupName}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <strong>{t("Dropping points", "ड्रॉपिंग पॉइंट")}</strong>
            <ul>
              {bus.DroppingPoints.slice(0, 6).map((d) => (
                <li key={d.DropoffCode}>
                  <span>{departureTime(d.DropoffTime)}</span>
                  <span>{d.DropoffName}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {tab === "cancel" && (
        <div className="rb-card-drawer">
          {bus.NonRefundable ? (
            <p className="muted">
              {t(
                "This operator marks this service as non-refundable.",
                "यह सेवा नॉन-रिफंडेबल है।",
              )}
            </p>
          ) : bus.CancellationPolicy?.length ? (
            <ul className="rb-policy-list">
              {bus.CancellationPolicy.map((slab, idx) => (
                <li key={idx}>
                  <span>
                    {slab.Mins !== undefined && slab.Mins > 0
                      ? t(
                          `${Math.round(slab.Mins / 60)}h+ before departure`,
                          `प्रस्थान से ${Math.round(slab.Mins / 60)} घंटे पहले`,
                        )
                      : t("Before departure", "प्रस्थान से पहले")}
                  </span>
                  <strong>
                    {slab.Pct !== undefined
                      ? t(`${slab.Pct}% deduction`, `${slab.Pct}% कटौती`)
                      : slab.Amt !== undefined
                        ? fare(slab.Amt)
                        : "—"}
                  </strong>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">
              {t(
                "Live cancellation refund is calculated when you select seats in Manage Booking.",
                "सीट चुनने पर लाइव रद्दीकरण रिफंड दिखाया जाएगा।",
              )}
            </p>
          )}
        </div>
      )}
    </article>
  );
}

export function BusResults({ trip, today }: { trip?: Journey; today: string }) {
  const t = useText();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { womenOnly } = usePreferences();

  const filters = readFilters(params);
  const paramsKey = params.toString();
  const [prevParamsKey, setPrevParamsKey] = useState(paramsKey);
  const [draft, setDraft] = useState<Filters>(filters);
  if (paramsKey !== prevParamsKey) {
    setPrevParamsKey(paramsKey);
    setDraft(filters);
  }
  const [clientFilters, setClientFilters] =
    useState<ClientFilters>(emptyClientFilters);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [mobileSheetCat, setMobileSheetCat] = useState<
    | "sort"
    | "type"
    | "dep"
    | "arr"
    | "fare"
    | "operators"
    | "boardings"
    | "droppings"
    | "amenities"
  >("sort");
  const [mobileDateOpen, setMobileDateOpen] = useState(false);
  const [mobileModifyOpen, setMobileModifyOpen] = useState(false);
  const [modifyOpen, setModifyOpen] = useState(false);
  const profile = useProfile();
  const [selected, setSelected] = useState<Bus>();
  const [visibleCount, setVisibleCount] = useState(24);
  const [boardingSearch, setBoardingSearch] = useState("");
  const [droppingSearch, setDroppingSearch] = useState("");
  const [smartFilterQuery, setSmartFilterQuery] = useState("");
  const opener = useRef<HTMLElement | null>(null);
  const docked = useSrpDock((s) => s.docked);
  const setSrpDock = useSrpDock((s) => s.setSrpDock);

  useEffect(() => {
    setSrpDock({
      journey: trip ?? null,
      today,
      onOpenMobileModify: () => {
        setModifyOpen(true);
        window.scrollTo({ top: 0, behavior: "smooth" });
      },
    });
    const onScroll = () => {
      const y = window.scrollY;
      if (y <= 60) setModifyOpen(false);
      setSrpDock({
        docked:
          y >= 120 ? true : y <= 60 ? false : useSrpDock.getState().docked,
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      setSrpDock({
        docked: false,
        journey: null,
        onOpenMobileModify: undefined,
      });
    };
  }, [trip, today, setSrpDock]);

  const query = useQuery({
    queryKey: ["search", trip ? journeyQuery(trip) : null, filters],
    enabled: Boolean(trip),
    queryFn: ({ signal }) =>
      api("search", results, {
        signal,
        query: { ...journeyQuery(trip!), ...filters },
      }),
  });

  const allBuses = useMemo(() => query.data?.results ?? [], [query.data]);

  const facets = useMemo(() => {
    const depCounts: Record<TimeBucket, number> = {
      NIGHT: 0,
      MORNING: 0,
      AFTERNOON: 0,
      EVENING: 0,
    };
    const arrCounts: Record<TimeBucket, number> = {
      NIGHT: 0,
      MORNING: 0,
      AFTERNOON: 0,
      EVENING: 0,
    };
    const ops = new Map<string, number>();
    const amens = new Map<string, number>();
    const boardings = new Map<string, number>();
    const droppings = new Map<string, number>();

    for (const b of allBuses) {
      const db = timeBucket(b.DepartureTime);
      if (db) depCounts[db] += 1;
      const ab = timeBucket(b.ArrivalTime);
      if (ab) arrCounts[ab] += 1;
      ops.set(b.CompanyName, (ops.get(b.CompanyName) ?? 0) + 1);
      for (const a of b.Amenities ?? []) amens.set(a, (amens.get(a) ?? 0) + 1);
      for (const p of b.BoardingPoints)
        boardings.set(p.PickupName, (boardings.get(p.PickupName) ?? 0) + 1);
      for (const d of b.DroppingPoints)
        droppings.set(d.DropoffName, (droppings.get(d.DropoffName) ?? 0) + 1);
    }
    return {
      depCounts,
      arrCounts,
      operators: [...ops.entries()].sort((a, b) => b[1] - a[1]),
      amenities: [...amens.entries()].sort((a, b) => b[1] - a[1]),
      boardings: [...boardings.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 20),
      droppings: [...droppings.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 20),
    };
  }, [allBuses]);

  const parsedSmart = useMemo(() => {
    const q = smartFilterQuery.trim().toLowerCase();
    if (!q) {
      return {
        active: false,
        requireAc: undefined as boolean | undefined,
        requireSleeper: undefined as boolean | undefined,
        maxPrice: undefined as number | undefined,
        buckets: [] as TimeBucket[],
        requirePrimo: false,
        requireGps: false,
        requireFreeCancel: false,
        amenityTerms: [] as string[],
        freeTextTerms: [] as string[],
      };
    }

    let requireAc: boolean | undefined;
    if (/\bnon[-\s]?ac\b/.test(q)) requireAc = false;
    else if (/\bac\b/.test(q)) requireAc = true;

    let requireSleeper: boolean | undefined;
    if (/\bsleeper\b/.test(q)) requireSleeper = true;
    else if (/\bseater\b/.test(q)) requireSleeper = false;

    const priceMatch =
      /(?:under|below|less\s*than|max|<=?)\s*₹?\s*(\d{2,5})/i.exec(q);
    const maxPrice = priceMatch ? Number(priceMatch[1]) : undefined;

    const buckets: TimeBucket[] = [];
    if (/\b(morning|am)\b/.test(q) && !/\bafternoon\b/.test(q)) {
      buckets.push("MORNING");
    }
    if (/\bafternoon\b/.test(q)) buckets.push("AFTERNOON");
    if (/\b(evening|after\s*[5-9]\s*pm|late)\b/.test(q)) {
      buckets.push("EVENING");
    }
    if (/\b(night|midnight|early|before\s*6\s*am)\b/.test(q)) {
      buckets.push("NIGHT");
    }

    const requirePrimo = /\bprimo\b/.test(q);
    const requireGps = /\b(gps|live|track)\b/.test(q);
    const requireFreeCancel = /\b(refund|cancel|refundable)\b/.test(q);

    const knownAmenities = ["wifi", "charging", "blanket", "water", "tv"];
    const amenityTerms = knownAmenities.filter((k) => q.includes(k));

    const residual = q
      .replace(/\bnon[-\s]?ac\b/g, "")
      .replace(
        /\b(ac|sleeper|seater|primo|gps|live|track|refund|refundable|cancel|morning|afternoon|evening|night|midnight|early|late|bus|buses|under|below|less|than|max|after|before|with|for)\b/g,
        "",
      )
      .replace(/\b(?:under|below|less\s*than|max|<=?)\s*₹?\s*\d{2,5}/g, "")
      .replace(/[₹,\d]+/g, "")
      .trim()
      .split(/\s+/)
      .filter((t) => t.length >= 3);

    return {
      active: true,
      requireAc,
      requireSleeper,
      maxPrice,
      buckets,
      requirePrimo,
      requireGps,
      requireFreeCancel,
      amenityTerms,
      freeTextTerms: residual,
    };
  }, [smartFilterQuery]);

  const filteredBuses = useMemo(() => {
    return allBuses.filter((b) => {
      if (clientFilters.depBuckets.length) {
        const db = timeBucket(b.DepartureTime);
        if (!db || !clientFilters.depBuckets.includes(db)) return false;
      }
      if (clientFilters.arrBuckets.length) {
        const ab = timeBucket(b.ArrivalTime);
        if (!ab || !clientFilters.arrBuckets.includes(ab)) return false;
      }
      if (
        clientFilters.operators.length &&
        !clientFilters.operators.includes(b.CompanyName)
      ) {
        return false;
      }
      if (
        clientFilters.amenities.length &&
        !clientFilters.amenities.every((a) => b.Amenities?.includes(a))
      ) {
        return false;
      }
      if (
        clientFilters.boardings.length &&
        !b.BoardingPoints.some((p) =>
          clientFilters.boardings.includes(p.PickupName),
        )
      ) {
        return false;
      }
      if (
        clientFilters.droppings.length &&
        !b.DroppingPoints.some((d) =>
          clientFilters.droppings.includes(d.DropoffName),
        )
      ) {
        return false;
      }
      if (clientFilters.onlyFreeCancel && b.NonRefundable !== false)
        return false;
      if (clientFilters.onlyGps && !b.IsGPS) return false;
      if (clientFilters.onlyMTicket && !b.MTicket) return false;
      if (clientFilters.onlyPrimo && !b.IsPremium) return false;

      if (parsedSmart.active) {
        if (
          parsedSmart.requireAc !== undefined &&
          b.IsAC !== parsedSmart.requireAc
        ) {
          return false;
        }
        if (
          parsedSmart.requireSleeper !== undefined &&
          b.IsSleeper !== parsedSmart.requireSleeper
        ) {
          return false;
        }
        if (
          parsedSmart.maxPrice !== undefined &&
          displayBusFare(b) > parsedSmart.maxPrice
        ) {
          return false;
        }
        if (parsedSmart.buckets.length) {
          const db = timeBucket(b.DepartureTime);
          if (!db || !parsedSmart.buckets.includes(db)) return false;
        }
        if (parsedSmart.requirePrimo && !b.IsPremium) return false;
        if (parsedSmart.requireGps && !b.IsGPS) return false;
        if (parsedSmart.requireFreeCancel && b.NonRefundable !== false)
          return false;
        if (parsedSmart.amenityTerms.length) {
          const amLower = (b.Amenities ?? []).join(" ").toLowerCase();
          if (!parsedSmart.amenityTerms.every((term) => amLower.includes(term)))
            return false;
        }
        if (parsedSmart.freeTextTerms.length) {
          const hay = [
            b.CompanyName,
            b.BusTypeName,
            ...b.BoardingPoints.map((p) => p.PickupName),
            ...b.DroppingPoints.map((d) => d.DropoffName),
          ]
            .join(" ")
            .toLowerCase();
          if (!parsedSmart.freeTextTerms.every((term) => hay.includes(term))) {
            return false;
          }
        }
      }
      return true;
    });
  }, [allBuses, clientFilters, parsedSmart]);

  const counts = useMemo(() => {
    let primo = 0;
    let ac = 0;
    let nonAc = 0;
    let sleeper = 0;
    let seater = 0;
    let gps = 0;
    let refundable = 0;
    let mTicket = 0;
    for (const b of allBuses) {
      if (b.IsPremium) primo++;
      if (b.IsAC) ac++;
      else nonAc++;
      if (b.IsSleeper) sleeper++;
      else seater++;
      if (b.IsGPS) gps++;
      if (b.NonRefundable === false) refundable++;
      if (b.MTicket) mTicket++;
    }
    return { primo, ac, nonAc, sleeper, seater, gps, refundable, mTicket };
  }, [allBuses]);

  const rtcGroups = useMemo(() => {
    const rtcPatterns = [
      "KSRTC",
      "TGSRTC",
      "TSRTC",
      "APSRTC",
      "MSRTC",
      "GSRTC",
      "SETC",
      "RSRTC",
      "UPSRTC",
      "KERALA RTC",
    ];
    const groups = new Map<
      string,
      { label: string; operators: string[]; count: number; minFare: number }
    >();
    for (const b of allBuses) {
      const upper = b.CompanyName.toUpperCase();
      const matched = rtcPatterns.find((p) => upper.includes(p));
      if (!matched) continue;
      const bFare = displayBusFare(b);
      const existing = groups.get(matched) ?? {
        label: matched === "TSRTC" ? "TGSRTC" : matched,
        operators: [],
        count: 0,
        minFare: bFare,
      };
      if (!existing.operators.includes(b.CompanyName)) {
        existing.operators.push(b.CompanyName);
      }
      existing.count += 1;
      existing.minFare = Math.min(existing.minFare, bFare);
      groups.set(matched, existing);
    }
    return [...groups.values()];
  }, [allBuses]);

  function applyUrlFilters(next: Filters) {
    setDraft(next);
    const updated = new URLSearchParams(params);
    for (const key of [
      "isAC",
      "isSleeper",
      "operator",
      "minFare",
      "maxFare",
      "sortBy",
    ] as const) {
      if (next[key]) updated.set(key, next[key]!);
      else updated.delete(key);
    }
    setVisibleCount(24);
    router.push(`${pathname}?${updated}`);
  }

  function clearAllFilters() {
    setSmartFilterQuery("");
    setClientFilters(emptyClientFilters);
    applyUrlFilters({ sortBy: filters.sortBy });
  }

  if (!trip) {
    return (
      <div className="wrap section stack">
        <Empty title={t("Start a bus search", "बस खोज शुरू करें")}>
          <p>
            {t(
              "Choose your origin, destination, and date to view available buses.",
              "बसें देखने के लिए शहर और तिथि चुनें।",
            )}
          </p>
        </Empty>
        <SearchBox defaultDate={today} />
      </div>
    );
  }

  const j = trip;
  const walletBalance = Number(profile.data?.walletBalance ?? 0);

  const dateObj = new Date(j.journeyDate.slice(0, 10) + "T00:00:00Z");
  const mobileDayMonth = Number.isFinite(dateObj.getTime())
    ? new Intl.DateTimeFormat("en-IN", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      }).format(dateObj)
    : j.journeyDate;
  const mobileWeekday = Number.isFinite(dateObj.getTime())
    ? new Intl.DateTimeFormat("en-IN", {
        weekday: "short",
        timeZone: "UTC",
      }).format(dateObj)
    : "";

  const activeClientFilterCount =
    clientFilters.depBuckets.length +
    clientFilters.arrBuckets.length +
    clientFilters.amenities.length +
    clientFilters.operators.length +
    clientFilters.boardings.length +
    clientFilters.droppings.length +
    (clientFilters.onlyFreeCancel ? 1 : 0) +
    (clientFilters.onlyGps ? 1 : 0) +
    (clientFilters.onlyMTicket ? 1 : 0) +
    (clientFilters.onlyPrimo ? 1 : 0) +
    (parsedSmart.active ? 1 : 0);

  return (
    <div className="rb-srp-page">
      {/* RedBus SRP Header: Route Summary + Guarantees + Inline Search Bar (morphs into navbar on scroll) */}
      <div className="rb-srp-topbar">
        <div className="wrap rb-srp-topbar-inner">
          <div className="rb-srp-route-summary">
            <Link
              href="/"
              className="icon-button"
              aria-label={t("Back to home", "होम पर लौटें")}
            >
              <ChevronLeft size={18} aria-hidden />
            </Link>
            <div className="rb-srp-route-copy">
              <h1>
                {j.from} → {j.to}
              </h1>
              <p className="muted">
                <span className="rb-srp-date-inline">
                  {dateLabel(j.journeyDate)} ·{" "}
                </span>
                {!query.isPending && !query.isError && (
                  <strong>
                    {filteredBuses.length}{" "}
                    {filteredBuses.length === 1
                      ? t("bus", "बस")
                      : t("buses", "बसें")}
                  </strong>
                )}
              </p>
            </div>
            <button
              type="button"
              className="rb-srp-mobile-edit-btn"
              onClick={() => setMobileModifyOpen(true)}
              aria-label={t("Edit route or date", "रूट या तिथि बदलें")}
            >
              <Pencil size={14} aria-hidden />
            </button>
          </div>

          <div
            className="ab-day-switcher"
            role="group"
            aria-label={t("Change journey date", "यात्रा तिथि बदलें")}
          >
            <button
              type="button"
              className="ab-day-btn"
              disabled={j.journeyDate <= today}
              onClick={() => {
                const updated = new URLSearchParams(params);
                updated.set("journeyDate", shiftDate(j.journeyDate, -1));
                router.push(`${pathname}?${updated}`);
              }}
              aria-label={t("Previous day", "पिछला दिन")}
            >
              <ChevronLeft size={15} aria-hidden />
              <span>{t("Prev", "पिछला")}</span>
            </button>
            <span className="ab-day-current">
              {shortDateLabel(j.journeyDate)}
            </span>
            <button
              type="button"
              className="ab-day-btn"
              onClick={() => {
                const updated = new URLSearchParams(params);
                updated.set("journeyDate", shiftDate(j.journeyDate, 1));
                router.push(`${pathname}?${updated}`);
              }}
              aria-label={t("Next day", "अगला दिन")}
            >
              <span>{t("Next", "अगला")}</span>
              <ChevronRight size={15} aria-hidden />
            </button>
          </div>

          <button
            type="button"
            className="rb-srp-mobile-date-pill"
            onClick={() => setMobileDateOpen(true)}
            aria-label={t("Change journey date", "यात्रा तिथि बदलें")}
          >
            <span className="rb-date-chip-top">{mobileDayMonth}</span>
            {mobileWeekday && (
              <span className="rb-date-chip-sub">{mobileWeekday}</span>
            )}
          </button>
        </div>

        {/* Sticky Mobile Quick Filter Chip Shelf (stays pinned directly under route header) */}
        <div className="rb-mobile-filter-shelf">
          <div className="rb-mobile-filter-bar">
            <button
              type="button"
              className="rb-filter-sort-pill"
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen(true)}
            >
              <SlidersHorizontal size={14} aria-hidden />
              <span>
                {t("Filter & Sort", "फ़िल्टर व क्रम")}
                {activeClientFilterCount +
                  (filters.isAC ? 1 : 0) +
                  (filters.isSleeper ? 1 : 0) +
                  (filters.sortBy ? 1 : 0) >
                0
                  ? ` (${
                      activeClientFilterCount +
                      (filters.isAC ? 1 : 0) +
                      (filters.isSleeper ? 1 : 0) +
                      (filters.sortBy ? 1 : 0)
                    })`
                  : ""}
              </span>
            </button>
            <button
              type="button"
              className={
                clientFilters.onlyPrimo ? "rb-pill-tab active" : "rb-pill-tab"
              }
              onClick={() =>
                setClientFilters((prev) => ({
                  ...prev,
                  onlyPrimo: !prev.onlyPrimo,
                }))
              }
            >
              <Sparkles size={13} aria-hidden />
              Primo Bus ({counts.primo})
            </button>
            <button
              type="button"
              className={
                clientFilters.onlyFreeCancel
                  ? "rb-pill-tab active"
                  : "rb-pill-tab"
              }
              onClick={() =>
                setClientFilters((prev) => ({
                  ...prev,
                  onlyFreeCancel: !prev.onlyFreeCancel,
                }))
              }
            >
              <ShieldCheck size={13} aria-hidden />
              {t("Refundable", "रिफंड योग्य")} ({counts.refundable})
            </button>
            <button
              type="button"
              className={
                filters.isAC === "true" ? "rb-pill-tab active" : "rb-pill-tab"
              }
              onClick={() =>
                applyUrlFilters({
                  ...filters,
                  isAC: filters.isAC === "true" ? undefined : "true",
                })
              }
            >
              <Snowflake size={13} aria-hidden />
              AC ({counts.ac})
            </button>
            <button
              type="button"
              className={
                filters.isSleeper === "true"
                  ? "rb-pill-tab active"
                  : "rb-pill-tab"
              }
              onClick={() =>
                applyUrlFilters({
                  ...filters,
                  isSleeper: filters.isSleeper === "true" ? undefined : "true",
                })
              }
            >
              <BedDouble size={13} aria-hidden />
              SLEEPER ({counts.sleeper})
            </button>
            <button
              type="button"
              className={
                clientFilters.onlyGps ? "rb-pill-tab active" : "rb-pill-tab"
              }
              onClick={() =>
                setClientFilters((prev) => ({
                  ...prev,
                  onlyGps: !prev.onlyGps,
                }))
              }
            >
              <Navigation size={13} aria-hidden />
              {t("Live Tracking", "लाइव ट्रैकिंग")} ({counts.gps})
            </button>
          </div>
        </div>

        {/* Inline Hero Search Bar (Desktop only; docks into top navbar on scroll down) */}
        <div
          className={
            docked && !modifyOpen
              ? "wrap rb-srp-search-holder docked-hidden"
              : "wrap rb-srp-search-holder"
          }
          aria-hidden={docked && !modifyOpen}
        >
          <SearchBox initial={j} defaultDate={today} compact />
        </div>

        <div
          className={docked ? "rb-srp-subbar docked-hidden" : "rb-srp-subbar"}
          aria-hidden={docked}
        >
          <div className="wrap rb-srp-subbar-inner">
            <span className="rb-srp-mode-tab active">
              <BusFront size={15} aria-hidden />
              <span>{t("Bus", "बस")}</span>
            </span>
          </div>
        </div>
      </div>

      <div className="wrap rb-srp-body">
        {/* Mobile Scroll-Away AI Smart Filter */}
        <div className="rb-mobile-ai-section">
          <span className="rb-mobile-ai-title">
            {t("AI Smart filter", "AI स्मार्ट फ़िल्टर")}
          </span>
          <div className="rb-mobile-ai-bar">
            <Sparkles size={15} className="rb-ai-spark" aria-hidden />
            <input
              type="search"
              value={smartFilterQuery}
              onChange={(e) => setSmartFilterQuery(e.target.value)}
              placeholder={t(
                "Try: AC sleeper under 1000",
                "उदाहरण: AC sleeper under 1000",
              )}
              aria-label={t("Quick bus filter", "त्वरित बस फ़िल्टर")}
            />
            {smartFilterQuery && (
              <button
                type="button"
                className="rb-clear-btn"
                onClick={() => setSmartFilterQuery("")}
                aria-label={t("Clear smart filter", "फ़िल्टर साफ़ करें")}
              >
                <X size={13} aria-hidden />
              </button>
            )}
            <span className="rb-ai-go-pill" aria-hidden>
              <ArrowRight size={14} />
            </span>
          </div>
        </div>

        <div className="results-layout">
          {/* Left Sticky Filter Sidebar */}
          <aside className="rb-filter-sidebar panel">
            <div className="rb-filter-header">
              <div className="rb-filter-title">
                <Filter size={16} aria-hidden />
                <h2>{t("Filter buses", "बस फ़िल्टर")}</h2>
              </div>
              {(activeClientFilterCount > 0 ||
                filters.isAC ||
                filters.isSleeper ||
                filters.operator ||
                filters.minFare ||
                filters.maxFare) && (
                <button
                  type="button"
                  className="text-button"
                  onClick={clearAllFilters}
                >
                  <RotateCcw size={13} aria-hidden />
                  {t("Clear all", "सभी हटाएँ")}
                </button>
              )}
            </div>

            <div className="rb-ai-filter-box">
              <label className="rb-ai-filter-label" htmlFor="ai-smart-filter">
                <Sparkles size={14} aria-hidden />
                <span>{t("AI Smart Filter", "AI स्मार्ट फ़िल्टर")}</span>
              </label>
              <div className="rb-ai-filter-input-wrap">
                <input
                  id="ai-smart-filter"
                  type="search"
                  value={smartFilterQuery}
                  onChange={(e) => setSmartFilterQuery(e.target.value)}
                  placeholder={t(
                    "Try: AC sleeper under 1000",
                    "उदाहरण: AC sleeper under 1000",
                  )}
                />
                {smartFilterQuery && (
                  <button
                    type="button"
                    className="rb-clear-btn"
                    aria-label={t("Clear smart filter", "फ़िल्टर साफ़ करें")}
                    onClick={() => setSmartFilterQuery("")}
                  >
                    <X size={13} aria-hidden />
                  </button>
                )}
              </div>
              {parsedSmart.active && (
                <small className="muted rb-ai-filter-hint">
                  {t(
                    `Matched ${filteredBuses.length} of ${allBuses.length} buses`,
                    `${allBuses.length} में से ${filteredBuses.length} बसें मिलीं`,
                  )}
                </small>
              )}
            </div>

            <div className={filtersOpen ? "filter-body open" : "filter-body"}>
              {/* Quick feature pills with live counts (RedBus Filter buses style) */}
              <div className="rb-filter-group">
                <h3>{t("Filter buses", "बस फ़िल्टर")}</h3>
                <div className="rb-chip-stack">
                  <button
                    type="button"
                    className={
                      clientFilters.onlyPrimo
                        ? "rb-filter-chip active"
                        : "rb-filter-chip"
                    }
                    onClick={() =>
                      setClientFilters((f) => ({
                        ...f,
                        onlyPrimo: !f.onlyPrimo,
                      }))
                    }
                  >
                    <Sparkles size={14} aria-hidden />
                    <span className="rb-chip-label">Primo Bus</span>
                    <small className="rb-chip-count">({counts.primo})</small>
                  </button>
                  <button
                    type="button"
                    className={
                      clientFilters.onlyFreeCancel
                        ? "rb-filter-chip active"
                        : "rb-filter-chip"
                    }
                    onClick={() =>
                      setClientFilters((f) => ({
                        ...f,
                        onlyFreeCancel: !f.onlyFreeCancel,
                      }))
                    }
                  >
                    <ShieldCheck size={14} aria-hidden />
                    <span className="rb-chip-label">
                      {t("Refundable", "रिफंड योग्य")}
                    </span>
                    <small className="rb-chip-count">
                      ({counts.refundable})
                    </small>
                  </button>
                  <button
                    type="button"
                    className={
                      filters.isAC === "true"
                        ? "rb-filter-chip active"
                        : "rb-filter-chip"
                    }
                    onClick={() =>
                      applyUrlFilters({
                        ...filters,
                        isAC: filters.isAC === "true" ? undefined : "true",
                      })
                    }
                  >
                    <Snowflake size={14} aria-hidden />
                    <span className="rb-chip-label">AC</span>
                    <small className="rb-chip-count">({counts.ac})</small>
                  </button>
                  <button
                    type="button"
                    className={
                      filters.isSleeper === "true"
                        ? "rb-filter-chip active"
                        : "rb-filter-chip"
                    }
                    onClick={() =>
                      applyUrlFilters({
                        ...filters,
                        isSleeper:
                          filters.isSleeper === "true" ? undefined : "true",
                      })
                    }
                  >
                    <BedDouble size={14} aria-hidden />
                    <span className="rb-chip-label">SLEEPER</span>
                    <small className="rb-chip-count">({counts.sleeper})</small>
                  </button>
                  <button
                    type="button"
                    className={
                      filters.isSleeper === "false"
                        ? "rb-filter-chip active"
                        : "rb-filter-chip"
                    }
                    onClick={() =>
                      applyUrlFilters({
                        ...filters,
                        isSleeper:
                          filters.isSleeper === "false" ? undefined : "false",
                      })
                    }
                  >
                    <Armchair size={14} aria-hidden />
                    <span className="rb-chip-label">SEATER</span>
                    <small className="rb-chip-count">({counts.seater})</small>
                  </button>
                  <button
                    type="button"
                    className={
                      filters.isAC === "false"
                        ? "rb-filter-chip active"
                        : "rb-filter-chip"
                    }
                    onClick={() =>
                      applyUrlFilters({
                        ...filters,
                        isAC: filters.isAC === "false" ? undefined : "false",
                      })
                    }
                  >
                    <Wind size={14} aria-hidden />
                    <span className="rb-chip-label">NON-AC</span>
                    <small className="rb-chip-count">({counts.nonAc})</small>
                  </button>
                  <button
                    type="button"
                    className={
                      clientFilters.onlyGps
                        ? "rb-filter-chip active"
                        : "rb-filter-chip"
                    }
                    onClick={() =>
                      setClientFilters((f) => ({ ...f, onlyGps: !f.onlyGps }))
                    }
                  >
                    <Navigation size={14} aria-hidden />
                    <span className="rb-chip-label">
                      {t("Live Tracking", "लाइव ट्रैकिंग")}
                    </span>
                    <small className="rb-chip-count">({counts.gps})</small>
                  </button>
                  <button
                    type="button"
                    className={
                      clientFilters.onlyMTicket
                        ? "rb-filter-chip active"
                        : "rb-filter-chip"
                    }
                    onClick={() =>
                      setClientFilters((f) => ({
                        ...f,
                        onlyMTicket: !f.onlyMTicket,
                      }))
                    }
                  >
                    <Ticket size={14} aria-hidden />
                    <span className="rb-chip-label">M-Ticket</span>
                    <small className="rb-chip-count">({counts.mTicket})</small>
                  </button>
                </div>
              </div>

              {/* Departure time buckets */}
              <div className="rb-filter-group">
                <h3>{t("Departure time", "प्रस्थान समय")}</h3>
                <div className="rb-bucket-grid">
                  {(
                    ["NIGHT", "MORNING", "AFTERNOON", "EVENING"] as TimeBucket[]
                  ).map((bucket) => {
                    const active = clientFilters.depBuckets.includes(bucket);
                    return (
                      <button
                        key={bucket}
                        type="button"
                        className={
                          active ? "rb-bucket-btn active" : "rb-bucket-btn"
                        }
                        onClick={() =>
                          setClientFilters((f) => ({
                            ...f,
                            depBuckets: toggleItem(f.depBuckets, bucket),
                          }))
                        }
                      >
                        <strong>
                          {t(bucketLabels[bucket].en, bucketLabels[bucket].hi)}
                        </strong>
                        <small>
                          {bucketLabels[bucket].range} (
                          {facets.depCounts[bucket]})
                        </small>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Arrival time buckets */}
              <div className="rb-filter-group">
                <h3>{t("Arrival time", "आगमन समय")}</h3>
                <div className="rb-bucket-grid">
                  {(
                    ["NIGHT", "MORNING", "AFTERNOON", "EVENING"] as TimeBucket[]
                  ).map((bucket) => {
                    const active = clientFilters.arrBuckets.includes(bucket);
                    return (
                      <button
                        key={bucket}
                        type="button"
                        className={
                          active ? "rb-bucket-btn active" : "rb-bucket-btn"
                        }
                        onClick={() =>
                          setClientFilters((f) => ({
                            ...f,
                            arrBuckets: toggleItem(f.arrBuckets, bucket),
                          }))
                        }
                      >
                        <strong>
                          {t(bucketLabels[bucket].en, bucketLabels[bucket].hi)}
                        </strong>
                        <small>
                          {bucketLabels[bucket].range} (
                          {facets.arrCounts[bucket]})
                        </small>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Server-backed Bus Type & Fare Filters */}
              <form
                className="rb-filter-group stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  applyUrlFilters(draft);
                }}
              >
                <h3>{t("Bus type & fare", "बस प्रकार और किराया")}</h3>
                <label>
                  {t("Air conditioning", "एयर कंडीशनिंग")}
                  <select
                    value={draft.isAC ?? ""}
                    onChange={(e) =>
                      setDraft({ ...draft, isAC: e.target.value || undefined })
                    }
                  >
                    <option value="">{t("Any", "कोई भी")}</option>
                    <option value="true">AC</option>
                    <option value="false">Non-AC</option>
                  </select>
                </label>
                <label>
                  {t("Seat style", "सीट प्रकार")}
                  <select
                    value={draft.isSleeper ?? ""}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        isSleeper: e.target.value || undefined,
                      })
                    }
                  >
                    <option value="">{t("Any", "कोई भी")}</option>
                    <option value="true">Sleeper</option>
                    <option value="false">Seater</option>
                  </select>
                </label>
                <label>
                  {t("Operator name", "ऑपरेटर का नाम")}
                  <input
                    value={draft.operator ?? ""}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        operator: e.target.value || undefined,
                      })
                    }
                    placeholder={t("e.g. SRS, VRL, KSRTC", "उदा. VRL, KSRTC")}
                  />
                </label>
                <div className="two-cols filter-fare">
                  <label>
                    {t("Min ₹", "न्यूनतम ₹")}
                    <input
                      inputMode="numeric"
                      value={draft.minFare ?? ""}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          minFare: e.target.value || undefined,
                        })
                      }
                    />
                  </label>
                  <label>
                    {t("Max ₹", "अधिकतम ₹")}
                    <input
                      inputMode="numeric"
                      value={draft.maxFare ?? ""}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          maxFare: e.target.value || undefined,
                        })
                      }
                    />
                  </label>
                </div>
                <button className="button primary pill-btn" type="submit">
                  {t("Apply filters", "फ़िल्टर लागू करें")}
                </button>
              </form>

              {/* Operators checkbox list */}
              {facets.operators.length > 0 && (
                <details className="rb-filter-group" open>
                  <summary>{t("Bus operators", "बस ऑपरेटर")}</summary>
                  <div className="rb-check-list">
                    {facets.operators.slice(0, 12).map(([name, cnt]) => (
                      <label key={name} className="rb-check-row">
                        <input
                          type="checkbox"
                          checked={clientFilters.operators.includes(name)}
                          onChange={() =>
                            setClientFilters((f) => ({
                              ...f,
                              operators: toggleItem(f.operators, name),
                            }))
                          }
                        />
                        <span>{name}</span>
                        <small className="muted">({cnt})</small>
                      </label>
                    ))}
                  </div>
                </details>
              )}

              {/* Boarding & Dropping filters */}
              {facets.boardings.length > 0 && (
                <details className="rb-filter-group">
                  <summary>
                    <MapPin size={14} aria-hidden />{" "}
                    {t("Boarding points", "बोर्डिंग पॉइंट")}
                  </summary>
                  <input
                    className="rb-mini-search"
                    placeholder={t("Search boarding stop…", "बोर्डिंग स्टॉप खोजें…")}
                    value={boardingSearch}
                    onChange={(e) => setBoardingSearch(e.target.value)}
                  />
                  <div className="rb-check-list">
                    {facets.boardings
                      .filter(([name]) =>
                        name
                          .toLowerCase()
                          .includes(boardingSearch.toLowerCase()),
                      )
                      .map(([name, cnt]) => (
                        <label key={name} className="rb-check-row">
                          <input
                            type="checkbox"
                            checked={clientFilters.boardings.includes(name)}
                            onChange={() =>
                              setClientFilters((f) => ({
                                ...f,
                                boardings: toggleItem(f.boardings, name),
                              }))
                            }
                          />
                          <span>{name}</span>
                          <small className="muted">({cnt})</small>
                        </label>
                      ))}
                  </div>
                </details>
              )}

              {/* Dropping points */}
              {facets.droppings.length > 0 && (
                <details className="rb-filter-group">
                  <summary>
                    <MapPin size={14} aria-hidden />{" "}
                    {t("Dropping points", "ड्रॉपिंग पॉइंट")}
                  </summary>
                  <input
                    className="rb-mini-search"
                    placeholder={t("Search dropping stop…", "ड्रॉपिंग स्टॉप खोजें…")}
                    value={droppingSearch}
                    onChange={(e) => setDroppingSearch(e.target.value)}
                  />
                  <div className="rb-check-list">
                    {facets.droppings
                      .filter(([name]) =>
                        name
                          .toLowerCase()
                          .includes(droppingSearch.toLowerCase()),
                      )
                      .map(([name, cnt]) => (
                        <label key={name} className="rb-check-row">
                          <input
                            type="checkbox"
                            checked={clientFilters.droppings.includes(name)}
                            onChange={() =>
                              setClientFilters((f) => ({
                                ...f,
                                droppings: toggleItem(f.droppings, name),
                              }))
                            }
                          />
                          <span>{name}</span>
                          <small className="muted">({cnt})</small>
                        </label>
                      ))}
                  </div>
                </details>
              )}

              {/* Amenities */}
              {facets.amenities.length > 0 && (
                <details className="rb-filter-group">
                  <summary>{t("Amenities", "सुविधाएँ")}</summary>
                  <div className="rb-check-list">
                    {facets.amenities.slice(0, 12).map(([name, cnt]) => (
                      <label key={name} className="rb-check-row">
                        <input
                          type="checkbox"
                          checked={clientFilters.amenities.includes(name)}
                          onChange={() =>
                            setClientFilters((f) => ({
                              ...f,
                              amenities: toggleItem(f.amenities, name),
                            }))
                          }
                        />
                        <span>{name}</span>
                        <small className="muted">({cnt})</small>
                      </label>
                    ))}
                  </div>
                </details>
              )}
            </div>
          </aside>

          {/* Right Results Column */}
          <div className="stack">
            <div className="rb-sort-bar panel">
              <strong className="rb-sort-count">
                {query.isPending
                  ? t("Searching buses…", "बसें खोज रहे हैं…")
                  : `${filteredBuses.length} ${
                      filteredBuses.length === 1
                        ? t("bus found", "बस मिली")
                        : t("buses found", "बसें मिलीं")
                    }`}
              </strong>
              <span className="rb-sort-label">{t("Sort by:", "क्रम:")}</span>
              <div className="rb-sort-pills">
                {(
                  [
                    [undefined, t("Recommended", "सुझावित")],
                    ["fare_asc", t("Cheapest", "सबसे सस्ता")],
                    ["fare_desc", t("Highest fare", "सबसे महंगा")],
                    ["departure_asc", t("Earliest", "जल्दी प्रस्थान")],
                    ["departure_desc", t("Latest", "देर से प्रस्थान")],
                    ["duration_asc", t("Fastest", "सबसे तेज़")],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={filters.sortBy === key}
                    className={
                      filters.sortBy === key
                        ? "rb-sort-pill active"
                        : "rb-sort-pill"
                    }
                    onClick={() => applyUrlFilters({ ...filters, sortBy: key })}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <label className="ab-sort-select-mobile">
                <span className="sr-only">{t("Sort by", "क्रमबद्ध करें")}</span>
                <select
                  value={filters.sortBy ?? ""}
                  onChange={(e) =>
                    applyUrlFilters({
                      ...filters,
                      sortBy: (e.target.value ||
                        undefined) as Filters["sortBy"],
                    })
                  }
                >
                  <option value="">{t("Recommended", "सुझावित")}</option>
                  <option value="fare_asc">
                    {t("Lowest fare", "सबसे सस्ता")}
                  </option>
                  <option value="fare_desc">
                    {t("Highest fare", "सबसे महंगा")}
                  </option>
                  <option value="departure_asc">
                    {t("Earliest departure", "जल्दी प्रस्थान")}
                  </option>
                  <option value="departure_desc">
                    {t("Latest departure", "देर से प्रस्थान")}
                  </option>
                  <option value="duration_asc">
                    {t("Shortest duration", "सबसे तेज़")}
                  </option>
                </select>
              </label>
            </div>

            {(activeClientFilterCount > 0 ||
              filters.isAC ||
              filters.isSleeper ||
              filters.operator ||
              filters.minFare ||
              filters.maxFare) && (
              <div
                className="ab-active-filters"
                aria-label={t("Active filters", "सक्रिय फ़िल्टर")}
              >
                {filters.isAC && (
                  <button
                    type="button"
                    className="ab-active-chip"
                    onClick={() =>
                      applyUrlFilters({ ...filters, isAC: undefined })
                    }
                  >
                    <span>{filters.isAC === "true" ? "AC" : "Non-AC"}</span>
                    <X size={12} aria-hidden />
                  </button>
                )}
                {filters.isSleeper && (
                  <button
                    type="button"
                    className="ab-active-chip"
                    onClick={() =>
                      applyUrlFilters({ ...filters, isSleeper: undefined })
                    }
                  >
                    <span>
                      {filters.isSleeper === "true" ? "Sleeper" : "Seater"}
                    </span>
                    <X size={12} aria-hidden />
                  </button>
                )}
                {filters.operator && (
                  <button
                    type="button"
                    className="ab-active-chip"
                    onClick={() =>
                      applyUrlFilters({ ...filters, operator: undefined })
                    }
                  >
                    <span>{filters.operator}</span>
                    <X size={12} aria-hidden />
                  </button>
                )}
                {clientFilters.onlyFreeCancel && (
                  <button
                    type="button"
                    className="ab-active-chip"
                    onClick={() =>
                      setClientFilters((f) => ({ ...f, onlyFreeCancel: false }))
                    }
                  >
                    <span>{t("Refundable", "रिफंड योग्य")}</span>
                    <X size={12} aria-hidden />
                  </button>
                )}
                {clientFilters.onlyGps && (
                  <button
                    type="button"
                    className="ab-active-chip"
                    onClick={() =>
                      setClientFilters((f) => ({ ...f, onlyGps: false }))
                    }
                  >
                    <span>GPS</span>
                    <X size={12} aria-hidden />
                  </button>
                )}
                {clientFilters.onlyPrimo && (
                  <button
                    type="button"
                    className="ab-active-chip"
                    onClick={() =>
                      setClientFilters((f) => ({ ...f, onlyPrimo: false }))
                    }
                  >
                    <span>Primo</span>
                    <X size={12} aria-hidden />
                  </button>
                )}
                {clientFilters.depBuckets.map((b) => (
                  <button
                    key={"dep-" + b}
                    type="button"
                    className="ab-active-chip"
                    onClick={() =>
                      setClientFilters((f) => ({
                        ...f,
                        depBuckets: toggleItem(f.depBuckets, b),
                      }))
                    }
                  >
                    <span>
                      Dep: {t(bucketLabels[b].en, bucketLabels[b].hi)}
                    </span>
                    <X size={12} aria-hidden />
                  </button>
                ))}
                {clientFilters.operators.map((op) => (
                  <button
                    key={"op-" + op}
                    type="button"
                    className="ab-active-chip"
                    onClick={() =>
                      setClientFilters((f) => ({
                        ...f,
                        operators: toggleItem(f.operators, op),
                      }))
                    }
                  >
                    <span>{op}</span>
                    <X size={12} aria-hidden />
                  </button>
                ))}
                <button
                  type="button"
                  className="text-button"
                  onClick={clearAllFilters}
                >
                  {t("Clear all", "सभी हटाएँ")}
                </button>
              </div>
            )}

            {walletBalance > 0 && (
              <div className="rb-wallet-strip">
                <Wallet size={15} aria-hidden />
                <span>
                  <strong>{fare(walletBalance)}</strong>{" "}
                  {t("in your AiBus wallet", "आपके AiBus वॉलेट में")}
                </span>
              </div>
            )}

            {rtcGroups.length > 0 &&
              clientFilters.operators.length === 0 &&
              !query.isPending && (
                <div className="rb-rtc-stack-list">
                  {rtcGroups.map((grp) => (
                    <article key={grp.label} className="rb-rtc-stack-card">
                      <div className="rb-rtc-stack-top">
                        <span className="rb-rtc-tag">
                          {t("State Government RTC", "राज्य परिवहन निगम")}
                        </span>
                      </div>
                      <div className="rb-rtc-stack-body">
                        <span className="rb-rtc-emblem" aria-hidden>
                          <Landmark size={19} />
                        </span>
                        <div className="rb-rtc-stack-copy">
                          <strong>{grp.label} Buses</strong>
                          <small className="muted">
                            {grp.count}{" "}
                            {grp.count === 1
                              ? t("bus starting from", "बस शुरुआती किराया")
                              : t(
                                  "buses starting from",
                                  "बसें शुरुआती किराया",
                                )}{" "}
                            <strong>{fare(grp.minFare)}</strong>
                          </small>
                        </div>
                        <button
                          type="button"
                          className="button primary pill-btn rb-rtc-show-btn"
                          onClick={() =>
                            setClientFilters((f) => ({
                              ...f,
                              operators: grp.operators,
                            }))
                          }
                        >
                          <span className="rb-rtc-btn-text">
                            {t("Show buses", "बसें देखें")}
                          </span>
                          <ChevronRight size={16} aria-hidden />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}

            {query.isPending ? (
              <SearchResultsSkeleton
                label={t("Searching buses", "बसें खोजी जा रही हैं")}
              />
            ) : query.isError ? (
              <Problem error={query.error} retry={() => query.refetch()} />
            ) : !filteredBuses.length ? (
              <Empty title={t("No buses found", "कोई बस नहीं मिली")}>
                <p>
                  {t(
                    "No buses matched your selected filters or date. Try clearing filters or checking the next day.",
                    "चुने गए फ़िल्टर या तिथि के लिए कोई बस नहीं मिली। फ़िल्टर हटाएँ या अगला दिन देखें।",
                  )}
                </p>
                <div className="center-row">
                  <button
                    type="button"
                    className="button secondary pill-btn"
                    onClick={clearAllFilters}
                  >
                    {t("Reset all filters", "सभी फ़िल्टर रीसेट करें")}
                  </button>
                </div>
              </Empty>
            ) : (
              <div className="stack">
                {filteredBuses.slice(0, visibleCount).map((item) => (
                  <BusCard
                    key={`${item.RouteBusId}:${item.TripId}`}
                    bus={item}
                    womenOnly={womenOnly}
                    onPick={(button) => {
                      opener.current = button;
                      setSelected(item);
                    }}
                  />
                ))}
                {filteredBuses.length > visibleCount && (
                  <div className="center-row">
                    <button
                      type="button"
                      className="button secondary pill-btn"
                      onClick={() => setVisibleCount((c) => c + 24)}
                    >
                      {t("Show more buses", "और बसें दिखाएँ")} (
                      {filteredBuses.length - visibleCount})
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {selected && (
        <SeatDialog
          bus={selected}
          journey={j}
          onClose={() => {
            setSelected(undefined);
            requestAnimationFrame(() => opener.current?.focus());
          }}
        />
      )}

      {/* Mobile Modify Search Bottom Sheet */}
      <Dialog.Root open={mobileModifyOpen} onOpenChange={setMobileModifyOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content
            className="rb-bottom-sheet rb-modify-sheet"
            aria-label={t("Modify search", "खोज बदलें")}
          >
            <div className="rb-sheet-head">
              <Dialog.Title>
                {t("Modify route or date", "रूट या तिथि बदलें")}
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
            <div className="rb-modify-sheet-body">
              <SearchBox initial={j} defaultDate={today} compact />
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Mobile SRP Inline Date Switcher Bottom Sheet */}
      <Dialog.Root open={mobileDateOpen} onOpenChange={setMobileDateOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content
            className="rb-bottom-sheet rb-date-sheet"
            aria-label={t("Select journey date", "यात्रा तिथि चुनें")}
          >
            <Dialog.Title className="sr-only">
              {t("Select journey date", "यात्रा तिथि चुनें")}
            </Dialog.Title>
            <CalendarPopover
              className="rb-date-sheet-cal"
              asDialog={false}
              value={j.journeyDate}
              minDate={today}
              onSelect={(nextDate) => {
                setMobileDateOpen(false);
                const updated = new URLSearchParams(params);
                updated.set("journeyDate", nextDate);
                router.push(`${pathname}?${updated}`);
              }}
              onClose={() => setMobileDateOpen(false)}
            />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* RedBus Split-Pane Sort & Filter Bottom Sheet (Mobile & Tablet) */}
      <Dialog.Root open={filtersOpen} onOpenChange={setFiltersOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content
            className="rb-bottom-sheet rb-filter-sheet"
            aria-label={t("Sort and filter buses", "बसें क्रमबद्ध और फ़िल्टर करें")}
          >
            <div className="rb-sheet-head">
              <Dialog.Title>
                {t("Sort and filter buses", "बसें फ़िल्टर और क्रमबद्ध करें")}
              </Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={t("Close filters", "फ़िल्टर बंद करें")}
                >
                  <X size={18} aria-hidden />
                </button>
              </Dialog.Close>
            </div>

            <div className="rb-split-filter-body">
              <nav
                className="rb-split-rail"
                aria-label={t("Filter categories", "फ़िल्टर श्रेणियाँ")}
              >
                {(
                  [
                    ["sort", t("Sort by", "क्रम")],
                    ["type", t("Bus type", "बस प्रकार")],
                    ["dep", t("Departure time", "प्रस्थान समय")],
                    ["arr", t("Arrival time", "आगमन समय")],
                    ["fare", t("Fare & Operator", "किराया व ऑपरेटर")],
                    ["operators", t("Operators", "ऑपरेटर")],
                    ["boardings", t("Boarding points", "बोर्डिंग पॉइंट")],
                    ["droppings", t("Dropping points", "ड्रॉपिंग पॉइंट")],
                    ["amenities", t("Amenities", "सुविधाएँ")],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={
                      mobileSheetCat === key
                        ? "rb-rail-item active"
                        : "rb-rail-item"
                    }
                    onClick={() => setMobileSheetCat(key)}
                  >
                    {label}
                  </button>
                ))}
              </nav>

              <div className="rb-split-pane">
                {mobileSheetCat === "sort" && (
                  <div className="rb-sheet-options">
                    {(
                      [
                        [undefined, t("Recommended", "सुझावित")],
                        ["fare_asc", t("Price: Lowest First", "सबसे कम किराया")],
                        [
                          "fare_desc",
                          t("Price: Highest First", "सबसे अधिक किराया"),
                        ],
                        [
                          "departure_asc",
                          t("Departure: Earliest First", "सबसे पहले प्रस्थान"),
                        ],
                        [
                          "departure_desc",
                          t("Departure: Latest First", "सबसे देर से प्रस्थान"),
                        ],
                        [
                          "duration_asc",
                          t("Duration: Fastest First", "सबसे तेज़"),
                        ],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={label} className="rb-sheet-radio-row">
                        <span>{label}</span>
                        <input
                          type="radio"
                          name="mobile-sort"
                          checked={draft.sortBy === key}
                          onChange={() =>
                            setDraft((d) => ({ ...d, sortBy: key }))
                          }
                        />
                      </label>
                    ))}
                  </div>
                )}

                {mobileSheetCat === "type" && (
                  <div className="rb-sheet-options">
                    <button
                      type="button"
                      className={
                        clientFilters.onlyPrimo
                          ? "rb-filter-chip active"
                          : "rb-filter-chip"
                      }
                      onClick={() =>
                        setClientFilters((f) => ({
                          ...f,
                          onlyPrimo: !f.onlyPrimo,
                        }))
                      }
                    >
                      <Sparkles size={14} aria-hidden />
                      <span className="rb-chip-label">Primo Bus</span>
                      <small className="rb-chip-count">({counts.primo})</small>
                    </button>
                    <button
                      type="button"
                      className={
                        clientFilters.onlyFreeCancel
                          ? "rb-filter-chip active"
                          : "rb-filter-chip"
                      }
                      onClick={() =>
                        setClientFilters((f) => ({
                          ...f,
                          onlyFreeCancel: !f.onlyFreeCancel,
                        }))
                      }
                    >
                      <ShieldCheck size={14} aria-hidden />
                      <span className="rb-chip-label">
                        {t("Refundable", "रिफंड योग्य")}
                      </span>
                      <small className="rb-chip-count">
                        ({counts.refundable})
                      </small>
                    </button>
                    <button
                      type="button"
                      className={
                        draft.isAC === "true"
                          ? "rb-filter-chip active"
                          : "rb-filter-chip"
                      }
                      onClick={() =>
                        setDraft((d) => ({
                          ...d,
                          isAC: d.isAC === "true" ? undefined : "true",
                        }))
                      }
                    >
                      <Snowflake size={14} aria-hidden />
                      <span className="rb-chip-label">AC</span>
                      <small className="rb-chip-count">({counts.ac})</small>
                    </button>
                    <button
                      type="button"
                      className={
                        draft.isAC === "false"
                          ? "rb-filter-chip active"
                          : "rb-filter-chip"
                      }
                      onClick={() =>
                        setDraft((d) => ({
                          ...d,
                          isAC: d.isAC === "false" ? undefined : "false",
                        }))
                      }
                    >
                      <Wind size={14} aria-hidden />
                      <span className="rb-chip-label">NON-AC</span>
                      <small className="rb-chip-count">({counts.nonAc})</small>
                    </button>
                    <button
                      type="button"
                      className={
                        draft.isSleeper === "true"
                          ? "rb-filter-chip active"
                          : "rb-filter-chip"
                      }
                      onClick={() =>
                        setDraft((d) => ({
                          ...d,
                          isSleeper:
                            d.isSleeper === "true" ? undefined : "true",
                        }))
                      }
                    >
                      <BedDouble size={14} aria-hidden />
                      <span className="rb-chip-label">SLEEPER</span>
                      <small className="rb-chip-count">
                        ({counts.sleeper})
                      </small>
                    </button>
                    <button
                      type="button"
                      className={
                        draft.isSleeper === "false"
                          ? "rb-filter-chip active"
                          : "rb-filter-chip"
                      }
                      onClick={() =>
                        setDraft((d) => ({
                          ...d,
                          isSleeper:
                            d.isSleeper === "false" ? undefined : "false",
                        }))
                      }
                    >
                      <Armchair size={14} aria-hidden />
                      <span className="rb-chip-label">SEATER</span>
                      <small className="rb-chip-count">({counts.seater})</small>
                    </button>
                    <button
                      type="button"
                      className={
                        clientFilters.onlyGps
                          ? "rb-filter-chip active"
                          : "rb-filter-chip"
                      }
                      onClick={() =>
                        setClientFilters((f) => ({ ...f, onlyGps: !f.onlyGps }))
                      }
                    >
                      <Navigation size={14} aria-hidden />
                      <span className="rb-chip-label">
                        {t("Live Tracking", "लाइव ट्रैकिंग")}
                      </span>
                      <small className="rb-chip-count">({counts.gps})</small>
                    </button>
                    <button
                      type="button"
                      className={
                        clientFilters.onlyMTicket
                          ? "rb-filter-chip active"
                          : "rb-filter-chip"
                      }
                      onClick={() =>
                        setClientFilters((f) => ({
                          ...f,
                          onlyMTicket: !f.onlyMTicket,
                        }))
                      }
                    >
                      <Ticket size={14} aria-hidden />
                      <span className="rb-chip-label">M-Ticket</span>
                      <small className="rb-chip-count">
                        ({counts.mTicket})
                      </small>
                    </button>
                  </div>
                )}

                {mobileSheetCat === "dep" && (
                  <div className="rb-sheet-options">
                    {(
                      [
                        "NIGHT",
                        "MORNING",
                        "AFTERNOON",
                        "EVENING",
                      ] as TimeBucket[]
                    ).map((bucket) => {
                      const active = clientFilters.depBuckets.includes(bucket);
                      return (
                        <button
                          key={bucket}
                          type="button"
                          className={
                            active ? "rb-bucket-btn active" : "rb-bucket-btn"
                          }
                          onClick={() =>
                            setClientFilters((f) => ({
                              ...f,
                              depBuckets: toggleItem(f.depBuckets, bucket),
                            }))
                          }
                        >
                          <strong>
                            {t(
                              bucketLabels[bucket].en,
                              bucketLabels[bucket].hi,
                            )}
                          </strong>
                          <small>
                            {bucketLabels[bucket].range} (
                            {facets.depCounts[bucket]})
                          </small>
                        </button>
                      );
                    })}
                  </div>
                )}

                {mobileSheetCat === "arr" && (
                  <div className="rb-sheet-options">
                    {(
                      [
                        "NIGHT",
                        "MORNING",
                        "AFTERNOON",
                        "EVENING",
                      ] as TimeBucket[]
                    ).map((bucket) => {
                      const active = clientFilters.arrBuckets.includes(bucket);
                      return (
                        <button
                          key={bucket}
                          type="button"
                          className={
                            active ? "rb-bucket-btn active" : "rb-bucket-btn"
                          }
                          onClick={() =>
                            setClientFilters((f) => ({
                              ...f,
                              arrBuckets: toggleItem(f.arrBuckets, bucket),
                            }))
                          }
                        >
                          <strong>
                            {t(
                              bucketLabels[bucket].en,
                              bucketLabels[bucket].hi,
                            )}
                          </strong>
                          <small>
                            {bucketLabels[bucket].range} (
                            {facets.arrCounts[bucket]})
                          </small>
                        </button>
                      );
                    })}
                  </div>
                )}

                {mobileSheetCat === "fare" && (
                  <div className="rb-sheet-options stack">
                    <label>
                      {t("Operator name", "ऑपरेटर का नाम")}
                      <input
                        value={draft.operator ?? ""}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            operator: e.target.value || undefined,
                          }))
                        }
                        placeholder={t(
                          "e.g. SRS, VRL, KSRTC",
                          "उदा. VRL, KSRTC",
                        )}
                      />
                    </label>
                    <div className="two-cols filter-fare">
                      <label>
                        {t("Min ₹", "न्यूनतम ₹")}
                        <input
                          inputMode="numeric"
                          value={draft.minFare ?? ""}
                          onChange={(e) =>
                            setDraft((d) => ({
                              ...d,
                              minFare: e.target.value || undefined,
                            }))
                          }
                        />
                      </label>
                      <label>
                        {t("Max ₹", "अधिकतम ₹")}
                        <input
                          inputMode="numeric"
                          value={draft.maxFare ?? ""}
                          onChange={(e) =>
                            setDraft((d) => ({
                              ...d,
                              maxFare: e.target.value || undefined,
                            }))
                          }
                        />
                      </label>
                    </div>
                  </div>
                )}

                {mobileSheetCat === "operators" && (
                  <div className="rb-sheet-options">
                    {facets.operators.length ? (
                      facets.operators.map(([name, cnt]) => (
                        <label key={name} className="rb-check-row">
                          <input
                            type="checkbox"
                            checked={clientFilters.operators.includes(name)}
                            onChange={() =>
                              setClientFilters((f) => ({
                                ...f,
                                operators: toggleItem(f.operators, name),
                              }))
                            }
                          />
                          <span>{name}</span>
                          <small className="muted">({cnt})</small>
                        </label>
                      ))
                    ) : (
                      <p className="muted">
                        {t("No operators available", "कोई ऑपरेटर नहीं")}
                      </p>
                    )}
                  </div>
                )}

                {mobileSheetCat === "boardings" && (
                  <div className="rb-sheet-options">
                    <input
                      className="rb-mini-search"
                      placeholder={t(
                        "Search boarding stop…",
                        "बोर्डिंग स्टॉप खोजें…",
                      )}
                      value={boardingSearch}
                      onChange={(e) => setBoardingSearch(e.target.value)}
                    />
                    {facets.boardings
                      .filter(([name]) =>
                        name
                          .toLowerCase()
                          .includes(boardingSearch.toLowerCase()),
                      )
                      .map(([name, cnt]) => (
                        <label key={name} className="rb-check-row">
                          <input
                            type="checkbox"
                            checked={clientFilters.boardings.includes(name)}
                            onChange={() =>
                              setClientFilters((f) => ({
                                ...f,
                                boardings: toggleItem(f.boardings, name),
                              }))
                            }
                          />
                          <span>{name}</span>
                          <small className="muted">({cnt})</small>
                        </label>
                      ))}
                  </div>
                )}

                {mobileSheetCat === "droppings" && (
                  <div className="rb-sheet-options">
                    <input
                      className="rb-mini-search"
                      placeholder={t(
                        "Search dropping stop…",
                        "ड्रॉपिंग स्टॉप खोजें…",
                      )}
                      value={droppingSearch}
                      onChange={(e) => setDroppingSearch(e.target.value)}
                    />
                    {facets.droppings
                      .filter(([name]) =>
                        name
                          .toLowerCase()
                          .includes(droppingSearch.toLowerCase()),
                      )
                      .map(([name, cnt]) => (
                        <label key={name} className="rb-check-row">
                          <input
                            type="checkbox"
                            checked={clientFilters.droppings.includes(name)}
                            onChange={() =>
                              setClientFilters((f) => ({
                                ...f,
                                droppings: toggleItem(f.droppings, name),
                              }))
                            }
                          />
                          <span>{name}</span>
                          <small className="muted">({cnt})</small>
                        </label>
                      ))}
                  </div>
                )}

                {mobileSheetCat === "amenities" && (
                  <div className="rb-sheet-options">
                    {facets.amenities.length ? (
                      facets.amenities.map(([name, cnt]) => (
                        <label key={name} className="rb-check-row">
                          <input
                            type="checkbox"
                            checked={clientFilters.amenities.includes(name)}
                            onChange={() =>
                              setClientFilters((f) => ({
                                ...f,
                                amenities: toggleItem(f.amenities, name),
                              }))
                            }
                          />
                          <span>{name}</span>
                          <small className="muted">({cnt})</small>
                        </label>
                      ))
                    ) : (
                      <p className="muted">
                        {t("No amenities listed", "कोई सुविधा सूचीबद्ध नहीं")}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="rb-sheet-footer">
              <button
                type="button"
                className="button secondary pill-btn"
                onClick={() => {
                  clearAllFilters();
                  setFiltersOpen(false);
                }}
              >
                {t("Clear all", "सभी हटाएँ")}
              </button>
              <button
                type="button"
                className="button primary pill-btn"
                onClick={() => {
                  applyUrlFilters(draft);
                  setFiltersOpen(false);
                }}
              >
                {t("Apply", "लागू करें")} ({filteredBuses.length})
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

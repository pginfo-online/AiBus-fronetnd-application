"use client";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  Building2,
  BusFront,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Headphones,
  Loader2,
  MapPin,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  Star,
  Users,
  X,
} from "lucide-react";
import { z } from "zod";
import { api } from "@/src/api/client";
import { city, type City } from "@/src/api/contracts";
import { usePreferences, useText } from "@/src/components/providers";
import {
  daysAhead,
  journey,
  shortDateLabel,
  type Journey,
} from "@/src/features/journey";

type Draft = {
  fromCityId?: number;
  toCityId?: number;
  from: string;
  to: string;
  journeyDate: string;
};

const RECENT_CITIES_KEY = "aibus-recent-cities";
const RECENT_ROUTES_KEY = "aibus-recent-routes";

type RecentRoute = {
  fromCityId: number;
  toCityId: number;
  from: string;
  to: string;
};

function readRecentRoutes(): RecentRoute[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_ROUTES_KEY);
    if (!raw) return [];
    const parsed = z
      .array(
        z.object({
          fromCityId: z.number().int().positive(),
          toCityId: z.number().int().positive(),
          from: z.string().min(1),
          to: z.string().min(1),
        }),
      )
      .safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data.slice(0, 3) : [];
  } catch {
    return [];
  }
}

function saveRecentRoute(route: RecentRoute) {
  if (typeof window === "undefined") return;
  try {
    const prev = readRecentRoutes().filter(
      (r) =>
        !(r.fromCityId === route.fromCityId && r.toCityId === route.toCityId),
    );
    window.localStorage.setItem(
      RECENT_ROUTES_KEY,
      JSON.stringify([route, ...prev].slice(0, 3)),
    );
  } catch {}
}

function HighlightMatch({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="rb-sugg-mark">{text.slice(idx, idx + q.length)}</mark>
      {text.slice(idx + q.length)}
    </>
  );
}

function readRecentCities(): City[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_CITIES_KEY);
    if (!raw) return [];
    const parsed = z.array(city).safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data.slice(0, 4) : [];
  } catch {
    return [];
  }
}

function saveRecentCity(selected: City) {
  if (typeof window === "undefined") return;
  try {
    const prev = readRecentCities().filter(
      (c) => c.providerCityId !== selected.providerCityId,
    );
    window.localStorage.setItem(
      RECENT_CITIES_KEY,
      JSON.stringify([selected, ...prev].slice(0, 4)),
    );
  } catch {}
}

function useCities(term: string, enabled: boolean) {
  const trimmed = term.trim();
  const [debounced, setDebounced] = useState(trimmed);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(trimmed), 160);
    return () => clearTimeout(id);
  }, [trimmed]);
  const waiting = trimmed !== "" && debounced !== trimmed;
  const query = useQuery({
    queryKey: ["cities", trimmed],
    enabled: enabled && !waiting,
    staleTime: 60_000,
    retry: 1,
    queryFn: ({ signal }) =>
      api("cities", z.array(city), {
        signal,
        query: trimmed
          ? { q: trimmed, limit: 12 }
          : { popular: "true", limit: 12 },
      }),
  });
  return {
    items: query.data ?? [],
    isFetching: query.isFetching || waiting,
    error: query.isError,
    refresh: query.refetch,
  };
}

function CityField({
  label,
  value,
  cityId,
  error,
  icon,
  inputRef,
  anyFocused,
  onFocusChange,
  onPick,
  onPickRoute,
}: {
  label: string;
  value: string;
  cityId?: number;
  error?: string;
  icon: "from" | "to";
  inputRef?: React.RefObject<HTMLInputElement | null>;
  anyFocused?: boolean;
  onFocusChange?: (focused: boolean) => void;
  onPick: (city: City | null, typed: string, pickedFromList?: boolean) => void;
  onPickRoute?: (route: RecentRoute) => void;
}) {
  const t = useText();
  const listId = useId();
  const inputId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<City[]>([]);
  const [recentRoutes, setRecentRoutes] = useState<RecentRoute[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const query = useCities(value, open);
  const show = open;
  const showRecent = open && value.trim().length === 0 && recent.length > 0;
  const items = query.items.filter(
    (item, index, all) =>
      all.findIndex((c) => c.providerCityId === item.providerCityId) ===
        index &&
      (!showRecent ||
        !recent.some((c) => c.providerCityId === item.providerCityId)),
  );
  const combinedCount = (showRecent ? recent.length : 0) + items.length;
  const activeOption =
    active < (showRecent ? recent.length : 0)
      ? recent[active]
      : items[active - (showRecent ? recent.length : 0)];

  const activeId =
    show && activeOption
      ? listId +
        "-" +
        (showRecent && active < recent.length ? "recent-" : "") +
        activeOption.providerCityId
      : undefined;
  useEffect(() => {
    if (activeId)
      document.getElementById(activeId)?.scrollIntoView?.({ block: "nearest" });
  }, [activeId]);

  useEffect(() => {
    const away = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) {
        setOpen(false);
        onFocusChange?.(false);
      }
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [onFocusChange]);

  function openMenu() {
    setActive(0);
    setRecent(readRecentCities());
    setRecentRoutes(readRecentRoutes());
    setOpen(true);
    onFocusChange?.(true);
  }

  function choose(selected: City) {
    saveRecentCity(selected);
    onPick(selected, selected.name, true);
    setOpen(false);
    onFocusChange?.(false);
  }

  const boxClass = [
    "rb-input-box",
    error ? "invalid" : "",
    open ? "focused" : anyFocused ? "dimmed" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      ref={root}
      className={open ? "rb-field-wrap mobile-open" : "rb-field-wrap"}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) {
          setOpen(false);
          onFocusChange?.(false);
        }
      }}
    >
      <div className={boxClass}>
        {open && (
          <button
            type="button"
            className="rb-city-back-btn"
            aria-label={t(`Close ${label} picker`, `${label} बंद करें`)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setOpen(false);
              onFocusChange?.(false);
            }}
          >
            <ChevronLeft size={20} aria-hidden />
          </button>
        )}
        <span className="rb-field-icon" aria-hidden>
          {icon === "from" ? <BusFront size={19} /> : <MapPin size={19} />}
        </span>
        <div className="rb-field-inner">
          <label htmlFor={inputId} className="rb-field-label">
            {label}
          </label>
          <input
            ref={inputRef}
            id={inputId}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={show}
            aria-controls={show ? listId : undefined}
            aria-activedescendant={activeId}
            maxLength={80}
            aria-invalid={Boolean(error)}
            value={value}
            autoComplete="off"
            placeholder={
              icon === "from"
                ? t("Enter departure city", "प्रस्थान शहर चुनें")
                : t("Enter destination city", "गंतव्य शहर चुनें")
            }
            onFocus={openMenu}
            onClick={() => {
              if (!open) openMenu();
            }}
            onChange={(event) => {
              onPick(null, event.target.value, false);
              setOpen(true);
              onFocusChange?.(true);
              setActive(0);
            }}
            onKeyDown={(event) => {
              if (!show && event.key === "ArrowDown") {
                openMenu();
                return;
              }
              if (event.key === "Escape") {
                setOpen(false);
                onFocusChange?.(false);
                return;
              }
              if (!show || !combinedCount || event.nativeEvent.isComposing)
                return;
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setActive((i) => (i + 1) % combinedCount);
              }
              if (event.key === "ArrowUp") {
                event.preventDefault();
                setActive((i) => (i - 1 + combinedCount) % combinedCount);
              }
              if (event.key === "Enter" && show) {
                event.preventDefault();
                const picked =
                  activeOption ?? (showRecent ? recent[0] : items[0]);
                if (picked) choose(picked);
              }
            }}
          />
        </div>
        {open && query.isFetching && (
          <Loader2 size={15} className="rb-spin rb-city-spinner" aria-hidden />
        )}
        {value.length > 0 && open ? (
          <button
            type="button"
            className="rb-clear-btn"
            aria-label={t(`Clear ${label}`, `${label} साफ़ करें`)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onPick(null, "", false);
              setActive(0);
            }}
          >
            <X size={14} aria-hidden />
          </button>
        ) : cityId ? (
          <span className="rb-city-ok" aria-hidden />
        ) : null}
      </div>
      {error && (
        <small role="alert" className="field-error">
          {error}
        </small>
      )}
      {show && (
        <ul
          id={listId}
          role="listbox"
          aria-busy={query.isFetching}
          className="suggestions rb-city-popover"
          aria-label={label}
        >
          {open &&
            value.trim().length === 0 &&
            recentRoutes.length > 0 &&
            onPickRoute && (
              <>
                <li className="rb-suggestion-heading" role="presentation">
                  {t("Recent routes", "हाल के रूट")}
                </li>
                {recentRoutes.map((rt) => (
                  <li
                    key={`rt-${rt.fromCityId}-${rt.toCityId}`}
                    role="presentation"
                    className="suggestion rb-route-sugg"
                  >
                    <button
                      type="button"
                      className="rb-route-sugg-btn"
                      onMouseDown={(event) => {
                        event.preventDefault();
                        onPickRoute(rt);
                        setOpen(false);
                        onFocusChange?.(false);
                      }}
                    >
                      <span className="rb-sugg-icon" aria-hidden>
                        <Clock size={15} />
                      </span>
                      <div className="suggestion-copy">
                        <strong>
                          {rt.from} → {rt.to}
                        </strong>
                        <small>{t("Quick fill route", "तुरंत रूट भरें")}</small>
                      </div>
                      <span className="rb-route-tag">{t("Route", "रूट")}</span>
                    </button>
                  </li>
                ))}
              </>
            )}
          {showRecent && (
            <>
              <li className="rb-suggestion-heading" role="presentation">
                {t("Recent searches", "हाल की खोजें")}
              </li>
              {recent.map((item, idx) => (
                <li
                  key={`recent-${item.providerCityId}`}
                  id={`${listId}-recent-${item.providerCityId}`}
                  role="option"
                  aria-selected={idx === active}
                  className={
                    idx === active ? "suggestion active" : "suggestion"
                  }
                  onMouseDown={(event) => {
                    event.preventDefault();
                    choose(item);
                  }}
                >
                  <span className="rb-sugg-icon" aria-hidden>
                    <Clock size={16} />
                  </span>
                  <div className="suggestion-copy">
                    <strong>{item.name}</strong>
                    {item.State && <small>{item.State}</small>}
                  </div>
                </li>
              ))}
            </>
          )}
          <li className="rb-suggestion-heading" role="presentation">
            {value.trim().length > 0
              ? t("Search results", "खोज परिणाम")
              : icon === "to"
                ? t("Popular destinations", "लोकप्रिय गंतव्य")
                : t("Top cities", "प्रमुख शहर")}
          </li>
          {query.isFetching && !items.length && (
            <li className="suggestion-note">
              {t("Searching cities…", "शहर खोजे जा रहे हैं…")}
            </li>
          )}
          {query.error && !query.isFetching && (
            <li className="suggestion-note" role="presentation">
              {t("Cities unavailable", "शहर उपलब्ध नहीं हैं")}{" "}
              <button
                type="button"
                className="rb-link-cta"
                onClick={() => void query.refresh()}
              >
                {t("Retry", "फिर कोशिश करें")}
              </button>
            </li>
          )}
          {!query.error &&
            !query.isFetching &&
            !items.length &&
            !showRecent && (
              <li className="suggestion-note">
                {t("No matching cities", "कोई शहर नहीं मिला")}
              </li>
            )}
          {items.map((item, i) => {
            const optionIdx = (showRecent ? recent.length : 0) + i;
            return (
              <li
                key={item.providerCityId}
                id={`${listId}-${item.providerCityId}`}
                role="option"
                aria-selected={optionIdx === active}
                className={
                  optionIdx === active ? "suggestion active" : "suggestion"
                }
                onMouseDown={(event) => {
                  event.preventDefault();
                  choose(item);
                }}
              >
                <span className="rb-sugg-icon" aria-hidden>
                  <Building2 size={16} />
                </span>
                <div className="suggestion-copy">
                  <strong>
                    <HighlightMatch text={item.name} query={value} />
                  </strong>
                  {item.State && <small>{item.State}</small>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function buildMonthGrid(year: number, month: number) {
  const first = new Date(Date.UTC(year, month, 1));
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const startOffset = (first.getUTCDay() + 6) % 7;
  const cells: Array<{ date: string; day: number; isSunday: boolean } | null> =
    [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const col = (startOffset + d - 1) % 7;
    cells.push({ date: iso, day: d, isSunday: col === 6 });
  }
  const label = new Intl.DateTimeFormat("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(first);
  return { label, cells };
}

export function CalendarPopover({
  value,
  minDate,
  onSelect,
  onClose,
  className = "rb-date-popover",
  asDialog = true,
  twoMonths = false,
}: {
  value: string;
  minDate: string;
  onSelect: (date: string) => void;
  onClose: () => void;
  className?: string;
  asDialog?: boolean;
  twoMonths?: boolean;
}) {
  const t = useText();
  const initialDate =
    value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : minDate;
  const [viewYear, setViewYear] = useState(() =>
    Number(initialDate.slice(0, 4)),
  );
  const [viewMonth, setViewMonth] = useState(
    () => Number(initialDate.slice(5, 7)) - 1,
  );

  const minYear = Number(minDate.slice(0, 4));
  const minMonth = Number(minDate.slice(5, 7)) - 1;
  const canGoPrev =
    viewYear > minYear || (viewYear === minYear && viewMonth > minMonth);

  const primaryMonth = useMemo(
    () => buildMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth],
  );
  const nextMonthData = useMemo(() => {
    const next = new Date(Date.UTC(viewYear, viewMonth + 1, 1));
    return buildMonthGrid(next.getUTCFullYear(), next.getUTCMonth());
  }, [viewYear, viewMonth]);

  function stepMonth(delta: number) {
    const next = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    setViewYear(next.getUTCFullYear());
    setViewMonth(next.getUTCMonth());
  }

  function renderMonth(
    data: ReturnType<typeof buildMonthGrid>,
    showPrev: boolean,
    showNext: boolean,
    extraClass?: string,
  ) {
    return (
      <div className={extraClass ? `rb-cal-pane ${extraClass}` : "rb-cal-pane"}>
        <div className="rb-cal-header">
          {showPrev ? (
            <button
              type="button"
              className="rb-cal-nav"
              disabled={!canGoPrev}
              onClick={() => stepMonth(-1)}
              aria-label={t("Previous month", "पिछला महीना")}
            >
              <ChevronLeft size={16} aria-hidden />
            </button>
          ) : (
            <span className="rb-cal-nav-spacer" aria-hidden />
          )}
          <strong className="rb-cal-month">{data.label}</strong>
          {showNext ? (
            <button
              type="button"
              className="rb-cal-nav"
              onClick={() => stepMonth(1)}
              aria-label={t("Next month", "अगला महीना")}
            >
              <ChevronRight size={16} aria-hidden />
            </button>
          ) : (
            <span className="rb-cal-nav-spacer" aria-hidden />
          )}
        </div>
        <div className="rb-cal-weekdays" aria-hidden>
          {WEEKDAYS.map((wd) => (
            <span key={wd} className={wd === "Sun" ? "sunday" : undefined}>
              {wd}
            </span>
          ))}
        </div>
        <div className="rb-cal-grid">
          {data.cells.map((cell, idx) => {
            if (!cell)
              return <span key={`pad-${idx}`} className="rb-cal-pad" />;
            const disabled = cell.date < minDate;
            const isToday = cell.date === minDate;
            const isSelected = cell.date === value;
            const cls = [
              "rb-cal-day",
              isSelected ? "selected" : "",
              !isSelected && isToday ? "today" : "",
              cell.isSunday ? "sunday" : "",
            ]
              .filter(Boolean)
              .join(" ");
            return (
              <button
                key={cell.date}
                type="button"
                disabled={disabled}
                aria-pressed={isSelected}
                aria-current={isToday ? "date" : undefined}
                aria-label={cell.date}
                data-today={isToday ? "true" : undefined}
                className={cls}
                onClick={() => onSelect(cell.date)}
              >
                {cell.day}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      className={twoMonths ? `${className} rb-cal-dual` : className}
      role={asDialog ? "dialog" : undefined}
      aria-label={
        asDialog ? t("Select journey date", "यात्रा तिथि चुनें") : undefined
      }
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="rb-cal-sheet-head">
        <strong>{t("Select Date", "तिथि चुनें")}</strong>
        <button
          type="button"
          className="icon-button"
          onClick={onClose}
          aria-label={t("Close calendar", "कैलेंडर बंद करें")}
        >
          <X size={16} aria-hidden />
        </button>
      </div>
      <div className="rb-cal-panes">
        {renderMonth(primaryMonth, true, !twoMonths)}
        {twoMonths &&
          renderMonth(nextMonthData, false, true, "rb-cal-pane-second")}
      </div>
    </div>
  );
}

export function SearchBox({
  initial,
  defaultDate,
  compact = false,
  docked = false,
  headerSlot,
}: {
  initial?: Partial<Journey>;
  defaultDate: string;
  compact?: boolean;
  docked?: boolean;
  headerSlot?: ReactNode;
}) {
  const router = useRouter();
  const t = useText();
  const { womenOnly, setWomenOnly } = usePreferences();
  const today = defaultDate;
  const tomorrow = daysAhead(1, new Date(defaultDate + "T00:00:00Z"));
  const toInputRef = useRef<HTMLInputElement | null>(null);
  const dateWrapRef = useRef<HTMLDivElement>(null);

  const [draft, setDraft] = useState<Draft>({
    fromCityId: initial?.fromCityId,
    toCityId: initial?.toCityId,
    from: initial?.from ?? "",
    to: initial?.to ?? "",
    journeyDate: initial?.journeyDate ?? tomorrow,
  });
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [womenSheetOpen, setWomenSheetOpen] = useState(false);
  const [swapTurns, setSwapTurns] = useState(0);
  const [activeField, setActiveField] = useState<"from" | "to" | "date" | null>(
    null,
  );
  const [errors, setErrors] = useState<{
    from?: string;
    to?: string;
    journeyDate?: string;
  }>({});

  // Sync draft when initial prop changes (e.g. Prev/Next day navigation on SRP)
  const initialKey = `${initial?.fromCityId ?? ""}:${initial?.toCityId ?? ""}:${initial?.journeyDate ?? ""}`;
  const [prevInitKey, setPrevInitKey] = useState(initialKey);
  if (initialKey !== prevInitKey) {
    setPrevInitKey(initialKey);
    if (initial?.fromCityId || initial?.toCityId || initial?.journeyDate) {
      setDraft({
        fromCityId: initial.fromCityId,
        toCityId: initial.toCityId,
        from: initial.from ?? "",
        to: initial.to ?? "",
        journeyDate: initial.journeyDate ?? tomorrow,
      });
    }
  }

  useEffect(() => {
    const away = (e: MouseEvent) => {
      if (!dateWrapRef.current?.contains(e.target as Node)) {
        setCalendarOpen(false);
        setActiveField((curr) => (curr === "date" ? null : curr));
      }
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    const checked = journey.safeParse(draft);
    if (!checked.success) {
      const next: { from?: string; to?: string; journeyDate?: string } = {};
      if (!draft.fromCityId)
        next.from = t("Select a departure city.", "प्रस्थान शहर चुनें।");
      if (!draft.toCityId)
        next.to = t("Select an arrival city.", "गंतव्य शहर चुनें।");
      else if (draft.fromCityId && draft.fromCityId === draft.toCityId)
        next.to = t("Choose different cities.", "अलग शहर चुनें।");
      for (const issue of checked.error.issues) {
        if (issue.path[0] === "journeyDate") next.journeyDate = issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    setCalendarOpen(false);
    const valid = checked.data;
    saveRecentRoute({
      fromCityId: valid.fromCityId,
      toCityId: valid.toCityId,
      from: valid.from,
      to: valid.to,
    });
    router.push(
      "/search?" +
        new URLSearchParams({
          fromCityId: String(valid.fromCityId),
          toCityId: String(valid.toCityId),
          from: valid.from,
          to: valid.to,
          journeyDate: valid.journeyDate,
        }),
    );
  }

  function swap() {
    setSwapTurns((n) => n + 1);
    setDraft((prev) => ({
      ...prev,
      from: prev.to,
      to: prev.from,
      fromCityId: prev.toCityId,
      toCityId: prev.fromCityId,
    }));
    setErrors({});
  }

  const formattedDate = useMemo(() => {
    if (!draft.journeyDate || !/^\d{4}-\d{2}-\d{2}$/.test(draft.journeyDate)) {
      return t("Select date", "तिथि चुनें");
    }
    return new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(draft.journeyDate + "T00:00:00Z"));
  }, [draft.journeyDate, t]);

  const relativeTag =
    draft.journeyDate === today
      ? t("(Today)", "(आज)")
      : draft.journeyDate === tomorrow
        ? t("(Tmrw)", "(कल)")
        : shortDateLabel(draft.journeyDate);

  const formClass = docked
    ? "rb-search-card compact docked"
    : compact
      ? "rb-search-card compact"
      : "rb-search-card";

  return (
    <>
      {compact && !docked && activeField !== null && (
        <div
          className="rb-search-backdrop"
          aria-hidden
          onMouseDown={() => {
            setCalendarOpen(false);
            setActiveField(null);
          }}
        />
      )}
      <form className={formClass} onSubmit={submit} noValidate>
        {headerSlot && !compact && (
          <div className="ab-search-header">{headerSlot}</div>
        )}
        <div className="rb-search-row">
          <div className="rb-search-fields-group">
            <div className="rb-route-group">
              <CityField
                label={t("From", "कहाँ से")}
                icon="from"
                value={draft.from}
                cityId={draft.fromCityId}
                error={errors.from}
                anyFocused={activeField !== null && activeField !== "from"}
                onFocusChange={(f) => setActiveField(f ? "from" : null)}
                onPickRoute={(rt) => {
                  setDraft((prev) => ({
                    ...prev,
                    fromCityId: rt.fromCityId,
                    toCityId: rt.toCityId,
                    from: rt.from,
                    to: rt.to,
                  }));
                  setErrors((e) => ({ ...e, from: undefined, to: undefined }));
                  setActiveField(null);
                }}
                onPick={(selected, typed, pickedFromList) => {
                  setDraft((prev) => ({
                    ...prev,
                    from: typed,
                    fromCityId: selected?.providerCityId,
                  }));
                  if (selected) {
                    setErrors((e) => ({ ...e, from: undefined }));
                    if (pickedFromList && !draft.toCityId) {
                      requestAnimationFrame(() => toInputRef.current?.focus());
                    }
                  }
                }}
              />
              <button
                type="button"
                className="rb-swap-btn"
                onClick={swap}
                style={{ "--swap-turns": swapTurns } as React.CSSProperties}
                aria-label={t("Swap cities", "शहर बदलें")}
              >
                <ArrowLeftRight size={16} aria-hidden />
              </button>
              <CityField
                label={t("To", "कहाँ तक")}
                icon="to"
                value={draft.to}
                cityId={draft.toCityId}
                error={errors.to}
                inputRef={toInputRef}
                anyFocused={activeField !== null && activeField !== "to"}
                onFocusChange={(f) => setActiveField(f ? "to" : null)}
                onPick={(selected, typed) => {
                  setDraft((prev) => ({
                    ...prev,
                    to: typed,
                    toCityId: selected?.providerCityId,
                  }));
                  if (selected) setErrors((e) => ({ ...e, to: undefined }));
                }}
              />
            </div>

            <div ref={dateWrapRef} className="rb-date-group">
              <div
                className={[
                  "rb-input-box rb-date-box",
                  errors.journeyDate ? "invalid" : "",
                  calendarOpen
                    ? "focused"
                    : activeField !== null && activeField !== "date"
                      ? "dimmed"
                      : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <button
                  type="button"
                  className="rb-date-trigger"
                  aria-expanded={calendarOpen}
                  aria-haspopup="dialog"
                  onClick={() => {
                    const next = !calendarOpen;
                    setCalendarOpen(next);
                    setActiveField(next ? "date" : null);
                  }}
                >
                  <span className="rb-field-icon" aria-hidden>
                    <Calendar size={19} />
                  </span>
                  <span className="rb-field-inner">
                    <span className="rb-field-label">
                      {t("Date of Journey", "यात्रा की तिथि")}
                    </span>
                    <span className="rb-date-display">
                      <strong>{formattedDate}</strong>{" "}
                      <small className="muted">{relativeTag}</small>
                    </span>
                  </span>
                </button>
                <div className="rb-date-pills">
                  <button
                    type="button"
                    className={
                      draft.journeyDate === today
                        ? "rb-date-pill active"
                        : "rb-date-pill"
                    }
                    onClick={() => {
                      setDraft((prev) => ({ ...prev, journeyDate: today }));
                      setErrors((err) => ({ ...err, journeyDate: undefined }));
                      setCalendarOpen(false);
                    }}
                  >
                    {t("Today", "आज")}
                  </button>
                  <button
                    type="button"
                    className={
                      draft.journeyDate === tomorrow
                        ? "rb-date-pill active"
                        : "rb-date-pill"
                    }
                    onClick={() => {
                      setDraft((prev) => ({ ...prev, journeyDate: tomorrow }));
                      setErrors((err) => ({ ...err, journeyDate: undefined }));
                      setCalendarOpen(false);
                    }}
                  >
                    {t("Tomorrow", "कल")}
                  </button>
                </div>
              </div>
              {calendarOpen && (
                <CalendarPopover
                  twoMonths={!compact}
                  value={draft.journeyDate}
                  minDate={today}
                  onSelect={(date) => {
                    setDraft((prev) => ({ ...prev, journeyDate: date }));
                    setErrors((err) => ({ ...err, journeyDate: undefined }));
                    setCalendarOpen(false);
                    setActiveField(null);
                  }}
                  onClose={() => {
                    setCalendarOpen(false);
                    setActiveField(null);
                  }}
                />
              )}
              {errors.journeyDate && (
                <small role="alert" className="field-error">
                  {errors.journeyDate}
                </small>
              )}
            </div>
          </div>

          {!compact && (
            <div className="rb-women-card">
              <div className="rb-women-copy">
                <span className="rb-women-icon" aria-hidden>
                  <Shield size={16} />
                </span>
                <div>
                  <strong>{t("Booking for women", "महिलाओं के लिए बुकिंग")}</strong>
                  <button
                    type="button"
                    className="rb-women-know-more"
                    onClick={() => setWomenSheetOpen(true)}
                  >
                    {t("Know more", "और जानें")}
                  </button>
                </div>
              </div>
              <label className="rb-switch">
                <input
                  type="checkbox"
                  role="switch"
                  className="rb-switch-input"
                  checked={womenOnly}
                  onChange={(e) => setWomenOnly(e.target.checked)}
                  aria-label={t("Booking for women", "महिलाओं के लिए बुकिंग")}
                />
                <span className="rb-switch-track" aria-hidden />
              </label>
            </div>
          )}

          {compact && (
            <button
              type="submit"
              className="button primary rb-search-icon-btn"
              aria-label={t("Search buses", "बस खोजें")}
            >
              <Search size={18} aria-hidden />
            </button>
          )}
        </div>

        {!compact && (
          <div className="rb-search-cta-float">
            <button
              type="submit"
              className="button primary pill-btn rb-search-submit"
            >
              <Search size={18} aria-hidden />
              <span>{t("Search buses", "बस खोजें")}</span>
            </button>
          </div>
        )}
      </form>

      <Dialog.Root open={womenSheetOpen} onOpenChange={setWomenSheetOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content
            className="rb-bottom-sheet rb-women-sheet"
            aria-label={t("Booking for women", "महिलाओं के लिए बुकिंग")}
          >
            <div className="rb-women-sheet-inner">
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="icon-button rb-women-sheet-close"
                  aria-label={t("Close", "बंद करें")}
                >
                  <X size={18} aria-hidden />
                </button>
              </Dialog.Close>
              <span className="rb-travel-equal-pill">TRAVEL EQUAL</span>
              <Dialog.Title className="rb-women-sheet-title">
                {t("Booking for women", "महिलाओं के लिए बुकिंग")}
              </Dialog.Title>
              <p className="muted rb-women-sheet-sub">
                {t(
                  "Making intercity bus travel safer and more comfortable for women",
                  "महिलाओं के लिए बस यात्रा को अधिक सुरक्षित और आरामदायक बनाना",
                )}
              </p>

              <div className="rb-women-bento">
                <div className="rb-women-bento-card">
                  <ShieldCheck size={20} aria-hidden />
                  <span>
                    {t(
                      "Women-reserved seats highlighted directly on seat maps",
                      "सीट मैप पर महिला-आरक्षित सीटें हाइलाइट",
                    )}
                  </span>
                </div>
                <div className="rb-women-bento-card">
                  <Users size={20} aria-hidden />
                  <span>
                    {t(
                      "Automatic Female selection for eligible seats",
                      "पात्र सीटों के लिए त्वरित महिला चयन",
                    )}
                  </span>
                </div>
                <div className="rb-women-bento-card">
                  <Headphones size={20} aria-hidden />
                  <span>
                    {t(
                      "24×7 booking support & verified boarding landmarks",
                      "24×7 सहायता और सत्यापित बोर्डिंग पॉइंट",
                    )}
                  </span>
                </div>
                <div className="rb-women-bento-card">
                  <Star size={20} aria-hidden />
                  <span>
                    {t(
                      "High-rated Primo & GPS tracked bus operators",
                      "उच्च रेटिंग और लाइव GPS वाली बसें",
                    )}
                  </span>
                </div>
                <div className="rb-women-bento-card wide">
                  <Sparkles size={20} aria-hidden />
                  <span>
                    {t(
                      "Turn on the toggle to surface women-friendly seats during seat selection",
                      "सीट चयन में महिला-अनुकूल सीटें देखने के लिए टॉगल चालू करें",
                    )}
                  </span>
                </div>
              </div>

              <button
                type="button"
                className="button primary pill-btn full-width"
                onClick={() => setWomenSheetOpen(false)}
              >
                {t("Got it", "समझ गया")}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

"use client";
import {
  useEffect,
  useRef,
  useState,
  useCallback,
  type ReactNode,
} from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

/**
 * Hardware-accelerated scroll reveal using IntersectionObserver.
 * Unobserves after first reveal and respects prefers-reduced-motion.
 */
export function Reveal({
  children,
  className = "",
  delay = 0,
  as: Tag = "div",
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  as?: "div" | "section" | "article";
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (
      typeof window === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !("IntersectionObserver" in window)
    ) {
      el.classList.add("is-visible");
      return;
    }
    el.classList.add("is-armed");
    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            obs.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -32px 0px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <Tag
      ref={ref as never}
      className={`ab-reveal ${className}`.trim()}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {children}
    </Tag>
  );
}

/**
 * Scroll-triggered smooth numeric count-up using requestAnimationFrame.
 */
export function AnimatedCounter({
  end,
  suffix = "",
  prefix = "",
  duration = 1200,
  decimals = 0,
}: {
  end: number;
  suffix?: string;
  prefix?: string;
  duration?: number;
  decimals?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [value, setValue] = useState(end);
  const startedRef = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || startedRef.current) return;
    if (
      typeof window === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !("IntersectionObserver" in window)
    ) {
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !startedRef.current) {
          startedRef.current = true;
          obs.disconnect();
          const startTime = performance.now();
          const tick = (now: number) => {
            const elapsed = now - startTime;
            const progress = Math.min(elapsed / duration, 1);
            // Ease-out cubic
            const eased = 1 - Math.pow(1 - progress, 3);
            setValue(eased * end);
            if (progress < 1) {
              requestAnimationFrame(tick);
            } else {
              setValue(end);
            }
          };
          setValue(0);
          requestAnimationFrame(tick);
        }
      },
      { threshold: 0.25 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [end, duration]);

  const formatted =
    decimals > 0
      ? value.toFixed(decimals)
      : Math.round(value).toLocaleString("en-IN");

  return (
    <span ref={ref} className="ab-stat-num">
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}

/**
 * Accessible horizontal carousel with floating circular chevron buttons.
 */
export function HorizontalCarousel({
  children,
  label,
  className = "",
  step = 340,
}: {
  children: ReactNode;
  label: string;
  className?: string;
  step?: number;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const updateScroll = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    setCanPrev(el.scrollLeft > 4);
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateScroll();
    const el = trackRef.current;
    if (!el) return;
    el.addEventListener("scroll", updateScroll, { passive: true });
    const ro = new ResizeObserver(updateScroll);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", updateScroll);
      ro.disconnect();
    };
  }, [updateScroll, children]);

  function scrollByDir(dir: -1 | 1) {
    trackRef.current?.scrollBy({ left: dir * step, behavior: "smooth" });
  }

  return (
    <div className={`ab-carousel-wrap ${className}`.trim()}>
      {canPrev && (
        <button
          type="button"
          className="ab-carousel-btn prev"
          aria-label={`Scroll ${label} left`}
          onClick={() => scrollByDir(-1)}
        >
          <ChevronLeft size={19} aria-hidden />
        </button>
      )}
      <div
        ref={trackRef}
        className="ab-carousel-track"
        role="region"
        aria-label={label}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") scrollByDir(1);
          if (e.key === "ArrowLeft") scrollByDir(-1);
        }}
      >
        {children}
      </div>
      {canNext && (
        <button
          type="button"
          className="ab-carousel-btn next"
          aria-label={`Scroll ${label} right`}
          onClick={() => scrollByDir(1)}
        >
          <ChevronRight size={19} aria-hidden />
        </button>
      )}
    </div>
  );
}

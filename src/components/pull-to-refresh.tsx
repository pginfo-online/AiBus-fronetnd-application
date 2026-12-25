"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, Check, RefreshCw } from "lucide-react";

const PULL_ACTIVATE_PX = 10;
const PULL_TRIGGER_PX = 56;
const PULL_MAX_PX = 88;

function getPageScrollTop(): number {
  if (typeof window === "undefined") return 0;
  return Math.max(
    window.scrollY || 0,
    document.documentElement?.scrollTop || 0,
    document.body?.scrollTop || 0,
  );
}

function hasScrolledAncestor(target: EventTarget | null, root: HTMLElement): boolean {
  if (!(target instanceof Element)) return false;
  let cur: Element | null = target;
  while (cur && cur !== root) {
    const style = window.getComputedStyle(cur);
    const overflowY = style.overflowY;
    if (
      (overflowY === "auto" || overflowY === "scroll") &&
      cur.scrollHeight > cur.clientHeight + 2 &&
      cur.scrollTop > 2
    ) {
      return true;
    }
    cur = cur.parentElement;
  }
  return false;
}

/**
 * Tactile pull-to-refresh container for touch screens.
 * Uses overscroll-behavior-y containment, ignores horizontal swipes and nested
 * scrolled containers, and keeps background auto-polling from causing layout jumps.
 */
export function PullToRefresh({
  onRefresh,
  isRefreshing = false,
  pullLabel = "Pull down to refresh",
  releaseLabel = "Release to refresh",
  refreshingLabel = "Refreshing…",
  children,
}: {
  onRefresh: () => Promise<unknown> | void;
  isRefreshing?: boolean;
  pullLabel?: string;
  releaseLabel?: string;
  refreshingLabel?: string;
  children: ReactNode;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [pullPx, setPullPx] = useState(0);
  const [busy, setBusy] = useState(false);
  const [justDone, setJustDone] = useState(false);

  const dragRef = useRef<{
    startY: number;
    startX: number;
    engaged: boolean;
  } | null>(null);
  const refreshLockRef = useRef(false);
  const currentPullRef = useRef(0);
  const onRefreshRef = useRef(onRefresh);
  const doneTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    return () => {
      if (doneTimerRef.current) clearTimeout(doneTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    function isInteractiveTarget(target: EventTarget | null): boolean {
      if (!(target instanceof Element)) return false;
      return Boolean(
        target.closest(
          "input, textarea, select, [role='dialog'], [contenteditable='true']",
        ),
      );
    }

    function resetDrag() {
      dragRef.current = null;
      if (currentPullRef.current !== 0) {
        currentPullRef.current = 0;
        setPullPx(0);
      }
    }

    function onTouchStart(e: TouchEvent) {
      if (
        e.touches.length !== 1 ||
        refreshLockRef.current ||
        getPageScrollTop() > 2 ||
        isInteractiveTarget(e.target) ||
        hasScrolledAncestor(e.target, el!)
      ) {
        dragRef.current = null;
        return;
      }
      dragRef.current = {
        startY: e.touches[0].clientY,
        startX: e.touches[0].clientX,
        engaged: false,
      };
    }

    function onTouchMove(e: TouchEvent) {
      const drag = dragRef.current;
      if (!drag || e.touches.length !== 1 || refreshLockRef.current) return;
      if (getPageScrollTop() > 2) {
        resetDrag();
        return;
      }
      const dy = e.touches[0].clientY - drag.startY;
      const dx = Math.abs(e.touches[0].clientX - drag.startX);

      if (!drag.engaged) {
        if (dy < PULL_ACTIVATE_PX) return;
        if (dy <= dx * 1.3) {
          dragRef.current = null;
          return;
        }
        drag.engaged = true;
      }

      if (dy <= 0) {
        currentPullRef.current = 0;
        setPullPx(0);
        return;
      }

      if (e.cancelable) e.preventDefault();
      const damped = Math.min(
        PULL_MAX_PX,
        Math.round(Math.pow(Math.max(0, dy - 8), 0.78) * 1.45),
      );
      currentPullRef.current = damped;
      setPullPx(damped);
    }

    async function finishDrag() {
      const drag = dragRef.current;
      const pull = currentPullRef.current;
      dragRef.current = null;
      if (!drag?.engaged) {
        if (pull > 0) {
          currentPullRef.current = 0;
          setPullPx(0);
        }
        return;
      }

      if (pull >= PULL_TRIGGER_PX && !refreshLockRef.current) {
        refreshLockRef.current = true;
        setJustDone(false);
        setBusy(true);
        currentPullRef.current = 48;
        setPullPx(48);
        try {
          await onRefreshRef.current();
          setJustDone(true);
          if (doneTimerRef.current) clearTimeout(doneTimerRef.current);
          doneTimerRef.current = setTimeout(() => {
            setJustDone(false);
            currentPullRef.current = 0;
            setPullPx(0);
          }, 420);
        } catch {
          currentPullRef.current = 0;
          setPullPx(0);
        } finally {
          refreshLockRef.current = false;
          setBusy(false);
        }
      } else {
        currentPullRef.current = 0;
        setPullPx(0);
      }
    }

    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", finishDrag, { passive: true });
    el.addEventListener("touchcancel", resetDrag, { passive: true });
    return () => {
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", finishDrag);
      el.removeEventListener("touchcancel", resetDrag);
    };
  }, []);

  const activeRefresh = busy || isRefreshing;
  const visibleHeight =
    pullPx > 0 ? pullPx : activeRefresh ? 46 : justDone ? 40 : 0;
  const ready = pullPx >= PULL_TRIGGER_PX;

  return (
    <div ref={hostRef} className="ab-ptr-root">
      <div
        className="ab-ptr-indicator"
        style={{
          height: `${visibleHeight}px`,
          opacity: visibleHeight > 4 ? Math.min(1, visibleHeight / 38) : 0,
        }}
        aria-live="polite"
      >
        <div className="ab-ptr-pill">
          {activeRefresh ? (
            <>
              <RefreshCw size={15} className="rb-spin" aria-hidden />
              <span>{refreshingLabel}</span>
            </>
          ) : justDone ? (
            <>
              <Check size={15} aria-hidden />
              <span>Updated</span>
            </>
          ) : (
            <>
              <ArrowDown
                size={15}
                style={{
                  transform: ready ? "rotate(180deg)" : "rotate(0deg)",
                  transition: "transform 0.16s ease",
                }}
                aria-hidden
              />
              <span>{ready ? releaseLabel : pullLabel}</span>
            </>
          )}
        </div>
      </div>
      {children}
    </div>
  );
}

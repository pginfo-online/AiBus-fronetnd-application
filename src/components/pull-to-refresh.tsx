"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, RefreshCw } from "lucide-react";

const PULL_ACTIVATE_PX = 10;
const PULL_TRIGGER_PX = 54;
const PULL_MAX_PX = 84;

/**
 * Tactile pull-to-refresh container for touch screens.
 * Only activates when the viewport is scrolled to the top and the gesture is
 * strictly downward, avoiding accidental horizontal-scroll or input hijacks.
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

  const dragRef = useRef<{
    startY: number;
    startX: number;
    engaged: boolean;
  } | null>(null);
  const refreshLockRef = useRef(false);
  const currentPullRef = useRef(0);
  const onRefreshRef = useRef(onRefresh);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    function isInteractiveScrollTarget(target: EventTarget | null): boolean {
      if (!(target instanceof Element)) return false;
      return Boolean(
        target.closest(
          "input, textarea, select, [role='dialog'], [contenteditable='true']",
        ),
      );
    }

    function onTouchStart(e: TouchEvent) {
      if (
        e.touches.length !== 1 ||
        refreshLockRef.current ||
        window.scrollY > 1 ||
        isInteractiveScrollTarget(e.target)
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
      if (!drag || e.touches.length !== 1) return;
      if (window.scrollY > 1) {
        dragRef.current = null;
        if (currentPullRef.current > 0) {
          currentPullRef.current = 0;
          setPullPx(0);
        }
        return;
      }
      const dy = e.touches[0].clientY - drag.startY;
      const dx = Math.abs(e.touches[0].clientX - drag.startX);

      if (!drag.engaged) {
        if (dy < PULL_ACTIVATE_PX) return;
        if (dy <= dx * 1.25) {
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
      const damped = Math.min(PULL_MAX_PX, Math.round((dy - 8) * 0.48));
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
        setBusy(true);
        currentPullRef.current = 48;
        setPullPx(48);
        try {
          await onRefreshRef.current();
        } finally {
          refreshLockRef.current = false;
          setBusy(false);
          currentPullRef.current = 0;
          setPullPx(0);
        }
      } else {
        currentPullRef.current = 0;
        setPullPx(0);
      }
    }

    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", finishDrag, { passive: true });
    el.addEventListener("touchcancel", finishDrag, { passive: true });
    return () => {
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", finishDrag);
      el.removeEventListener("touchcancel", finishDrag);
    };
  }, []);

  const activeRefresh = busy || isRefreshing;
  const visibleHeight = pullPx > 0 ? pullPx : activeRefresh ? 44 : 0;
  const ready = pullPx >= PULL_TRIGGER_PX;

  return (
    <div ref={hostRef} className="ab-ptr-root">
      <div
        className="ab-ptr-indicator"
        style={{
          height: `${visibleHeight}px`,
          opacity: visibleHeight > 4 ? Math.min(1, visibleHeight / 40) : 0,
        }}
        aria-live="polite"
      >
        <div className="ab-ptr-pill">
          {activeRefresh ? (
            <>
              <RefreshCw size={15} className="rb-spin" aria-hidden />
              <span>{refreshingLabel}</span>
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

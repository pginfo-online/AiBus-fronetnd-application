"use client";
import { CircleAlert, Route } from "lucide-react";
import { ApiError } from "@/src/api/client";
import { CashfreeError } from "@/src/features/cashfree";

export function Problem({
  error,
  retry,
}: {
  error: unknown;
  retry?: () => void;
}) {
  const problem = error instanceof ApiError ? error : undefined;
  const safeClientMessage =
    error instanceof CashfreeError ? error.message : undefined;
  return (
    <div className="notice error" role="alert">
      <CircleAlert size={19} aria-hidden />
      <div>
        <strong>
          {problem?.message ??
            safeClientMessage ??
            "Something went wrong. Please try again."}
        </strong>
        {problem?.requestId && <small>Reference {problem.requestId}</small>}
        {retry && (
          <button className="text-button" type="button" onClick={retry}>
            Try again
          </button>
        )}
      </div>
    </div>
  );
}
export function Empty({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="panel empty">
      <span className="tile-icon">
        <Route aria-hidden />
      </span>
      <h2>{title}</h2>
      <div className="muted">{children}</div>
    </div>
  );
}
export function Skeleton({
  label = "Loading",
  rows = 2,
}: {
  label?: string;
  rows?: number;
}) {
  return (
    <div role="status" aria-label={label} className="stack">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton" aria-hidden />
      ))}
    </div>
  );
}

export function SearchResultsSkeleton({
  label = "Searching buses",
}: {
  label?: string;
}) {
  return (
    <div role="status" aria-label={label} className="ab-skel-grid stack">
      <span className="sr-only">{label}</span>
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="ab-skel-card" aria-hidden>
          <div className="ab-skel-row">
            <div className="ab-skel-line w-40" />
            <div className="ab-skel-pill" />
          </div>
          <div className="ab-skel-row">
            <div className="ab-skel-line w-55" />
            <div className="ab-skel-line w-20" />
          </div>
          <div className="ab-skel-row">
            <div className="ab-skel-line w-30" />
            <div className="ab-skel-btn" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function SeatChartSkeleton({
  label = "Loading seat chart",
}: {
  label?: string;
}) {
  return (
    <div
      role="status"
      aria-label={label}
      className="ab-skel-decks"
      aria-busy="true"
    >
      <span className="sr-only">{label}</span>
      {[0, 1].map((d) => (
        <div key={d} className="ab-skel-deck" aria-hidden>
          <div className="ab-skel-line w-40" />
          <div className="ab-skel-seats">
            {Array.from({ length: 12 }, (_, idx) => (
              <div key={idx} className="ab-skel-seat" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function BookingsListSkeleton({
  label = "Loading bookings",
}: {
  label?: string;
}) {
  return (
    <div role="status" aria-label={label} className="stack">
      <span className="sr-only">{label}</span>
      {Array.from({ length: 3 }, (_, i) => (
        <div key={i} className="ab-skel-card" aria-hidden>
          <div className="ab-skel-row">
            <div className="ab-skel-line w-45" />
            <div className="ab-skel-pill" />
          </div>
          <div className="ab-skel-line w-60" />
          <div className="ab-skel-row">
            <div className="ab-skel-line w-35" />
            <div className="ab-skel-line w-20" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function BookingDetailSkeleton({
  label = "Loading booking details",
}: {
  label?: string;
}) {
  return (
    <div role="status" aria-label={label} className="stack">
      <span className="sr-only">{label}</span>
      <div className="ab-skel-card ab-skel-hero" aria-hidden>
        <div className="ab-skel-line w-35" />
        <div className="ab-skel-line w-65" />
        <div className="ab-skel-line w-45" />
      </div>
      <div className="ab-skel-card" aria-hidden>
        <div className="ab-skel-row">
          <div className="ab-skel-line w-40" />
          <div className="ab-skel-line w-25" />
        </div>
        <div className="ab-skel-line w-55" />
      </div>
    </div>
  );
}

export function AccountSkeleton({
  label = "Loading account",
}: {
  label?: string;
}) {
  return (
    <div role="status" aria-label={label} className="stack">
      <span className="sr-only">{label}</span>
      <div className="ab-skel-card" aria-hidden>
        <div className="ab-skel-row">
          <div className="ab-skel-line w-35" />
          <div className="ab-skel-pill" />
        </div>
        <div className="ab-skel-line w-50" />
      </div>
      <div className="ab-skel-card" aria-hidden>
        <div className="ab-skel-line w-30" />
        <div className="ab-skel-line w-60" />
      </div>
    </div>
  );
}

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

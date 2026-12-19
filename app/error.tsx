"use client";
import { Problem } from "@/src/components/state";
export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="wrap section-page">
      <h1>Something went wrong</h1>
      <Problem error={error} retry={reset} />
    </div>
  );
}

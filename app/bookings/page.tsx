import type { Metadata } from "next";
import { Suspense } from "react";
import { Bookings } from "@/src/features/bookings";
import { Skeleton } from "@/src/components/state";
export const metadata: Metadata = {
  title: "My bookings",
  robots: { index: false },
};
export default function BookingsPage() {
  return (
    <div className="wrap section-page">
      <Suspense fallback={<Skeleton label="Loading bookings" />}>
        <Bookings />
      </Suspense>
    </div>
  );
}

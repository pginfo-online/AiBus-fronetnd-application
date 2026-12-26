import type { Metadata } from "next";
import { Suspense } from "react";
import { Bookings } from "@/src/features/bookings";
import { BookingsListSkeleton } from "@/src/components/state";

export const metadata: Metadata = {
  title: "My bookings",
  robots: { index: false },
};

export default function BookingsPage() {
  return (
    <div className="rbb-page-host">
      <Suspense
        fallback={
          <div className="wrap section-page">
            <BookingsListSkeleton label="Loading bookings" />
          </div>
        }
      >
        <Bookings />
      </Suspense>
    </div>
  );
}

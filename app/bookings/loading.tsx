import { BookingsListSkeleton } from "@/src/components/state";

export default function LoadingBookings() {
  return (
    <div className="wrap section-page">
      <BookingsListSkeleton label="Loading bookings" />
    </div>
  );
}

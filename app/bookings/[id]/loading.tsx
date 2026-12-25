import { BookingDetailSkeleton } from "@/src/components/state";

export default function LoadingBooking() {
  return (
    <div className="wrap section-page">
      <BookingDetailSkeleton label="Loading booking details" />
    </div>
  );
}

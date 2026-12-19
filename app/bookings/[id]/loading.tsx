import { Skeleton } from "@/src/components/state";

export default function LoadingBooking() {
  return (
    <div className="wrap section-page">
      <Skeleton label="Loading booking details" />
    </div>
  );
}

import { Skeleton } from "@/src/components/state";
export default function Loading() {
  return (
    <div className="wrap section-page">
      <Skeleton label="Loading page" />
    </div>
  );
}

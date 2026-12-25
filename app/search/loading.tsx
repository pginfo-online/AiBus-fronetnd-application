import { SearchResultsSkeleton } from "@/src/components/state";

export default function Loading() {
  return (
    <div className="wrap section-page">
      <SearchResultsSkeleton label="Searching buses" />
    </div>
  );
}

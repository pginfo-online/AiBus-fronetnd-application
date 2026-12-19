import type { Metadata } from "next";
import { BusResults } from "@/src/features/results";
import { daysAhead, journey } from "@/src/features/journey";

export const metadata: Metadata = {
  title: "Search buses",
  robots: { index: false, follow: true },
};
export default async function SearchPage({
  searchParams,
}: PageProps<"/search">) {
  const trip = journey.safeParse(await searchParams);
  return (
    <BusResults
      key={trip.success ? JSON.stringify(trip.data) : "blank"}
      trip={trip.data}
      today={daysAhead(0)}
    />
  );
}

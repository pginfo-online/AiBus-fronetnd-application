import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { BookingDetail } from "@/src/features/bookings";
export const metadata: Metadata = {
  title: "Booking details",
  robots: { index: false },
};
export default async function DetailPage({
  params,
}: PageProps<"/bookings/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  return (
    <div className="wrap section-page">
      <BookingDetail id={id} />
    </div>
  );
}

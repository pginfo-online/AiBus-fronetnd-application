import type { Metadata } from "next";
import { Suspense } from "react";
import { ManageBooking } from "@/src/features/manage";
import { Skeleton } from "@/src/components/state";

export const metadata: Metadata = {
  title: "Manage, Print & Cancel Bus Ticket",
  description:
    "Look up your AiBus booking by Booking Number or PNR to download your e-ticket PDF, email a copy, or cancel seats.",
};

async function ManageWrapper({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string }>;
}) {
  const sp = await searchParams;
  return <ManageBooking mode={sp.mode} />;
}

export default function ManagePage(props: {
  searchParams: Promise<{ mode?: string }>;
}) {
  return (
    <div className="rbb-page-host">
      <Suspense
        fallback={
          <div className="wrap section">
            <Skeleton label="Loading manage booking" rows={2} />
          </div>
        }
      >
        <ManageWrapper searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

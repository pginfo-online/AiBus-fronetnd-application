import type { Metadata } from "next";
import { Suspense } from "react";
import { OffersAccountView } from "@/src/features/offers-page";
import { Skeleton } from "@/src/components/state";

export const metadata: Metadata = {
  title: "Bus Ticket Offers & Coupon Codes",
  description:
    "Browse active AiBus bus ticket promo codes, percentage discounts, and flat cashback offers with full terms and conditions.",
  alternates: { canonical: "/offers" },
};

export default function OffersPage() {
  return (
    <Suspense
      fallback={
        <div className="wrap section">
          <Skeleton label="Loading offers" rows={3} />
        </div>
      }
    >
      <OffersAccountView />
    </Suspense>
  );
}

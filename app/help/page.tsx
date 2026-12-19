import type { Metadata } from "next";
import { Suspense } from "react";
import { HelpContent } from "@/src/features/help";
import { Skeleton } from "@/src/components/state";

export const metadata: Metadata = {
  title: "Help & Support",
  description:
    "Get answers about AiBus bookings, Razorpay payments, cancellations, refunds, and e-tickets, or raise a 24×7 support ticket.",
};

export default function HelpPage() {
  return (
    <div className="wrap section">
      <Suspense fallback={<Skeleton label="Loading help center" rows={3} />}>
        <HelpContent />
      </Suspense>
    </div>
  );
}

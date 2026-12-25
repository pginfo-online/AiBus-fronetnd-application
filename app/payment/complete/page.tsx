import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/src/components/state";
import { PaymentReturn } from "@/src/features/payment-return";

export const metadata: Metadata = {
  title: "Confirming Payment",
  robots: { index: false, follow: false },
};

export default function PaymentCompletePage() {
  return (
    <div className="wrap section-page">
      <Suspense fallback={<Skeleton label="Confirming payment" rows={3} />}>
        <PaymentReturn />
      </Suspense>
    </div>
  );
}

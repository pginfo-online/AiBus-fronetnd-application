import type { Metadata } from "next";
import { CancellationPolicyView } from "@/src/features/cancellation-policy";

export const metadata: Metadata = {
  title: "Cancellation & Refund Policy",
  description:
    "Fair, transparent AiBus bus ticket cancellation slabs, operator refund rules, banking timelines, and interactive refund estimator.",
  alternates: { canonical: "/cancellation-policy" },
};

export default function CancellationPolicyPage() {
  return <CancellationPolicyView />;
}

import type { Metadata } from "next";
import { Account } from "@/src/features/account";
export const metadata: Metadata = {
  title: "Account",
  robots: { index: false },
};
export default function AccountPage() {
  return (
    <div className="wrap section-page">
      <Account />
    </div>
  );
}

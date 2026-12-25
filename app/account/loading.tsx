import { AccountSkeleton } from "@/src/components/state";

export default function LoadingAccount() {
  return (
    <div className="wrap section-page">
      <AccountSkeleton label="Loading account" />
    </div>
  );
}

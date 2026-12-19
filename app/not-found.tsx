import Link from "next/link";
export default function NotFound() {
  return (
    <div className="wrap section-page">
      <h1>Page unavailable</h1>
      <p className="muted">This address may have changed.</p>
      <Link className="button primary" href="/">
        Back to AiBus
      </Link>
    </div>
  );
}

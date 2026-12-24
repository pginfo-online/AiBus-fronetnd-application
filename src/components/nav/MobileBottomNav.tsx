"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MOBILE_NAV } from "@/src/config/navigation";
import { useText } from "@/src/components/providers";

export function MobileBottomNav() {
  const path = usePathname();
  const t = useText();

  const isActive = (href: string, matchPrefix?: string) => {
    if (href === "/") return path === "/" || path.startsWith("/search");
    return path.startsWith(matchPrefix ?? href);
  };

  return (
    <div className="rb-bottom-bar">
      <nav className="mobile-nav" aria-label="Primary">
        {MOBILE_NAV.map(({ href, labelEn, labelHi, Icon, matchPrefix }) => {
          const active = isActive(href, matchPrefix);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
            >
              <Icon size={19} aria-hidden />
              <span>{t(labelEn, labelHi)}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

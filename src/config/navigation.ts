import {
  BusFront,
  CircleHelp,
  FileText,
  Headphones,
  Percent,
  Search,
  ShieldAlert,
  Ticket,
  User,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  labelEn: string;
  labelHi: string;
  Icon: LucideIcon;
  matchPrefix?: string;
  badge?: "wallet";
}

export interface AccountNavGroup {
  id: string;
  titleEn: string;
  titleHi: string;
  items: NavItem[];
}

/**
 * Primary desktop navigation — intentionally minimal (2 core destinations + Account menu)
 * to keep the top bar focused and uncluttered across all desktop & tablet widths.
 */
export const PRIMARY_NAV: NavItem[] = [
  {
    href: "/",
    labelEn: "Bus Tickets",
    labelHi: "बस टिकट",
    Icon: BusFront,
  },
  {
    href: "/bookings",
    labelEn: "Bookings",
    labelHi: "बुकिंग",
    Icon: Ticket,
    matchPrefix: "/bookings",
  },
];

/**
 * Responsive mobile bottom navigation bar (4 balanced destinations).
 */
export const MOBILE_NAV: NavItem[] = [
  {
    href: "/",
    labelEn: "Buses",
    labelHi: "बस",
    Icon: BusFront,
  },
  {
    href: "/offers",
    labelEn: "Offers",
    labelHi: "ऑफ़र",
    Icon: Percent,
    matchPrefix: "/offers",
  },
  {
    href: "/bookings",
    labelEn: "Bookings",
    labelHi: "बुकिंग",
    Icon: Ticket,
    matchPrefix: "/bookings",
  },
  {
    href: "/account",
    labelEn: "Account",
    labelHi: "खाता",
    Icon: User,
    matchPrefix: "/account",
  },
];

/**
 * Structured Account Menu sections — holds secondary journeys & utilities
 * moved out of the primary top navbar for a clean information hierarchy.
 */
export const ACCOUNT_GROUPS: AccountNavGroup[] = [
  {
    id: "trips",
    titleEn: "Trips & Profile",
    titleHi: "यात्रा और प्रोफ़ाइल",
    items: [
      {
        href: "/bookings",
        labelEn: "My Bookings",
        labelHi: "मेरी बुकिंग",
        Icon: Ticket,
      },
      {
        href: "/account",
        labelEn: "Personal Information",
        labelHi: "व्यक्तिगत जानकारी",
        Icon: User,
      },
      {
        href: "/account#passengers",
        labelEn: "Saved Co-passengers",
        labelHi: "सह-यात्री",
        Icon: Users,
      },
      {
        href: "/account#support",
        labelEn: "My Support Tickets",
        labelHi: "मेरे सहायता टिकट",
        Icon: Headphones,
      },
    ],
  },
  {
    id: "payments",
    titleEn: "Wallet & Offers",
    titleHi: "वॉलेट और ऑफ़र",
    items: [
      {
        href: "/account#wallet",
        labelEn: "AiBus Wallet",
        labelHi: "AiBus वॉलेट",
        Icon: Wallet,
        badge: "wallet",
      },
      {
        href: "/offers",
        labelEn: "Offers & Coupons",
        labelHi: "ऑफ़र और कूपन",
        Icon: Percent,
      },
    ],
  },
  {
    id: "utilities",
    titleEn: "Ticket Tools & Help",
    titleHi: "टिकट टूल्स और सहायता",
    items: [
      {
        href: "/manage",
        labelEn: "Track / Print Ticket",
        labelHi: "टिकट ट्रैक / प्रिंट",
        Icon: Search,
      },
      {
        href: "/manage?mode=cancel",
        labelEn: "Cancel Ticket",
        labelHi: "टिकट रद्द करें",
        Icon: ShieldAlert,
      },
      {
        href: "/cancellation-policy",
        labelEn: "Cancellation Policy",
        labelHi: "रद्दीकरण नीति",
        Icon: FileText,
      },
      {
        href: "/help",
        labelEn: "Help & Support",
        labelHi: "सहायता केंद्र",
        Icon: CircleHelp,
      },
    ],
  },
];

/**
 * Verified GDS city IDs for popular corridors and footer links.
 */
export const VERIFIED_CITIES = {
  Bengaluru: 4292,
  Chennai: 4562,
  Hyderabad: 5215,
  Pune: 6772,
  Mumbai: 6244,
  Delhi: 4742,
  Goa: 6578,
  Vijayawada: 7667,
  Coimbatore: 4644,
} as const;

export function buildSearchHref(
  fromCityId: number,
  toCityId: number,
  from: string,
  to: string,
  journeyDate: string,
) {
  return (
    "/search?" +
    new URLSearchParams({
      fromCityId: String(fromCityId),
      toCityId: String(toCityId),
      from,
      to,
      journeyDate,
    }).toString()
  );
}

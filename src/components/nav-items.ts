// Shared by the client navigation and server pages (e.g. the mobile "More" page),
// so it must NOT be a "use client" module.
import {
  LayoutDashboard,
  CalendarDays,
  MapPin,
  Mail,
  Vote,
  Wallet,
  Settings,
  Users,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon; adminOnly?: boolean };

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/events", label: "Events", icon: CalendarDays },
  { href: "/venues", label: "Venues", icon: MapPin },
  { href: "/suppliers", label: "Suppliers & email", icon: Mail },
  { href: "/polls", label: "Polls", icon: Vote },
  { href: "/budget", label: "Budget & reports", icon: Wallet },
  { href: "/settings", label: "Settings", icon: Settings },
  { href: "/users", label: "Users", icon: Users, adminOnly: true },
];


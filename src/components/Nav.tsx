"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./Icon";

const ITEMS: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "Explore", icon: "compass" },
  { href: "/saved", label: "Saved", icon: "save" },
  { href: "/add", label: "Add", icon: "plus" },
  { href: "/community", label: "Community", icon: "together" },
  { href: "/profile", label: "Profile", icon: "user" },
];

export function Nav() {
  const path = usePathname();
  const current = (href: string) =>
    href === "/" ? path === "/" || path.startsWith("/places") || path === "/needs" : path.startsWith(href) || (href === "/profile" && (path === "/settings" || path === "/sign-in"));
  return (
    <nav aria-label="Main" className="nav">
      {ITEMS.map(({ href, label, icon }) => (
        <Link key={href} href={href} aria-current={current(href) ? "page" : undefined} className={`nav-item nav-${icon}`}>
          <span className="nav-icon"><Icon name={icon} size={26} /></span>
          {label}
        </Link>
      ))}
    </nav>
  );
}

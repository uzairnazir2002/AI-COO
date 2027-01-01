"use client";

import Link from "next/link";
import { Menu } from "lucide-react";

import { isActivePath, phoneItems } from "@/components/shell/nav-items";
import { cn } from "@/lib/utils/cn";

const itemClass = "flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium";

/** The bar at the bottom of a phone screen: the four pages used most, and the full menu. */
export function PhoneNav({ pathname, menuOpen, onOpenMenu }: { pathname: string; menuOpen: boolean; onOpenMenu: () => void }) {
  return (
    <nav
      aria-label="Quick menu"
      className="fixed inset-x-0 bottom-0 z-30 flex border-t border-border bg-card pb-[env(safe-area-inset-bottom)]"
    >
      {phoneItems.map((item) => {
        const active = isActivePath(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(itemClass, active ? "text-primary" : "text-muted-foreground")}
          >
            <item.icon className="h-5 w-5" />
            {item.label}
          </Link>
        );
      })}
      <button
        type="button"
        aria-label="Open navigation menu"
        aria-expanded={menuOpen}
        onClick={onOpenMenu}
        className={cn(itemClass, "text-muted-foreground")}
      >
        <Menu className="h-5 w-5" />
        Menu
      </button>
    </nav>
  );
}

"use client";

import Link from "next/link";

import { isActivePath, type NavGroup } from "@/components/shell/nav-items";
import { cn } from "@/lib/utils/cn";

export function SideNav({ groups, pathname, collapsed }: { groups: NavGroup[]; pathname: string; collapsed: boolean }) {
  return (
    <nav aria-label="Main menu" className="space-y-5">
      {groups.map((group, index) => (
        <div key={group.label ?? index} className="space-y-0.5">
          {group.label && !collapsed ? (
            <p className="px-3 pb-1 text-xs font-medium text-muted-foreground">{group.label}</p>
          ) : null}
          {group.items.map((item) => {
            const active = isActivePath(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed ? item.label : undefined}
                aria-label={collapsed ? item.label : undefined}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors",
                  collapsed && "justify-center px-0",
                  active
                    ? "bg-primary/10 font-semibold text-primary"
                    : "text-foreground/80 hover:bg-muted hover:text-foreground",
                )}
              >
                <item.icon className="h-[18px] w-[18px] shrink-0" />
                {!collapsed ? <span>{item.label}</span> : null}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

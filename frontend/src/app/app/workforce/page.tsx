"use client";

import { CalendarDays, ChevronRight, ClipboardList, CreditCard, Megaphone, Plane, Settings2, Users } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/common/empty-state";
import { SectionHeader } from "@/components/common/section-header";
import { Panel } from "@/components/layout/panel";
import { useAppStore } from "@/store/appStore";

const pages = [
  { href: "/app/workforce/employees", icon: Users, title: "Employees", text: "Who works for you, and their details" },
  { href: "/app/workforce/attendance", icon: CalendarDays, title: "Attendance", text: "Who is in today, work times and shifts" },
  { href: "/app/workforce/leave", icon: Plane, title: "Leave", text: "Ask for days off, and approve them" },
  { href: "/app/workforce/payroll", icon: CreditCard, title: "Payroll", text: "Work out what to pay, and payslips" },
  { href: "/app/workforce/communications", icon: Megaphone, title: "Announcements", text: "Tell everyone something, and see who read it" },
  { href: "/app/workforce/hr", icon: ClipboardList, title: "HR", text: "Rules, documents and checklists for people who join or leave" },
  { href: "/app/settings?tab=workforce", icon: Settings2, title: "Departments and job titles", text: "How your team is organised" },
];

export default function TeamPage() {
  const orgId = useAppStore((s) => s.selectedOrgId);

  if (!orgId) {
    return (
      <EmptyState
        title="Add your business first"
        description="Then you can add the people who work for you."
        actions={[{ label: "Add a business", href: "/app/orgs" }]}
      />
    );
  }

  return (
    <div className="space-y-6">
      <SectionHeader title="Team" description="The people who work for you, their time and their pay." />
      <Panel className="overflow-hidden">
        <ul className="divide-y divide-border">
          {pages.map((page) => (
            <li key={page.href}>
              <Link href={page.href} className="flex items-center gap-4 px-5 py-4 hover:bg-muted/40">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <page.icon aria-hidden className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{page.title}</span>
                  <span className="block text-sm text-muted-foreground">{page.text}</span>
                </span>
                <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

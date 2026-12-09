"use client";

import { CalendarDays, CalendarRange, ClipboardCheck, FileBarChart, Plane, Settings2, Sun } from "lucide-react";
import { SectionTabs } from "@/components/section-tabs";
import { useCan } from "@/providers/auth";

export function StaffTabs() {
  const manage = useCan()("staff.manage");
  return (
    <SectionTabs
      label="Staff"
      tabs={[
        { href: "/staff", label: "Today", icon: Sun },
        { href: "/staff/attendance", label: "Attendance", icon: CalendarDays },
        { href: "/staff/rota", label: "Rota", icon: CalendarRange },
        { href: "/staff/leave", label: "Leave", icon: Plane },
        { href: "/staff/tasks", label: "Tasks", icon: ClipboardCheck },
        { href: "/staff/reports", label: "Reports", icon: FileBarChart },
        ...(manage ? [{ href: "/staff/setup", label: "Setup", icon: Settings2 }] : []),
      ]}
    />
  );
}

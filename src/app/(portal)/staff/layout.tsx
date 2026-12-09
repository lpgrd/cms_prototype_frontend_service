import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui";
import { StaffTabs } from "./_components/staff-tabs";

/** Staff: who is in, the counter rota, day offs and leave, tasks and the monthly report. */
export default function StaffLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <PageHeader
        title="Staff"
        description="Attendance from the entrance tablet, the counter rota, day offs and leave, and what everyone is working on."
      />
      <StaffTabs />
      {children}
    </>
  );
}

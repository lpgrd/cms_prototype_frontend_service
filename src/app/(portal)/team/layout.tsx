import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui";
import { TeamTabs } from "./_components/team-tabs";

/** People, their roles and the store phones they use, in one place. */
export default function TeamLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <PageHeader
        title="Team"
        description="Who can sign in, what their role lets them do, and the shop phones they use the store apps on."
      />
      <TeamTabs />
      {children}
    </>
  );
}

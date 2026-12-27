"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { LayoutDashboard } from "lucide-react";
import { AnimatedNumber } from "@/components/animated-number";
import { QuickAccess } from "@/components/quick-access";
import { ColumnChart } from "@/components/charts/column-chart";
import { useCan, useMe } from "@/providers/auth";
import { Card, Empty, ErrorState, PageHeader, PageSkeleton, Stat, Table, Td, Th } from "@/components/ui";
import { api } from "@/lib/api";
import { inrShort, number, plural, points } from "@/lib/format";
import type { DashboardSummary, Paginated } from "@/lib/types";

/** Last six calendar months, so months with no sales still show as empty columns. */
function lastSixMonths() {
  const now = new Date();
  return Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    return {
      key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
      label: d.toLocaleDateString("en-IN", { month: "short" }),
    };
  });
}

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};

export default function DashboardPage() {
  const { data: me } = useMe();
  const { data, isLoading, error } = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api.get<DashboardSummary>("/dashboard/summary"),
  });

  if (isLoading) return <PageSkeleton stats={4} kind="detail" />;
  if (error || !data) return <ErrorState error={error} />;

  const { sales, customers, points: owed, influencers } = data;
  const nothingShared = !sales && !customers && !owed && !influencers;
  const chart = sales
    ? lastSixMonths().map(({ key, label }) => {
        const m = sales.monthly.find((row) => row.month === key);
        return {
          key,
          label,
          value: m?.revenue ?? 0,
          detail: m ? `${plural(m.bills, "sale")}, ${m.influencerBills} through partners` : "No sales",
        };
      })
    : [];

  return (
    <>
      <PageHeader
        title={`${greeting()}, ${me?.name.split(" ")[0] ?? ""}`}
        description={new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}
      />

      {me && <QuickAccess me={me} />}

      {nothingShared && (
        <Empty
          icon={LayoutDashboard}
          title="No dashboard figures are shared with your role"
          description="Ask a superadmin to share the ones you need under Roles & access."
        />
      )}

      <div className="grid grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-[1.7fr_1fr_1fr_1fr]">
        {sales && (
          <>
            <div className="col-span-2 lg:col-span-1">
              <Stat
                label="Sales this month"
                accent
                value={<AnimatedNumber value={sales.month.revenue} format={inrShort} />}
                sub={`${plural(sales.month.bills, "sale")}, ${inrShort(sales.month.discounts)} in partner discounts`}
              />
            </div>
            <Stat
              label="Today"
              value={<AnimatedNumber value={sales.today.revenue} format={inrShort} />}
              sub={plural(sales.today.bills, "sale")}
            />
          </>
        )}
        {customers && (
          <Stat
            label="Customers"
            value={<AnimatedNumber value={customers.total} format={(v) => number(Math.round(v))} />}
            sub={`${customers.newThisMonth} new this month`}
          />
        )}
        {owed && (
          <Stat
            label="Owed to partners"
            value={<AnimatedNumber value={owed.liability} format={inrShort} />}
            sub={`${points(Math.round(owed.pointsOutstanding))} payable`}
          />
        )}
      </div>

      <NeedsYou payouts={owed?.pendingPayouts.count ?? 0} />

      {(sales || influencers) && (
        <div className="mt-12 grid gap-x-12 gap-y-12 lg:grid-cols-5">
          {sales && (
            <Card title="Sales by month" className={influencers ? "lg:col-span-3" : "lg:col-span-5"}>
              <ColumnChart data={chart} format={inrShort} ariaLabel="Monthly revenue for the last six months" />
            </Card>
          )}

          {influencers && (
            <Card
              title="Top partners this month"
              className={sales ? "lg:col-span-2" : "lg:col-span-5"}
              padded={false}
              actions={
                <Link href="/partners" className="text-sm text-primary hover:underline">
                  All partners
                </Link>
              }
            >
              {influencers.topThisMonth.length === 0 ? (
                <Empty
                  title="No redemptions yet"
                  description={`${plural(influencers.liveCampaigns, "live campaign")} and ${plural(influencers.activeInfluencers, "active partner")}`}
                />
              ) : (
                <Table>
                  <thead>
                    <tr>
                      <Th>Partner</Th>
                      <Th className="text-right">Sales</Th>
                      <Th className="text-right">Revenue</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {influencers.topThisMonth.map((i) => (
                      <tr key={i.id}>
                        <Td>
                          <Link href={`/partners/${i.id}`} className="font-medium hover:text-primary hover:underline">
                            {i.name}
                          </Link>
                          <div className="text-xs text-muted-foreground">{points(i.points)}</div>
                        </Td>
                        <Td className="tabular text-right">{i.redemptions}</Td>
                        <Td className="tabular text-right">{inrShort(i.revenue)}</Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              )}
            </Card>
          )}
        </div>
      )}
    </>
  );
}

/** Things waiting on someone at the store; only shown when there is something to do. */
function NeedsYou({ payouts }: { payouts: number }) {
  const can = useCan();
  const calls = useQuery({
    queryKey: ["video-calls", "to-confirm"],
    queryFn: () => api.get<Paginated<unknown>>("/video-calls", { status: "REQUESTED", limit: 1 }),
    enabled: can("videocalls.view") || can("videocalls.manage"),
  });
  const items = [
    payouts > 0 && can("payouts.manage") && { href: "/payouts", text: `${plural(payouts, "payout")} waiting for approval` },
    (calls.data?.total ?? 0) > 0 && { href: "/video-calls", text: `${plural(calls.data!.total, "video call")} to confirm` },
  ].filter(Boolean) as { href: string; text: string }[];
  if (!items.length) return null;
  return (
    <section aria-label="Needs you" className="mt-10 border-t border-border pt-5">
      <h2 className="text-base font-semibold tracking-tight">Needs you</h2>
      <ul className="mt-3 space-y-2">
        {items.map((i) => (
          <li key={i.href}>
            <Link href={i.href} className="inline-flex items-center gap-2 text-sm hover:text-primary hover:underline">
              <span aria-hidden className="size-1.5 rounded-full bg-primary" />
              {i.text}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

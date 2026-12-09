"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ReactNode, useState } from "react";
import { BadgePercent, ClipboardList, Cake, Download, HandCoins, Heart, IdCard, MailCheck, Receipt, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Badge,
  Button,
  Card,
  Checkbox,
  DefinitionList,
  Empty,
  ErrorState,
  HIDE_BELOW,
  PageHeader,
  PageSkeleton,
  SecretValue,
  Stat,
  StatusBadge,
  Table,
  TableSkeleton,
  Td,
  Th,
} from "@/components/ui";
import { Pagination } from "@/components/list-controls";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/utils";
import { date, dateTime, grams, inr, inrShort, mobile, paymentLabel, plural, sourceLabel, titleCase } from "@/lib/format";
import { FULL_BILLING } from "@/lib/features";
import type { Customer, Customer360, OrderRow, Paginated, PartnerSale, Transaction } from "@/lib/types";
import { useCan } from "@/providers/auth";
import { CustomerFormButton } from "../customer-form";
import { ContactsCard } from "./contacts-card";
import { FamilyCard } from "./family-card";
import { day, STAGE_LABEL, stageTone, TYPE_LABEL } from "@/lib/orders";

export function CustomerView() {
  const { id } = useParams<{ id: string }>();
  const can = useCan();
  const { data, isLoading, error } = useQuery({
    queryKey: ["customer", id],
    queryFn: () => api.get<Customer360>(`/customers/${id}`),
  });

  if (isLoading) return <PageSkeleton stats={4} kind="detail" />;
  if (error || !data) {
    return (
      <>
        <PageHeader backHref="/customers" title={"Couldn't load this page"} />
        <ErrorState error={error} />
      </>
    );
  }
  const { customer: c, stats, redemptions } = data;

  return (
    <>
      <PageHeader
        backHref="/customers"
        title={c.name}
        description={
          <span className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <span className="tabular text-foreground">{mobile(c.mobile)}</span>
            {c.acquiredViaInfluencer ? (
              <span>
                Came through{" "}
                <Link href={`/partners/${c.acquiredViaInfluencer.id}`} className="text-foreground underline-offset-4 hover:underline">
                  {c.acquiredViaInfluencer.name}
                </Link>
              </span>
            ) : (
              <span>{sourceLabel(c.source)}</span>
            )}
            {c.tags.map((t) => (
              <Badge key={t}>{t}</Badge>
            ))}
          </span>
        }
        actions={
          <>
            {can("customers.export") && (
              <Button
                variant="secondary"
                icon={<Download className="size-4" />}
                onClick={() => window.open(`/api/customers/${c.id}/export`, "_blank")}
              >
                Export data
              </Button>
            )}
            {can("customers.edit") && <CustomerFormButton customer={c} />}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-4">
        <Stat label="Lifetime spend" value={inrShort(stats.totalSpend)} accent />
        <Stat
          label="Purchases"
          value={stats.purchaseCount}
          sub={stats.purchaseCount > 1 ? `Average ${inrShort(stats.averageBill)}` : undefined}
        />
        <Stat
          label="Last purchase"
          value={stats.lastPurchaseAt ? date(stats.lastPurchaseAt) : "Not yet"}
          sub={stats.firstPurchaseAt && stats.purchaseCount > 1 ? `First on ${date(stats.firstPurchaseAt)}` : undefined}
        />
        {stats.discountReceived > 0 && (
          <Stat
            label="Partner discounts"
            value={inrShort(stats.discountReceived)}
            sub={plural(redemptions.filter((r) => r.status === "ACTIVE").length, "offer") + " used"}
          />
        )}
        {FULL_BILLING && <Stat label="Pieces bought" value={stats.piecesBought} />}
        {FULL_BILLING && <Stat label="Usually pays by" value={paymentLabel(stats.usualPaymentMode)} />}
        {FULL_BILLING && stats.cancelledBills > 0 && <Stat label="Cancelled bills" value={stats.cancelledBills} />}
      </div>

      <div className="mt-12 grid gap-x-12 gap-y-12 lg:grid-cols-3">
        <div className="space-y-12 lg:col-span-2">
          {!can("bills.view") ? (
            <Card title={FULL_BILLING ? "Bills" : "Sales"} icon={Receipt}>
              <p className="text-sm text-muted-foreground">Your role can&apos;t view {FULL_BILLING ? "bills" : "sales"}.</p>
            </Card>
          ) : FULL_BILLING ? (
            <CustomerBills customerId={c.id} />
          ) : (
            <CustomerSales customerId={c.id} />
          )}

          {can("orders.view") && <CustomerOrders customerId={c.id} />}

          <Card title="Offers used" icon={BadgePercent} padded={false}>
            {redemptions.length === 0 ? (
              <Empty icon={BadgePercent} title="No partner offers used" />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>Campaign</Th>
                    <Th className={HIDE_BELOW.sm}>Partner</Th>
                    <Th className="text-right">Discount</Th>
                    <Th className={HIDE_BELOW.md}>Date</Th>
                  </tr>
                </thead>
                <tbody>
                  {redemptions.map((r) => (
                    <tr key={r.id}>
                      <Td>
                        <Link href={`/campaigns/${r.campaignId}`} className="hover:text-primary hover:underline">
                          {r.campaign.name}
                        </Link>
                        <div className="mt-0.5 text-xs text-muted-foreground sm:hidden">
                          {r.influencer.name}, {date(r.createdAt)}
                        </div>
                      </Td>
                      <Td className={HIDE_BELOW.sm}>
                        <Link href={`/partners/${r.influencerId}`} className="hover:text-primary hover:underline">
                          {r.influencer.name}
                        </Link>
                      </Td>
                      <Td className="tabular text-right whitespace-nowrap">
                        <span className={cn(r.status !== "ACTIVE" && "text-muted-foreground line-through")}>{inr(r.discountAmount)}</span>
                        {r.status !== "ACTIVE" && (
                          <div className="mt-1">
                            <StatusBadge status={r.status} />
                          </div>
                        )}
                      </Td>
                      <Td className={cn(HIDE_BELOW.md, "whitespace-nowrap text-muted-foreground")}>{date(r.createdAt)}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </div>

        <div className="space-y-10">
          <ContactsCard customerId={c.id} contacts={data.contacts} editable={can("customers.edit")} />
          <FamilyCard customerId={c.id} relatives={data.relatives ?? []} editable={can("customers.edit")} />
          <ConsentCard customer={c} history={data.consentHistory} />

          <Card title="Profile" icon={IdCard}>
            <DefinitionList
              items={(
                [
                  ["Relation", c.relation],
                  ["Gender", c.gender ? titleCase(c.gender) : null],
                  ["City", [c.city, c.pincode].filter(Boolean).join(" ") || null],
                  ["State", c.state],
                  ["PAN", c.panNumber && <SecretValue value={c.panNumber} kind="pan" />],
                  ["Added", date(c.createdAt)],
                ] as [string, ReactNode][]
              ).filter(([, v]) => !!v)}
            />
            {(c.dateOfBirth || c.anniversaryDate) && (
              <div className="mt-4 space-y-2 border-t border-border pt-4 text-sm">
                {c.dateOfBirth && (
                  <div className="flex items-center gap-2">
                    <Cake className="size-4 text-primary" /> Birthday {date(c.dateOfBirth)}
                  </div>
                )}
                {c.anniversaryDate && (
                  <div className="flex items-center gap-2">
                    <Heart className="size-4 text-primary" /> Anniversary {date(c.anniversaryDate)}
                  </div>
                )}
              </div>
            )}
            {c.address && <p className="mt-4 border-t border-border pt-4 text-sm whitespace-pre-line text-muted-foreground">{c.address}</p>}
            {c.notes && <p className="mt-4 border-t border-border pt-4 text-sm whitespace-pre-line text-muted-foreground">{c.notes}</p>}
          </Card>

          {stats.metalMix.length > 0 && (
            <Card title="What they buy">
              {
                <ul className="space-y-3 text-sm">
                  {stats.metalMix.map((m) => (
                    <li key={m.metalType} className="flex justify-between">
                      <span>
                        {titleCase(m.metalType)}{" "}
                        <span className="text-muted-foreground">
                          {plural(m.pieces, "piece")}, {grams(m.netWeight)}
                        </span>
                      </span>
                      <span className="tabular font-medium">{inrShort(m.value)}</span>
                    </li>
                  ))}
                </ul>
              }
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

const SOURCE_LABEL = { BILLING: "at billing", CRM: "by staff", CUSTOMER_REQUEST: "on customer request" } as const;

/** Marketing consent (DPDP Act): current state, a toggle that records who/when, and the history. */
function ConsentCard({ customer, history }: { customer: Customer; history: Customer360["consentHistory"] }) {
  const qc = useQueryClient();
  const can = useCan();
  const update = useMutation({
    mutationFn: (granted: boolean) =>
      api.post(`/customers/${customer.id}/consent`, { granted, source: granted ? "CRM" : "CUSTOMER_REQUEST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["customer", customer.id] });
      toast.success("Consent updated");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <Card
      title="Marketing consent"
      icon={MailCheck}
      actions={customer.marketingConsent ? <Badge tone="success">Opted in</Badge> : <Badge>Not opted in</Badge>}
    >
      <Checkbox
        label="Customer agrees to receive offers and updates"
        checked={customer.marketingConsent}
        disabled={update.isPending || !can("customers.edit")}
        onCheckedChange={(v) => update.mutate(v)}
      />
      {history.length > 0 && (
        <ul className="mt-4 space-y-1.5 border-t border-border pt-3 text-xs text-muted-foreground">
          {history.slice(0, 5).map((e) => (
            <li key={e.id}>
              {e.granted ? "Opted in" : "Opted out"} {SOURCE_LABEL[e.source]} on {dateTime(e.createdAt)}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

const BILLS_PER_PAGE = 10;

/** Orders booked for the customer in the Orders app (linked by their mobile number), open ones first. */
function CustomerOrders({ customerId }: { customerId: string }) {
  const [page, setPage] = useState(1);
  const { data, isLoading, error } = useQuery({
    queryKey: ["orders", "customer", { customerId, page }],
    queryFn: () =>
      api.get<Paginated<OrderRow>>("/orders", { customerId, view: "all", stage: "all", sort: "booked_desc", page, limit: BILLS_PER_PAGE }),
    placeholderData: keepPreviousData,
  });

  return (
    <Card title={data ? `Orders (${data.total})` : "Orders"} icon={ClipboardList} padded={false}>
      {isLoading ? (
        <TableSkeleton />
      ) : error || !data ? (
        <div className="p-4">
          <ErrorState error={error} />
        </div>
      ) : data.items.length === 0 ? (
        <Empty icon={ClipboardList} title="No orders" description="Custom orders, reservations and advances booked for them show here." />
      ) : (
        <>
          <Table>
            <thead>
              <tr>
                <Th>Order</Th>
                <Th className={HIDE_BELOW.sm}>Booked</Th>
                <Th className={HIDE_BELOW.md}>Items</Th>
                <Th className="text-right">Stage</Th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((o) => (
                <tr key={o.id}>
                  <Td>
                    <Link href={`/orders/${o.id}`} className="font-medium whitespace-nowrap hover:underline">
                      #{o.magnaOrderNo}
                    </Link>
                    <div className="text-xs text-muted-foreground">{TYPE_LABEL[o.type]}</div>
                  </Td>
                  <Td className={cn(HIDE_BELOW.sm, "whitespace-nowrap text-muted-foreground")}>{day(o.bookedOn)}</Td>
                  <Td className={cn(HIDE_BELOW.md, "text-sm")}>
                    {o.items.map((i) => i.itemType ?? i.description ?? `Item ${i.itemNo}`).join(", ") || "—"}
                  </Td>
                  <Td className="text-right">
                    <Badge tone={stageTone(o.stage)}>{STAGE_LABEL[o.stage]}</Badge>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pagination page={page} limit={BILLS_PER_PAGE} total={data.total} onChange={setPage} noun="order" />
        </>
      )}
    </Card>
  );
}

/** The customer's partner sales, newest first, paged through the sales API (which enforces bills.view). */
function CustomerSales({ customerId }: { customerId: string }) {
  const [page, setPage] = useState(1);
  const { data, isLoading, error } = useQuery({
    queryKey: ["partner-sales", { customerId, page }],
    queryFn: () => api.get<Paginated<PartnerSale>>("/partner-sales", { customerId, page, limit: BILLS_PER_PAGE }),
    placeholderData: keepPreviousData,
  });

  return (
    <Card title={data ? `Sales (${data.total})` : "Sales"} icon={HandCoins} padded={false}>
      {isLoading ? (
        <TableSkeleton />
      ) : error || !data ? (
        <div className="p-4">
          <ErrorState error={error} />
        </div>
      ) : data.items.length === 0 ? (
        <Empty icon={ShoppingBag} title="No purchases yet" />
      ) : (
        <>
          <Table>
            <thead>
              <tr>
                <Th>Sale</Th>
                <Th className={HIDE_BELOW.sm}>Date</Th>
                <Th className={HIDE_BELOW.md}>Partner</Th>
                <Th className="text-right">Paid</Th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((s) => (
                <tr key={s.id}>
                  <Td>
                    <div className="tabular font-medium whitespace-nowrap">#{s.number}</div>
                    {s.billReference && <div className="font-mono text-xs whitespace-nowrap text-muted-foreground">{s.billReference}</div>}
                    <div className="mt-0.5 text-xs whitespace-nowrap text-muted-foreground sm:hidden">{date(s.createdAt)}</div>
                  </Td>
                  <Td className={cn(HIDE_BELOW.sm, "whitespace-nowrap text-muted-foreground")}>{date(s.createdAt)}</Td>
                  <Td className={HIDE_BELOW.md}>{s.influencer?.name ?? s.code}</Td>
                  <Td className="tabular text-right whitespace-nowrap">
                    <span className={cn("font-semibold", s.status === "CANCELLED" && "font-normal text-muted-foreground line-through")}>
                      {inr(s.finalAmount)}
                    </span>
                    {s.status === "CANCELLED" ? (
                      <div className="mt-1">
                        <StatusBadge status={s.status} />
                      </div>
                    ) : (
                      <div className="text-xs text-muted-foreground">of {inr(s.billAmount)}</div>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pagination page={page} limit={BILLS_PER_PAGE} total={data.total} onChange={setPage} noun="sale" />
        </>
      )}
    </Card>
  );
}

/** Every bill of the customer, newest first, paged through the bills API (which enforces bills.view). */
function CustomerBills({ customerId }: { customerId: string }) {
  const [page, setPage] = useState(1);
  const { data, isLoading, error } = useQuery({
    queryKey: ["transactions", { customerId, page }],
    queryFn: () => api.get<Paginated<Transaction>>("/transactions", { customerId, page, limit: BILLS_PER_PAGE }),
    placeholderData: keepPreviousData,
  });

  return (
    <Card title={data ? `Bills (${data.total})` : "Bills"} icon={Receipt} padded={false}>
      {isLoading ? (
        <TableSkeleton />
      ) : error || !data ? (
        <div className="p-4">
          <ErrorState error={error} />
        </div>
      ) : data.items.length === 0 ? (
        <Empty icon={ShoppingBag} title="No purchases yet" />
      ) : (
        <>
          <Table>
            <thead>
              <tr>
                <Th>Invoice</Th>
                <Th className={HIDE_BELOW.sm}>Date</Th>
                <Th className={HIDE_BELOW.md}>Offer</Th>
                <Th className={HIDE_BELOW.xl}>Paid by</Th>
                <Th className="text-right">Total</Th>
                <Th className={HIDE_BELOW.sm}>Status</Th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((t) => (
                <tr key={t.id}>
                  <Td>
                    <Link href={`/transactions/${t.id}`} className="font-mono text-xs whitespace-nowrap hover:text-primary">
                      {t.invoiceNumber}
                    </Link>
                    <div className="mt-0.5 text-xs whitespace-nowrap text-muted-foreground sm:hidden">{date(t.createdAt)}</div>
                  </Td>
                  <Td className={cn(HIDE_BELOW.sm, "whitespace-nowrap text-muted-foreground")}>{date(t.createdAt)}</Td>
                  <Td className={HIDE_BELOW.md}>
                    {t.appliedCode ? (
                      <Badge tone="gold">{t.campaignInfluencer?.influencer?.name ?? t.appliedCode}</Badge>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </Td>
                  <Td className={cn(HIDE_BELOW.xl, "whitespace-nowrap text-muted-foreground")}>{paymentLabel(t.paymentMode)}</Td>
                  <Td className="tabular text-right font-medium whitespace-nowrap">
                    {inr(t.grandTotal)}
                    {t.status !== "COMPLETED" && (
                      <div className="mt-1 sm:hidden">
                        <StatusBadge status={t.status} />
                      </div>
                    )}
                  </Td>
                  <Td className={HIDE_BELOW.sm}>
                    <StatusBadge status={t.status} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pagination page={page} limit={BILLS_PER_PAGE} total={data.total} onChange={setPage} noun="bill" />
        </>
      )}
    </Card>
  );
}

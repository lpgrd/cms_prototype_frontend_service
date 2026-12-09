"use client";

import { useParams, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Alert, ErrorState, PageHeader, PageSkeleton } from "@/components/ui";
import { TYPE_LABEL } from "@/lib/orders";
import type { OrderType } from "@/lib/types";
import { useCan } from "@/providers/auth";
import { OrderForm } from "../../_components/order-form";
import { useOrder } from "../../_components/use-order";

export default function EditOrderPage() {
  return (
    <Suspense fallback={<PageSkeleton kind="detail" />}>
      <EditOrder />
    </Suspense>
  );
}

/** ?add=1 opens with a new blank item; ?convert=CUSTOM|RESERVED turns an advance into that type. Needs orders.edit. */
function EditOrder() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const can = useCan();
  const convert = params.get("convert");
  const convertTo = convert === "CUSTOM" || convert === "RESERVED" ? (convert as OrderType) : undefined;
  const { data, error, isLoading } = useOrder(id);
  if (isLoading) return <PageSkeleton kind="detail" />;
  if (error || !data) {
    return (
      <>
        <PageHeader backHref="/orders" title="Couldn't load this order" />
        <ErrorState error={error} />
      </>
    );
  }
  const title = convertTo ? `Convert #${data.magnaOrderNo} to ${TYPE_LABEL[convertTo].toLowerCase()}` : `Edit order #${data.magnaOrderNo}`;
  if (!can("orders.edit") || data.archivedAt) {
    return (
      <>
        <PageHeader backHref={`/orders/${data.id}`} title={title} />
        <Alert tone="warning">
          {data.archivedAt ? "This order is archived. Restore it first to make changes." : "You can see orders but not change them."}
        </Alert>
      </>
    );
  }
  return (
    <>
      <PageHeader backHref={`/orders/${data.id}`} title={title} />
      <OrderForm key={data.updatedAt} existing={data} convertTo={convertTo} addItem={params.get("add") === "1"} />
    </>
  );
}

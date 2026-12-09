"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/ui";
import { OrderForm } from "../_components/order-form";

/** Book an order from the portal (orders.edit; the nav entry hides the page from everyone else). */
export default function NewOrderPage() {
  return (
    <>
      <PageHeader backHref="/orders" title="New order" description="Book a custom order, reserve a piece, or take an advance." />
      <Suspense fallback={<PageSkeleton kind="detail" />}>
        <NewOrder />
      </Suspense>
    </>
  );
}

/** ?no= prefills the order number (from a search that found nothing). */
function NewOrder() {
  const no = useSearchParams().get("no") ?? undefined;
  return <OrderForm orderNo={no} />;
}

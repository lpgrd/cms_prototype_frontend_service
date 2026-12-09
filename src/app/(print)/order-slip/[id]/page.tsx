"use client";

import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { useParams } from "next/navigation";
import { api } from "@/lib/api";
import { inr, phone } from "@/lib/format";
import { day, TYPE_LABEL } from "@/lib/orders";
import type { OrderDetail } from "@/lib/types";

/** A5 slip for the shop's file: the order, the customer and every item's specs (as the Orders app prints it). */
export default function OrderSlipPage() {
  const { id } = useParams<{ id: string }>();
  const { data: o, error, isLoading } = useQuery({ queryKey: ["order", id], queryFn: () => api.get<OrderDetail>(`/orders/${id}`) });
  if (isLoading) return <p className="p-4 text-sm">Loading…</p>;
  if (error || !o) return <p className="p-4 text-sm">Couldn&apos;t load this order.</p>;

  const items = o.items.filter((i) => i.stage !== "CANCELLED");
  const rows: [string, string | null][] = [
    ["Type", TYPE_LABEL[o.type]],
    ["Customer", [o.customer.name, o.customer.phone && phone(o.customer.phone)].filter(Boolean).join(" · ") || null],
    ["Rate", o.rateFixed ? `Fixed${o.rate ? ` · ${inr(o.rate)}/g` : ""}` : "Not fixed"],
    ["Advance", inr(o.advanceAmount)],
    ["Booked", day(o.bookedOn)],
    ["Delivery date", o.promisedDate ? day(o.promisedDate) : null],
    ["Hold until", o.type === "RESERVED" && o.holdUntil ? day(o.holdUntil) : null],
    ["Event", o.event],
    ["Bill no.", o.billNo],
    ["Internal notes", o.internalNotes],
  ];

  return (
    <div className="p-4 print:p-0">
      <style>{`@media print { @page { size: A5; margin: 10mm } }`}</style>
      <button
        type="button"
        className="no-print mx-auto mb-4 flex items-center gap-2 rounded-lg border border-neutral-300 px-3 py-1.5 text-sm"
        onClick={() => window.print()}
      >
        <Printer className="size-4" aria-hidden /> Print
      </button>
      <div className="mx-auto max-w-[148mm] text-sm">
        <div className="flex items-center justify-between border-b-2 border-black pb-2">
          <b className="text-lg">Gayatri Jewellers · {TYPE_LABEL[o.type]} order</b>
          <b className="text-xl">#{o.magnaOrderNo}</b>
        </div>
        <table className="mt-3 w-full">
          <tbody>
            {rows
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <tr key={k} className="border-b border-neutral-300 align-top">
                  <td className="w-32 py-1 text-neutral-500">{k}</td>
                  <td className="py-1 font-medium whitespace-pre-wrap">{v}</td>
                </tr>
              ))}
          </tbody>
        </table>
        {items.map((it) => {
          const spec: [string, string | null][] = [
            ["Tag no.", it.tagNo],
            ["Design", it.description],
            ["Category", it.category],
            ["Weight", it.approxWeightG ? `${it.approxWeightG} g` : null],
            ["Size / length", it.size],
            ["Stones", it.stones],
            ["Changes from photo", it.changesFromImage],
            ["Vendor", o.type !== "CUSTOM" ? null : it.vendor ? `${it.vendor.name} · due ${day(it.vendorDueDate)}` : "Not assigned"],
            ["Notes for vendor", it.vendorNotes],
          ];
          return (
            <div key={it.id} className="mt-3 break-inside-avoid">
              <div className="border-b border-black font-semibold">
                Item {it.itemNo}: {it.itemType ?? "—"}
                {it.quantity > 1 ? ` × ${it.quantity}` : ""}
              </div>
              <table className="w-full">
                <tbody>
                  {spec
                    .filter(([, v]) => v)
                    .map(([k, v]) => (
                      <tr key={k} className="border-b border-neutral-300 align-top">
                        <td className="w-32 py-0.5 text-neutral-500">{k}</td>
                        <td className="py-0.5 font-medium whitespace-pre-wrap">{v}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          );
        })}
      </div>
    </div>
  );
}

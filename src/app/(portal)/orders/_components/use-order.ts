"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { OrderDetail } from "@/lib/types";

export const orderKey = (id: string) => ["order", id] as const;

export function useOrder(id: string) {
  return useQuery({ queryKey: orderKey(id), queryFn: () => api.get<OrderDetail>(`/orders/${id}`) });
}

/** After a change that returns the order: show it, and refresh the lists. */
export function useOrderSaved() {
  const qc = useQueryClient();
  return (o: OrderDetail) => {
    qc.setQueryData(orderKey(o.id), o);
    qc.invalidateQueries({ queryKey: ["orders"] });
  };
}

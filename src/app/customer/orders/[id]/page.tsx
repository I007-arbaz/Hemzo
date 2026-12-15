"use client";

import { useParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useApi } from "@/lib/query";
import type { Order } from "@/lib/types";
import { OrderView } from "@/components/OrderView";
import { Alert, Spinner } from "@/components/ui";

export default function OrderPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const path = `/orders/${id}`;
  const { data, error, isPending } = useApi<Order>(path);
  if (isPending) return <Spinner />;
  if (error || !data) return <Alert tone="error">{error?.message}</Alert>;
  return <OrderView order={data} role="customer" onChange={(o) => qc.setQueryData([path], o)} />;
}

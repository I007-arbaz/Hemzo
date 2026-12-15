"use client";

import Link from "next/link";
import { useApi } from "@/lib/query";
import type { OrderListItem } from "@/lib/types";
import { OrderList } from "@/components/OrderList";
import { useApp } from "@/components/providers";
import { Alert, Button, PageHeader, Spinner } from "@/components/ui";

export default function CustomerHome() {
  const { t, user } = useApp();
  const { data, isPending: loading, error } = useApi<OrderListItem[]>("/orders");
  return (
    <>
      <PageHeader title={t("myOrders")} sub={user?.name ? `👋 ${user.name}` : undefined}
        action={<Link href="/customer/tailors"><Button variant="secondary">{t("tailorFeed")}</Button></Link>} />
      {error && <Alert tone="error">{error.message}</Alert>}
      {!loading && !data?.length && <Alert className="mb-4">{t("ordersByTailor")}</Alert>}
      {loading ? <Spinner /> : <OrderList orders={data ?? []} role="customer" />}
    </>
  );
}

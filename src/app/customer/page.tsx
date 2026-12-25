"use client";

import Image from "next/image";
import { useApi } from "@/lib/query";
import type { OrderListItem } from "@/lib/types";
import { OrderList } from "@/components/OrderList";
import { useApp } from "@/components/providers";
import { Alert, PageHeader, Spinner } from "@/components/ui";
import fabric from "../../../public/images/fabric.jpg";

export default function CustomerHome() {
  const { t, user } = useApp();
  const {
    data,
    isPending: loading,
    error,
  } = useApi<OrderListItem[]>("/orders");
  return (
    <>
      <div className="rise relative mb-8 overflow-hidden rounded-3xl bg-ink">
        <Image
          src={fabric}
          alt=""
          placeholder="blur"
          sizes="(min-width: 1152px) 1120px, 100vw"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-linear-to-r from-ink via-ink/80 to-ink/20" />
        <p className="relative px-6 py-10 font-display text-3xl font-semibold text-paper md:px-10 md:py-14 md:text-4xl">
          {t("customerBanner")}
        </p>
      </div>
      <PageHeader
        title={t("myOrders")}
        sub={user?.name ? `👋 ${user.name}` : undefined}
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      {!loading && !data?.length && (
        <Alert className="mb-4">{t("noOrdersYet")}</Alert>
      )}
      {loading ? (
        <Spinner />
      ) : (
        <OrderList orders={data ?? []} role="customer" />
      )}
    </>
  );
}

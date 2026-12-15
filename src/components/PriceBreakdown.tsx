"use client";

import { rupees } from "@/lib/format";
import type { PriceBreakdown as PB } from "@/lib/types";
import { useApp } from "./providers";

export function PriceBreakdown({
  price,
  showFee = true,
}: {
  price: PB;
  showFee?: boolean;
}) {
  const { t, meta, L } = useApp();
  const label = (
    code: string,
    list: { code: string; en: string; hi: string }[] | undefined,
  ) => L(list?.find((x) => x.code === code)) || code;
  const field = (k: string) =>
    L(meta?.measurementFields.find((f) => f.key === k)) || k;
  const Row = ({
    k,
    v,
    strong,
  }: {
    k: React.ReactNode;
    v: number;
    strong?: boolean;
  }) => (
    <div
      className={`flex justify-between py-1 ${strong ? "font-semibold" : "text-ink-soft"}`}
    >
      <span>{k}</span>
      <span className="tabular-nums">{rupees(v)}</span>
    </div>
  );
  return (
    <div className="text-sm">
      {price.alterations ? (
        price.alterations.map((a) => (
          <Row
            key={a.code}
            k={label(a.code, meta?.alterationTypes)}
            v={a.pricePaise}
          />
        ))
      ) : (
        <>
          <Row k={t("stitching")} v={price.stitchingPaise} />
          {price.surchargeLines.map((s) => (
            <Row
              key={s.field}
              k={`${t("sizeSurcharge")} (${field(s.field)})`}
              v={s.amountPaise}
            />
          ))}
          {price.addons.map((a) => (
            <Row
              key={a.code}
              k={label(a.code, meta?.addons)}
              v={a.pricePaise}
            />
          ))}
          {price.fabricPaise > 0 && (
            <Row
              k={`${t("fabricCost")} (${price.fabricMeters} m)`}
              v={price.fabricPaise}
            />
          )}
        </>
      )}
      <div className="my-1 border-t border-dashed border-line" />
      <Row k={t("tailorPrice")} v={price.tailorTotalPaise} strong={!showFee} />
      {showFee && price.platformFeePaise !== undefined && (
        <>
          <Row
            k={`${t("platformFee")} (${meta?.rules.platformFeePercent ?? 10}%)`}
            v={price.platformFeePaise}
          />
          {price.deliveryFeePaise > 0 && (
            <Row k={t("deliveryFee")} v={price.deliveryFeePaise} />
          )}
          <div className="my-1 border-t border-line" />
          <Row k={t("payable")} v={price.totalPaise ?? 0} strong />
        </>
      )}
    </div>
  );
}

import type { PriceBreakdown, SurchargeRule } from "../db/schema";
import { isLarge, type Measurements } from "./catalog";
import { platformFee } from "./money";

export type PriceInputs = {
  basePricePaise: number;
  surchargeRules: SurchargeRule[];
  measurements: Measurements;
  addonPrices: { code: string; pricePaise: number }[]; // only the selected & offered ones
  fabric?: { pricePerMeterPaise: number; meters: number; extraMetersLarge: number } | null;
  deliveryFeePaise?: number;
};

/** All-in price. Platform fee is charged on the tailor's total only (never on delivery). */
export function computePrice(i: PriceInputs): PriceBreakdown {
  const surchargeLines = i.surchargeRules
    .filter((r) => (i.measurements[r.field as keyof Measurements] ?? 0) >= r.minCm)
    .map((r) => ({ field: r.field, amountPaise: r.amountPaise }));
  const surchargePaise = surchargeLines.reduce((s, l) => s + l.amountPaise, 0);
  const addonsPaise = i.addonPrices.reduce((s, a) => s + a.pricePaise, 0);
  let fabricPaise = 0;
  let fabricMeters = 0;
  if (i.fabric) {
    fabricMeters = i.fabric.meters + (isLarge(i.measurements) ? i.fabric.extraMetersLarge : 0);
    fabricPaise = Math.round(fabricMeters * i.fabric.pricePerMeterPaise);
  }
  const tailorTotalPaise = i.basePricePaise + surchargePaise + addonsPaise + fabricPaise;
  const platformFeePaise = platformFee(tailorTotalPaise);
  const deliveryFeePaise = i.deliveryFeePaise ?? 0;
  return {
    stitchingPaise: i.basePricePaise,
    surchargePaise,
    surchargeLines,
    addons: i.addonPrices,
    addonsPaise,
    fabricPaise,
    fabricMeters,
    tailorTotalPaise,
    platformFeePaise,
    deliveryFeePaise,
    totalPaise: tailorTotalPaise + platformFeePaise + deliveryFeePaise,
  };
}

export function alterationPrice(lines: { code: string; pricePaise: number }[]): PriceBreakdown {
  const tailorTotalPaise = lines.reduce((s, l) => s + l.pricePaise, 0);
  const platformFeePaise = platformFee(tailorTotalPaise);
  return {
    stitchingPaise: 0, surchargePaise: 0, surchargeLines: [], addons: [], addonsPaise: 0, fabricPaise: 0, fabricMeters: 0,
    alterations: lines, tailorTotalPaise, platformFeePaise, deliveryFeePaise: 0, totalPaise: tailorTotalPaise + platformFeePaise,
  };
}

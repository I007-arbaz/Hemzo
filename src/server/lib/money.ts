import { env } from "./env";
import { RULES } from "./catalog";

export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
export const platformFee = (tailorTotalPaise: number) => Math.round((tailorTotalPaise * env.platformFeePercent) / 100);
export const advanceOf = (tailorTotalPaise: number) => Math.round((tailorTotalPaise * RULES.advancePercent) / 100);

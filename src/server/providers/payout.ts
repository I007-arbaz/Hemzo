// Tailor payouts (UPI/bank transfer) behind a swappable interface.
export interface PayoutProvider {
  name: string;
  transfer(input: { tailorId: string; amountPaise: number; upiId?: string | null; reference: string }): Promise<{ transferRef: string }>;
}

class LogPayoutProvider implements PayoutProvider {
  name = "log";
  async transfer(input: { tailorId: string; amountPaise: number; upiId?: string | null; reference: string }) {
    console.log(`[payout] ${input.amountPaise} paise -> tailor ${input.tailorId} (${input.upiId ?? "no UPI"}) ref ${input.reference}`);
    return { transferRef: `PAYOUT_${input.reference}` };
  }
}

export const payoutProvider: PayoutProvider = new LogPayoutProvider();

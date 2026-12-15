// Payment gateway behind a swappable interface. PhonePe will implement the same interface later.
import crypto from "node:crypto";
import { env } from "../lib/env";

export type CreatePaymentInput = { orderId: string; orderCode: string; amountPaise: number; customerPhone: string };
export type CreatePaymentResult = { providerRef: string; redirectUrl: string; raw?: unknown };
export type PaymentStatus = "success" | "failed" | "pending";

export interface PaymentProvider {
  name: string;
  createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult>;
  /** Server-side status check — never trust the client redirect alone. */
  getStatus(providerRef: string): Promise<{ status: PaymentStatus; raw?: unknown }>;
  refund(providerRef: string, amountPaise: number): Promise<{ refundRef: string; raw?: unknown }>;
}

/** Mock gateway for development. Payment "succeeds" when the mock checkout page calls /payments/mock/complete. */
class MockPaymentProvider implements PaymentProvider {
  name = "mock";
  // Kept on globalThis so dev hot reloads don't forget in-flight mock payments.
  private outcomes: Map<string, PaymentStatus> = ((globalThis as { __hemzoMockPay?: Map<string, PaymentStatus> }).__hemzoMockPay ??= new Map());

  async createPayment(input: CreatePaymentInput) {
    const providerRef = `MOCK_${input.orderCode}_${crypto.randomBytes(4).toString("hex")}`;
    this.outcomes.set(providerRef, "pending");
    return { providerRef, redirectUrl: `${env.webUrl}/pay/mock?ref=${encodeURIComponent(providerRef)}` };
  }
  setOutcome(ref: string, status: PaymentStatus) {
    this.outcomes.set(ref, status);
  }
  async getStatus(ref: string) {
    // After a restart the in-memory map is empty; treat explicitly-completed refs only as success.
    return { status: this.outcomes.get(ref) ?? "pending" };
  }
  async refund(ref: string, amountPaise: number) {
    console.log(`[mock-payment] refund ${amountPaise} paise on ${ref}`);
    return { refundRef: `REFUND_${ref}` };
  }
}

/** Placeholder — fill in with PhonePe PG APIs (create order, status check, refund) when the account is ready. */
class PhonePePaymentProvider implements PaymentProvider {
  name = "phonepe";
  async createPayment(): Promise<CreatePaymentResult> {
    throw new Error("PhonePe provider not configured yet");
  }
  async getStatus(): Promise<{ status: PaymentStatus }> {
    throw new Error("PhonePe provider not configured yet");
  }
  async refund(): Promise<{ refundRef: string }> {
    throw new Error("PhonePe provider not configured yet");
  }
}

export const mockPayments = new MockPaymentProvider();
export const paymentProvider: PaymentProvider = env.paymentProvider === "phonepe" ? new PhonePePaymentProvider() : mockPayments;

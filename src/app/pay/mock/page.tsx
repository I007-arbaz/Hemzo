"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { useApp } from "@/components/providers";
import { Alert, Button, Card } from "@/components/ui";

/** Development stand-in for the PhonePe checkout page. */
export default function MockPay() {
  const { t } = useApp();
  const params = useSearchParams();
  const router = useRouter();
  const ref = params.get("ref") ?? "";
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<{ status: string; orderId: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function complete(outcome: "success" | "failed") {
    setBusy(outcome); setError(null);
    try {
      const r = await api<{ status: string; orderId: string }>("/payments/mock/complete", { body: { providerRef: ref, outcome } });
      setResult(r);
      if (r.status === "success") setTimeout(() => router.replace(`/customer/orders/${r.orderId}`), 900);
    } catch (e: any) { setError(e.message); } finally { setBusy(null); }
  }

  return (
    <div className="mx-auto max-w-md py-10">
      <Card className="p-7 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#5f259f] text-xl font-bold text-white">₹</div>
        <h1 className="font-display text-2xl font-semibold">{t("mockCheckout")}</h1>
        <p className="mt-1 text-sm text-ink-soft">{t("mockCheckoutD")}</p>
        <p className="mt-3 break-all font-mono text-xs text-muted">{ref}</p>
        {result ? (
          <Alert tone={result.status === "success" ? "success" : "error"} className="mt-5">
            {result.status === "success" ? t("paymentDone") : t("paymentFailed")}
            {result.status !== "success" && <Button variant="secondary" size="sm" className="ml-3" onClick={() => router.replace(`/customer/orders/${result.orderId}`)}>{t("back")}</Button>}
          </Alert>
        ) : (
          <div className="mt-6 flex flex-col gap-2">
            <Button variant="success" size="lg" loading={busy === "success"} onClick={() => complete("success")}>{t("paySuccess")}</Button>
            <Button variant="secondary" loading={busy === "failed"} onClick={() => complete("failed")}>{t("payFail")}</Button>
          </div>
        )}
        {error && <Alert tone="error" className="mt-4">{error}</Alert>}
      </Card>
    </div>
  );
}

"use client";

import Image from "next/image";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import type { User } from "@/lib/types";
import { useApp } from "@/components/providers";
import { Alert, Button, Card, Choice, Field, Input } from "@/components/ui";
import measure from "../../../public/images/step-measure.jpg";

export default function LoginPage() {
  const { t, signIn, lang } = useApp();
  const params = useSearchParams();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<"customer" | "tailor">(params.get("role") === "tailor" ? "tailor" : "customer");
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [isNew, setIsNew] = useState(false);


  async function requestOtp(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const r = await api<{ devHint?: string; isNew?: boolean }>("/auth/otp/request", { body: { phone } });
      setHint(r.devHint ?? null);
      setIsNew(r.isNew ?? false);
      setStep("otp");
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      // The server sets the session cookies; the response only carries the user.
      const r = await api<{ user: User }>("/auth/otp/verify", { body: isNew ? { phone, code, role, name: name || undefined, language: lang } : { phone, code } });
      // AppShell sends a signed-in user away from /login (to ?next= or their home)
      signIn(r.user);
    } catch (e: any) { setError(e.message); setBusy(false); }
  }

  return (
    <div className="mx-auto max-w-md py-8">
      <Card className="rise overflow-hidden p-7">
        <Image src={measure} alt="" preload placeholder="blur" sizes="448px" className="-mx-7 -mt-7 mb-6 h-36 w-[calc(100%+3.5rem)] max-w-none object-cover" />
        <h1 className="mb-6 font-display text-2xl font-semibold">{t("login")}</h1>
        {step === "phone" ? (
          <form onSubmit={requestOtp} className="space-y-4">
            <Field label={t("phone")}>
              <div className="flex">
                <span className="flex items-center rounded-l-xl border border-r-0 border-line bg-paper-2 px-3 text-ink-soft">+91</span>
                <Input className="rounded-l-none" inputMode="numeric" autoFocus maxLength={10} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))} placeholder="98765 43210" />
              </div>
            </Field>
            <Button className="w-full" loading={busy} disabled={phone.length !== 10}>{t("sendOtp")}</Button>
          </form>
        ) : (
          <form onSubmit={verify} className="space-y-4">
            <p className="text-sm text-ink-soft">{t("otpSent")} +91 {phone} · <button type="button" className="underline" onClick={() => { setStep("phone"); setCode(""); }}>{t("changeNumber")}</button></p>
            {hint && <Alert>{hint}</Alert>}
            <Field label={t("otp")}><Input inputMode="numeric" autoFocus maxLength={6} className="font-mono text-xl tracking-[0.4em]" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} /></Field>
            {isNew && (<>
            <Field label={`${t("yourName")} (${t("optional")})`}><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <div>
              <span className="mb-1.5 block text-sm font-medium text-ink-soft">{t("iAmA")}</span>
              <div className="grid grid-cols-2 gap-2">
                <Choice selected={role === "customer"} onClick={() => setRole("customer")} title={t("customer")} />
                <Choice selected={role === "tailor"} onClick={() => setRole("tailor")} title={t("tailor")} />
              </div>
            </div>
            </>)}
            <Button className="w-full" loading={busy} disabled={code.length < 4}>{t("verify")}</Button>
          </form>
        )}
        {error && <Alert tone="error" className="mt-4">{error}</Alert>}
      </Card>
    </div>
  );
}

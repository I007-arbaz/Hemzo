"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useApi } from "@/lib/query";
import { dateTime } from "@/lib/format";
import { useApp } from "./providers";
import { Alert, Button, Input, cx } from "./ui";

type Msg = {
  id: number;
  mine: boolean;
  fromRole: string;
  body: string;
  blocked: boolean;
  blockReason: string | null;
  createdAt: string;
};

export function Chat({ orderId }: { orderId: string }) {
  const { t, lang } = useApp();
  const qc = useQueryClient();
  const path = `/orders/${orderId}/messages`;
  const { data: msgs = [] } = useApi<Msg[]>(path, { refetchInterval: 10_000 });
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setSending(true);
    setWarning(null);
    try {
      const r = await api<{ blocked: boolean; message?: string }>(
        `/orders/${orderId}/messages`,
        { body: { body: text } },
      );
      if (r.blocked) setWarning(r.message ?? t("blockedMsg"));
      else setText("");
      await qc.invalidateQueries({ queryKey: [path] });
    } finally {
      setSending(false);
    }
  }

  return (
    <div>
      <p className="mb-3 text-xs text-muted">{t("chatRule")}</p>
      <div className="max-h-80 space-y-2 overflow-y-auto rounded-xl bg-paper-2/50 p-3">
        {msgs.length === 0 && (
          <p className="py-6 text-center text-sm text-muted">{t("none")}</p>
        )}
        {msgs.map((m) => (
          <div
            key={m.id}
            className={cx("flex", m.mine ? "justify-end" : "justify-start")}
          >
            <div
              className={cx(
                "max-w-[80%] rounded-2xl px-3.5 py-2 text-sm",
                m.blocked
                  ? "border border-dashed border-thread/40 bg-thread/5 text-thread"
                  : m.mine
                    ? "bg-ink text-paper"
                    : "bg-white",
              )}
            >
              {m.body || t("blockedMsg")}
              {m.blocked && m.body && (
                <div className="mt-0.5 text-[11px] font-medium no-underline">
                  {t("blockedMsg")}
                </div>
              )}
              <div
                className={cx(
                  "mt-0.5 text-[10px]",
                  m.mine && !m.blocked ? "text-paper/60" : "text-muted",
                )}
              >
                {dateTime(m.createdAt, lang)}
              </div>
            </div>
          </div>
        ))}
        {/* Remounts when a message arrives, and its ref scrolls it into view. */}
        <div key={msgs.length} ref={(el) => el?.scrollIntoView({ block: "nearest" })} />
      </div>
      {warning && (
        <Alert tone="error" className="mt-2">
          {warning}
        </Alert>
      )}
      <form onSubmit={send} className="mt-3 flex gap-2">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("typeMessage")}
          maxLength={1000}
        />
        <Button loading={sending} disabled={!text.trim()}>
          {t("send")}
        </Button>
      </form>
    </div>
  );
}

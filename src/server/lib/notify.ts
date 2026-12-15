import { eq } from "drizzle-orm";
import { db, schema } from "../db/index";
import { messaging, type Channel } from "../providers/messaging";

type Vars = { code?: string; shop?: string; name?: string; amount?: string; otp?: string; reason?: string };

// Event → channels + bilingual copy. SMS only for OTP and critical alerts; email only for invoices.
const EVENTS: Record<string, { channels: Channel[]; en: (v: Vars) => [string, string]; hi: (v: Vars) => [string, string] }> = {
  request_received: {
    channels: ["inapp", "whatsapp", "sms"],
    en: (v) => ["New request", `New stitching request ${v.code}. Accept or decline within 24 hours.`],
    hi: (v) => ["नया अनुरोध", `नया सिलाई अनुरोध ${v.code}। 24 घंटे में स्वीकार या अस्वीकार करें।`],
  },
  request_accepted: {
    channels: ["inapp", "whatsapp"],
    en: (v) => ["Request accepted", `${v.shop} accepted ${v.code}. Pay now to confirm.`],
    hi: (v) => ["अनुरोध स्वीकार", `${v.shop} ने ${v.code} स्वीकार किया। पुष्टि के लिए भुगतान करें।`],
  },
  request_declined: {
    channels: ["inapp", "whatsapp"],
    en: (v) => ["Request declined", `${v.shop} declined ${v.code}. Pick another tailor.`],
    hi: (v) => ["अनुरोध अस्वीकार", `${v.shop} ने ${v.code} अस्वीकार किया। दूसरा दर्ज़ी चुनें।`],
  },
  request_expired: {
    channels: ["inapp", "whatsapp"],
    en: (v) => ["Request expired", `No response on ${v.code} in 24 hours. Pick another tailor.`],
    hi: (v) => ["अनुरोध समाप्त", `${v.code} पर 24 घंटे में जवाब नहीं आया। दूसरा दर्ज़ी चुनें।`],
  },
  order_paid: {
    channels: ["inapp", "whatsapp", "sms"],
    en: (v) => ["Order confirmed", `Payment received for ${v.code}.`],
    hi: (v) => ["ऑर्डर पक्का", `${v.code} का भुगतान प्राप्त हुआ।`],
  },
  invoice: {
    channels: ["email"],
    en: (v) => ["Invoice", `Invoice for ${v.code}: ${v.amount}`],
    hi: (v) => ["चालान", `${v.code} का चालान: ${v.amount}`],
  },
  status_update: {
    channels: ["inapp", "whatsapp"],
    en: (v) => ["Order update", `${v.code}: ${v.reason}`],
    hi: (v) => ["ऑर्डर अपडेट", `${v.code}: ${v.reason}`],
  },
  order_created: {
    channels: ["inapp", "whatsapp", "sms"],
    en: (v) => ["New order", `${v.shop} added order ${v.code} for you. Sign in to Hemzo with this number to track it.`],
    hi: (v) => ["नया ऑर्डर", `${v.shop} ने आपके लिए ऑर्डर ${v.code} बनाया। इसे देखने के लिए इसी नंबर से Hemzo में साइन इन करें।`],
  },
  ready: {
    channels: ["inapp", "whatsapp", "sms"],
    en: (v) => ["Ready for collection", `${v.code} is ready. Collect it from ${v.shop}.`],
    hi: (v) => ["तैयार", `${v.code} तैयार है। ${v.shop} से ले लें।`],
  },
  payout: {
    channels: ["inapp", "whatsapp"],
    en: (v) => ["Payout", `${v.amount} released for ${v.code}.`],
    hi: (v) => ["भुगतान", `${v.code} के लिए ${v.amount} जारी किया गया।`],
  },
  cancelled: {
    channels: ["inapp", "whatsapp", "sms"],
    en: (v) => ["Order cancelled", `${v.code} was cancelled. ${v.reason ?? ""}`],
    hi: (v) => ["ऑर्डर रद्द", `${v.code} रद्द किया गया। ${v.reason ?? ""}`],
  },
  dispute: {
    channels: ["inapp", "whatsapp"],
    en: (v) => ["Dispute update", `${v.code}: ${v.reason}`],
    hi: (v) => ["विवाद अपडेट", `${v.code}: ${v.reason}`],
  },
  tailor_status: {
    channels: ["inapp", "whatsapp", "sms"],
    en: (v) => ["Account update", v.reason ?? ""],
    hi: (v) => ["खाता अपडेट", v.reason ?? ""],
  },
};

export async function notify(userId: string, event: keyof typeof EVENTS, vars: Vars, orderId?: string) {
  const def = EVENTS[event];
  if (!def) return;
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, userId));
  if (!u) return;
  const [title, body] = (u.language === "hi" ? def.hi : def.en)(vars);
  await db.insert(schema.notifications).values({ userId, event, channels: def.channels, title, body, orderId });
  for (const ch of def.channels) {
    if (ch === "inapp") continue;
    if (ch === "email") {
      if (u.email) await messaging.send("email", u.email, `${title}: ${body}`);
      continue;
    }
    await messaging.send(ch, u.phone, body).catch((e) => console.error(`[notify] ${ch} failed`, e));
  }
}

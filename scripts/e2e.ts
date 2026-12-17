// End-to-end smoke test against the running web app (next dev) with seed data. Usage: bun run test:e2e
const API = process.env.E2E_API_URL ?? "http://localhost:3000/api";
const OTP = process.env.OTP_DEV_CODE ?? "123456";
let failures = 0;

function check(cond: unknown, label: string) {
  if (cond) console.log(`  ✓ ${label}`);
  else {
    failures++;
    console.error(`  ✗ ${label}`);
  }
}

/** A signed-in client: its cookie jar (name → value), as a browser would keep it. */
type Session = Map<string, string>;
const cookieHeader = (s?: Session) =>
  s ? [...s].map(([k, v]) => `${k}=${v}`).join("; ") : "";
/** Apply Set-Cookie headers to the jar (Max-Age=0 deletes). Path scoping is ignored: every cookie is sent. */
function absorb(s: Session, res: Response) {
  for (const c of res.headers.getSetCookie()) {
    const [pair] = c.split(";");
    const i = pair!.indexOf("=");
    const [k, v] = [pair!.slice(0, i), pair!.slice(i + 1)];
    if (/max-age=0/i.test(c) || !v) s.delete(k);
    else s.set(k, v);
  }
}

async function raw(
  method: string,
  path: string,
  session?: Session,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  return fetch(API + path, {
    method,
    headers: {
      "content-type": "application/json",
      cookie: cookieHeader(session),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

async function call(
  method: string,
  path: string,
  session?: Session,
  body?: unknown,
) {
  const res = await raw(method, path, session, body);
  if (session) absorb(session, res);
  const json = await res.json().catch(() => ({}));
  if (!res.ok)
    throw Object.assign(
      new Error(`${method} ${path} -> ${res.status} ${JSON.stringify(json)}`),
      { status: res.status, json },
    );
  return json as any;
}
const expectFail = async (
  p: Promise<unknown>,
  status: number,
  label: string,
) => {
  try {
    await p;
    check(false, label);
  } catch (e: any) {
    check(e.status === status, `${label} (${e.status})`);
  }
};

let lastVerify: { body: any; setCookie: string[] } | null = null;
async function login(phone: string, role?: string): Promise<Session> {
  // OTP requests are rate-limited per phone; wait if needed
  try {
    await call("POST", "/auth/otp/request", undefined, { phone });
  } catch (e: any) {
    if (e.status !== 429) throw e;
  }
  const res = await raw("POST", "/auth/otp/verify", undefined, {
    phone,
    code: OTP,
    role,
  });
  if (!res.ok) throw new Error(`login ${phone} -> ${res.status}`);
  const session: Session = new Map();
  absorb(session, res);
  lastVerify = {
    body: await res.json(),
    setCookie: res.headers.getSetCookie(),
  };
  return session;
}

async function main() {
  console.log("Auth");
  const cust = await login("9000000001");
  const tailor = await login("9000000101");
  const admin = await login("9999999999");
  check(cust && tailor && admin, "customer, tailor and admin signed in");

  const meta = await call("GET", "/meta");
  const locs = await call("GET", "/meta/locations");
  const delhi = locs.cities.find((c: any) => c.name === "Delhi");
  check(meta.garments.length >= 4 && delhi, "meta + locations");

  const [profile] = await call("GET", "/measurements", cust);
  check(profile?.name === "Self", "saved measurement profile");
  await expectFail(
    call("POST", "/measurements", cust, {
      name: "Bad",
      values: { chest: 500 },
    }),
    400,
    "out-of-range measurement rejected",
  );

  console.log("Tailor feed");
  const feed = await call("GET", `/browse/tailors?cityId=${delhi.id}`, cust);
  check(
    feed.tailors.length >= 2,
    `feed lists ${feed.tailors.length} tailors in Delhi`,
  );
  const rafiq = feed.tailors.find(
    (t: any) => t.shopName === "Rafiq Master Tailors",
  );
  check(
    rafiq && rafiq.phone === undefined && rafiq.priceFromPaise > 0,
    "feed card has a starting price and no phone",
  );
  const shop = await call("GET", `/browse/tailors/${rafiq.id}`);
  check(
    !("address" in shop.tailor),
    "shop page hides the full address while browsing",
  );
  await expectFail(
    call("POST", "/orders", cust, {
      customer: { name: "X", phone: "9000000001" },
      garment: "kurta",
      fabricSource: "customer",
      measurements: profile.values,
    }),
    403,
    "customers can't create orders",
  );

  console.log("Tailor adds an order (customer fabric, paid offline)");
  let o = (
    await call("POST", "/orders", tailor, {
      customer: { name: "Arbaz Alam", phone: "9000000001" },
      garment: "kurta",
      addons: ["lining"],
      fabricSource: "customer",
      measurements: profile.values,
    })
  ).order;
  check(
    o.status === "accepted" &&
      o.price.tailorTotalPaise === 1100_00 &&
      o.dueDate &&
      !o.paymentReceived,
    `order created ₹${o.price.tailorTotalPaise / 100}, due date set, payment pending`,
  );
  const cView = await call("GET", `/orders/${o.id}`, cust);
  check(
    cView.totalPaise === 1100_00 && cView.price.platformFeePaise === 0,
    "no platform fee on offline orders",
  );
  check(
    cView.tailor.phone && !("address" in cView.tailor),
    "customer sees the shop's phone but not its full address",
  );
  check(
    (await call("GET", "/orders", cust)).some((x: any) => x.id === o.id),
    "order shows in the customer's list",
  );
  await expectFail(
    call("POST", `/orders/${o.id}/cancel`, cust),
    403,
    "customer can't cancel the tailor's order",
  );

  const blocked = await call("POST", `/orders/${o.id}/messages`, tailor, {
    body: "WhatsApp me on 98765 43210",
  });
  check(
    blocked.blocked === true,
    `chat blocks contact details (${blocked.reason})`,
  );
  const ok = await call("POST", `/orders/${o.id}/messages`, cust, {
    body: "Please keep the collar short.",
  });
  check(ok.blocked === false, "normal chat allowed");

  await expectFail(
    call("POST", `/orders/${o.id}/start-stitching`, tailor),
    400,
    "must confirm fabric before stitching",
  );
  o = await call("POST", `/orders/${o.id}/fabric-received`, tailor, {
    photoUrl: "https://example.com/f.jpg",
    lengthCm: 260,
  });
  check(
    o.status === "fabric_received" && o.payouts.length === 0,
    "fabric received; no payouts for offline orders",
  );
  o = await call("POST", `/orders/${o.id}/payment-received`, tailor);
  check(o.paymentReceived, "tailor marked payment received");
  await expectFail(
    call("POST", `/orders/${o.id}/payment-received`, tailor),
    409,
    "payment can't be marked twice",
  );
  o = await call("POST", `/orders/${o.id}/start-stitching`, tailor);
  o = await call("POST", `/orders/${o.id}/ready`, tailor);
  o = await call("POST", `/orders/${o.id}/deliver`, tailor);
  check(
    o.status === "delivered" && o.autoConfirmAt,
    "handed over, auto-confirm clock started",
  );
  await expectFail(
    call("POST", `/orders/${o.id}/review`, cust, {
      fit: 5,
      quality: 5,
      timeliness: 5,
    }),
    409,
    "review locked until confirmation",
  );
  o = await call("POST", `/orders/${o.id}/confirm`, cust);
  check(o.status === "completed", "customer confirmed receipt");
  check(
    (await call("GET", `/orders/${o.id}`, tailor)).payouts.length === 0,
    "still no payouts after completion",
  );
  await call("POST", `/orders/${o.id}/review`, cust, {
    fit: 5,
    quality: 4,
    timeliness: 5,
    comment: "Great fit",
  });
  await call("POST", `/orders/${o.id}/review/reply`, tailor, {
    reply: "Thank you!",
  });
  await expectFail(
    call("POST", `/orders/${o.id}/review/reply`, tailor, { reply: "again" }),
    409,
    "tailor gets only one reply",
  );
  const page = await call("GET", `/browse/tailors/${rafiq.id}`);
  check(
    page.tailor.ratingCount >= 1 && page.reviews[0].tailorReply,
    "rating aggregated on tailor page",
  );

  console.log("New customer by phone (tailor fabric)");
  const newPhone = `9${String(Date.now()).slice(-9)}`;
  const { fabrics } = await call("GET", "/tailor/pricing", tailor);
  const kurtaFabric = fabrics.find(
    (f: any) => f.inStock && f.metersPerGarment.kurta,
  );
  let o2 = (
    await call("POST", "/orders", tailor, {
      customer: { name: "Sana Khan", phone: newPhone },
      garment: "kurta",
      fabricSource: "tailor",
      fabricId: kurtaFabric.id,
      measurements: profile.values,
      paymentReceived: true,
    })
  ).order;
  check(
    o2.fabric && o2.price.fabricPaise > 0 && o2.paymentReceived,
    `fabric priced (₹${o2.price.fabricPaise / 100}) and paid at creation`,
  );
  const back = await call("GET", `/tailor/customers/${newPhone}`, tailor);
  check(
    back.customer?.name === "Sana Khan" && back.customer.measurements?.chest,
    "returning customer lookup fills name and measurements",
  );
  const otherTailor = await login("9000000103");
  check(
    (await call("GET", `/tailor/customers/${newPhone}`, otherTailor))
      .customer === null,
    "another tailor can't look this customer up",
  );
  const sana = await login(newPhone);
  check(
    (await call("GET", "/orders", sana)).some((x: any) => x.id === o2.id),
    "new customer signs in with the same number and sees the order",
  );
  o2 = await call("POST", `/orders/${o2.id}/cancel`, tailor, {
    reason: "Customer changed their mind",
  });
  check(o2.status === "cancelled", "tailor cancelled the order");
  await expectFail(
    call("POST", "/orders", tailor, {
      customer: { name: "X", phone: "9000000102" },
      garment: "kurta",
      fabricSource: "customer",
      measurements: profile.values,
    }),
    400,
    "can't create an order for a tailor's number",
  );
  await expectFail(
    call("POST", "/orders", tailor, {
      customer: { name: "X", phone: newPhone },
      garment: "kurta",
      fabricSource: "customer",
      measurements: { chest: 100 },
    }),
    400,
    "incomplete measurements rejected",
  );

  console.log("Admin");
  await expectFail(
    call("GET", "/admin/reports", cust),
    403,
    "customers can't access admin",
  );
  const pend = await call("GET", "/admin/tailors?status=pending", admin);
  check(
    pend.length >= 1 && pend[0].kycNumber,
    "pending tailor queue with KYC details",
  );
  const rep = await call("GET", "/admin/reports", admin);
  check(rep && typeof rep.collectedPaise === "number", "admin report loads");
  const blockedList = await call("GET", "/admin/blocked-messages", admin);
  check(blockedList.length >= 1, "blocked messages visible to admin");

  console.log("Session (httpOnly cookies + refresh rotation)");
  const s = await login("9000000102");
  const sc = lastVerify!.setCookie.join(" | ");
  check(
    lastVerify!.body.token === undefined &&
      lastVerify!.body.user?.phone === "9000000102",
    "verify returns the user, never a token",
  );
  check(
    /hemzo_at=[^;]+;.*Path=\/api;.*HttpOnly;.*SameSite=Lax/.test(sc) &&
      /hemzo_rt=[^;]+;.*Path=\/api\/auth;.*HttpOnly/.test(sc),
    "access + refresh cookies are httpOnly, SameSite=Lax, path-scoped",
  );
  check(
    (await call("GET", "/auth/me", s)).user.phone === "9000000102",
    "access cookie authenticates",
  );
  await expectFail(call("GET", "/orders"), 401, "no cookie → 401");
  await expectFail(
    call(
      "GET",
      "/orders",
      new Map([["hemzo_at", s.get("hemzo_at")!.slice(0, -4) + "AAAA"]]),
    ),
    401,
    "forged access token → 401",
  );

  const oldRt = s.get("hemzo_rt")!;
  const refreshed = await call("POST", "/auth/refresh", s);
  check(
    refreshed.user.phone === "9000000102" && s.get("hemzo_rt") !== oldRt,
    "refresh rotates the refresh token",
  );
  check((await call("GET", "/auth/me", s)).user, "new access cookie works");
  const otherTab: Session = new Map([["hemzo_rt", oldRt]]);
  await call("POST", "/auth/refresh", otherTab);
  check(
    otherTab.get("hemzo_at"),
    "just-rotated token still refreshes within the grace window (second tab)",
  );

  await call("POST", "/auth/logout", s);
  check(!s.has("hemzo_at") && !s.has("hemzo_rt"), "logout clears both cookies");
  await expectFail(
    call("POST", "/auth/refresh", otherTab),
    401,
    "logout revokes the whole session family (other tab too)",
  );
  await expectFail(
    call("POST", "/auth/refresh", new Map([["hemzo_rt", "not-a-real-token"]])),
    401,
    "unknown refresh token → 401",
  );

  const crossSite = await raw(
    "POST",
    "/notifications/read-all",
    cust,
    undefined,
    { origin: "https://evil.example" },
  );
  check(
    crossSite.status === 403,
    `cross-site POST blocked (${crossSite.status})`,
  );

  console.log(
    failures ? `\n${failures} check(s) failed` : "\nAll checks passed",
  );
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

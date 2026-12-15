import {
  pgTable, pgEnum, uuid, text, integer, boolean, timestamp, jsonb, real, serial, uniqueIndex, index, doublePrecision,
} from "drizzle-orm/pg-core";

// All money is stored in paise (integer). ₹1 = 100 paise.

export const roleEnum = pgEnum("role", ["customer", "tailor", "admin"]);
export const tailorStatusEnum = pgEnum("tailor_status", ["draft", "pending", "approved", "rejected", "suspended"]);
export const fabricSourceEnum = pgEnum("fabric_source", ["customer", "tailor"]);
export const fulfilmentEnum = pgEnum("fulfilment", ["visit", "delivery"]);
export const orderKindEnum = pgEnum("order_kind", ["order", "alteration"]);
export const orderStatusEnum = pgEnum("order_status", [
  "requested", "accepted", "declined", "expired", "paid", "fabric_received", "stitching", "ready",
  "delivered", "completed", "cancelled", "refunded", "disputed",
]);
export const paymentStatusEnum = pgEnum("payment_status", ["created", "success", "failed", "refunded", "partially_refunded"]);
export const payoutTypeEnum = pgEnum("payout_type", ["advance", "balance", "recovery"]);
export const payoutStatusEnum = pgEnum("payout_status", ["pending", "released", "held", "cancelled"]);
export const disputeStatusEnum = pgEnum("dispute_status", ["open", "resolved"]);
export const disputeOutcomeEnum = pgEnum("dispute_outcome", ["tailor_fix", "refund", "rejected"]);

const ts = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => ts("created_at").defaultNow().notNull();

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  phone: text("phone").notNull().unique(),
  name: text("name"),
  email: text("email"),
  role: roleEnum("role").notNull().default("customer"),
  language: text("language").notNull().default("en"),
  suspended: boolean("suspended").notNull().default(false),
  loyaltyCreditsPaise: integer("loyalty_credits_paise").notNull().default(0),
  createdAt: createdAt(),
});

export const otpCodes = pgTable("otp_codes", {
  id: serial("id").primaryKey(),
  phone: text("phone").notNull(),
  codeHash: text("code_hash").notNull(),
  attempts: integer("attempts").notNull().default(0),
  expiresAt: ts("expires_at").notNull(),
  consumedAt: ts("consumed_at"),
  createdAt: createdAt(),
}, (t) => [index("otp_phone_idx").on(t.phone)]);

/**
 * Refresh tokens (opaque, only the SHA-256 is stored). Each sign-in starts a family; every refresh rotates to a
 * new row in the same family. Presenting an already-rotated token (outside a short grace window) revokes the family.
 */
export const refreshTokens = pgTable("refresh_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  familyId: uuid("family_id").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: ts("expires_at").notNull(),
  rotatedAt: ts("rotated_at"),
  revokedAt: ts("revoked_at"),
  userAgent: text("user_agent"),
  createdAt: createdAt(),
}, (t) => [index("refresh_user_idx").on(t.userId), index("refresh_family_idx").on(t.familyId)]);

// ---------- Location master: City → District → Area/Pincode ----------
export const cities = pgTable("cities", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  nameHi: text("name_hi"),
  active: boolean("active").notNull().default(true),
});

export const districts = pgTable("districts", {
  id: serial("id").primaryKey(),
  cityId: integer("city_id").notNull().references(() => cities.id),
  name: text("name").notNull(),
  nameHi: text("name_hi"),
}, (t) => [uniqueIndex("district_city_name").on(t.cityId, t.name)]);

export const areas = pgTable("areas", {
  id: serial("id").primaryKey(),
  districtId: integer("district_id").notNull().references(() => districts.id),
  name: text("name").notNull(),
  pincode: text("pincode").notNull(),
}, (t) => [index("area_pincode_idx").on(t.pincode)]);

// ---------- Tailors ----------
export const tailorProfiles = pgTable("tailor_profiles", {
  userId: uuid("user_id").primaryKey().references(() => users.id),
  shopName: text("shop_name").notNull().default(""),
  about: text("about"),
  cityId: integer("city_id").references(() => cities.id),
  districtId: integer("district_id").references(() => districts.id),
  areaId: integer("area_id").references(() => areas.id),
  // PRIVATE until payment
  address: text("address"),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  // KYC + payout (PRIVATE, admin only)
  kycType: text("kyc_type"), // aadhaar | pan
  kycNumber: text("kyc_number"),
  upiId: text("upi_id"),
  bankAccount: text("bank_account"),
  bankIfsc: text("bank_ifsc"),
  // Public
  shopPhotoUrl: text("shop_photo_url"),
  portfolio: jsonb("portfolio").$type<string[]>().notNull().default([]),
  workingDays: jsonb("working_days").$type<number[]>().notNull().default([1, 2, 3, 4, 5, 6]),
  dailyOrderLimit: integer("daily_order_limit").notNull().default(5),
  accepting: boolean("accepting").notNull().default(true),
  offersDelivery: boolean("offers_delivery").notNull().default(false),
  status: tailorStatusEnum("status").notNull().default("draft"),
  verified: boolean("verified").notNull().default(false),
  rejectionReason: text("rejection_reason"),
  // Aggregates for ranking
  ratingAvg: real("rating_avg").notNull().default(0),
  ratingCount: integer("rating_count").notNull().default(0),
  completedOrders: integer("completed_orders").notNull().default(0),
  onTimeOrders: integer("on_time_orders").notNull().default(0),
  createdAt: createdAt(),
});

export type SurchargeRule = { field: string; minCm: number; amountPaise: number };

export const tailorPrices = pgTable("tailor_prices", {
  id: serial("id").primaryKey(),
  tailorId: uuid("tailor_id").notNull().references(() => users.id),
  garment: text("garment").notNull(),
  basePricePaise: integer("base_price_paise").notNull(),
  turnaroundDays: integer("turnaround_days").notNull().default(7),
  surchargeRules: jsonb("surcharge_rules").$type<SurchargeRule[]>().notNull().default([]),
  active: boolean("active").notNull().default(true),
}, (t) => [uniqueIndex("tailor_garment_uq").on(t.tailorId, t.garment)]);

export const tailorAddons = pgTable("tailor_addons", {
  id: serial("id").primaryKey(),
  tailorId: uuid("tailor_id").notNull().references(() => users.id),
  code: text("code").notNull(),
  pricePaise: integer("price_paise").notNull(),
}, (t) => [uniqueIndex("tailor_addon_uq").on(t.tailorId, t.code)]);

export const tailorFabrics = pgTable("tailor_fabrics", {
  id: serial("id").primaryKey(),
  tailorId: uuid("tailor_id").notNull().references(() => users.id),
  name: text("name").notNull(),
  photoUrl: text("photo_url"),
  pricePerMeterPaise: integer("price_per_meter_paise").notNull(),
  inStock: boolean("in_stock").notNull().default(true),
  // meters needed per garment code, e.g. { kurta: 2.5, shirt: 1.8 }
  metersPerGarment: jsonb("meters_per_garment").$type<Record<string, number>>().notNull().default({}),
  extraMetersLarge: real("extra_meters_large").notNull().default(0.5),
});

export const alterationPrices = pgTable("alteration_prices", {
  id: serial("id").primaryKey(),
  tailorId: uuid("tailor_id").notNull().references(() => users.id),
  code: text("code").notNull(),
  pricePaise: integer("price_paise").notNull(),
}, (t) => [uniqueIndex("tailor_alt_uq").on(t.tailorId, t.code)]);

// ---------- Customers ----------
export const measurementProfiles = pgTable("measurement_profiles", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  name: text("name").notNull(),
  values: jsonb("values").$type<Record<string, number>>().notNull(),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").defaultNow().notNull(),
});

// ---------- Orders ----------
export type PriceBreakdown = {
  stitchingPaise: number;
  surchargePaise: number;
  surchargeLines: { field: string; amountPaise: number }[];
  addons: { code: string; pricePaise: number }[];
  addonsPaise: number;
  fabricPaise: number;
  fabricMeters: number;
  alterations?: { code: string; pricePaise: number }[];
  tailorTotalPaise: number;
  platformFeePaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
};

export const orders = pgTable("orders", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: text("code").notNull().unique(), // human friendly, e.g. HZ-7F3K2A
  kind: orderKindEnum("kind").notNull().default("order"),
  parentOrderId: uuid("parent_order_id"),
  customerId: uuid("customer_id").notNull().references(() => users.id),
  tailorId: uuid("tailor_id").notNull().references(() => users.id),
  garment: text("garment").notNull(),
  addons: jsonb("addons").$type<string[]>().notNull().default([]),
  fabricSource: fabricSourceEnum("fabric_source").notNull(),
  fabricId: integer("fabric_id"),
  fabricSnapshot: jsonb("fabric_snapshot").$type<{ name: string; pricePerMeterPaise: number; meters: number } | null>(),
  fulfilment: fulfilmentEnum("fulfilment").notNull().default("visit"),
  // Frozen at request time — never editable by the tailor
  measurementProfileName: text("measurement_profile_name"),
  measurements: jsonb("measurements").$type<Record<string, number>>().notNull(),
  notes: text("notes"),
  photos: jsonb("photos").$type<string[]>().notNull().default([]),
  // Locked price
  price: jsonb("price").$type<PriceBreakdown>().notNull(),
  totalPaise: integer("total_paise").notNull(),
  status: orderStatusEnum("status").notNull().default("requested"),
  respondBy: ts("respond_by"),
  dueDate: ts("due_date"),
  paidAt: ts("paid_at"),
  stitchingAt: ts("stitching_at"),
  deliveredAt: ts("delivered_at"),
  completedAt: ts("completed_at"),
  autoConfirmAt: ts("auto_confirm_at"),
  // Customer-supplied fabric receipt
  fabricPhotoUrl: text("fabric_photo_url"),
  fabricLengthCm: real("fabric_length_cm"),
  fabricShortFlag: boolean("fabric_short_flag").notNull().default(false),
  // Collection proof (OTP shown to customer, entered by tailor)
  handoverOtp: text("handover_otp"),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").defaultNow().notNull(),
}, (t) => [
  index("orders_customer_idx").on(t.customerId),
  index("orders_tailor_idx").on(t.tailorId),
  index("orders_status_idx").on(t.status),
]);

export const orderStatusHistory = pgTable("order_status_history", {
  id: serial("id").primaryKey(),
  orderId: uuid("order_id").notNull().references(() => orders.id),
  fromStatus: orderStatusEnum("from_status"),
  toStatus: orderStatusEnum("to_status").notNull(),
  actorId: uuid("actor_id"), // null = system
  actorRole: text("actor_role").notNull(),
  note: text("note"),
  createdAt: createdAt(),
}, (t) => [index("osh_order_idx").on(t.orderId)]);

// ---------- Money ----------
export const payments = pgTable("payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  orderId: uuid("order_id").notNull().references(() => orders.id),
  provider: text("provider").notNull(),
  providerRef: text("provider_ref").notNull().unique(),
  amountPaise: integer("amount_paise").notNull(),
  refundedPaise: integer("refunded_paise").notNull().default(0),
  status: paymentStatusEnum("status").notNull().default("created"),
  raw: jsonb("raw"),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").defaultNow().notNull(),
});

export const payouts = pgTable("payouts", {
  id: uuid("id").primaryKey().defaultRandom(),
  orderId: uuid("order_id").notNull().references(() => orders.id),
  tailorId: uuid("tailor_id").notNull().references(() => users.id),
  type: payoutTypeEnum("type").notNull(),
  // negative for recovery
  amountPaise: integer("amount_paise").notNull(),
  status: payoutStatusEnum("status").notNull().default("pending"),
  note: text("note"),
  releasedAt: ts("released_at"),
  createdAt: createdAt(),
}, (t) => [index("payouts_tailor_idx").on(t.tailorId)]);

// ---------- Trust ----------
export const reviews = pgTable("reviews", {
  id: uuid("id").primaryKey().defaultRandom(),
  orderId: uuid("order_id").notNull().unique().references(() => orders.id),
  customerId: uuid("customer_id").notNull().references(() => users.id),
  tailorId: uuid("tailor_id").notNull().references(() => users.id),
  fit: integer("fit").notNull(),
  quality: integer("quality").notNull(),
  timeliness: integer("timeliness").notNull(),
  overall: real("overall").notNull(),
  comment: text("comment"),
  tailorReply: text("tailor_reply"),
  repliedAt: ts("replied_at"),
  createdAt: createdAt(),
});

export const messages = pgTable("messages", {
  id: serial("id").primaryKey(),
  orderId: uuid("order_id").notNull().references(() => orders.id),
  senderId: uuid("sender_id").notNull().references(() => users.id),
  body: text("body").notNull(),
  blocked: boolean("blocked").notNull().default(false),
  blockReason: text("block_reason"),
  createdAt: createdAt(),
}, (t) => [index("messages_order_idx").on(t.orderId)]);

export const disputes = pgTable("disputes", {
  id: uuid("id").primaryKey().defaultRandom(),
  orderId: uuid("order_id").notNull().references(() => orders.id),
  raisedBy: uuid("raised_by").notNull().references(() => users.id),
  reason: text("reason").notNull(),
  photos: jsonb("photos").$type<string[]>().notNull().default([]),
  status: disputeStatusEnum("status").notNull().default("open"),
  outcome: disputeOutcomeEnum("outcome"),
  resolutionNote: text("resolution_note"),
  previousStatus: orderStatusEnum("previous_status").notNull(),
  createdAt: createdAt(),
  resolvedAt: ts("resolved_at"),
});

export const notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id),
  event: text("event").notNull(),
  channels: jsonb("channels").$type<string[]>().notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  orderId: uuid("order_id"),
  read: boolean("read").notNull().default(false),
  createdAt: createdAt(),
}, (t) => [index("notif_user_idx").on(t.userId)]);

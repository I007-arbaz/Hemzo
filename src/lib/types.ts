export type Role = "customer" | "tailor" | "admin";
export type Lang = "en" | "hi";
export type User = {
  id: string;
  phone: string;
  name: string | null;
  email: string | null;
  role: Role;
  language: Lang;
  loyaltyCreditsPaise: number;
};

export type MeasurementField = {
  key: string;
  no: number;
  en: string;
  hi: string;
  whereEn: string;
  whereHi: string;
  min: number;
  max: number;
};
export type Garment = { code: string; en: string; hi: string; needs: string[] };
export type Labeled = { code: string; en: string; hi: string };
export type Meta = {
  garments: Garment[];
  measurementFields: MeasurementField[];
  addons: Labeled[];
  alterationTypes: Labeled[];
  rules: {
    responseWindowHours: number;
    autoConfirmHours: number;
    alterationWindowDays: number;
    advancePercent: number;
    platformFeePercent: number;
    disputeToleranceCm: number;
  };
};
export type Area = { id: number; name: string; pincode: string };
export type District = {
  id: number;
  name: string;
  nameHi: string | null;
  areas: Area[];
};
export type City = {
  id: number;
  name: string;
  nameHi: string | null;
  districts: District[];
};

export type MeasurementProfile = {
  id: string;
  name: string;
  values: Record<string, number>;
  updatedAt: string;
};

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
  platformFeePaise?: number;
  deliveryFeePaise: number;
  totalPaise?: number;
};

export type OrderStatus =
  | "requested"
  | "accepted"
  | "declined"
  | "expired"
  | "paid"
  | "fabric_received"
  | "stitching"
  | "ready"
  | "delivered"
  | "completed"
  | "cancelled"
  | "refunded"
  | "disputed";

export type Order = {
  id: string;
  code: string;
  kind: "order" | "alteration";
  parentOrderId: string | null;
  garment: string;
  addons: string[];
  fabricSource: "customer" | "tailor";
  fabric: { name: string; pricePerMeterPaise: number; meters: number } | null;
  fulfilment: "visit" | "delivery";
  measurementProfileName: string | null;
  measurements: Record<string, number>;
  notes: string | null;
  photos: string[];
  price: PriceBreakdown;
  totalPaise?: number;
  status: OrderStatus;
  statusLabel: string;
  respondBy: string | null;
  dueDate: string | null;
  paidAt: string | null;
  paymentReceived: boolean;
  deliveredAt: string | null;
  completedAt: string | null;
  autoConfirmAt: string | null;
  fabricPhotoUrl: string | null;
  fabricLengthCm: number | null;
  fabricShortFlag: boolean;
  createdAt: string;
  tailor: {
    id: string;
    shopName: string;
    area: string | null;
    pincode: string | null;
    city: string | null;
    ratingAvg: number;
    verified: boolean;
    /** Not sent to customers. */
    address?: string | null;
    phone?: string;
  };
  customer: { firstName: string; name?: string | null; phone?: string };
  history: {
    from: string | null;
    to: OrderStatus;
    label: string;
    actorRole: string;
    note: string | null;
    at: string;
  }[];
  review: {
    fit: number;
    quality: number;
    timeliness: number;
    overall: number;
    comment: string | null;
    tailorReply: string | null;
  } | null;
  dispute: {
    id: string;
    reason: string;
    photos: string[];
    status: string;
    outcome: string | null;
    resolutionNote: string | null;
  } | null;
  alterations: {
    id: string;
    code: string;
    status: OrderStatus;
    totalPaise: number;
  }[];
  payouts: {
    type: string;
    amountPaise: number;
    status: string;
    note: string | null;
    releasedAt: string | null;
  }[];
  can: {
    review: boolean;
    markPaid: boolean;
  };
};

export type OrderListItem = {
  id: string;
  code: string;
  kind: string;
  garment: string;
  status: OrderStatus;
  statusLabel: string;
  totalPaise: number;
  shopName: string;
  customerFirstName: string;
  createdAt: string;
  respondBy: string | null;
  dueDate: string | null;
  paymentReceived: boolean;
};

export type TailorCard = {
  id: string;
  shopName: string;
  about: string | null;
  shopPhotoUrl: string | null;
  portfolio: string[];
  area: string | null;
  district: string | null;
  city: string | null;
  pincode: string | null;
  ratingAvg: number;
  ratingCount: number;
  completedOrders: number;
  onTimeRate: number | null;
  verified: boolean;
  isNew: boolean;
  accepting?: boolean;
  garments?: string[];
  priceFromPaise?: number | null;
};

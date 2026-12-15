// Static domain catalog: garments, measurement fields, add-ons.
// Served to the frontend via GET /meta so both sides stay in sync.

export const MEASUREMENT_FIELDS = [
  { key: "height", no: 1, en: "Height", hi: "लंबाई (कद)", whereEn: "Barefoot, floor to top of head", whereHi: "नंगे पैर, फ़र्श से सिर के ऊपर तक", min: 90, max: 220 },
  { key: "neck", no: 2, en: "Neck", hi: "गर्दन", whereEn: "Around base of neck, snug", whereHi: "गर्दन के निचले हिस्से के चारों ओर, कसकर", min: 25, max: 60 },
  { key: "shoulder", no: 3, en: "Shoulder", hi: "कंधा", whereEn: "Shoulder tip to shoulder tip, across the back", whereHi: "पीठ पर एक कंधे के सिरे से दूसरे तक", min: 30, max: 65 },
  { key: "chest", no: 4, en: "Chest", hi: "छाती", whereEn: "Around fullest part of the chest, arms down", whereHi: "छाती के सबसे चौड़े हिस्से के चारों ओर, हाथ नीचे", min: 60, max: 160 },
  { key: "waist", no: 5, en: "Waist", hi: "कमर", whereEn: "Around natural waist, above the navel", whereHi: "नाभि के ऊपर प्राकृतिक कमर के चारों ओर", min: 50, max: 160 },
  { key: "hip", no: 6, en: "Hip", hi: "कूल्हा", whereEn: "Around fullest part of the hips", whereHi: "कूल्हों के सबसे चौड़े हिस्से के चारों ओर", min: 60, max: 170 },
  { key: "sleeve", no: 7, en: "Sleeve length", hi: "आस्तीन की लंबाई", whereEn: "Shoulder tip to wrist bone", whereHi: "कंधे के सिरे से कलाई की हड्डी तक", min: 30, max: 80 },
  { key: "wrist", no: 8, en: "Wrist", hi: "कलाई", whereEn: "Around wrist bone, snug", whereHi: "कलाई की हड्डी के चारों ओर, कसकर", min: 10, max: 30 },
  { key: "kurta_length", no: 9, en: "Kurta length", hi: "कुर्ता लंबाई", whereEn: "Neck-shoulder point to desired hem", whereHi: "गर्दन-कंधे के बिंदु से चाही गई लंबाई तक", min: 50, max: 140 },
  { key: "pant_length", no: 10, en: "Pant length (outseam)", hi: "पैंट लंबाई (बाहरी)", whereEn: "Waist to ankle along the outer leg", whereHi: "बाहरी पैर पर कमर से टखने तक", min: 60, max: 130 },
  { key: "inseam", no: 11, en: "Inseam (leg length)", hi: "अंदरूनी लंबाई", whereEn: "Crotch to ankle along the inner leg", whereHi: "अंदरूनी पैर पर जांघ के जोड़ से टखने तक", min: 45, max: 105 },
  { key: "thigh", no: 12, en: "Thigh", hi: "जांघ", whereEn: "Around fullest part of the thigh", whereHi: "जांघ के सबसे चौड़े हिस्से के चारों ओर", min: 30, max: 90 },
] as const;

export type MeasurementKey = (typeof MEASUREMENT_FIELDS)[number]["key"];
export type Measurements = Partial<Record<MeasurementKey, number>>;

export const GARMENTS = [
  { code: "kurta", en: "Kurta", hi: "कुर्ता", needs: ["height", "neck", "shoulder", "chest", "waist", "hip", "sleeve", "wrist", "kurta_length"] },
  { code: "shirt", en: "Shirt", hi: "शर्ट", needs: ["height", "neck", "shoulder", "chest", "waist", "hip", "sleeve", "wrist"] },
  { code: "blazer", en: "Blazer", hi: "ब्लेज़र", needs: ["height", "shoulder", "chest", "waist", "hip", "sleeve", "wrist"] },
  { code: "pant", en: "Pant", hi: "पैंट", needs: ["height", "waist", "hip", "pant_length", "inseam", "thigh"] },
  { code: "pyjama", en: "Pyjama", hi: "पायजामा", needs: ["height", "waist", "hip", "pant_length", "inseam", "thigh"] },
] as const satisfies ReadonlyArray<{ code: string; en: string; hi: string; needs: readonly MeasurementKey[] }>;

export type GarmentCode = (typeof GARMENTS)[number]["code"];
export const GARMENT_CODES = GARMENTS.map((g) => g.code) as [GarmentCode, ...GarmentCode[]];

export const ADDONS = [
  { code: "lining", en: "Lining", hi: "अस्तर" },
  { code: "embroidery", en: "Embroidery", hi: "कढ़ाई" },
  { code: "padding", en: "Padding", hi: "पैडिंग" },
  { code: "rush", en: "Rush delivery", hi: "जल्दी डिलीवरी" },
] as const;
export type AddonCode = (typeof ADDONS)[number]["code"];
export const ADDON_CODES = ADDONS.map((a) => a.code) as [AddonCode, ...AddonCode[]];

export const ALTERATION_TYPES = [
  { code: "length", en: "Shorten / lengthen", hi: "लंबाई कम/ज़्यादा" },
  { code: "loosen", en: "Loosen", hi: "ढीला करना" },
  { code: "tighten", en: "Tighten", hi: "टाइट करना" },
  { code: "sleeve", en: "Sleeve adjustment", hi: "आस्तीन बदलाव" },
  { code: "zip_button", en: "Zip / button repair", hi: "ज़िप / बटन" },
  { code: "other", en: "Other", hi: "अन्य" },
] as const;
export type AlterationCode = (typeof ALTERATION_TYPES)[number]["code"];
export const ALTERATION_CODES = ALTERATION_TYPES.map((a) => a.code) as [AlterationCode, ...AlterationCode[]];

// A measurement set is "large" if any of these thresholds is reached. Used for extra fabric meters.
export const LARGE_SIZE_THRESHOLDS: Measurements = { chest: 112, waist: 100, hip: 115 };

export const RULES = {
  responseWindowHours: 24,
  autoConfirmHours: 72,
  alterationWindowDays: 15,
  advancePercent: 25,
  newTailorAdvanceCapPaise: 2000_00,
  newTailorOrderCount: 10,
  disputeToleranceCm: 1.5,
};

export function garment(code: string) {
  return GARMENTS.find((g) => g.code === code);
}

export function isLarge(m: Measurements) {
  return Object.entries(LARGE_SIZE_THRESHOLDS).some(([k, v]) => (m[k as MeasurementKey] ?? 0) >= (v as number));
}

/** Validate measurements for a garment: hard errors (missing/out of range) and soft warnings. */
export function validateMeasurements(m: Measurements, garmentCode?: string) {
  const errors: string[] = [];
  const warnings: string[] = [];
  const needs: readonly string[] = garmentCode ? garment(garmentCode)?.needs ?? [] : [];
  for (const f of MEASUREMENT_FIELDS) {
    const v = m[f.key];
    if (v === undefined || v === null) {
      if (needs.includes(f.key)) errors.push(`${f.en} is required`);
      continue;
    }
    if (typeof v !== "number" || Number.isNaN(v)) errors.push(`${f.en} must be a number`);
    else if (v < f.min || v > f.max) errors.push(`${f.en} must be between ${f.min} and ${f.max} cm`);
  }
  if (m.inseam && m.pant_length && m.inseam >= m.pant_length) warnings.push("Inseam is usually shorter than pant length");
  if (m.waist && m.chest && m.waist > m.chest + 20) warnings.push("Waist is much larger than chest — please re-check");
  if (m.hip && m.waist && m.hip < m.waist - 15) warnings.push("Hip is much smaller than waist — please re-check");
  if (m.sleeve && m.height && m.sleeve > m.height * 0.45) warnings.push("Sleeve looks long for your height");
  if (m.kurta_length && m.height && m.kurta_length > m.height * 0.75) warnings.push("Kurta length looks long for your height");
  if (m.wrist && m.neck && m.wrist > m.neck) warnings.push("Wrist is larger than neck — please re-check");
  return { errors, warnings };
}

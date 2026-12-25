// Reads a photo of handwritten sizes with Tesseract, inside the browser: the photo never leaves the device.
// Tesseract is made for printed text, so expect misread digits. Doubtful values are listed in `uncertain`.
import type { Meta } from "./types";

export type MeasurementScan = {
  name: string | null;
  phone: string | null;
  garment: string | null;
  /** By field key, always in cm */
  values: Record<string, number>;
  /** Field keys, plus "name" and "phone", that the tailor should check */
  uncertain: string[];
  convertedFromInches: boolean;
  /** Text with a number that matched no field, e.g. "Bicep 14" */
  unmatched: string[];
};

export type OcrWord = { text: string; confidence: number };
type Catalog = Pick<Meta, "garments" | "measurementFields">;

/** Tesseract was seen misreading a digit at 90% confidence, so anything near that is worth a check. */
const SURE = 92;

// What tailors write, besides the field names in the catalog.
const FIELD_WORDS: Record<string, string[]> = {
  height: ["height", "ht", "कद", "क़द"],
  neck: ["neck", "collar", "gala", "गला", "गर्दन", "कॉलर"],
  shoulder: [
    "shoulder",
    "shoulders",
    "sh",
    "tira",
    "teera",
    "तीरा",
    "कंधा",
    "कन्धा",
  ],
  chest: ["chest", "ch", "chhati", "seena", "छाती", "सीना"],
  waist: ["waist", "kamar", "कमर"],
  hip: ["hip", "hips", "seat", "कूल्हा", "हिप", "सीट"],
  sleeve: [
    "sleeve",
    "sleeves",
    "sleeve length",
    "sl",
    "asteen",
    "baju",
    "आस्तीन",
    "बाजू",
    "बाज़ू",
  ],
  wrist: ["wrist", "cuff", "kalai", "कलाई", "कफ"],
  kurta_length: ["kurta length", "कुर्ता लंबाई"],
  pant_length: [
    "pant length",
    "pyjama length",
    "outseam",
    "पैंट लंबाई",
    "पायजामा लंबाई",
  ],
  inseam: ["inseam", "inside length", "अंदरूनी लंबाई"],
  thigh: ["thigh", "jangh", "जांघ", "जाँघ"],
  // Which field this means depends on the garment
  length: ["length", "lambai", "लंबाई", "लम्बाई"],
};
const GARMENT_WORDS: Record<string, string[]> = {
  kurta: ["kurta", "कुर्ता"],
  shirt: ["shirt", "शर्ट", "कमीज"],
  blazer: ["blazer", "coat", "ब्लेज़र", "कोट"],
  pant: ["pant", "pants", "trouser", "trousers", "पैंट"],
  pyjama: ["pyjama", "pajama", "पायजामा", "पजामा"],
};
const NOT_A_NAME =
  /tailor|boutique|shop|store|measure|size|date|order|mobile|phone|टेलर|नाप|दिनांक|तारीख/i;

const tidy = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFC")
    .replace(/[^\p{L}\p{M}]+/gu, " ")
    .trim();

function distance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        row[j] + 1,
        next[j - 1] + 1,
        row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    row = next;
  }
  return row[b.length];
}

/** Closest entry in a word list. Allows about one wrong letter in four; short words must match exactly. */
function closest(text: string, lists: Record<string, string[]>) {
  let best: { key: string; exact: boolean; off: number } | null = null;
  let tie = false;
  for (const [key, words] of Object.entries(lists))
    for (const word of words) {
      const w = tidy(word);
      const off = distance(text, w);
      if (off > Math.floor(w.length / 4)) continue;
      if (!best || off < best.off) {
        best = { key, exact: off === 0, off };
        tie = false;
      } else if (off === best.off && key !== best.key) tie = true;
    }
  return tie ? null : best;
}

/** "15.5", "15½", "15 1/2" → 15.5. Tesseract usually turns ½ into "%", so that is a guess to check. */
function parseSize(raw: string): { value: number; guessed: boolean } | null {
  const s = raw.trim();
  const m = s.match(/^(\d{1,4})(?:[.,](\d{1,2}))?/);
  if (!m) return null;
  const rest = s.slice(m[0].length);
  if (m[2]) return { value: Number(`${m[1]}.${m[2]}`), guessed: false };
  const whole = Number(m[1]);
  const glyph = rest.match(/^\s*([½¼¾])/);
  if (glyph)
    return {
      value: whole + { "½": 0.5, "¼": 0.25, "¾": 0.75 }[glyph[1]]!,
      guessed: false,
    };
  const fraction = rest.match(/^[\s-]+([13])\/([24])/);
  if (fraction)
    return {
      value: whole + Number(fraction[1]) / Number(fraction[2]),
      guessed: false,
    };
  // "15½" read as "1512": no size has four digits
  const run = m[1].match(/^(\d\d)(12|14|34)$/);
  if (run)
    return {
      value: Number(run[1]) + Number(run[2][0]) / Number(run[2][1]),
      guessed: true,
    };
  if (/^\s*%/.test(rest)) return { value: whole + 0.5, guessed: true };
  // "15½" read as "151/2" or "151/-"
  const joined = s.match(/^(\d{1,3})([13])\/([24])?/);
  if (joined)
    return {
      value: Number(joined[1]) + Number(joined[2]) / Number(joined[3] ?? 2),
      guessed: true,
    };
  return { value: whole, guessed: false };
}

/** Turn the words Tesseract found into form values. `chosenGarment` settles what a plain "Length" means. */
export function parseNote(
  lines: OcrWord[][],
  catalog: Catalog,
  chosenGarment: string | null,
): MeasurementScan {
  const uncertain = new Set<string>();
  const unmatched: string[] = [];
  const found: {
    key: string;
    text: string;
    value: number;
    unit: "cm" | "in" | null;
    sure: boolean;
  }[] = [];
  let name: string | null = null;
  let phone: string | null = null;
  let garment: string | null = null;

  for (const words of lines) {
    const line = words
      .map((w) => w.text)
      .join(" ")
      .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966));
    const lowest = Math.min(...words.map((w) => w.confidence));

    const digits = line.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
    if (digits.length >= 9) {
      // A phone number, readable or not: never a size
      if (!phone && /^[6-9]\d{9}$/.test(digits)) phone = digits;
      continue;
    }

    if (!garment)
      for (const w of tidy(line).split(" "))
        garment ??= closest(w, GARMENT_WORDS)?.key ?? null;

    // One or more "label number" pairs, e.g. "Chest 40  Waist 36"
    const pairs = [
      ...line.matchAll(
        /([^\d]*\p{L}[^\d]*?)[\s:=.\-–]*(\d+(?:[.,]\d+)?(?:[\s-]*[½¼¾%]|[\s-]+[13]\/[24]|\/[24-]?)?)\s*(cm|सेमी|inch(?:es)?|in\b|इंच|["”″])?/giu,
      ),
    ];
    if (!pairs.length) {
      const text = line
        .replace(/^\s*(name|नाम)[\s:.\-]+/i, "")
        .replace(/[^\p{L}\p{M}\s.]/gu, "")
        .trim();
      const average =
        words.reduce((n, w) => n + w.confidence, 0) / words.length;
      const isLabel =
        closest(tidy(text), FIELD_WORDS) || closest(tidy(text), GARMENT_WORDS);
      if (
        !name &&
        !found.length &&
        average >= 60 &&
        tidy(text).length >= 3 &&
        !isLabel &&
        !NOT_A_NAME.test(line)
      ) {
        name = text.slice(0, 80);
        if (lowest < SURE) uncertain.add("name");
      }
      continue;
    }
    for (const [text, label, number, unit] of pairs) {
      const field = closest(tidy(label), FIELD_WORDS);
      const size = parseSize(number);
      if (!field || !size) {
        if (tidy(label).length >= 3) unmatched.push(text.trim());
        continue;
      }
      found.push({
        key: field.key,
        text: text.trim(),
        value: size.value,
        unit: !unit ? null : /cm|सेमी/i.test(unit) ? "cm" : "in",
        sure: lowest >= SURE && field.exact && !size.guessed,
      });
    }
  }

  // A plain "Length" is the kurta's or the pant's, depending on what is being made
  const making = chosenGarment ?? garment;
  const lengthKey =
    making === "kurta"
      ? "kurta_length"
      : making === "pant" || making === "pyjama"
        ? "pant_length"
        : null;
  const sizes = found.flatMap((f) => {
    if (f.key !== "length") return [f];
    if (lengthKey) return [{ ...f, key: lengthKey }];
    unmatched.push(f.text);
    return [];
  });

  // No unit written: use the one that makes more of the sizes possible
  const field = (key: string) =>
    catalog.measurementFields.find((f) => f.key === key);
  const fits = (key: string, cm: number) => {
    const f = field(key);
    return !!f && cm >= f.min && cm <= f.max;
  };
  const written = sizes.find((s) => s.unit)?.unit;
  const count = (factor: number) =>
    sizes.filter((s) => fits(s.key, s.value * factor)).length;
  const noteUnit = written ?? (count(1) > count(2.54) ? "cm" : "in");

  const values: Record<string, number> = {};
  let convertedFromInches = false;
  for (const s of sizes) {
    const inches = (s.unit ?? noteUnit) === "in";
    const cm = Math.round(s.value * (inches ? 2.54 : 1) * 10) / 10;
    // Not a possible size, so a misread. Leave it for the tailor to type
    if (!fits(s.key, cm)) continue;
    if (values[s.key] !== undefined) {
      if (values[s.key] !== cm) uncertain.add(s.key);
      continue;
    }
    values[s.key] = cm;
    if (!s.sure) uncertain.add(s.key);
    if (inches) convertedFromInches = true;
  }
  // One wrong digit would put the order on someone else's number
  if (phone) uncertain.add("phone");

  return {
    name,
    phone,
    garment,
    values,
    uncertain: [...uncertain],
    convertedFromInches,
    unmatched,
  };
}

/** Phone photos are often 12 MP or more, which is slow to read and no more accurate. */
async function toCanvas(file: File) {
  const MAX_SIDE = 2000;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

export type ScanProblem = "photo" | "engine" | "empty";
export class ScanError extends Error {
  constructor(public problem: ScanProblem) {
    super(problem);
  }
}

export async function scanNote(
  file: File,
  catalog: Catalog,
  chosenGarment: string | null,
): Promise<MeasurementScan> {
  const canvas = await toCanvas(file).catch(() => {
    throw new ScanError("photo");
  });
  let lines: OcrWord[][];
  try {
    // Loaded on first use. The engine and its English and Hindi data come from a CDN, then stay cached
    const { createWorker, OEM, PSM } = await import("tesseract.js");
    const worker = await createWorker(["eng", "hin"], OEM.LSTM_ONLY, {
      errorHandler: () => {}, // failures also reject, and are handled below
    });
    try {
      await worker.setParameters({
        tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
        thresholding_method: "2", // Sauvola: copes with shadows across the page
      });
      const { data } = await worker.recognize(
        canvas,
        { rotateAuto: true },
        { blocks: true },
      );
      lines = (data.blocks ?? []).flatMap((b) =>
        b.paragraphs.flatMap((p) => p.lines.map((l) => l.words)),
      );
    } finally {
      await worker.terminate();
    }
  } catch (e) {
    console.error("Reading the note failed:", e);
    throw new ScanError("engine");
  }
  const scan = parseNote(
    lines.filter((l) => l.length),
    catalog,
    chosenGarment,
  );
  if (!Object.keys(scan.values).length) throw new ScanError("empty");
  return scan;
}

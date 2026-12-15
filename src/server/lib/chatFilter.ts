// Anti-bypass: detect contact details and "take it off-platform" phrases in chat.

const PATTERNS: { re: RegExp; reason: string }[] = [
  // Indian mobile numbers, with optional +91/0 prefix and separators: 98765 43210, +91-9876543210
  { re: /(?:\+?91[\s-]*|0)?[6-9](?:[\s.-]*\d){9}/, reason: "phone number" },
  // Any long run of digits with separators (landlines, obfuscated numbers)
  { re: /\d(?:[\s.\-()]*\d){7,}/, reason: "phone number" },
  { re: /[A-Z0-9._%+-]+\s*(?:@|\(at\)|\[at\]| at )\s*[A-Z0-9.-]+\s*(?:\.|\(dot\)| dot )\s*[A-Z]{2,}/i, reason: "email address" },
  { re: /\b(?:whats\s*app|whatsapp|wa\.me|watsapp|telegram|insta(?:gram)?|signal)\b/i, reason: "external app" },
  { re: /\b(?:call|ring|phone|contact)\s+(?:me|directly|on|at)\b/i, reason: "off-platform contact" },
  { re: /\b(?:my|mera|meri)\s+(?:number|no\.?|num|mobile|contact)\b/i, reason: "off-platform contact" },
  { re: /\b(?:pay|payment)\s+(?:directly|outside|cash|in cash|by upi|on upi|gpay|paytm|phonepe)\b/i, reason: "off-platform payment" },
  { re: /(?:व्हाट्सएप|व्हाट्सऐप|नंबर|मोबाइल|सीधे\s*कॉल|फोन\s*करो|कॉल\s*करो)/, reason: "off-platform contact" },
];

// Words for digits used to dodge filters ("nine eight seven ...")
const DIGIT_WORDS = /\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ek|do|teen|char|paanch|chhe|saat|aath|nau|shunya)\b/gi;

export function checkMessage(body: string): { blocked: boolean; reason?: string } {
  for (const p of PATTERNS) if (p.re.test(body)) return { blocked: true, reason: p.reason };
  const digitWords = body.match(DIGIT_WORDS);
  if (digitWords && digitWords.length >= 6) return { blocked: true, reason: "phone number" };
  return { blocked: false };
}

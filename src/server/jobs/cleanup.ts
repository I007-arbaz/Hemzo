import { lt } from "drizzle-orm";
import { db, schema } from "../db/index";

/** Codes expire after 5 minutes; a day leaves a short trail for debugging sign-in problems. */
const OTP_KEEP_HOURS = 24;

/** Delete old sign-in codes. Signed-in users aren't affected: sessions live in refresh_tokens. */
export async function deleteOldOtpCodes() {
  const cutoff = new Date(Date.now() - OTP_KEEP_HOURS * 3600_000);
  const res = await db.delete(schema.otpCodes).where(lt(schema.otpCodes.createdAt, cutoff));
  return res.rowCount ?? 0;
}

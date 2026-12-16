// First-time production setup: the location master and one admin (ADMIN_PHONE). No demo accounts. Safe to re-run.
import { eq } from "drizzle-orm";
import { db, pool, schema } from "./index";
import { seedLocations } from "./locations";

async function main() {
  const phone = process.env.ADMIN_PHONE?.trim();
  if (!phone || !/^[6-9]\d{9}$/.test(phone)) throw new Error("Set ADMIN_PHONE to a 10-digit Indian mobile number");
  if (phone === "9999999999") throw new Error("9999999999 is the public demo admin number. Use your own.");

  await seedLocations();

  const [existing] = await db.select().from(schema.users).where(eq(schema.users.phone, phone));
  if (existing && existing.role !== "admin") throw new Error(`ADMIN_PHONE already belongs to a ${existing.role} account`);
  if (!existing) await db.insert(schema.users).values({ phone, role: "admin", name: process.env.ADMIN_NAME?.trim() || "Admin" });
  console.log(existing ? "Locations ready. Admin already exists." : "Locations ready. Admin created.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());

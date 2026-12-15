// Seeds the location master, an admin, demo tailors and a demo customer. Safe to re-run.
import { eq } from "drizzle-orm";
import { db, pool, schema } from "./index";

const LOCATIONS: {
  city: string;
  cityHi: string;
  districts: { name: string; nameHi: string; areas: [string, string][] }[];
}[] = [
  {
    city: "Delhi",
    cityHi: "दिल्ली",
    districts: [
      {
        name: "South Delhi",
        nameHi: "दक्षिण दिल्ली",
        areas: [
          ["Lajpat Nagar", "110024"],
          ["Saket", "110017"],
          ["Malviya Nagar", "110017"],
        ],
      },
      {
        name: "West Delhi",
        nameHi: "पश्चिम दिल्ली",
        areas: [
          ["Rajouri Garden", "110027"],
          ["Janakpuri", "110058"],
        ],
      },
      {
        name: "East Delhi",
        nameHi: "पूर्वी दिल्ली",
        areas: [
          ["Laxmi Nagar", "110092"],
          ["Preet Vihar", "110092"],
        ],
      },
    ],
  },
  {
    city: "Lucknow",
    cityHi: "लखनऊ",
    districts: [
      {
        name: "Lucknow Central",
        nameHi: "लखनऊ मध्य",
        areas: [
          ["Hazratganj", "226001"],
          ["Aminabad", "226018"],
        ],
      },
      {
        name: "Gomti Nagar",
        nameHi: "गोमती नगर",
        areas: [
          ["Gomti Nagar", "226010"],
          ["Indira Nagar", "226016"],
        ],
      },
    ],
  },
  {
    city: "Patna",
    cityHi: "पटना",
    districts: [
      {
        name: "Patna Sadar",
        nameHi: "पटना सदर",
        areas: [
          ["Boring Road", "800001"],
          ["Kankarbagh", "800020"],
          ["Rajendra Nagar", "800016"],
        ],
      },
    ],
  },
];

async function upsertUser(
  phone: string,
  role: "customer" | "tailor" | "admin",
  name: string,
) {
  const [existing] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.phone, phone));
  if (existing) return existing;
  const [u] = await db
    .insert(schema.users)
    .values({ phone, role, name })
    .returning();
  return u!;
}

async function main() {
  // Locations
  const areaIds: Record<
    string,
    { cityId: number; districtId: number; areaId: number }
  > = {};
  for (const c of LOCATIONS) {
    let [city] = await db
      .select()
      .from(schema.cities)
      .where(eq(schema.cities.name, c.city));
    if (!city)
      [city] = await db
        .insert(schema.cities)
        .values({ name: c.city, nameHi: c.cityHi })
        .returning();
    for (const d of c.districts) {
      let [dist] = await db
        .select()
        .from(schema.districts)
        .where(eq(schema.districts.name, d.name));
      if (!dist)
        [dist] = await db
          .insert(schema.districts)
          .values({ cityId: city!.id, name: d.name, nameHi: d.nameHi })
          .returning();
      for (const [name, pincode] of d.areas) {
        let [area] = await db
          .select()
          .from(schema.areas)
          .where(eq(schema.areas.name, name));
        if (!area)
          [area] = await db
            .insert(schema.areas)
            .values({ districtId: dist!.id, name, pincode })
            .returning();
        areaIds[name] = {
          cityId: city!.id,
          districtId: dist!.id,
          areaId: area!.id,
        };
      }
    }
  }

  await upsertUser("9999999999", "admin", "Hemzo Admin");

  const img = (seed: string) => `https://picsum.photos/seed/${seed}/600/600`;
  const tailors = [
    {
      phone: "9000000101",
      name: "Rafiq Ahmed",
      shop: "Rafiq Master Tailors",
      area: "Lajpat Nagar",
      lat: 28.5677,
      lng: 77.2433,
      kurta: 900,
      shirt: 700,
      blazer: 3500,
      pant: 650,
      pyjama: 450,
      fabrics: true,
    },
    {
      phone: "9000000102",
      name: "Suresh Kumar",
      shop: "Suresh Fashion Studio",
      area: "Saket",
      lat: 28.5245,
      lng: 77.2066,
      kurta: 1200,
      shirt: 850,
      blazer: 4500,
      pant: 800,
      pyjama: 500,
      fabrics: true,
    },
    {
      phone: "9000000103",
      name: "Meena Devi",
      shop: "Meena Stitch Point",
      area: "Rajouri Garden",
      lat: 28.6492,
      lng: 77.1226,
      kurta: 700,
      shirt: 600,
      blazer: 0,
      pant: 550,
      pyjama: 350,
      fabrics: false,
    },
    {
      phone: "9000000104",
      name: "Aslam Khan",
      shop: "Chikan Craft Tailors",
      area: "Hazratganj",
      lat: 26.8505,
      lng: 80.9462,
      kurta: 800,
      shirt: 650,
      blazer: 3200,
      pant: 600,
      pyjama: 400,
      fabrics: true,
    },
  ];

  for (const t of tailors) {
    const u = await upsertUser(t.phone, "tailor", t.name);
    const [exists] = await db
      .select()
      .from(schema.tailorProfiles)
      .where(eq(schema.tailorProfiles.userId, u.id));
    if (exists) continue;
    const loc = areaIds[t.area]!;
    await db.insert(schema.tailorProfiles).values({
      userId: u.id,
      shopName: t.shop,
      about: `${t.shop} — 15+ years of stitching experience.`,
      ...loc,
      address: `Shop 12, Main Market, ${t.area}`,
      lat: t.lat,
      lng: t.lng,
      kycType: "pan",
      kycNumber: "ABCDE1234F",
      upiId: `${t.phone}@upi`,
      shopPhotoUrl: img(`${t.phone}-shop`),
      portfolio: [1, 2, 3, 4].map((i) => img(`${t.phone}-p${i}`)),
      status: "approved",
      verified: true,
      dailyOrderLimit: 8,
    });
    const garments = (
      ["kurta", "shirt", "blazer", "pant", "pyjama"] as const
    ).filter((g) => t[g] > 0);
    await db.insert(schema.tailorPrices).values(
      garments.map((g) => ({
        tailorId: u.id,
        garment: g,
        basePricePaise: t[g] * 100,
        turnaroundDays: g === "blazer" ? 10 : 6,
        surchargeRules: [
          {
            field: g === "pant" || g === "pyjama" ? "waist" : "chest",
            minCm: g === "pant" || g === "pyjama" ? 100 : 112,
            amountPaise: 150_00,
          },
        ],
      })),
    );
    await db
      .insert(schema.tailorAddons)
      .values([
        { tailorId: u.id, code: "lining", pricePaise: 200_00 },
        { tailorId: u.id, code: "embroidery", pricePaise: 500_00 },
        { tailorId: u.id, code: "rush", pricePaise: 300_00 },
        ...(garments.includes("blazer")
          ? [{ tailorId: u.id, code: "padding", pricePaise: 400_00 }]
          : []),
      ]);
    await db.insert(schema.alterationPrices).values([
      { tailorId: u.id, code: "length", pricePaise: 100_00 },
      { tailorId: u.id, code: "loosen", pricePaise: 150_00 },
      { tailorId: u.id, code: "tighten", pricePaise: 150_00 },
      { tailorId: u.id, code: "sleeve", pricePaise: 120_00 },
      { tailorId: u.id, code: "zip_button", pricePaise: 50_00 },
      { tailorId: u.id, code: "other", pricePaise: 200_00 },
    ]);
    if (t.fabrics) {
      await db.insert(schema.tailorFabrics).values([
        {
          tailorId: u.id,
          name: "Cotton — white",
          photoUrl: img(`${t.phone}-f1`),
          pricePerMeterPaise: 220_00,
          metersPerGarment: { kurta: 2.5, shirt: 1.8, pyjama: 2.2 },
          extraMetersLarge: 0.5,
        },
        {
          tailorId: u.id,
          name: "Linen — sky blue",
          photoUrl: img(`${t.phone}-f2`),
          pricePerMeterPaise: 450_00,
          metersPerGarment: { kurta: 2.5, shirt: 1.8, pant: 1.3 },
          extraMetersLarge: 0.4,
        },
        {
          tailorId: u.id,
          name: "Terry-wool suiting — navy",
          photoUrl: img(`${t.phone}-f3`),
          pricePerMeterPaise: 900_00,
          metersPerGarment: { blazer: 1.8, pant: 1.3 },
          extraMetersLarge: 0.4,
        },
      ]);
    }
  }

  // Pending tailor for the admin approval queue
  const pending = await upsertUser("9000000105", "tailor", "Imran Siddiqui");
  const [pendingProfile] = await db
    .select()
    .from(schema.tailorProfiles)
    .where(eq(schema.tailorProfiles.userId, pending.id));
  if (!pendingProfile) {
    await db.insert(schema.tailorProfiles).values({
      userId: pending.id,
      shopName: "Imran Gents Tailor",
      ...areaIds["Boring Road"]!,
      address: "Near Boring Road Chauraha",
      lat: 25.6174,
      lng: 85.1185,
      kycType: "aadhaar",
      kycNumber: "123412341234",
      upiId: "imran@upi",
      shopPhotoUrl: img("imran-shop"),
      portfolio: [1, 2, 3].map((i) => img(`imran-p${i}`)),
      status: "pending",
    });
    await db
      .insert(schema.tailorPrices)
      .values({
        tailorId: pending.id,
        garment: "kurta",
        basePricePaise: 600_00,
      });
  }

  const customer = await upsertUser("9000000001", "customer", "Arbaz Alam");
  const profiles = await db
    .select()
    .from(schema.measurementProfiles)
    .where(eq(schema.measurementProfiles.userId, customer.id));
  if (!profiles.length) {
    await db.insert(schema.measurementProfiles).values({
      userId: customer.id,
      name: "Self",
      values: {
        height: 175,
        neck: 39,
        shoulder: 46,
        chest: 98,
        waist: 86,
        hip: 98,
        sleeve: 62,
        wrist: 17,
        kurta_length: 104,
        pant_length: 102,
        inseam: 78,
        thigh: 58,
      },
    });
  }

  console.log(
    "Seed complete.\n  Admin: 9999999999\n  Customer: 9000000001\n  Tailors: 9000000101–9000000104 (approved), 9000000105 (pending)\n  OTP in dev: value of OTP_DEV_CODE",
  );
  await pool.end();
}

main().catch(async (e) => {
  console.error(e);
  await pool.end();
  process.exit(1);
});

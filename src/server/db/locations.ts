// Location master: cities, districts and areas. Shared by the demo seed and the production setup.
import { eq } from "drizzle-orm";
import { db, schema } from "./index";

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

/** Add any missing locations. Safe to re-run. Returns the ids by area name. */
export async function seedLocations() {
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
  return areaIds;
}

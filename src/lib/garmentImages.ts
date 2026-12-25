import type { StaticImageData } from "next/image";
import blazer from "../../public/images/garment-blazer.jpg";
import kurta from "../../public/images/garment-kurta.jpg";
import pant from "../../public/images/garment-pant.jpg";
import shirt from "../../public/images/garment-shirt.jpg";

/** Photo for each garment code in the catalog. */
export const GARMENT_IMAGES: Record<string, StaticImageData> = {
  kurta,
  pyjama: kurta,
  shirt,
  blazer,
  pant,
};

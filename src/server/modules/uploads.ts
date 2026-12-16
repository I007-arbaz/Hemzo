import path from "node:path";
import crypto from "node:crypto";
import { Router } from "../lib/router";
import { h, badRequest, notFound } from "../lib/http";
import { authenticate } from "../lib/auth";
import { storage } from "../lib/storage";

const MAX_BYTES = 8 * 1024 * 1024;
const TYPES: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/heic": ".heic",
};
const CONTENT_TYPE: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".heic": "image/heic",
};

export const uploadsRouter = new Router();

uploadsRouter.post(
  "/",
  authenticate,
  h(async (req) => {
    const file = req.file;
    if (!file || !TYPES[file.type] || file.size > MAX_BYTES)
      throw badRequest("Upload a JPG, PNG or WEBP image under 8 MB");
    const name = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}${TYPES[file.type]}`;
    await storage.put(name, Buffer.from(await file.arrayBuffer()), file.type);
    // A path, not a full URL, so saved photos keep working when the domain changes
    return { url: `/api/uploads/${name}` };
  }),
);

// Public: photos are shown to anyone browsing. The bucket itself stays private.
uploadsRouter.get(
  "/:name",
  h(async (req) => {
    const name = path.basename(req.params.name!);
    const type = CONTENT_TYPE[path.extname(name).toLowerCase()];
    if (!type) throw notFound();
    const data = await storage.get(name);
    if (!data) throw notFound();
    return new Response(data, {
      headers: {
        "content-type": type,
        "cache-control": "public, max-age=604800",
      },
    });
  }),
);

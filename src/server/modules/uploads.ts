import path from "node:path";
import fs from "node:fs/promises";
import crypto from "node:crypto";
import { Router } from "../lib/router";
import { h, badRequest, notFound } from "../lib/http";
import { authenticate } from "../lib/auth";
import { env } from "../lib/env";

// Local disk storage for development. Swap for S3/R2 in production (and on serverless hosts, whose disk is ephemeral).
export const UPLOAD_DIR = path.resolve(/*turbopackIgnore: true*/ process.env.UPLOAD_DIR ?? "uploads");

const MAX_BYTES = 8 * 1024 * 1024;
const TYPES: Record<string, string> = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/heic": ".heic" };
const CONTENT_TYPE: Record<string, string> = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".heic": "image/heic" };

export const uploadsRouter = new Router();

uploadsRouter.post("/", authenticate, h(async (req) => {
  const file = req.file;
  if (!file || !TYPES[file.type] || file.size > MAX_BYTES) throw badRequest("Upload a JPG, PNG or WEBP image under 8 MB");
  const ext = path.extname(file.name).toLowerCase() || TYPES[file.type]!;
  const name = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}${ext}`;
  await fs.mkdir(/*turbopackIgnore: true*/ UPLOAD_DIR, { recursive: true });
  await fs.writeFile(path.join(/*turbopackIgnore: true*/ UPLOAD_DIR, name), Buffer.from(await file.arrayBuffer()));
  return { url: `${env.apiUrl}/uploads/${name}` };
}));

// Public, like the old express.static mount.
uploadsRouter.get("/:name", h(async (req) => {
  const name = path.basename(req.params.name!);
  const type = CONTENT_TYPE[path.extname(name).toLowerCase()];
  if (!type) throw notFound();
  const data = await fs.readFile(path.join(/*turbopackIgnore: true*/ UPLOAD_DIR, name)).catch(() => null);
  if (!data) throw notFound();
  return new Response(new Uint8Array(data), { headers: { "content-type": type, "cache-control": "public, max-age=604800" } });
}));

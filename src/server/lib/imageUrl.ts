import { z } from "zod";

/** An image reference sent by a client: a path returned by POST /uploads, or a full http(s) URL. */
export const imageUrl = z.union([
  z.string().regex(/^\/api\/uploads\/[\w.-]+$/),
  z.url({ protocol: /^https?$/ }),
], "Invalid image URL");

import { createRequire } from "node:module";
import type { NextConfig } from "next";

// The folder that holds the installed packages: this one in a standalone clone, or the parent workspace when
// this app sits inside one. Turbopack can't detect the parent on its own because it stops at the git repo.
const nextPackage = createRequire(import.meta.url).resolve("next/package.json");
const root = nextPackage.slice(0, nextPackage.search(/[\\/]node_modules[\\/]/));

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    root,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

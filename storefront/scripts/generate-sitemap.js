import fs from "node:fs";
import path from "node:path";

import {
  normalizeSiteUrl,
  createSitemap
} from "../src/utils/seo.js";

const siteUrl = normalizeSiteUrl(
  process.env.VITE_SITE_URL
);

if (!siteUrl) {
  throw new Error(
    "Configure a valid production VITE_SITE_URL first"
  );
}

const manifest = process.argv[2];

if (!manifest) {
  throw new Error(
    "Provide a JSON manifest of verified public paths"
  );
}

const paths = JSON.parse(
  fs.readFileSync(manifest, "utf8")
);

if (!Array.isArray(paths)) {
  throw new Error("Sitemap manifest must be an array");
}

for (const route of paths) {
  if (
    typeof route !== "string" ||
    !/^\/(?:products(?:\/[a-z0-9-]+)?|categories\/[a-z0-9-]+|collections\/[a-z0-9-]+)?$/.test(route)
  ) {
    throw new Error("Invalid public sitemap path");
  }
}

const output = path.resolve(
  "dist",
  "sitemap.xml"
);

if (!fs.existsSync("dist/index.html")) {
  throw new Error("Build the storefront first");
}

fs.writeFileSync(
  output,
  createSitemap(siteUrl, paths)
);

console.log("Sitemap generated:", output);
console.log("Robots.txt remains unchanged.");

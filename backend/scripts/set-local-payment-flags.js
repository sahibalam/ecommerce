const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const root = path.resolve(__dirname, "../..");
const backend = path.join(root, "backend", ".env");
const storefront = path.join(root, "storefront", ".env");

const enabled = process.argv.includes("--enable");

const source = fs.readFileSync(backend, "utf8");

if (enabled) {
  assert.match(
    source,
    /^RAZORPAY_MODE=test\r?$/m
  );

  assert.match(
    source,
    /^NODE_ENV=development\r?$/m
  );

  assert.match(
    source,
    /^MONGODB_DB_NAME=beauty_ecommerce_dev\r?$/m
  );
}

function update(file, key) {
  let value = fs.readFileSync(file, "utf8");

  value = value.replace(
    new RegExp("^" + key + "=.*$", "gm"),
    ""
  ).trimEnd();

  fs.writeFileSync(
    file,
    value + "\n" + key + "=" + enabled + "\n"
  );
}

update(backend, "RAZORPAY_ENABLED");
update(storefront, "VITE_RAZORPAY_ENABLED");

console.log(
  "Local payment activation:",
  enabled ? "ENABLED" : "DISABLED"
);

const assert = require("node:assert/strict");

const {
  getRazorpayConfig
} = require("../src/config/razorpay");

const {
  getRazorpayClient
} = require("../src/services/razorpayClient");

async function main() {
  const config = getRazorpayConfig();

  assert.equal(config.mode, "test");

  console.log("PASS: Razorpay test configuration");

  const client = getRazorpayClient();

  assert.ok(client.orders);
  assert.ok(client.payments);

  console.log("PASS: Razorpay SDK initialized");

  const result = await client.orders.all({
    count: 1
  });

  assert.ok(Array.isArray(result.items));

  console.log("PASS: Razorpay API authentication");
  console.log("PASS: Live Razorpay API connectivity");
  console.log("PASS: No payment or order created");
}

main().catch(error => {
  console.error(
    "RAZORPAY TEST FAILED:",
    error.statusCode || error.name || "Unknown error"
  );

  process.exitCode = 1;
});

require("dotenv").config({ quiet: true });

function getRazorpayConfig() {
  const mode = process.env.RAZORPAY_MODE;

  if (mode !== "test") {
    throw new Error("Only Razorpay test mode is currently supported");
  }

  const keyId = process.env.RAZORPAY_TEST_KEY_ID;
  const keySecret = process.env.RAZORPAY_TEST_KEY_SECRET;

  if (
    typeof keyId !== "string" ||
    !/^rzp_test_[a-zA-Z0-9]+$/.test(keyId)
  ) {
    throw new Error("Invalid Razorpay test key ID");
  }

  if (
    typeof keySecret !== "string" ||
    keySecret.length < 16
  ) {
    throw new Error("Invalid Razorpay test key secret");
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("Razorpay production payments are not enabled");
  }

  return {
    mode,
    keyId,
    keySecret
  };
}

module.exports = { getRazorpayConfig };

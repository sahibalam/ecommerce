const Razorpay = require("razorpay");

const {
  getRazorpayConfig
} = require("../config/razorpay");

let instance;

function getRazorpayClient() {
  const config = getRazorpayConfig();

  if (!instance) {
    instance = new Razorpay({
      key_id: config.keyId,
      key_secret: config.keySecret
    });
  }

  return instance;
}

module.exports = { getRazorpayClient };

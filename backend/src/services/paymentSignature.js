const {
  createHmac,
  timingSafeEqual
} = require("node:crypto");

function verifyPaymentSignature(
  orderId,
  paymentId,
  signature,
  secret
) {
  if (
    typeof orderId !== "string" ||
    !/^order_[a-zA-Z0-9]+$/.test(orderId) ||
    typeof paymentId !== "string" ||
    !/^pay_[a-zA-Z0-9]+$/.test(paymentId) ||
    typeof signature !== "string" ||
    !/^[a-fA-F0-9]{64}$/.test(signature) ||
    typeof secret !== "string" ||
    !secret.length
  ) {
    return false;
  }

  const expected = createHmac("sha256", secret)
    .update(orderId + "|" + paymentId)
    .digest();

  const received = Buffer.from(signature, "hex");

  return timingSafeEqual(expected, received);
}

module.exports = { verifyPaymentSignature };

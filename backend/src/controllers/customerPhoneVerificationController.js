const {
  getPhoneStatus,
  verifyCustomerPhone
} = require("../services/customerPhoneVerificationService");

function sendError(res, error) {
  const status = error.statusCode || 500;

  return res.status(status).json({
    success: false,
    code: error.code || "PHONE_VERIFICATION_FAILED",
    message: status === 500
      ? "Unable to complete phone verification"
      : error.message
  });
}

async function getStatus(req, res) {
  try {
    const phone = await getPhoneStatus(req.customer.id);

    return res.json({
      success: true,
      data: { phone }
    });
  } catch (error) {
    return sendError(res, error);
  }
}

async function verifyPhone(req, res) {
  try {
    const phone = await verifyCustomerPhone(
      req.customer.id,
      req.body?.idToken
    );

    return res.json({
      success: true,
      data: { phone }
    });
  } catch (error) {
    return sendError(res, error);
  }
}

module.exports = {
  getStatus,
  verifyPhone
};

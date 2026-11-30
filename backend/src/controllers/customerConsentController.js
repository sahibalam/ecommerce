"use strict";

const service = require(
  "../services/customerConsentService"
);

function handleError(res, error) {
  const status = [400, 401, 409].includes(error.statusCode)
    ? error.statusCode
    : 503;

  return res.status(status).json({
    success: false,
    code: status === 503
      ? "CUSTOMER_CONSENT_UNAVAILABLE"
      : error.code,
    message: status === 503
      ? "Communication preferences temporarily unavailable"
      : error.message
  });
}

async function getConsent(req, res) {
  try {
    const consent = await service.getConsent(
      req.customer.id
    );

    return res.json({
      success: true,
      data: { consent }
    });

  } catch (error) {
    return handleError(res, error);
  }
}

async function updateConsent(req, res) {
  try {
    const consent = await service.updateConsent(
      req.customer.id,
      req.body
    );

    return res.json({
      success: true,
      data: { consent }
    });

  } catch (error) {
    return handleError(res, error);
  }
}

module.exports = { getConsent, updateConsent };

const Customer = require("../models/Customer");

const crmHooks = require("./botclapCustomerBusinessHooks");

const {
  registrationSchema
} = require("../validators/customerAuthValidation");

const {
  hashPassword
} = require("../utils/customerPassword");

const {
  createCustomerSession
} = require("./customerSessionService");

const {
  createRateLimitKey,
  consumeLoginAttempt
} = require("./customerLoginRateLimit");

function requestError(statusCode, code, message) {
  return Object.assign(new Error(message), {
    statusCode,
    code
  });
}

async function registerCustomer(body, clientIp) {
  if (!clientIp) {
    throw requestError(
      503,
      "CUSTOMER_AUTH_UNAVAILABLE",
      "Registration temporarily unavailable"
    );
  }

  const limit = await consumeLoginAttempt(
    createRateLimitKey("registration-ip", clientIp)
  );

  if (!limit.allowed) {
    const error = requestError(
      429,
      "CUSTOMER_REGISTRATION_RATE_LIMITED",
      "Too many registration attempts"
    );

    error.retryAfter = limit.retryAfter;
    throw error;
  }

  const result = registrationSchema.safeParse(body);

  if (!result.success) {
    throw requestError(
      400,
      "INVALID_REGISTRATION_INPUT",
      "Please check your registration details"
    );
  }

  const {
    firstName,
    lastName,
    username,
    email,
    phoneNumber,
    password
  } = result.data;

  const passwordHash = await hashPassword(password);

  let customer;

  try {
    customer = await Customer.create({
      firstName,
      lastName,
      username,
      email,
      phoneNumber,
      passwordHash,
      communicationConsent: {
        crmConsent: result.data.crmConsent === true,
        marketingConsent:
          result.data.crmConsent === true &&
          result.data.marketingConsent === true,
        recordedAt: new Date(),
        policyVersion: "v1"
      },
      role: "customer",
      isActive: true,
      emailVerified: false
    });

  } catch (error) {
    if (error.code === 11000) {
      throw requestError(
        409,
        "CUSTOMER_ACCOUNT_EXISTS",
        "Unable to register with these account details"
      );
    }

    throw error;
  }

  await crmHooks.afterRegistration(customer);

  return createCustomerSession(customer);
}

module.exports = { registerCustomer };

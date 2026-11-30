const Customer = require("../models/Customer");

const {
  customerProfileSchema
} = require("../validators/customerProfileValidation");

const {
  getPublicCustomer
} = require("./customerSessionService");

async function updateCustomerProfile(customerId, input) {
  const parsed = customerProfileSchema.safeParse(input);

  if (!parsed.success) {
    const error = new Error("Invalid customer profile details");
    error.statusCode = 400;
    error.code = "INVALID_CUSTOMER_PROFILE";
    throw error;
  }

  const {
    firstName,
    lastName,
    phoneNumber
  } = parsed.data;

  const current = await Customer.findOne({
    _id: customerId,
    isActive: true,
    role: "customer"
  }).select("phoneNumber").lean();

  if (!current) {
    throw Object.assign(
      new Error("Customer account unavailable"),
      {
        statusCode: 401,
        code: "CUSTOMER_SESSION_INVALID"
      }
    );
  }

  const previousPhone = current.phoneNumber || "";

  const phoneChanged = previousPhone !== phoneNumber;

  const verificationReset = phoneChanged
    ? {
        verifiedPhoneNumber: "",
        phoneVerifiedAt: null
      }
    : {};

  const customer = await Customer.findOneAndUpdate(
    {
      _id: customerId,
      isActive: true,
      role: "customer",
      ...(current.phoneNumber === undefined
        ? { phoneNumber: { $exists: false } }
        : { phoneNumber: current.phoneNumber })
    },
    {
      $set: {
        firstName,
        lastName,
        phoneNumber,
        ...verificationReset
      }
    },
    {
      returnDocument: "after",
      runValidators: true
    }
  );

  if (!customer) {
    const error = new Error("Customer account unavailable");
    error.statusCode = 401;
    error.code = "CUSTOMER_SESSION_INVALID";
    throw error;
  }

  if (
    !phoneChanged &&
    process.env.BOTCLAP_CUSTOMER_ENQUEUE_ENABLED === "true"
  ) {
    try {
      const crmHooks = require(
        "./botclapCustomerBusinessHooks"
      );

      await crmHooks.refreshCustomer(customerId);
    } catch {
      console.warn("CRM_PROFILE_REFRESH_UNAVAILABLE");
    }
  }

  return getPublicCustomer(customer);
}

module.exports = {
  updateCustomerProfile
};

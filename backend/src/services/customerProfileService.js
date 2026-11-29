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

  const customer = await Customer.findOneAndUpdate(
    {
      _id: customerId,
      isActive: true,
      role: "customer"
    },
    {
      $set: {
        firstName,
        lastName,
        phoneNumber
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

  return getPublicCustomer(customer);
}

module.exports = {
  updateCustomerProfile
};

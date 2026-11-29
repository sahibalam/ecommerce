const {
  updateCustomerProfile
} = require("../services/customerProfileService");

async function updateProfile(req, res) {
  try {
    const customer = await updateCustomerProfile(
      req.customer.id,
      req.body
    );

    return res.status(200).json({
      success: true,
      message: "Profile updated successfully",
      data: {
        customer
      }
    });

  } catch (error) {
    const status = [400, 401].includes(error.statusCode)
      ? error.statusCode
      : 500;

    if (status === 500) {
      console.error(
        "Customer profile update failed:",
        error.name
      );
    }

    return res.status(status).json({
      success: false,
      message: status === 500
        ? "Unable to update customer profile"
        : error.message,
      code: status === 500
        ? "CUSTOMER_PROFILE_UNAVAILABLE"
        : error.code
    });
  }
}

module.exports = {
  updateProfile
};

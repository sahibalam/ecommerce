const mongoose = require("mongoose");
const Customer = require("../models/Customer");

async function withCustomerAddressTransaction(
  customerId,
  operation
) {
  const session = await mongoose.connection.startSession();

  try {
    return await session.withTransaction(async () => {
      const result = await Customer.updateOne(
        {
          _id: customerId,
          isActive: true,
          role: "customer"
        },
        {
          $inc: {
            addressRevision: 1
          }
        },
        {
          session,
          timestamps: false
        }
      );

      if (result.matchedCount !== 1) {
        const error = new Error("Customer account unavailable");

        error.statusCode = 401;
        error.code = "CUSTOMER_SESSION_INVALID";

        throw error;
      }

      return operation(session);

    }, {
      readConcern: {
        level: "snapshot"
      },

      writeConcern: {
        w: "majority"
      },

      readPreference: "primary",

      maxCommitTimeMS: 10000
    });

  } finally {
    await session.endSession();
  }
}

module.exports = {
  withCustomerAddressTransaction
};

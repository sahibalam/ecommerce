
const mongoose = require("mongoose");

const customerLoginAttemptSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true
    },

    attempts: {
      type: Number,
      required: true,
      default: 0,
      min: 0
    },

    expiresAt: {
      type: Date,
      required: true
    }
  },
  {
    collection: "customer_login_attempts",
    timestamps: true,
    versionKey: false
  }
);

customerLoginAttemptSchema.index(
  { key: 1 },
  { unique: true }
);

customerLoginAttemptSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0 }
);

module.exports =
  mongoose.models.CustomerLoginAttempt ||
  mongoose.model(
    "CustomerLoginAttempt",
    customerLoginAttemptSchema
  );


const mongoose = require("mongoose");

const adminLoginAttemptSchema = new mongoose.Schema(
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
    collection: "admin_login_attempts",
    timestamps: true,
    versionKey: false
  }
);

adminLoginAttemptSchema.index(
  { key: 1 },
  { unique: true }
);

adminLoginAttemptSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0 }
);

module.exports =
  mongoose.models.AdminLoginAttempt ||
  mongoose.model(
    "AdminLoginAttempt",
    adminLoginAttemptSchema
  );

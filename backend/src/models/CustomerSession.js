
const mongoose = require("mongoose");

const customerSessionSchema = new mongoose.Schema(
  {
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Customer",
      required: true
    },

    refreshTokenHash: {
      type: String,
      required: true,
      select: false
    },

    expiresAt: {
      type: Date,
      required: true
    },

    revokedAt: {
      type: Date,
      default: null
    },

    lastUsedAt: {
      type: Date,
      default: Date.now
    },

    credentialChangedAt: {
      type: Date,
      default: null
    }
  },
  {
    collection: "customer_sessions",
    timestamps: true,
    versionKey: false
  }
);

customerSessionSchema.index(
  { refreshTokenHash: 1 },
  { unique: true }
);

customerSessionSchema.index(
  { customerId: 1, revokedAt: 1 }
);

customerSessionSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0 }
);

module.exports =
  mongoose.models.CustomerSession ||
  mongoose.model("CustomerSession", customerSessionSchema);


const mongoose = require("mongoose");

const adminSessionSchema = new mongoose.Schema(
  {
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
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
    collection: "admin_sessions",
    timestamps: true,
    versionKey: false
  }
);

adminSessionSchema.index(
  { refreshTokenHash: 1 },
  { unique: true }
);

adminSessionSchema.index(
  { adminId: 1, revokedAt: 1 }
);

adminSessionSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0 }
);

module.exports =
  mongoose.models.AdminSession ||
  mongoose.model("AdminSession", adminSessionSchema);

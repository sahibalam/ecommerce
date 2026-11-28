
const mongoose = require("mongoose");

const adminSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      minlength: 3,
      maxlength: 50,
      match: /^[a-z0-9._-]+$/
    },

    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254
    },

    fullName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100
    },

    passwordHash: {
      type: String,
      required: true,
      select: false
    },

    role: {
      type: String,
      enum: ["owner"],
      default: "owner",
      required: true
    },

    isActive: {
      type: Boolean,
      default: true
    },

    lastLoginAt: {
      type: Date,
      default: null
    },

    passwordChangedAt: {
      type: Date,
      default: null
    }
  },
  {
    collection: "admins",
    timestamps: true,
    versionKey: false
  }
);

adminSchema.index(
  { username: 1 },
  { unique: true }
);

adminSchema.index(
  { email: 1 },
  { unique: true }
);

module.exports =
  mongoose.models.Admin ||
  mongoose.model("Admin", adminSchema);

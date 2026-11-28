const mongoose = require("mongoose");

const { Schema } = mongoose;

const schema = new Schema({
  productId: {
    type: Schema.Types.ObjectId,
    required: true,
    immutable: true
  },

  imageId: {
    type: Schema.Types.ObjectId,
    required: true,
    immutable: true
  },

  key: {
    type: String,
    required: true,
    immutable: true,
    match: /^products\/[a-f0-9]{24}\/[a-f0-9]{24}\.webp$/
  },

  status: {
    type: String,
    enum: ["pending", "completed"],
    default: "pending"
  },

  attempts: {
    type: Number,
    default: 0,
    min: 0,
    validate: Number.isSafeInteger
  },

  nextAttemptAt: {
    type: Date,
    default: Date.now
  },

  completedAt: {
    type: Date,
    default: null
  },

  lastError: {
    type: String,
    maxlength: 100,
    default: ""
  },

  purgeAt: {
    type: Date,
    default: null
  }
}, {
  collection: "product_image_cleanups",
  timestamps: true,
  optimisticConcurrency: true
});

schema.pre("validate", function () {
  const expected =
    `products/${this.productId}/${this.imageId}.webp`;

  if (this.key !== expected) {
    this.invalidate("key", "Invalid image cleanup key");
  }

  if (this.status === "pending" && this.purgeAt) {
    this.invalidate(
      "purgeAt",
      "Pending cleanup must not expire"
    );
  }

  if (
    this.status === "completed" &&
    !this.completedAt
  ) {
    this.invalidate(
      "completedAt",
      "Completion timestamp required"
    );
  }
});

schema.index({ key: 1 }, { unique: true });

schema.index({
  status: 1,
  nextAttemptAt: 1
});

schema.index({
  productId: 1,
  status: 1
});

schema.index(
  { purgeAt: 1 },
  { expireAfterSeconds: 0 }
);

module.exports =
  mongoose.models.ProductImageCleanup ||
  mongoose.model("ProductImageCleanup", schema);

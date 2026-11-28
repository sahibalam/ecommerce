const mongoose = require("mongoose");

const { Schema } = mongoose;

const schema = new Schema({
  productId: {
    type: Schema.Types.ObjectId,
    ref: "Product",
    required: true,
    immutable: true
  },

  adminId: {
    type: Schema.Types.ObjectId,
    ref: "Admin",
    required: true,
    immutable: true
  },

  imageId: {
    type: Schema.Types.ObjectId,
    required: true,
    immutable: true
  },

  pendingKey: {
    type: String,
    required: true,
    immutable: true,
    match: /^uploads\/pending\/[a-f0-9]{24}\/[a-f0-9]{24}$/
  },

  finalKey: {
    type: String,
    required: true,
    immutable: true,
    match: /^products\/[a-f0-9]{24}\/[a-f0-9]{24}\.webp$/
  },

  contentType: {
    type: String,
    required: true,
    immutable: true,
    enum: [
      "image/jpeg",
      "image/png",
      "image/webp"
    ]
  },

  declaredSize: {
    type: Number,
    required: true,
    immutable: true,
    min: 1,
    max: 5242880,
    validate: Number.isSafeInteger
  },

  status: {
    type: String,
    enum: [
      "pending",
      "processing",
      "completed",
      "failed"
    ],
    default: "pending"
  },

  expiresAt: {
    type: Date,
    required: true,
    immutable: true
  },

  reservedProductVersion: {
    type: Number,
    default: null,
    min: 0,
    validate: value =>
      value === null ||
      Number.isSafeInteger(value)
  },

  processingProductVersion: {
    type: Number,
    default: null,
    min: 0,
    validate: value =>
      value === null ||
      Number.isSafeInteger(value)
  },

  completedProductVersion: {
    type: Number,
    default: null,
    min: 0,
    validate: value =>
      value === null ||
      Number.isSafeInteger(value)
  },

  concurrentProductChange: {
    type: Boolean,
    default: false
  },

  processingStartedAt: {
    type: Date,
    default: null
  },

  completedAt: {
    type: Date,
    default: null
  },

  failureCode: {
    type: String,
    maxlength: 80,
    default: ""
  },

  cleanupRequired: {
    type: Boolean,
    default: false
  },

  purgeAt: {
    type: Date,
    default: null
  }
}, {
  collection: "product_image_uploads",
  timestamps: true,
  optimisticConcurrency: true
});

schema.pre("validate", function () {
  const expectedPending =
    `uploads/pending/${this.productId}/${this.imageId}`;

  const expectedFinal =
    `products/${this.productId}/${this.imageId}.webp`;

  if (this.pendingKey !== expectedPending) {
    this.invalidate("pendingKey", "Invalid pending key");
  }

  if (this.finalKey !== expectedFinal) {
    this.invalidate("finalKey", "Invalid final key");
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

  if (
    this.status === "processing" &&
    !this.processingStartedAt
  ) {
    this.invalidate(
      "processingStartedAt",
      "Processing timestamp required"
    );
  }

  if (this.cleanupRequired && this.purgeAt) {
    this.invalidate(
      "purgeAt",
      "Cleanup records must not expire"
    );
  }
});

schema.index({ pendingKey: 1 }, { unique: true });

schema.index({ finalKey: 1 }, { unique: true });

schema.index({
  productId: 1,
  status: 1,
  expiresAt: 1
});

schema.index({
  adminId: 1,
  status: 1,
  expiresAt: 1
});

schema.index({
  status: 1,
  cleanupRequired: 1,
  updatedAt: 1
});

schema.index(
  { purgeAt: 1 },
  { expireAfterSeconds: 0 }
);

module.exports =
  mongoose.models.ProductImageUpload ||
  mongoose.model("ProductImageUpload", schema);

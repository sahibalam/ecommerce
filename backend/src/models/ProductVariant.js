const mongoose = require("mongoose");

const { Schema } = mongoose;

function integer(min, max, defaultValue) {
  return {
    type: Number,
    min,
    max,
    default: defaultValue,
    required: true,
    validate: Number.isSafeInteger
  };
}

const optionSchema = new Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 50
  },
  value: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100
  }
}, { _id: false });

const schema = new Schema({
  productId: {
    type: Schema.Types.ObjectId,
    ref: "Product",
    required: true,
    immutable: true
  },

  options: {
    type: [optionSchema],
    required: true,
    validate: values =>
      values.length >= 1 &&
      values.length <= 3 &&
      new Set(
        values.map(item =>
          item.name.trim().toLowerCase()
        )
      ).size === values.length
  },

  combinationKey: {
    type: String,
    required: true,
    maxlength: 1000
  },

  sku: {
    type: String,
    required: true,
    trim: true,
    uppercase: true,
    minlength: 2,
    maxlength: 80,
    match: /^[A-Z0-9][A-Z0-9._-]*$/
  },

  barcode: {
    type: String,
    trim: true,
    maxlength: 80,
    default: ""
  },

  mrp: integer(0, 1000000000),

  sellingPrice: integer(0, 1000000000),

  costPrice: {
    type: Number,
    min: 0,
    max: 1000000000,
    default: null,
    select: false,
    validate: value =>
      value === null ||
      Number.isSafeInteger(value)
  },

  stockQuantity: integer(0, 100000000, 0),

  reservedQuantity: integer(0, 100000000, 0),

  lowStockThreshold: integer(0, 100000000, 5),

  netQuantity: {
    type: String,
    trim: true,
    maxlength: 100,
    default: ""
  },

  imageId: {
    type: Schema.Types.ObjectId,
    default: null
  },

  isActive: {
    type: Boolean,
    default: true
  },

  displayOrder: integer(0, 100000, 0)

}, {
  collection: "product_variants",
  timestamps: true,
  optimisticConcurrency: true
});

schema.pre("validate", function () {
  if (this.options?.length) {
    const pairs = this.options.map(option => [
      String(option.name || "")
        .normalize("NFKC").trim().toLowerCase(),
      String(option.value || "")
        .normalize("NFKC").trim().toLowerCase()
    ]);

    pairs.sort((a, b) =>
      a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0
    );

    this.combinationKey = JSON.stringify(pairs);

    if (
      new Set(pairs.map(pair => pair[0])).size !==
      pairs.length
    ) {
      this.invalidate("options", "Duplicate option names");
    }
  }

  if (this.sellingPrice > this.mrp) {
    this.invalidate(
      "sellingPrice",
      "Selling price cannot exceed MRP"
    );
  }

  if (this.reservedQuantity > this.stockQuantity) {
    this.invalidate(
      "reservedQuantity",
      "Reserved stock cannot exceed physical stock"
    );
  }
});

schema.index({ sku: 1 }, { unique: true });

schema.index(
  { productId: 1, combinationKey: 1 },
  { unique: true }
);

schema.index({
  productId: 1,
  isActive: 1,
  displayOrder: 1
});

module.exports =
  mongoose.models.ProductVariant ||
  mongoose.model("ProductVariant", schema);

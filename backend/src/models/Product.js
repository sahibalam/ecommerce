const mongoose = require("mongoose");

const { Schema } = mongoose;

function text(maxlength, defaultValue = "") {
  return {
    type: String,
    trim: true,
    maxlength,
    default: defaultValue
  };
}

function integer(min, max, defaultValue) {
  return {
    type: Number,
    min,
    max,
    default: defaultValue,
    validate: {
      validator: Number.isSafeInteger,
      message: "Value must be a safe integer"
    }
  };
}

function money(required = false) {
  return {
    ...integer(0, 1000000000, required ? undefined : null),
    required,
    validate: {
      validator(value) {
        return (!required && value === null) ||
          Number.isSafeInteger(value);
      },
      message: "Price must be stored in integer paise"
    }
  };
}

function stringList(maxItems, maxLength) {
  return {
    type: [{
      type: String,
      trim: true,
      minlength: 1,
      maxlength: maxLength
    }],
    default: [],
    validate: {
      validator(value) {
        return value.length <= maxItems &&
          new Set(value.map(item => item.toLowerCase())).size === value.length;
      },
      message: "Invalid or duplicate list entries"
    }
  };
}

const imageSchema = new Schema({
  key: {
    type: String,
    required: true,
    trim: true,
    maxlength: 1024,
    match: /^products\/[a-zA-Z0-9/_-]+\.(jpg|jpeg|png|webp)$/
  },

  altText: text(200),

  displayOrder: integer(0, 100000, 0),

  isPrimary: {
    type: Boolean,
    default: false
  }
}, {
  _id: true
});

const productSchema = new Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 200
  },

  slug: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    minlength: 2,
    maxlength: 220,
    match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/
  },

  brandName: text(150),

  shortDescription: text(500),

  description: text(20000),

  categoryId: {
    type: Schema.Types.ObjectId,
    ref: "Category",
    required: true
  },

  collectionIds: {
    type: [{
      type: Schema.Types.ObjectId,
      ref: "Collection"
    }],
    default: [],
    validate: {
      validator(value) {
        return value.length <= 50 &&
          value.every(Boolean) &&
          new Set(value.map(String)).size === value.length;
      },
      message: "Invalid or duplicate collection references"
    }
  },

  mrp: money(true),

  sellingPrice: money(true),

  costPrice: {
    ...money(),
    select: false
  },

  gstRate: {
    type: Number,
    min: 0,
    max: 100,
    default: null,
    validate: {
      validator(value) {
        return value === null ||
          (Number.isFinite(value) &&
            Math.abs(value * 100 - Math.round(value * 100)) < 0.000001);
      },
      message: "Invalid GST rate"
    }
  },

  currency: {
    type: String,
    enum: ["INR"],
    default: "INR"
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

  barcode: text(80),

  productType: {
    type: String,
    enum: ["simple", "variable"],
    default: "simple",
    required: true
  },

  reservedQuantity: {
    type: Number,
    min: 0,
    max: 100000000,
    default: 0,
    required: true,
    validate: Number.isSafeInteger
  },

  stockQuantity: integer(0, 100000000, 0),

  lowStockThreshold: integer(0, 100000000, 5),

  trackInventory: {
    type: Boolean,
    default: true
  },

  allowBackorders: {
    type: Boolean,
    default: false
  },

  netQuantity: text(100),

  images: {
    type: [imageSchema],
    default: [],
    validate: {
      validator(value) {
        return value.length <= 10 &&
          value.every(Boolean) &&
          new Set(value.map(image => image.key)).size === value.length &&
          value.filter(image => image.isPrimary).length <= 1;
      },
      message: "Invalid images, duplicate keys or multiple primary images"
    }
  },

  skinTypes: stringList(20, 80),

  hairTypes: stringList(20, 80),

  ingredients: text(10000),

  benefits: stringList(30, 500),

  howToUse: text(5000),

  safetyInstructions: text(5000),

  shelfLife: text(100),

  countryOfOrigin: text(100),

  manufacturer: text(2000),

  status: {
    type: String,
    enum: ["draft", "published", "archived"],
    default: "draft"
  },

  isFeatured: {
    type: Boolean,
    default: false
  },

  isBestSeller: {
    type: Boolean,
    default: false
  },

  isNewArrival: {
    type: Boolean,
    default: false
  },

  publishedAt: {
    type: Date,
    default: null
  },

  seoTitle: text(70),

  seoDescription: text(160)
}, {
  collection: "products",
  timestamps: true,
  optimisticConcurrency: true
});

productSchema.pre("validate", function () {
  if (this.reservedQuantity > this.stockQuantity) {
    this.invalidate(
      "reservedQuantity",
      "Reserved stock cannot exceed physical stock"
    );
  }

  if (!this.trackInventory && this.reservedQuantity > 0) {
    this.invalidate(
      "trackInventory",
      "Inventory tracking cannot be disabled with reserved stock"
    );
  }

  if (
    this.productType === "variable" &&
    (
      this.stockQuantity !== 0 ||
      this.reservedQuantity !== 0 ||
      !this.trackInventory ||
      this.allowBackorders
    )
  ) {
    this.invalidate(
      "productType",
      "Variable products must manage inventory through variants"
    );
  }

  if (
    Number.isFinite(this.sellingPrice) &&
    Number.isFinite(this.mrp) &&
    this.sellingPrice > this.mrp
  ) {
    this.invalidate(
      "sellingPrice",
      "Selling price cannot exceed MRP"
    );
  }

  if (!this.trackInventory && this.allowBackorders) {
    this.invalidate(
      "allowBackorders",
      "Backorders require inventory tracking"
    );
  }

  if (this.status === "published") {
    if (!this.description?.trim()) {
      this.invalidate(
        "description",
        "Description is required before publishing"
      );
    }

    if (!this.netQuantity?.trim()) {
      this.invalidate(
        "netQuantity",
        "Net quantity is required before publishing"
      );
    }

    if (this.sellingPrice <= 0) {
      this.invalidate(
        "sellingPrice",
        "Published product requires a positive selling price"
      );
    }

    if (this.gstRate === null || this.gstRate === undefined) {
      this.invalidate(
        "gstRate",
        "GST rate must be configured before publishing"
      );
    }

    if (
      this.images.filter(image => image?.isPrimary).length !== 1
    ) {
      this.invalidate(
        "images",
        "Published product requires exactly one primary image"
      );
    }

    if (!this.publishedAt) {
      this.invalidate(
        "publishedAt",
        "Publishing timestamp is required"
      );
    }
  }
});

productSchema.index({ slug: 1 }, { unique: true });

productSchema.index({ sku: 1 }, { unique: true });

productSchema.index({
  categoryId: 1,
  status: 1,
  createdAt: -1
});

productSchema.index({
  collectionIds: 1,
  status: 1
});

productSchema.index({
  status: 1,
  createdAt: -1,
  _id: -1
});

productSchema.index({
  status: 1,
  isFeatured: 1,
  publishedAt: -1
});

productSchema.index({
  status: 1,
  sellingPrice: 1,
  _id: 1
});

productSchema.index({
  createdAt: -1,
  _id: -1
});

module.exports =
  mongoose.models.Product ||
  mongoose.model("Product", productSchema);

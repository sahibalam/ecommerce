const mongoose = require("mongoose");

const imageSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1024
    },

    altText: {
      type: String,
      trim: true,
      maxlength: 200,
      default: ""
    }
  },
  {
    _id: false
  }
);

function createCatalogFields() {
  return {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100
    },

    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      minlength: 2,
      maxlength: 120,
      match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/
    },

    description: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: ""
    },

    image: {
      type: imageSchema,
      default: null
    },

    isActive: {
      type: Boolean,
      default: true
    },

    displayOrder: {
      type: Number,
      default: 0,
      min: 0,
      max: 100000,
      validate: {
        validator: Number.isInteger,
        message: "Display order must be an integer"
      }
    },

    seoTitle: {
      type: String,
      trim: true,
      maxlength: 70,
      default: ""
    },

    seoDescription: {
      type: String,
      trim: true,
      maxlength: 160,
      default: ""
    }
  };
}

module.exports = createCatalogFields;

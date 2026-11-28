const mongoose = require("mongoose");
const createCatalogFields = require("./catalogFields");

const categorySchema = new mongoose.Schema(
  {
    ...createCatalogFields(),

    parentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Category",
      default: null,

      validate: {
        validator(value) {
          if (!value || !this._id) return true;

          return String(value) !== String(this._id);
        },

        message: "Category cannot be its own parent"
      }
    }
  },
  {
    collection: "categories",
    timestamps: true,
    versionKey: false
  }
);

categorySchema.index(
  { slug: 1 },
  { unique: true }
);

categorySchema.index({
  parentId: 1,
  isActive: 1,
  displayOrder: 1,
  name: 1
});

categorySchema.index({
  createdAt: -1,
  _id: -1
});

module.exports =
  mongoose.models.Category ||
  mongoose.model("Category", categorySchema);

const mongoose = require("mongoose");
const createCatalogFields = require("./catalogFields");

const collectionSchema = new mongoose.Schema(
  {
    ...createCatalogFields(),

    isFeatured: {
      type: Boolean,
      default: false
    }
  },
  {
    collection: "collections",
    timestamps: true,
    versionKey: false
  }
);

collectionSchema.index(
  { slug: 1 },
  { unique: true }
);

collectionSchema.index({
  isActive: 1,
  displayOrder: 1,
  name: 1
});

collectionSchema.index({
  isActive: 1,
  isFeatured: 1,
  displayOrder: 1
});

collectionSchema.index({
  createdAt: -1,
  _id: -1
});

module.exports =
  mongoose.models.Collection ||
  mongoose.model("Collection", collectionSchema);

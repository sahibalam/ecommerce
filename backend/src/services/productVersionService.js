const Product = require("../models/Product");
const CatalogError = require("../utils/catalogError");

async function bumpProductVersion(product, session) {
  if (!session?.inTransaction()) {
    throw new Error(
      "Product version increment requires an active transaction"
    );
  }

  const currentVersion = product.__v;

  if (
    !Number.isSafeInteger(currentVersion) ||
    currentVersion < 0
  ) {
    throw new Error("Invalid current product version");
  }

  const result = await Product.updateOne(
    {
      _id: product._id,
      __v: currentVersion
    },
    {
      $inc: { __v: 1 },
      $set: { updatedAt: new Date() }
    },
    { session }
  );

  if (result.matchedCount !== 1) {
    throw new CatalogError(
      409,
      "PRODUCT_UPDATE_CONFLICT",
      "Product changed. Reload and try again."
    );
  }

  product.__v = currentVersion + 1;

  return product.__v;
}

module.exports = {
  bumpProductVersion
};

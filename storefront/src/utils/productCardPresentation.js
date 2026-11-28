export function getProductDiscount(product) {
  if (product?.productType !== "simple") {
    return null;
  }

  const price = product.price;

  if (!price) return null;

  const { min, max, minMrp, maxMrp } = price;

  if (
    !Number.isSafeInteger(min) ||
    !Number.isSafeInteger(minMrp) ||
    min <= 0 ||
    minMrp <= min ||
    min !== max ||
    minMrp !== maxMrp
  ) {
    return null;
  }

  const percentage = Math.floor(
    ((minMrp - min) * 100) / minMrp
  );

  return {
    mrp: minMrp,
    savings: minMrp - min,
    percentage
  };
}

export function getProductBadges(product) {
  const badges = [];

  if (product.inStock === false) {
    badges.push({
      label: "Sold out",
      type: "sold-out"
    });
  }

  if (product.isBestSeller === true) {
    badges.push({
      label: "Best seller",
      type: "best-seller"
    });
  }

  if (product.isNewArrival === true) {
    badges.push({
      label: "New arrival",
      type: "new-arrival"
    });
  }

  if (
    product.isFeatured === true &&
    product.isBestSeller !== true &&
    product.isNewArrival !== true
  ) {
    badges.push({
      label: "Featured",
      type: "featured"
    });
  }

  return badges;
}

function buildProductCounts(rows = []) {
  const counts = {
    total: 0,
    draft: 0,
    published: 0,
    archived: 0
  };

  for (const row of rows) {
    if (
      !["draft", "published", "archived"].includes(row._id) ||
      !Number.isSafeInteger(row.count) ||
      row.count < 0
    ) {
      throw new Error("Invalid product count");
    }

    counts[row._id] += row.count;
    counts.total += row.count;
  }

  return counts;
}

function getPrimaryImage(product) {
  if (!Array.isArray(product?.images)) return null;

  const primary = product.images.filter(
    image => image?.isPrimary === true
  );

  if (primary.length !== 1) return null;

  const image = primary[0];
  const productId = String(product._id || "");

  if (!/^[a-f0-9]{24}$/i.test(productId)) {
    return null;
  }

  const pattern = new RegExp(
    "^products/" + productId +
    "/[a-f0-9]{24}\\.webp$",
    "i"
  );

  if (
    typeof image.key !== "string" ||
    !pattern.test(image.key)
  ) {
    return null;
  }

  return image;
}

async function attachProductThumbnails(
  items,
  signPreview,
  expiresIn
) {
  return Promise.all(items.map(async item => {
    const image = getPrimaryImage(item);

    let thumbnail = null;

    if (image) {
      try {
        const previewUrl = await signPreview(image.key);

        thumbnail = {
          previewUrl,
          altText: image.altText || item.name || "",
          expiresIn
        };
      } catch {
        // Storage failure must not break product listing.
        thumbnail = null;
      }
    }

    return {
      ...item,
      thumbnail
    };
  }));
}

module.exports = {
  buildProductCounts,
  getPrimaryImage,
  attachProductThumbnails
};

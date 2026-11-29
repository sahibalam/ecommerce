const Product = require("../models/Product");
const Category = require("../models/Category");
const Collection = require("../models/Collection");

const CatalogError = require("../utils/catalogError");

const {
  getStorageConfig
} = require("../config/storage");

const {
  createPreviewUrl
} = require("./storageService");

const {
  publicCatalog,
  publicProduct,
  publicImages
} = require("./storefrontPresentation");

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function pagination(page, limit, total) {
  return {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit)
  };
}

function availableExpression(stock, reserved) {
  return {
    $max: [
      0,
      {
        $subtract: [
          { $ifNull: [stock, 0] },
          { $ifNull: [reserved, 0] }
        ]
      }
    ]
  };
}

function validPriceExpression() {
  return {
    $and: [
      { $gt: ["$sellingPrice", 0] },
      { $gte: ["$mrp", "$sellingPrice"] }
    ]
  };
}

function activeCategoryStages() {
  return [
    { $match: { isActive: true } },
    {
      $lookup: {
        from: "categories",
        localField: "parentId",
        foreignField: "_id",
        as: "_parent"
      }
    },
    {
      $match: {
        $or: [
          { parentId: null },
          {
            "_parent": {
              $elemMatch: {
                isActive: true,
                parentId: null
              }
            }
          }
        ]
      }
    }
  ];
}

function visibilityStages() {
  return [
    { $match: { status: "published" } },
    {
      $lookup: {
        from: "categories",
        localField: "categoryId",
        foreignField: "_id",
        pipeline: activeCategoryStages(),
        as: "_publicCategory"
      }
    },
    { $unwind: "$_publicCategory" },
    {
      $lookup: {
        from: "product_variants",
        localField: "_id",
        foreignField: "productId",
        pipeline: [
          {
            $match: {
              isActive: true,
              $expr: validPriceExpression()
            }
          },
          { $sort: { displayOrder: 1, _id: 1 } },
          {
            $project: {
              _id: 1,
              options: 1,
              sku: 1,
              mrp: 1,
              sellingPrice: 1,
              netQuantity: 1,
              imageId: 1,
              stockQuantity: 1,
              reservedQuantity: 1,
              isActive: 1
            }
          }
        ],
        as: "_publicVariants"
      }
    },
    {
      $match: {
        $or: [
          {
            productType: "variable",
            "_publicVariants.0": { $exists: true }
          },
          {
            productType: { $in: ["simple", null] },
            $expr: validPriceExpression()
          }
        ]
      }
    },
    {
      $set: {
        _price: {
          $cond: [
            { $eq: ["$productType", "variable"] },
            { $min: "$_publicVariants.sellingPrice" },
            "$sellingPrice"
          ]
        },
        _inStock: {
          $cond: [
            { $eq: ["$productType", "variable"] },
            {
              $anyElementTrue: [
                {
                  $map: {
                    input: "$_publicVariants",
                    as: "variant",
                    in: {
                      $gt: [
                        availableExpression(
                          "$$variant.stockQuantity",
                          "$$variant.reservedQuantity"
                        ),
                        0
                      ]
                    }
                  }
                }
              ]
            },
            {
              $or: [
                { $eq: ["$trackInventory", false] },
                {
                  $gt: [
                    availableExpression(
                      "$stockQuantity",
                      "$reservedQuantity"
                    ),
                    0
                  ]
                }
              ]
            }
          ]
        }
      }
    }
  ];
}

function buildProductPipeline(options = {}) {
  const pipeline = visibilityStages();

  if (options.slug) {
    pipeline.unshift({ $match: { slug: options.slug } });
  }

  if (options.search) {
    const expression = new RegExp(
      escapeRegex(options.search), "i"
    );

    pipeline.push({
      $match: {
        $or: [
          { name: expression },
          { brandName: expression },
          { sku: expression },
          { slug: expression },
          { shortDescription: expression },
          { "_publicVariants.sku": expression }
        ]
      }
    });
  }

  if (options.category) {
    pipeline.push({
      $match: {
        $or: [
          { "_publicCategory.slug": options.category },
          { "_publicCategory._parent.slug": options.category }
        ]
      }
    });
  }

  if (options.collection) {
    pipeline.push(
      {
        $lookup: {
          from: "collections",
          localField: "collectionIds",
          foreignField: "_id",
          pipeline: [
            {
              $match: {
                slug: options.collection,
                isActive: true
              }
            },
            { $project: { _id: 1 } }
          ],
          as: "_matchedCollection"
        }
      },
      {
        $match: {
          "_matchedCollection.0": { $exists: true }
        }
      }
    );
  }

  const filter = {};

  for (const [query, field] of [
    ["featured", "isFeatured"],
    ["bestSeller", "isBestSeller"],
    ["newArrival", "isNewArrival"],
    ["inStock", "_inStock"]
  ]) {
    if (options[query] !== undefined) {
      filter[field] = options[query];
    }
  }

  if (
    options.minPrice !== undefined ||
    options.maxPrice !== undefined
  ) {
    const priceRange = {};

    if (options.minPrice !== undefined) {
      priceRange.$gte = options.minPrice;
    }

    if (options.maxPrice !== undefined) {
      priceRange.$lte = options.maxPrice;
    }

    pipeline.push({
      $match: {
        $or: [
          {
            productType: "variable",
            _publicVariants: {
              $elemMatch: {
                sellingPrice: priceRange
              }
            }
          },
          {
            productType: { $in: ["simple", null] },
            sellingPrice: priceRange
          }
        ]
      }
    });
  }

  if (Object.keys(filter).length) {
    pipeline.push({ $match: filter });
  }

  return pipeline;
}

const sorts = {
  newest: { publishedAt: -1, _id: -1 },
  "price-asc": { _price: 1, _id: 1 },
  "price-desc": { _price: -1, _id: -1 },
  "name-asc": { name: 1, _id: 1 },
  "name-desc": { name: -1, _id: -1 }
};

const listProjection = {
  _id: 1,
  name: 1,
  slug: 1,
  brandName: 1,
  shortDescription: 1,
  productType: 1,
  sku: 1,
  mrp: 1,
  sellingPrice: 1,
  stockQuantity: 1,
  reservedQuantity: 1,
  trackInventory: 1,
  netQuantity: 1,
  isFeatured: 1,
  isBestSeller: 1,
  isNewArrival: 1,
  images: 1,
  _publicVariants: 1,
  "_publicCategory._id": 1,
  "_publicCategory.name": 1,
  "_publicCategory.slug": 1
};

async function signImages(product, primaryOnly) {
  try {
    const config = getStorageConfig();

    if (!config.enabled) return [];

    return await publicImages(
      product,
      createPreviewUrl,
      config.previewExpirySeconds,
      primaryOnly
    );
  } catch {
    return [];
  }
}

async function listProducts(options) {
  const { page, limit } = options;

  const pipeline = buildProductPipeline(options);

  pipeline.push({
    $facet: {
      items: [
        { $sort: sorts[options.sort] || sorts.newest },
        { $skip: (page - 1) * limit },
        { $limit: limit },
        { $project: listProjection }
      ],
      total: [{ $count: "count" }]
    }
  });

  const [result] = await Product.aggregate(pipeline)
    .option({ maxTimeMS: 10000 });

  const items = await Promise.all(
    (result?.items || []).map(async product =>
      publicProduct(
        product,
        await signImages(product, true)
      )
    )
  );

  const total = result?.total?.[0]?.count || 0;

  return {
    items: items.filter(Boolean),
    pagination: pagination(page, limit, total)
  };
}

async function getProduct(slug) {
  const [product] = await Product.aggregate([
    ...buildProductPipeline({ slug }),
    { $limit: 1 },
    {
      $project: {
        ...listProjection,
        description: 1,
        ingredients: 1,
        benefits: 1,
        skinTypes: 1,
        hairTypes: 1,
        howToUse: 1,
        safetyInstructions: 1,
        shelfLife: 1,
        countryOfOrigin: 1,
        manufacturer: 1,
        seoTitle: 1,
        seoDescription: 1
      }
    }
  ]).option({ maxTimeMS: 10000 });

  if (!product) {
    throw new CatalogError(
      404,
      "PRODUCT_NOT_FOUND",
      "Product not found"
    );
  }

  const item = publicProduct(
    product,
    await signImages(product, false),
    true
  );

  if (!item) {
    throw new CatalogError(
      404,
      "PRODUCT_NOT_FOUND",
      "Product not found"
    );
  }

  return item;
}

async function listCatalog(type, options) {
  const categories = type === "categories";
  const Model = categories ? Category : Collection;

  const { page, limit } = options;

  const [result] = await Model.aggregate([
    ...(categories
      ? activeCategoryStages()
      : [{ $match: { isActive: true } }]),
    {
      $facet: {
        items: [
          { $sort: { displayOrder: 1, name: 1, _id: 1 } },
          { $skip: (page - 1) * limit },
          { $limit: limit },
          {
            $project: {
              _id: 1,
              name: 1,
              slug: 1,
              description: 1,
              displayOrder: 1,
              parentId: 1,
              isFeatured: 1,
              seoTitle: 1,
              seoDescription: 1
            }
          }
        ],
        total: [{ $count: "count" }]
      }
    }
  ]).option({ maxTimeMS: 10000 });

  const total = result?.total?.[0]?.count || 0;

  return {
    items: (result?.items || []).map(publicCatalog),
    pagination: pagination(page, limit, total)
  };
}

module.exports = {
  listProducts,
  getProduct,
  listCatalog,
  buildProductPipeline,
  visibilityStages,
  activeCategoryStages
};

function buildVariantPresentationStages() {
  return [
    {
      $lookup: {
        from: "product_variants",
        let: { productId: "$_id" },
        pipeline: [
          {
            $match: {
              $expr: {
                $eq: ["$productId", "$$productId"]
              }
            }
          },
          {
            $project: {
              _id: 0,
              sku: 1,
              sellingPrice: 1,
              mrp: 1,
              stockQuantity: 1,
              reservedQuantity: 1,
              lowStockThreshold: 1,
              isActive: 1
            }
          }
        ],
        as: "_listingVariants"
      }
    },
    {
      $set: {
        _activeVariants: {
          $filter: {
            input: "$_listingVariants",
            as: "variant",
            cond: {
              $eq: ["$$variant.isActive", true]
            }
          }
        }
      }
    },
    {
      $set: {
        variantSummary: {
          $cond: [
            { $eq: ["$productType", "variable"] },
            {
              variantCount: {
                $size: "$_listingVariants"
              },
              activeVariantCount: {
                $size: "$_activeVariants"
              },
              minPrice: {
                $min: "$_activeVariants.sellingPrice"
              },
              maxPrice: {
                $max: "$_activeVariants.sellingPrice"
              },
              minMrp: {
                $min: "$_activeVariants.mrp"
              },
              maxMrp: {
                $max: "$_activeVariants.mrp"
              },
              availableQuantity: {
                $sum: {
                  $map: {
                    input: "$_activeVariants",
                    as: "variant",
                    in: {
                      $subtract: [
                        "$$variant.stockQuantity",
                        {
                          $ifNull: [
                            "$$variant.reservedQuantity", 0
                          ]
                        }
                      ]
                    }
                  }
                }
              },
              lowStockVariantCount: {
                $size: {
                  $filter: {
                    input: "$_activeVariants",
                    as: "variant",
                    cond: {
                      $lte: [
                        {
                          $subtract: [
                            "$$variant.stockQuantity",
                            {
                              $ifNull: [
                                "$$variant.reservedQuantity", 0
                              ]
                            }
                          ]
                        },
                        "$$variant.lowStockThreshold"
                      ]
                    }
                  }
                }
              }
            },
            null
          ]
        }
      }
    },
    {
      $set: {
        _effectivePrice: {
          $cond: [
            { $eq: ["$productType", "variable"] },
            "$variantSummary.minPrice",
            "$sellingPrice"
          ]
        },
        _effectiveStock: {
          $cond: [
            { $eq: ["$productType", "variable"] },
            "$variantSummary.availableQuantity",
            {
              $cond: [
                { $eq: ["$trackInventory", false] },
                null,
                {
                  $subtract: [
                    "$stockQuantity",
                    { $ifNull: ["$reservedQuantity", 0] }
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

module.exports = {
  buildVariantPresentationStages
};

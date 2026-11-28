const service = require("../services/storefrontService");
const validation = require("../validators/storefrontValidation");
const CatalogError = require("../utils/catalogError");

function handle(operation) {
  return async (req, res) => {
    res.set("Cache-Control", "no-store");

    try {
      const data = await operation(req);

      return res.status(200).json({
        success: true,
        data
      });
    } catch (error) {
      if (error instanceof CatalogError) {
        return res.status(error.statusCode).json({
          success: false,
          code: error.code,
          message: error.message
        });
      }

      console.error("Storefront request failed", {
        name: error.name
      });

      return res.status(503).json({
        success: false,
        code: "STOREFRONT_UNAVAILABLE",
        message: "Storefront temporarily unavailable"
      });
    }
  };
}

const listProducts = handle(req =>
  service.listProducts(
    validation.parse(
      validation.productQuery,
      req.query
    )
  )
);

const getProduct = handle(async req => {
  validation.parse(
    validation.emptyQuery,
    req.query
  );

  const slug = validation.parse(
    validation.slug,
    req.params.slug
  );

  return {
    item: await service.getProduct(slug)
  };
});

function listCatalog(type) {
  return handle(req =>
    service.listCatalog(
      type,
      validation.parse(
        validation.catalogQuery,
        req.query
      )
    )
  );
}

module.exports = {
  listProducts,
  getProduct,
  listCategories: listCatalog("categories"),
  listCollections: listCatalog("collections")
};

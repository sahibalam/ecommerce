const express = require("express");

const requireDatabase = require(
  "../middlewares/requireDatabase"
);

const requireAdminOrigin = require(
  "../middlewares/requireAdminOrigin"
);

const requireAdminAuth = require(
  "../middlewares/requireAdminAuth"
);

const createController = require(
  "../controllers/adminCatalogController"
);

function createCatalogRouter(type) {
  const router = express.Router();
  const controller = createController(type);

  router.use(requireAdminOrigin);
  router.use(requireDatabase);
  router.use(requireAdminAuth);

  router.use((req, res, next) => {
    if (req.admin?.role !== "owner") {
      return res.status(403).json({
        success: false,
        code: "CATALOG_ACCESS_DENIED",
        message: "Catalog management access denied"
      });
    }

    return next();
  });

  router.get("/", controller.list);
  router.get("/:id", controller.get);
  router.post("/", controller.create);
  router.patch("/:id", controller.update);
  router.delete("/:id", controller.remove);

  return router;
}

module.exports = createCatalogRouter;

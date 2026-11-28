const express = require("express");

const requireDatabase = require("../middlewares/requireDatabase");
const requireAdminOrigin = require("../middlewares/requireAdminOrigin");
const requireAdminAuth = require("../middlewares/requireAdminAuth");

const controller = require("../controllers/adminProductController");

const imageController =
  require("../controllers/adminProductImageController");

const requireProductVersion =
  require("../middlewares/requireProductVersion");

const router = express.Router();

router.use(requireAdminOrigin);
router.use(requireDatabase);
router.use(requireAdminAuth);

router.use((req, res, next) => {
  if (req.admin?.role !== "owner") {
    return res.status(403).json({
      success: false,
      code: "PRODUCT_ACCESS_DENIED",
      message: "Product management access denied"
    });
  }

  return next();
});

router.get("/", controller.list);
router.get("/:id", controller.get);
router.post("/", controller.create);
router.patch("/:id", requireProductVersion, controller.update);
router.delete("/:id", requireProductVersion, controller.remove);

router.post("/:id/publish", requireProductVersion, controller.publish);
router.post("/:id/unpublish", requireProductVersion, controller.unpublish);
router.post("/:id/archive", requireProductVersion, controller.archive);

router.post(
  "/:id/images/upload-request",
  requireProductVersion, imageController.requestUpload
);

router.post(
  "/:id/images/confirm",
  requireProductVersion, imageController.confirmUpload
);

router.get(
  "/:id/images",
  imageController.listImages
);

const imageManagement =
  require("../controllers/adminImageManagementController");

router.patch(
  "/:id/images/reorder",
  requireProductVersion, imageManagement.reorderImages
);

router.patch(
  "/:id/images/:imageId",
  requireProductVersion, imageManagement.updateImage
);

router.delete(
  "/:id/images/:imageId",
  requireProductVersion, imageManagement.removeImage
);


const variantController =
  require("../controllers/adminVariantController");

router.get(
  "/:id/variants",
  variantController.list
);

router.post(
  "/:id/convert-to-variable",
  requireProductVersion,
  variantController.convert
);

router.post(
  "/:id/variants",
  requireProductVersion,
  variantController.create
);

router.patch(
  "/:id/variants/:variantId",
  requireProductVersion,
  variantController.update
);

router.delete(
  "/:id/variants/:variantId",
  requireProductVersion,
  variantController.remove
);


const inventoryController =
  require("../controllers/adminInventoryController");

router.get(
  "/:id/inventory",
  inventoryController.summary
);

router.post(
  "/:id/inventory/adjust",
  requireProductVersion,
  inventoryController.adjust
);

router.get(
  "/:id/inventory/movements",
  inventoryController.movements
);

module.exports = router;

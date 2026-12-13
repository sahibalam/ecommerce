const express = require("express");

const healthRoutes = require("./health.routes");

const adminAuthRoutes = require(
  "./adminAuth.routes"
);

const router = express.Router();

router.use("/health", healthRoutes);

router.use("/admin/auth", adminAuthRoutes);

const createCatalogRouter = require("./adminCatalog.routes");

router.use(
  "/admin/categories",
  createCatalogRouter("categories")
);

router.use(
  "/admin/collections",
  createCatalogRouter("collections")
);

router.use("/admin/products", require("./adminProduct.routes"));

const homepageBannerRoutes = require("./homepageBanner.routes");
router.use("/admin/banners", homepageBannerRoutes.admin);
router.use("/storefront/banners", homepageBannerRoutes.storefront);
const categoryImageRoutes = require("./categoryImage.routes");
router.use("/admin/category-images", categoryImageRoutes.admin);
router.use("/storefront/category-images", categoryImageRoutes.storefront);
router.use("/storefront", require("./storefront.routes"));

router.use(
  "/customer/auth",
  require("./customerAuth.routes")
);

router.use(
  "/customer/profile",
  require("./customerProfile.routes")
);

router.use(
  "/customer/addresses",
  require("./customerAddress.routes")
);

router.use(
  "/customer/cart",
  require("./customerCart.routes")
);

router.use(
  "/admin/shipping",
  require("./adminShipping.routes")
);


const createCheckoutRouter =
  require("./checkout.routes");

router.use(
  "/guest/checkout",
  createCheckoutRouter(false)
);

router.use(
  "/customer/checkout",
  createCheckoutRouter(true)
);

router.use("/admin/orders", require("./adminOrder.routes"));

router.use(
  "/customer/orders",
  require("./customerOrder.routes")
);

router.use(
  "/admin/integrations/botclap",
  require("./adminBotclapIntegration.routes")
);

router.use(
  "/storefront/integrations",
  require("./storefrontIntegration.routes")
);

router.use(
  "/integrations/botclap/marketing",
  require("./botclapMarketing.routes")
);

router.use(
  "/integrations/botclap/notifications",
  require("./botclapNotification.routes")
);

router.use(
  "/integrations/botclap/tracking",
  require("./botclapTracking.routes")
);

module.exports = router;

const express = require("express");

const requireDatabase = require(
  "../middlewares/requireDatabase"
);

const requireCustomerOrigin = require(
  "../middlewares/requireCustomerOrigin"
);

const requireCustomerAuth = require(
  "../middlewares/requireCustomerAuth"
);

const {
  updateProfile
} = require("../controllers/customerProfileController");

const router = express.Router();

router.use(requireCustomerOrigin);
router.use(requireDatabase);
router.use(requireCustomerAuth);

const consentController = require(
  "../controllers/customerConsentController"
);

router.get("/consent", consentController.getConsent);
router.patch("/consent", consentController.updateConsent);

const phoneController = require(
  "../controllers/customerPhoneVerificationController"
);

router.get("/phone/status", phoneController.getStatus);
router.post("/phone/verify", phoneController.verifyPhone);

router.patch("/", updateProfile);

module.exports = router;

"use strict";

const express = require("express");
const crypto = require("node:crypto");
const Customer = require("../models/Customer");
const Settings = require("../models/BotClapIntegration");

const {
  evaluateCustomer
} = require("../services/botclapCrmEligibilityService");

const authorizationProvider = require(
  "../services/botclapAuthorizationProvider"
);

function validSecret(actual, expected) {
  if (
    typeof expected !== "string" ||
    !/^[a-f0-9]{64}$/.test(expected) ||
    typeof actual !== "string" ||
    actual.length !== 71
  ) return false;

  return crypto.timingSafeEqual(
    Buffer.from(actual),
    Buffer.from("Bearer " + expected)
  );
}

function createHandler({
  CustomerModel = Customer,
  SettingsModel = Settings,
  loadAuthorization = authorizationProvider.loadAuthorization,
  env = process.env
} = {}) {

  return async function handler(req, res) {
    res.set("Cache-Control", "no-store");

    const deny = (status = 200) =>
      res.status(status).json({
        success: status === 200,
        authorized: false
      });

    try {
      if (
        env.BOTCLAP_MARKETING_LOOKUP_ENABLED !== "true"
      ) return deny(503);

      if (!validSecret(
        req.get("Authorization"),
        env.BOTCLAP_MARKETING_SHARED_SECRET
      )) return deny(401);

      if (!req.is("application/json")) {
        return deny(415);
      }

      const input = req.body;

      const keys = [
        "integrationId",
        "clientId",
        "wabaId",
        "referenceId",
        "phoneNumber"
      ];

      if (
        !input ||
        Array.isArray(input) ||
        Object.keys(input).length !== keys.length ||
        !keys.every(key =>
          Object.hasOwn(input, key) &&
          typeof input[key] === "string"
        )
      ) return deny(400);

      if (
        !/^[a-f0-9]{24}$/.test(input.referenceId) ||
        !/^[a-f0-9]{24}$/.test(input.integrationId) ||
        !/^[a-f0-9]{24}$/.test(input.clientId) ||
        !/^[0-9]{5,30}$/.test(input.wabaId) ||
        !/^[1-9][0-9]{7,14}$/.test(input.phoneNumber)
      ) return deny(400);

      if (
        input.integrationId !==
          env.BOTCLAP_APPROVED_INTEGRATION_ID ||
        input.clientId !==
          env.BOTCLAP_APPROVED_CLIENT_ID ||
        input.wabaId !==
          env.BOTCLAP_APPROVED_WABA_ID
      ) return deny(403);

      const settings = await SettingsModel
        .findById("store")
        .select("revision")
        .maxTimeMS(3000)
        .lean();

      if (!Number.isSafeInteger(settings?.revision)) {
        return deny();
      }

      const approval = await loadAuthorization({
        customerType: "registered",
        referenceId: input.referenceId,
        integrationRevision: settings.revision
      });

      if (approval?.enabled !== true) {
        return deny();
      }

      const customer = await CustomerModel.findOne({
        _id: input.referenceId,
        role: "customer",
        isActive: true
      })
        .select(
          "role isActive phoneNumber communicationConsent " +
          "crmProcessingOptOut " +
          "+verifiedPhoneNumber +phoneVerifiedAt"
        )
        .maxTimeMS(3000)
        .lean();

      const consent = customer?.communicationConsent;

      if (
        !customer ||
        customer.crmProcessingOptOut === true ||
        (
          consent?.crmConsent === false &&
          consent?.updatedAt
        ) ||
        consent?.marketingConsent !== true ||
        consent?.marketingConsentPolicyVersion !== "v1" ||
        !(consent.marketingConsentUpdatedAt instanceof Date) ||
        !Number.isFinite(
          consent.marketingConsentUpdatedAt.getTime()
        ) ||
        consent.marketingConsentUpdatedAt.getTime() > Date.now()
      ) return deny();

      const eligibility = evaluateCustomer(customer, {
        dataSharingAuthorized: true,
        existingOptOut: false
      });

      if (
        !eligibility.eligible ||
        eligibility.phoneNumber !== input.phoneNumber ||
        env.BOTCLAP_MARKETING_LOOKUP_ENABLED !== "true"
      ) return deny();

      return res.status(200).json({
        success: true,
        authorized: true,
        consentGrantedAt:
          consent.marketingConsentUpdatedAt.toISOString()
      });

    } catch {
      return deny(503);
    }
  };
}

const router = express.Router();

router.post("/authorize", createHandler());

module.exports = router;
module.exports.createHandler = createHandler;

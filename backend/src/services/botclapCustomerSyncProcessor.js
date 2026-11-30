"use strict";

const Customer = require("../models/Customer");
const Order = require("../models/Order");

const queue = require("./botclapCustomerQueueService");

const purchases =
  require("./botclapPurchaseAttributesService");

const transport =
  require("./botclapCustomerDispatchService");

const {
  normalizePhone,
  mapRegisteredCustomer,
  mapGuestCustomer
} = require("./botclapCustomerMapping");

async function loadCustomer(job) {
  if (job.customerType === "registered") {
    const customer = await Customer.findById(job.referenceId)
      .select(
        "_id firstName lastName email phoneNumber " +
        "isActive communicationConsent " +
        "+verifiedPhoneNumber +phoneVerifiedAt"
      )
      .lean();

    const phone = normalizePhone(customer?.phoneNumber);

    if (
      !phone ||
      normalizePhone(customer?.verifiedPhoneNumber) !== phone ||
      !(customer?.phoneVerifiedAt instanceof Date) ||
      !Number.isFinite(customer.phoneVerifiedAt.getTime()) ||
      customer.phoneVerifiedAt.getTime() > Date.now()
    ) {
      return {
        eligible: false,
        reason: "PHONE_OWNERSHIP_UNVERIFIED"
      };
    }

    const mapped = mapRegisteredCustomer(
      customer,
      customer?.communicationConsent
    );

    if (!mapped.eligible) return mapped;

    const since = new Date(
      mapped.payload.consentRecordedAt
    );

    const snapshotAt = new Date().toISOString();

    const attributes =
      await purchases.getRegisteredPurchaseAttributes(
        mapped.payload.referenceId,
        {
          since,
          until: new Date(snapshotAt)
        }
      );

    const latest = await Customer.findById(job.referenceId)
      .select(
        "_id firstName lastName email phoneNumber " +
        "isActive communicationConsent " +
        "+verifiedPhoneNumber +phoneVerifiedAt"
      )
      .lean();

    const current = mapRegisteredCustomer(
      latest,
      latest?.communicationConsent
    );

    if (
      !current.eligible ||
      normalizePhone(latest?.phoneNumber) !== phone ||
      normalizePhone(latest?.verifiedPhoneNumber) !== phone ||
      !(latest?.phoneVerifiedAt instanceof Date) ||
      !Number.isFinite(latest.phoneVerifiedAt.getTime()) ||
      latest.phoneVerifiedAt.getTime() > Date.now() ||
      current.payload.consentRecordedAt !==
        mapped.payload.consentRecordedAt
    ) {
      return {
        eligible: false,
        reason: "CUSTOMER_CONSENT_OR_IDENTITY_CHANGED"
      };
    }

    return {
      eligible: true,
      payload: {
        ...current.payload,
        purchaseAttributes: {
          ...attributes,
          snapshotAt
        }
      }
    };
  }

  if (job.customerType === "guest") {
    return {
      eligible: false,
      reason: "GUEST_PHONE_OWNERSHIP_UNVERIFIED"
    };
  }

  return {
    eligible: false,
    reason: "INVALID_CUSTOMER_TYPE"
  };
}

function createProcessor({
  jobQueue = queue,
  dispatcher = transport,
  load = loadCustomer,
  isEnabled = () =>
    process.env.BOTCLAP_CUSTOMER_DISPATCH_ENABLED === "true"
} = {}) {

  async function processBatch({
    limit = 5,
    remainingTime = () => Infinity
  } = {}) {

    if (!Number.isInteger(limit) || limit < 1 || limit > 20) {
      throw new Error("INVALID_BATCH_LIMIT");
    }

    const summary = {
      enabled: isEnabled(),
      claimed: 0,
      accepted: 0,
      unsuccessful: 0,
      paused: 0,
      lockLost: 0,
      expired: 0
    };

    if (!summary.enabled || remainingTime() < 12000) {
      return summary;
    }

    const deadline = Date.now() + 20000;

    summary.expired = await jobQueue.expireExhausted();

    for (let i = 0; i < limit; i++) {
      if (
        !isEnabled() ||
        remainingTime() < 12000 ||
        deadline - Date.now() < 12000
      ) break;

      const job = await jobQueue.claimNext();

      if (!job) break;

      summary.claimed++;

      let outcome;

      try {
        if (!isEnabled()) {
          outcome = { paused: true };

        } else {
          const mapped = await load(job);

          if (!mapped.eligible) {
            outcome = {
              cancelled: true,
              code: mapped.reason
            };

          } else if (
            !isEnabled() ||
            remainingTime() < 12000 ||
            deadline - Date.now() < 12000
          ) {
            outcome = { paused: true };

          } else {
            outcome = await dispatcher.dispatch(
              mapped.payload,
              job.integrationRevision
            );
          }
        }

      } catch {
        outcome = {
          accepted: false,
          retryable: true,
          code: "CUSTOMER_PROCESSOR_ERROR"
        };
      }

      if (outcome.paused === true) {
        const released = await jobQueue.release(job);

        if (released) summary.paused++;
        else summary.lockLost++;

        break;
      }

      const completed = await jobQueue.complete(
        job,
        outcome
      );

      if (!completed) {
        summary.lockLost++;

      } else if (outcome.accepted === true) {
        summary.accepted++;

      } else {
        summary.unsuccessful++;
      }
    }

    return summary;
  }

  return { processBatch };
}

module.exports = {
  ...createProcessor(),
  createProcessor,
  loadCustomer
};

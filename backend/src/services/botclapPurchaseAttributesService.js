"use strict";

const mongoose = require("mongoose");
const Order = require("../models/Order");

function createPurchaseAttributesService({
  OrderModel = Order
} = {}) {

  async function getRegisteredPurchaseAttributes(
    customerId,
    {
      since,
      until = new Date(),
      historicalAuthorization = null
    } = {}
  ) {

    if (
      typeof customerId !== "string" ||
      customerId.length !== 24 ||
      !/^[a-f0-9]{24}$/.test(customerId)
    ) {
      throw new Error("INVALID_CUSTOMER_REFERENCE");
    }

    if (
      !(since instanceof Date) ||
      !Number.isFinite(since.getTime()) ||
      since.getTime() > Date.now()
    ) {
      throw new Error("VALID_PURCHASE_START_REQUIRED");
    }

    if (
      !(until instanceof Date) ||
      !Number.isFinite(until.getTime()) ||
      until < since ||
      until.getTime() > Date.now()
    ) {
      throw new Error("INVALID_PURCHASE_SNAPSHOT_BOUND");
    }

    const historical =
      historicalAuthorization?.authorized === true &&
      historicalAuthorization?.purchaseHistoryAuthorized === true &&
      historicalAuthorization?.authorizationType ===
        "service_provider_processing";

    if (historicalAuthorization !== null && !historical) {
      throw new Error("HISTORICAL_PURCHASE_NOT_AUTHORIZED");
    }

    const records = await OrderModel.aggregate([
      {
        $match: {
          customerId: new mongoose.Types.ObjectId(
            customerId
          ),

          paymentStatus: "paid",

          status: { $ne: "cancelled" },

          currency: "INR",

          confirmedAt: {
            $gte: since,
            $lte: until
          },

          ...(!historical ? {
            "communicationConsent.crmConsent": true,

            "communicationConsent.recordedAt": {
              $gte: since,
              $lte: until
            }
          } : {})
        }
      },

      {
        $group: {
          _id: null,

          totalOrders: { $sum: 1 },

          totalPurchaseAmountPaise: {
            $sum: "$totalPayable"
          },

          lastPurchaseAt: {
            $max: "$confirmedAt"
          }
        }
      }
    ]).option({
      maxTimeMS: 5000
    });

    const result = records[0];

    if (!result) {
      return {
        totalOrders: 0,
        totalPurchaseAmountPaise: 0,
        currency: "INR",
        lastPurchaseAt: null
      };
    }

    if (
      !Number.isSafeInteger(result.totalOrders) ||
      result.totalOrders < 1 ||
      !Number.isSafeInteger(
        result.totalPurchaseAmountPaise
      ) ||
      result.totalPurchaseAmountPaise < 0 ||
      !(result.lastPurchaseAt instanceof Date) ||
      !Number.isFinite(result.lastPurchaseAt.getTime())
    ) {
      throw new Error("INVALID_PURCHASE_AGGREGATE");
    }

    return {
      totalOrders: result.totalOrders,

      totalPurchaseAmountPaise:
        result.totalPurchaseAmountPaise,

      currency: "INR",

      lastPurchaseAt:
        result.lastPurchaseAt.toISOString()
    };
  }

  return {
    getRegisteredPurchaseAttributes
  };
}

module.exports = {
  ...createPurchaseAttributesService(),
  createPurchaseAttributesService
};

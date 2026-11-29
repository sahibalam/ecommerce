const ShippingSettings =
  require("../models/ShippingSettings");

const CatalogError =
  require("../utils/catalogError");

const {
  shippingSettingsSchema
} = require("../validators/shippingValidation");

function present(settings) {
  return {
    enabled: settings.enabled,
    standardCharge: settings.standardCharge,
    freeShippingEnabled: settings.freeShippingEnabled,
    freeShippingThreshold: settings.freeShippingThreshold,
    country: settings.country,
    currency: settings.currency,
    revision: settings.revision
  };
}

async function getShippingSettings() {
  const settings = await ShippingSettings
    .findById("store")
    .lean();

  if (!settings) {
    throw new CatalogError(
      503,
      "SHIPPING_NOT_CONFIGURED",
      "Shipping settings have not been configured"
    );
  }

  return present(settings);
}

async function updateShippingSettings(adminId, input) {
  const result = shippingSettingsSchema.safeParse(input);

  if (!result.success) {
    throw new CatalogError(
      400,
      "INVALID_SHIPPING_SETTINGS",
      "Invalid shipping settings"
    );
  }

  const { revision, ...values } = result.data;

  const updated = await ShippingSettings.findOneAndUpdate(
    {
      _id: "store",
      revision
    },
    {
      $set: {
        ...values,
        updatedBy: adminId
      },

      $inc: {
        revision: 1
      }
    },
    {
      returnDocument: "after",
      runValidators: true
    }
  ).lean();

  if (!updated) {
    throw new CatalogError(
      409,
      "SHIPPING_VERSION_CONFLICT",
      "Shipping settings changed. Reload and try again."
    );
  }

  return present(updated);
}

module.exports = {
  getShippingSettings,
  updateShippingSettings
};

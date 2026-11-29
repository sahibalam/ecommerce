const mongoose = require("mongoose");

const Address = require("../models/CustomerAddress");

const {
  customerAddressSchema
} = require("../validators/customerAddressValidation");

const {
  withCustomerAddressTransaction: transaction
} = require("./customerAddressTransaction");

const MAX_ADDRESSES = 10;

function fail(statusCode, code, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  throw error;
}

function validateId(id) {
  if (!mongoose.isObjectIdOrHexString(id)) {
    fail(400, "INVALID_ADDRESS_ID", "Invalid address ID");
  }
}

function validate(input) {
  const result = customerAddressSchema.safeParse(input);

  if (!result.success) {
    fail(
      400,
      "INVALID_CUSTOMER_ADDRESS",
      "Invalid delivery address details"
    );
  }

  return result.data;
}

function present(address) {
  return {
    id: String(address._id),
    label: address.label,
    recipientName: address.recipientName,
    phoneNumber: address.phoneNumber,
    alternatePhoneNumber: address.alternatePhoneNumber,
    addressLine1: address.addressLine1,
    addressLine2: address.addressLine2,
    landmark: address.landmark,
    city: address.city,
    state: address.state,
    pincode: address.pincode,
    country: address.country,
    isDefault: address.isDefault,
    createdAt: address.createdAt,
    updatedAt: address.updatedAt
  };
}

async function ownedAddress(customerId, id, session) {
  validateId(id);

  const address = await Address.findOne({
    _id: id,
    customerId
  }).session(session || null);

  if (!address) {
    fail(404, "ADDRESS_NOT_FOUND", "Address not found");
  }

  return address;
}

async function listAddresses(customerId) {
  const addresses = await Address.find({
    customerId
  }).sort({
    isDefault: -1,
    createdAt: 1,
    _id: 1
  }).lean();

  return addresses.map(present);
}

async function getAddress(customerId, id) {
  return present(
    await ownedAddress(customerId, id)
  );
}

async function clearDefault(customerId, session) {
  await Address.updateMany(
    {
      customerId,
      isDefault: true
    },
    {
      $set: {
        isDefault: false
      }
    },
    { session }
  );
}

async function createAddress(customerId, input) {
  const payload = validate(input);

  return transaction(customerId, async session => {
    const count = await Address.countDocuments({
      customerId
    }).session(session);

    if (count >= MAX_ADDRESSES) {
      fail(
        409,
        "ADDRESS_LIMIT_REACHED",
        "You can save a maximum of 10 addresses"
      );
    }

    const isDefault = count === 0 || payload.isDefault;

    if (isDefault) {
      await clearDefault(customerId, session);
    }

    const [address] = await Address.create([{
      ...payload,
      customerId,
      isDefault
    }], { session });

    return present(address);
  });
}

async function updateAddress(customerId, id, input) {
  validateId(id);

  const payload = validate(input);

  return transaction(customerId, async session => {
    const address = await ownedAddress(
      customerId, id, session
    );

    // Editing the current default cannot leave
    // the address book without a default address.
    const isDefault =
      address.isDefault || payload.isDefault;

    if (isDefault && !address.isDefault) {
      await clearDefault(customerId, session);
    }

    address.set({
      ...payload,
      isDefault
    });

    await address.save({ session });

    return present(address);
  });
}

async function setDefaultAddress(customerId, id) {
  validateId(id);

  return transaction(customerId, async session => {
    const address = await ownedAddress(
      customerId, id, session
    );

    if (!address.isDefault) {
      await clearDefault(customerId, session);

      address.isDefault = true;

      await address.save({ session });
    }

    return present(address);
  });
}

async function deleteAddress(customerId, id) {
  validateId(id);

  return transaction(customerId, async session => {
    const address = await ownedAddress(
      customerId, id, session
    );

    const wasDefault = address.isDefault;

    await Address.deleteOne({
      _id: address._id,
      customerId
    }, { session });

    if (wasDefault) {
      const replacement = await Address.findOne({
        customerId
      }).sort({
        createdAt: 1,
        _id: 1
      }).session(session);

      if (replacement) {
        replacement.isDefault = true;

        await replacement.save({ session });
      }
    }

    return {
      deleted: true,
      id
    };
  });
}

module.exports = {
  MAX_ADDRESSES,
  listAddresses,
  getAddress,
  createAddress,
  updateAddress,
  setDefaultAddress,
  deleteAddress
};

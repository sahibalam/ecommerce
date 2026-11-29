const service = require("../services/customerAddressService");

function handler(operation, status = 200) {
  return async (req, res) => {
    try {
      const data = await operation(req);

      return res.status(status).json({
        success: true,
        data
      });

    } catch (error) {
      const allowed = [400, 401, 404, 409, 503];

      const statusCode = allowed.includes(error.statusCode)
        ? error.statusCode
        : error.code === 11000 ? 409 : 500;

      if (statusCode === 500) {
        console.error(
          "Customer address operation failed:",
          error.name
        );
      }

      return res.status(statusCode).json({
        success: false,

        code: error.code === 11000
          ? "ADDRESS_CONFLICT"
          : statusCode === 500
            ? "ADDRESS_UNAVAILABLE"
            : error.code,

        message: error.code === 11000
          ? "Address conflict. Please refresh and try again."
          : statusCode === 500
            ? "Unable to process address request"
            : error.message
      });
    }
  };
}

exports.list = handler(async req => ({
  addresses: await service.listAddresses(
    req.customer.id
  ),
  maxAddresses: service.MAX_ADDRESSES
}));

exports.get = handler(async req => ({
  address: await service.getAddress(
    req.customer.id,
    req.params.id
  )
}));

exports.create = handler(async req => ({
  address: await service.createAddress(
    req.customer.id,
    req.body
  )
}), 201);

exports.update = handler(async req => ({
  address: await service.updateAddress(
    req.customer.id,
    req.params.id,
    req.body
  )
}));

exports.setDefault = handler(async req => ({
  address: await service.setDefaultAddress(
    req.customer.id,
    req.params.id
  )
}));

exports.remove = handler(req =>
  service.deleteAddress(
    req.customer.id,
    req.params.id
  )
);

const service = require("../services/productVariantService");

const validation = require("../validators/productValidation");

const {
  readOptionalProductVersion
} = require("../utils/productVersion");

const {
  handler
} = require("./adminProductController");

function getProductId(req) {
  return validation.parse(
    validation.objectId,
    req.params.id
  );
}

function getVariantId(req) {
  return validation.parse(
    validation.objectId,
    req.params.variantId
  );
}

function requireEmptyBody(req) {
  validation.parse(
    validation.emptyBody,
    req.body ?? {}
  );
}

function success(res, data, status = 200) {
  return res.status(status).json({
    success: true,
    data
  });
}

module.exports = {
  list: handler(async (req, res) => {
    const data = await service.list(
      getProductId(req)
    );

    return success(res, data);
  }),

  convert: handler(async (req, res) => {
    requireEmptyBody(req);

    const data = await service.convertToVariable(
      getProductId(req),
      readOptionalProductVersion(req)
    );

    return success(res, data);
  }),

  create: handler(async (req, res) => {
    const data = await service.create(
      getProductId(req),
      req.body,
      readOptionalProductVersion(req),
      req.admin.id ?? req.admin._id
    );

    return success(res, data, 201);
  }),

  update: handler(async (req, res) => {
    const data = await service.update(
      getProductId(req),
      getVariantId(req),
      req.body,
      readOptionalProductVersion(req)
    );

    return success(res, data);
  }),

  remove: handler(async (req, res) => {
    requireEmptyBody(req);

    const data = await service.remove(
      getProductId(req),
      getVariantId(req),
      readOptionalProductVersion(req)
    );

    return success(res, data);
  })
};

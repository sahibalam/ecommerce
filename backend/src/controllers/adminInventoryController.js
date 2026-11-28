const inventory = require("../services/inventoryService");

const summary = require(
  "../services/inventorySummaryService"
);

const validation = require(
  "../validators/productValidation"
);

const {
  movementQuery
} = require("../validators/inventoryQueryValidation");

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

function success(res, data) {
  return res.status(200).json({
    success: true,
    data
  });
}

module.exports = {
  summary: handler(async (req, res) => {
    const data = await summary.getSummary(
      getProductId(req)
    );

    return success(res, data);
  }),

  adjust: handler(async (req, res) => {
    const data = await inventory.adjust(
      getProductId(req),
      req.body,
      readOptionalProductVersion(req),
      req.admin.id ?? req.admin._id
    );

    return success(res, data);
  }),

  movements: handler(async (req, res) => {
    const options = validation.parse(
      movementQuery,
      req.query
    );

    const data = await inventory.listMovements(
      getProductId(req),
      options
    );

    return success(res, data);
  })
};

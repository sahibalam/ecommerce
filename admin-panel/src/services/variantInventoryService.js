import apiClient from "../api/apiClient.js";

import {
  createVariantInventoryApi
} from "./variantInventoryApi.js";

const service = createVariantInventoryApi(apiClient);

export const {
  listVariants,
  convertToVariable,
  createVariant,
  updateVariant,
  deleteVariant,
  getInventory,
  adjustInventory,
  listMovements
} = service;

export default service;

import apiClient from "../api/apiClient";
import { createProductApi } from "./productApi";

const productService = createProductApi(apiClient);

export const {
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  publishProduct,
  unpublishProduct,
  archiveProduct,
  listProductImages,
  requestImageUpload,
  confirmImageUpload,
  updateProductImage,
  reorderProductImages,
  deleteProductImage
} = productService;

export default productService;

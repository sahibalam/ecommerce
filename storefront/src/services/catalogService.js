import apiClient from "../api/apiClient";
import { createCatalogApi } from "../api/catalogApi";

const catalogService = createCatalogApi(apiClient);

export default catalogService;

import axios from "axios";
import env from "../config/env";

const apiClient = axios.create({
  baseURL: `${env.API_BASE_URL}/storefront`,
  timeout: 20000,
  withCredentials: false,
  headers: {
    Accept: "application/json"
  }
});

export default apiClient;

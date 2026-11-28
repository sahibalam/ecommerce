import axios from "axios";
import env from "../config/env";
import { createSessionRefresh } from "./sessionRefresh";

const options = {
  baseURL: env.API_BASE_URL,

  timeout: 30000,

  withCredentials: true,

  headers: {
    "Content-Type": "application/json",
    Accept: "application/json"
  }
};

const apiClient = axios.create(options);

// Separate client prevents recursive refresh requests.
const refreshClient = axios.create(options);

export const sessionRefresh = createSessionRefresh(
  apiClient,
  refreshClient
);

export default apiClient;

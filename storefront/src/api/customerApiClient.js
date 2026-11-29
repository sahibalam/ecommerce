import axios from "axios";
import env from "../config/env";
import {
  createSessionRefresh
} from "./customerSessionRefresh";

const options = {
  baseURL: env.API_BASE_URL,
  timeout: 30000,
  withCredentials: true,
  headers: {
    Accept: "application/json",
    "Content-Type": "application/json"
  }
};

const customerApiClient = axios.create(options);
const refreshClient = axios.create(options);

export const customerSessionRefresh =
  createSessionRefresh(
    customerApiClient,
    refreshClient
  );

export default customerApiClient;

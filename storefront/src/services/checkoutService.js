import axios from "axios";

import env from "../config/env";

import customerClient from
  "../api/customerApiClient";

const guestClient = axios.create({
  baseURL: env.API_BASE_URL,
  timeout: 30000,
  withCredentials: false,
  headers: {
    Accept: "application/json",
    "Content-Type": "application/json"
  }
});

function unwrap(response, creating) {
  const value = response.data?.data?.checkout;

  if (
    response.data?.success !== true ||
    !value ||
    value.currency !== "INR" ||
    !Number.isSafeInteger(value.subtotal) ||
    value.subtotal <= 0 ||
    !Number.isSafeInteger(value.shippingCharge) ||
    value.shippingCharge < 0 ||
    !Number.isSafeInteger(value.totalPayable) ||
    value.totalPayable !==
      value.subtotal + value.shippingCharge ||
    !Number.isFinite(Date.parse(value.expiresAt)) ||
    !value.cart?.canCheckout ||
    !Array.isArray(value.cart.items) ||
    value.cart.subtotal !== value.subtotal
  ) {
    throw new Error("Invalid checkout response.");
  }

  if (
    creating &&
    !/^[a-f0-9]{64}$/.test(value.token || "")
  ) {
    throw new Error("Invalid checkout session.");
  }

  return value;
}

export async function createCheckout(
  customer,
  input
) {
  const client = customer
    ? customerClient
    : guestClient;

  const path = customer
    ? "/customer/checkout"
    : "/guest/checkout";

  return unwrap(
    await client.post(path, input),
    true
  );
}

export async function validateCheckout(
  customer,
  token
) {
  const client = customer
    ? customerClient
    : guestClient;

  const path = customer
    ? "/customer/checkout/validate"
    : "/guest/checkout/validate";

  return unwrap(
    await client.post(path, { token }),
    false
  );
}

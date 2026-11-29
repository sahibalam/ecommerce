import { INDIAN_STATES } from "../constants/indianStates.js";

export const MAX_ADDRESSES = 10;

export function emptyAddress(customer = {}) {
  return {
    label: "Home",
    recipientName: [
      customer.firstName,
      customer.lastName
    ].filter(Boolean).join(" "),
    phoneNumber: customer.phoneNumber || "",
    alternatePhoneNumber: "",
    addressLine1: "",
    addressLine2: "",
    landmark: "",
    city: "",
    state: "",
    pincode: "",
    country: "India",
    isDefault: false
  };
}

export function normalizeMobile(value, optional = false) {
  let phone = String(value ?? "")
    .trim()
    .replace(/[\s-]/g, "");

  if (!phone && optional) return "";

  if (/^[6-9]\d{9}$/.test(phone)) {
    phone = `+91${phone}`;
  }

  if (!/^\+91[6-9]\d{9}$/.test(phone)) {
    throw new Error(
      "Enter a valid 10-digit Indian mobile number."
    );
  }

  return phone;
}

function text(value, label, max, required = true) {
  const result = String(value ?? "").trim();

  if (required && !result) {
    throw new Error(`${label} is required.`);
  }

  if (result.length > max) {
    throw new Error(`${label} is too long.`);
  }

  return result;
}

export function validateAddress(input) {
  if (!["Home", "Office", "Other"].includes(input.label)) {
    throw new Error("Select a valid address type.");
  }

  if (!INDIAN_STATES.includes(input.state)) {
    throw new Error("Select your state or union territory.");
  }

  const pincode = String(input.pincode ?? "").trim();

  if (!/^[1-9]\d{5}$/.test(pincode)) {
    throw new Error("Enter a valid six-digit PIN code.");
  }

  return {
    label: input.label,
    recipientName: text(
      input.recipientName, "Recipient name", 100
    ),
    phoneNumber: normalizeMobile(input.phoneNumber),
    alternatePhoneNumber: normalizeMobile(
      input.alternatePhoneNumber, true
    ),
    addressLine1: text(
      input.addressLine1, "House or building", 200
    ),
    addressLine2: text(
      input.addressLine2, "Street or locality", 200
    ),
    landmark: text(
      input.landmark, "Landmark", 150, false
    ),
    city: text(input.city, "City", 100),
    state: input.state,
    pincode,
    country: "India",
    isDefault: input.isDefault === true
  };
}

export function addressFormValues(address) {
  return Object.fromEntries(
    Object.keys(emptyAddress()).map(key => [
      key,
      address[key] ?? emptyAddress()[key]
    ])
  );
}

export function addressError(error) {
  const status = error.response?.status;
  const code = error.response?.data?.code;

  if (code === "ADDRESS_LIMIT_REACHED") {
    return "You can save a maximum of 10 addresses.";
  }

  if (status === 404) {
    return "This address no longer exists. Refresh the address book.";
  }

  if (status === 409) {
    return "Address conflict. Refresh and try again.";
  }

  if (status === 401) {
    return "Your session has expired. Please sign in again.";
  }

  if (status === 403) {
    return "This request is not permitted.";
  }

  if (status === 400) {
    return "Please check your delivery address details.";
  }

  if (status >= 500 || error.request && !error.response) {
    return "Unable to confirm the request. Refresh your addresses before retrying.";
  }

  return error.response
    ? "Unable to complete the address request."
    : error.message || "Something went wrong.";
}

export function validatePassword(password) {
  if (typeof password !== "string" ||
      password.length < 12) {
    throw new Error(
      "Password must contain at least 12 characters."
    );
  }

  if (new TextEncoder().encode(password).length > 72) {
    throw new Error("Password is too long.");
  }

  return password;
}

export function validateRegistration(input) {
  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  const username = input.username.trim().toLowerCase();
  const email = input.email.trim().toLowerCase();
  const phoneNumber = input.phoneNumber.trim();

  if (!firstName || firstName.length > 80 ||
      lastName.length > 80) {
    throw new Error("Please enter a valid name.");
  }

  if (!/^[a-z0-9._-]{3,50}$/.test(username)) {
    throw new Error(
      "Username must contain 3–50 letters, numbers, dots, underscores or hyphens."
    );
  }

  if (email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Please enter a valid email address.");
  }

  if (phoneNumber &&
      !/^\+[1-9]\d{7,14}$/.test(phoneNumber)) {
    throw new Error(
      "Enter a phone number with its country code."
    );
  }

  validatePassword(input.password);

  if (input.password !== input.confirmPassword) {
    throw new Error("Passwords do not match.");
  }

  return {
    firstName,
    lastName,
    username,
    email,
    phoneNumber,
    crmConsent: input.crmConsent === true,
    marketingConsent:
      input.crmConsent === true &&
      input.marketingConsent === true,
    password: input.password,
    confirmPassword: input.confirmPassword
  };
}

export function validatePasswordChange(input) {
  if (!input.currentPassword) {
    throw new Error("Enter your current password.");
  }

  validatePassword(input.newPassword);

  if (input.newPassword !== input.confirmPassword) {
    throw new Error("Passwords do not match.");
  }

  if (input.currentPassword === input.newPassword) {
    throw new Error(
      "New password must differ from your current password."
    );
  }

  return {
    currentPassword: input.currentPassword,
    newPassword: input.newPassword,
    confirmPassword: input.confirmPassword
  };
}

export function customerAuthError(error) {
  const status = error.response?.status;

  if (status === 429) {
    return "Too many attempts. Please try again later.";
  }

  if (status === 409) {
    return "Unable to register with these account details.";
  }

  if (status === 401) {
    return "Unable to authenticate. Check your credentials or sign in again.";
  }

  if (status >= 500 || error.request && !error.response) {
    return "Account service is temporarily unavailable.";
  }

  if (status === 403) {
    return "This account request is not permitted.";
  }

  if (status === 400) {
    return "Please check your account details.";
  }

  return error.response
    ? "Unable to complete the request."
    : error.message || "Something went wrong.";
}

export function safeAccountDestination(value) {
  if (typeof value !== "string") {
    return "/account";
  }

  const allowedPaths = [
    "/account",
    "/account/security",
    "/account/addresses",
    "/account/orders"
  ];

  if (allowedPaths.includes(value)) {
    return value;
  }

  if (
    value.length === 40 &&
    /^\/account\/orders\/[a-f0-9]{24}$/i.test(value) &&
    value.startsWith("/account/orders/")
  ) {
    return value;
  }

  return "/account";
}

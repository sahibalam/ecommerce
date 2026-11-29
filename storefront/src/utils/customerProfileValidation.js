export function validateCustomerProfile(input) {
  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  const phoneNumber = input.phoneNumber.trim();

  if (!firstName || firstName.length > 80) {
    throw new Error("Please enter a valid first name.");
  }

  if (lastName.length > 80) {
    throw new Error("Last name is too long.");
  }

  if (
    phoneNumber &&
    !/^\+[1-9]\d{7,14}$/.test(phoneNumber)
  ) {
    throw new Error(
      "Enter a phone number with its country code."
    );
  }

  return {
    firstName,
    lastName,
    phoneNumber
  };
}

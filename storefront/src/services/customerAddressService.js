import client from "../api/customerApiClient";

const BASE = "/customer/addresses";

function validId(id) {
  if (typeof id !== "string" || !/^[a-f0-9]{24}$/i.test(id)) {
    throw new Error("Invalid address ID.");
  }

  return id;
}

function unwrap(response) {
  if (
    response.data?.success !== true ||
    !response.data.data
  ) {
    throw new Error("Invalid address service response.");
  }

  return response.data.data;
}

function readAddress(address) {
  if (!address || typeof address !== "object") {
    throw new Error("Invalid address response.");
  }

  validId(address.id);

  const fields = [
    "label", "recipientName", "phoneNumber",
    "alternatePhoneNumber", "addressLine1",
    "addressLine2", "landmark", "city",
    "state", "pincode", "country"
  ];

  for (const field of fields) {
    if (typeof address[field] !== "string") {
      throw new Error("Invalid address response.");
    }
  }

  if (
    typeof address.isDefault !== "boolean" ||
    address.country !== "India" ||
    !["Home", "Office", "Other"].includes(address.label)
  ) {
    throw new Error("Invalid address response.");
  }

  return {
    id: address.id,
    ...Object.fromEntries(
      fields.map(field => [field, address[field]])
    ),
    isDefault: address.isDefault
  };
}

export async function listAddresses(signal) {
  const data = unwrap(
    await client.get(BASE, { signal })
  );

  if (
    !Array.isArray(data.addresses) ||
    data.maxAddresses !== 10 ||
    data.addresses.length > data.maxAddresses
  ) {
    throw new Error("Invalid address list.");
  }

  const addresses = data.addresses.map(readAddress);

  if (
    new Set(addresses.map(item => item.id)).size !==
    addresses.length
  ) {
    throw new Error("Duplicate address response.");
  }

  if (
    addresses.filter(item => item.isDefault).length !==
    (addresses.length ? 1 : 0)
  ) {
    throw new Error("Invalid default address response.");
  }

  return {
    addresses,
    maxAddresses: data.maxAddresses
  };
}

export async function createAddress(payload) {
  return readAddress(
    unwrap(await client.post(BASE, payload)).address
  );
}

export async function updateAddress(id, payload) {
  return readAddress(
    unwrap(await client.patch(
      `${BASE}/${validId(id)}`, payload
    )).address
  );
}

export async function setDefaultAddress(id) {
  return readAddress(
    unwrap(await client.patch(
      `${BASE}/${validId(id)}/default`, {}
    )).address
  );
}

export async function deleteAddress(id) {
  const data = unwrap(await client.delete(
    `${BASE}/${validId(id)}`,
    { data: {} }
  ));

  if (data.deleted !== true || data.id !== id) {
    throw new Error("Unable to confirm address deletion.");
  }

  return data;
}

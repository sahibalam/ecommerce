"use strict";

const net = require("node:net");
const dns = require("node:dns").promises;

function securityError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function isPublicIPv4(address) {
  if (net.isIP(address) !== 4) return false;

  const [a, b, c] = address.split(".").map(Number);

  if (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 192 && b === 0 && c === 2) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113)
  ) {
    return false;
  }

  return true;
}

function validateEndpoint(input) {
  if (
    typeof input !== "string" ||
    input.length < 12 ||
    input.length > 500 ||
    !input.startsWith("https://") ||
    /[\s\\\x00-\x1f\x7f]/.test(input) ||
    /[?#%]/.test(input)
  ) {
    throw securityError("INVALID_ENDPOINT");
  }

  let url;

  try {
    url = new URL(input);
  } catch {
    throw securityError("INVALID_ENDPOINT");
  }

  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    url.search ||
    url.hash
  ) {
    throw securityError("UNSAFE_ENDPOINT");
  }

  const hostname = url.hostname.toLowerCase();

  if (
    net.isIP(hostname) ||
    hostname.startsWith("[") ||
    hostname.endsWith(".") ||
    hostname.length > 253 ||
    !hostname.includes(".") ||
    !hostname.split(".").every(label =>
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
        .test(label)
    )
  ) {
    throw securityError("INVALID_ENDPOINT_HOST");
  }

  const blockedSuffixes = [
    "localhost",
    "local",
    "internal",
    "lan",
    "home",
    "corp",
    "test",
    "invalid",
    "example",
    "onion",
    "arpa"
  ];

  if (
    blockedSuffixes.some(suffix =>
      hostname === suffix ||
      hostname.endsWith("." + suffix)
    )
  ) {
    throw securityError("BLOCKED_ENDPOINT_HOST");
  }

  const authority = input
    .slice("https://".length)
    .split("/")[0];

  if (
    authority.toLowerCase() !== hostname &&
    authority.toLowerCase() !== hostname + ":443"
  ) {
    throw securityError("INVALID_ENDPOINT_AUTHORITY");
  }

  if (
    !/^\/[A-Za-z0-9._~/-]*$/.test(url.pathname) ||
    /(?:^|\/)\.{1,2}(?:\/|$)/.test(
      input.slice("https://".length + authority.length)
    ) ||
    url.pathname.includes("//")
  ) {
    throw securityError("INVALID_ENDPOINT_PATH");
  }

  return Object.freeze({
    url: url.href,
    hostname,
    pathname: url.pathname
  });
}

async function resolvePublicEndpoint(
  input,
  {
    lookup = dns.lookup,
    timeoutMs = 3000
  } = {}
) {
  const endpoint = validateEndpoint(input);

  if (
    !Number.isInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 5000
  ) {
    throw securityError("INVALID_DNS_TIMEOUT");
  }

  let timer;
  let records;

  try {
    records = await Promise.race([
      Promise.resolve().then(() =>
        lookup(endpoint.hostname, {
          all: true,
          family: 4,
          verbatim: true
        })
      ),
      new Promise((_, reject) => {
        timer = setTimeout(() =>
          reject(securityError("DNS_TIMEOUT")),
          timeoutMs
        );
      })
    ]);
  } catch {
    throw securityError("ENDPOINT_DNS_FAILED");
  } finally {
    clearTimeout(timer);
  }

  if (
    !Array.isArray(records) ||
    records.length === 0 ||
    records.length > 32
  ) {
    throw securityError("INVALID_DNS_RESPONSE");
  }

  for (const record of records) {
    if (
      record?.family !== 4 ||
      !isPublicIPv4(record.address)
    ) {
      throw securityError("UNSAFE_DNS_ADDRESS");
    }
  }

  const addresses = Object.freeze([
    ...new Set(records.map(record => record.address))
  ]);

  return Object.freeze({
    ...endpoint,
    addresses,
    address: addresses[0],
    family: 4
  });
}

module.exports = {
  validateEndpoint,
  isPublicIPv4,
  resolvePublicEndpoint
};

"use strict";

const MAX_BODY_BYTES = 8 * 1024;

function trackingRequestGuard(req, res, next) {
  res.set("Cache-Control", "no-store");

  const deny = (status, code) =>
    res.status(status).json({
      success: false,
      authorized: false,
      code
    });

  if (req.method !== "POST") {
    res.set("Allow", "POST");

    return deny(405, "METHOD_NOT_ALLOWED");
  }

  const contentType = req.get("Content-Type");

  if (
    typeof contentType !== "string" ||
    !/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?\s*$/i
      .test(contentType.trim())
  ) {
    return deny(415, "INVALID_CONTENT_TYPE");
  }

  const encoding = req.get("Content-Encoding");

  if (
    encoding !== undefined &&
    String(encoding).trim().toLowerCase() !== "identity"
  ) {
    return deny(415, "UNSUPPORTED_CONTENT_ENCODING");
  }

  const length = req.get("Content-Length");

  if (length !== undefined) {
    if (!/^[0-9]+$/.test(length)) {
      return deny(400, "INVALID_CONTENT_LENGTH");
    }

    const bytes = Number(length);

    if (
      !Number.isSafeInteger(bytes) ||
      bytes > MAX_BODY_BYTES
    ) {
      return deny(413, "TRACKING_BODY_TOO_LARGE");
    }
  }

  return next();
}

module.exports = trackingRequestGuard;
module.exports.MAX_BODY_BYTES = MAX_BODY_BYTES;

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  objectId,
  uploadRequest,
  confirmRequest,
  parse
} = require("../../src/validators/productImageValidation");

const id = "507f1f77bcf86cd799439011";

const valid = {
  contentType: "image/png",
  size: 1000
};

for (const contentType of [
  "image/jpeg",
  "image/png",
  "image/webp"
]) {
  test(`Accept ${contentType}`, () => {
    assert.equal(
      parse(uploadRequest, {
        ...valid,
        contentType
      }).contentType,
      contentType
    );
  });
}

for (const size of [
  0,
  -1,
  1.5,
  5242881,
  "1000",
  null
]) {
  test(`Reject invalid size ${size}`, () => {
    assert.throws(() =>
      parse(uploadRequest, {
        ...valid,
        size
      })
    );
  });
}

test("Accept exact maximum image size", () => {
  assert.equal(
    parse(uploadRequest, {
      ...valid,
      size: 5242880
    }).size,
    5242880
  );
});

for (const contentType of [
  "image/svg+xml",
  "image/gif",
  "application/pdf"
]) {
  test(`Reject ${contentType}`, () => {
    assert.throws(() =>
      parse(uploadRequest, {
        ...valid,
        contentType
      })
    );
  });
}

for (const field of [
  "key",
  "bucket",
  "adminId",
  "productId",
  "status",
  "isPrimary",
  "finalKey"
]) {
  test(`Reject client-controlled ${field}`, () => {
    assert.throws(() =>
      parse(uploadRequest, {
        ...valid,
        [field]: "unauthorized"
      })
    );
  });
}

test("Valid upload confirmation", () => {
  const result = parse(confirmRequest, {
    uploadId: id,
    altText: " Product image "
  });

  assert.equal(result.uploadId, id);
  assert.equal(result.altText, "Product image");
});

test("Optional alt text", () => {
  assert.equal(
    parse(confirmRequest, {
      uploadId: id
    }).altText,
    ""
  );
});

test("Reject invalid upload ID", () => {
  assert.throws(() =>
    parse(confirmRequest, {
      uploadId: "invalid"
    })
  );
});

test("Reject oversized alt text", () => {
  assert.throws(() =>
    parse(confirmRequest, {
      uploadId: id,
      altText: "x".repeat(201)
    })
  );
});

test("Reject arbitrary final storage key", () => {
  assert.throws(() =>
    parse(confirmRequest, {
      uploadId: id,
      finalKey: "products/unauthorized.webp"
    })
  );
});

test("Reject client-controlled primary flag", () => {
  assert.throws(() =>
    parse(confirmRequest, {
      uploadId: id,
      isPrimary: true
    })
  );
});

test("Normalize uppercase ObjectId", () => {
  assert.equal(
    parse(objectId, id.toUpperCase()),
    id
  );
});

test("Reject invalid product ID", () => {
  assert.throws(() =>
    parse(objectId, "invalid")
  );
});

import test from "node:test";
import assert from "node:assert/strict";

import {
  MAX_IMAGE_BYTES,
  validateImageFile,
  validateUploadPermission,
  uploadToS3,
  createImageUploader
} from "../src/services/productImageUpload.js";

const productId = "507f1f77bcf86cd799439011";
const imageId = "507f1f77bcf86cd799439012";

const file = new File(
  ["test image bytes"],
  "serum.png",
  { type: "image/png" }
);

function permission() {
  return {
    uploadId: imageId,
    url: "https://example-bucket.s3.ap-south-1.amazonaws.com/",
    fields: {
      key: `uploads/pending/${productId}/${imageId}`,
      "Content-Type": "image/png",
      Policy: "test-policy",
      "X-Amz-Signature": "test-signature"
    }
  };
}

for (const type of [
  "image/jpeg",
  "image/png",
  "image/webp"
]) {
  test(`Accept ${type}`, () => {
    assert.equal(
      validateImageFile(
        new File(["bytes"], "image", { type })
      ),
      ""
    );
  });
}

test("Reject missing file", () => {
  assert.ok(validateImageFile(null));
});

test("Reject unsupported image type", () => {
  assert.ok(
    validateImageFile(
      new File(["bytes"], "image.gif", {
        type: "image/gif"
      })
    )
  );
});

test("Reject empty file", () => {
  assert.ok(
    validateImageFile(
      new File([], "empty.png", {
        type: "image/png"
      })
    )
  );
});

test("Accept exactly 5 MB", () => {
  assert.equal(
    validateImageFile(
      new File(
        [new Uint8Array(MAX_IMAGE_BYTES)],
        "image.png",
        { type: "image/png" }
      )
    ),
    ""
  );
});

test("Reject oversized image", () => {
  assert.ok(
    validateImageFile(
      new File(
        [new Uint8Array(MAX_IMAGE_BYTES + 1)],
        "image.png",
        { type: "image/png" }
      )
    )
  );
});

test("Accept valid S3 permission", () => {
  assert.doesNotThrow(() =>
    validateUploadPermission(
      permission(), productId, file
    )
  );
});

for (const url of [
  "http://example-bucket.s3.amazonaws.com/",
  "https://example.com/",
  "https://s3.amazonaws.com.evil.example/",
  "https://user@s3.amazonaws.com/",
  "https://s3.amazonaws.com:8443/",
  "https://s3.amazonaws.com/?redirect=true"
]) {
  test(`Reject unsafe destination: ${url}`, () => {
    assert.throws(() =>
      validateUploadPermission(
        { ...permission(), url },
        productId,
        file
      )
    );
  });
}

test("Reject cross-product pending key", () => {
  const input = permission();

  input.fields.key =
    `uploads/pending/${imageId}/${imageId}`;

  assert.throws(() =>
    validateUploadPermission(
      input, productId, file
    )
  );
});

test("Reject content type mismatch", () => {
  const input = permission();

  input.fields["Content-Type"] = "image/jpeg";

  assert.throws(() =>
    validateUploadPermission(
      input, productId, file
    )
  );
});

test("Reject missing signature", () => {
  const input = permission();

  delete input.fields["X-Amz-Signature"];

  assert.throws(() =>
    validateUploadPermission(
      input, productId, file
    )
  );
});

test("Reject redirect form field", () => {
  const input = permission();

  input.fields.success_action_redirect =
    "https://example.com";

  assert.throws(() =>
    validateUploadPermission(
      input, productId, file
    )
  );
});

test("Direct S3 upload omits credentials", async () => {
  const result = await uploadToS3({
    permission: permission(),
    productId,
    file,
    fetchImpl: async (url, options) => {
      assert.equal(url, permission().url);
      assert.equal(options.method, "POST");
      assert.equal(options.credentials, "omit");
      assert.equal(options.redirect, "error");
      assert.equal(options.headers, undefined);

      assert.ok(options.body instanceof FormData);

      assert.equal(
        Array.from(options.body.keys()).at(-1),
        "file"
      );

      assert.equal(
        options.body.get("file").name,
        file.name
      );

      return { ok: true, status: 204 };
    }
  });

  assert.deepEqual(result, { uploaded: true });
});

test("Reject failed storage response", async () => {
  await assert.rejects(
    uploadToS3({
      permission: permission(),
      productId,
      file,
      fetchImpl: async () => ({
        ok: false,
        status: 403
      })
    }),
    /Image storage upload failed/
  );
});

test("Complete three-stage image workflow", async () => {
  const stages = [];
  const calls = [];

  const upload = createImageUploader(
    {
      requestImageUpload: async (id, payload) => {
        calls.push("request");

        assert.equal(id, productId);
        assert.equal(payload.size, file.size);
        assert.equal(payload.contentType, file.type);

        return permission();
      },

      confirmImageUpload: async (id, payload) => {
        calls.push("confirm");

        assert.equal(id, productId);
        assert.equal(payload.uploadId, imageId);
        assert.equal(payload.altText, "Serum");

        return { image: { _id: imageId } };
      }
    },
    async () => {
      calls.push("storage");
    }
  );

  const result = await upload({
    productId,
    file,
    altText: " Serum ",
    onStage: stage => stages.push(stage)
  });

  assert.deepEqual(calls, [
    "request",
    "storage",
    "confirm"
  ]);

  assert.deepEqual(stages, [
    "requesting",
    "uploading",
    "verifying",
    "completed"
  ]);

  assert.equal(result.image._id, imageId);
});

test("Storage failure prevents confirmation", async () => {
  let confirmed = false;

  const upload = createImageUploader(
    {
      requestImageUpload: async () => permission(),

      confirmImageUpload: async () => {
        confirmed = true;
      }
    },
    async () => {
      throw new Error("Storage failed");
    }
  );

  await assert.rejects(
    upload({ productId, file }),
    /Storage failed/
  );

  assert.equal(confirmed, false);
});

test("Confirmation failure retains upload ID", async () => {
  const upload = createImageUploader(
    {
      requestImageUpload: async () => permission(),

      confirmImageUpload: async () => {
        throw new Error("Network unavailable");
      }
    },
    async () => {}
  );

  await assert.rejects(
    upload({ productId, file }),
    error =>
      error.uploadId === imageId &&
      error.stage === "verifying"
  );
});

test("Reject oversized alt text before request", async () => {
  const upload = createImageUploader({});

  await assert.rejects(
    upload({
      productId,
      file,
      altText: "a".repeat(201)
    }),
    /alt text/
  );
});

test("Abort before requesting permission", async () => {
  const controller = new AbortController();

  controller.abort();

  const upload = createImageUploader({});

  await assert.rejects(
    upload({
      productId,
      file,
      signal: controller.signal
    }),
    { name: "AbortError" }
  );
});

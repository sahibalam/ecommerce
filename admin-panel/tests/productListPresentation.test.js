import test from "node:test";
import assert from "node:assert/strict";

import {
  validateProductCounts,
  getThumbnailUrl,
  getThumbnailRefreshDelay
} from "../src/utils/productListPresentation.js";

const signed =
  "https://example-bucket.s3.ap-south-1.amazonaws.com/" +
  "products/example.webp" +
  "?X-Amz-Signature=test&X-Amz-Expires=600";

function thumbnail(previewUrl = signed, expiresIn = 600) {
  return { previewUrl, expiresIn };
}

test("Valid product counts", () => {
  const counts = {
    total: 10,
    draft: 3,
    published: 5,
    archived: 2
  };

  assert.equal(validateProductCounts(counts), counts);
});

test("Zero product counts", () => {
  assert.ok(validateProductCounts({
    total: 0,
    draft: 0,
    published: 0,
    archived: 0
  }));
});

test("Reject inconsistent product counts", () => {
  assert.equal(validateProductCounts({
    total: 10,
    draft: 1,
    published: 1,
    archived: 1
  }), null);
});

test("Reject negative product counts", () => {
  assert.equal(validateProductCounts({
    total: 0,
    draft: -1,
    published: 1,
    archived: 0
  }), null);
});

test("Reject missing counts", () => {
  assert.equal(validateProductCounts(null), null);
});

test("Accept signed HTTPS S3 thumbnail", () => {
  assert.equal(getThumbnailUrl(thumbnail()), signed);
});

test("Reject HTTP thumbnail", () => {
  assert.equal(
    getThumbnailUrl(thumbnail(
      signed.replace("https:", "http:")
    )),
    null
  );
});

test("Reject external image host", () => {
  assert.equal(
    getThumbnailUrl(thumbnail(
      "https://example.com/image.webp"
    )),
    null
  );
});

test("Reject deceptive S3 hostname", () => {
  assert.equal(
    getThumbnailUrl(thumbnail(
      signed.replace(
        "amazonaws.com",
        "amazonaws.com.example.com"
      )
    )),
    null
  );
});

test("Reject unsigned S3 URL", () => {
  assert.equal(
    getThumbnailUrl(thumbnail(signed.split("?")[0])),
    null
  );
});

test("Reject URL containing credentials", () => {
  assert.equal(
    getThumbnailUrl(thumbnail(
      signed.replace("https://", "https://user@")
    )),
    null
  );
});

test("Reject invalid expiry", () => {
  assert.equal(
    getThumbnailUrl(thumbnail(signed, 0)),
    null
  );
});

test("Missing thumbnail returns null", () => {
  assert.equal(getThumbnailUrl(null), null);
});

test("Refresh at 80 percent of expiry", () => {
  assert.equal(
    getThumbnailRefreshDelay([
      { thumbnail: thumbnail() }
    ]),
    480000
  );
});

test("Use shortest thumbnail expiry", () => {
  assert.equal(
    getThumbnailRefreshDelay([
      { thumbnail: thumbnail(signed, 600) },
      { thumbnail: thumbnail(signed, 300) }
    ]),
    240000
  );
});

test("No refresh timer for missing thumbnails", () => {
  assert.equal(
    getThumbnailRefreshDelay([
      { thumbnail: null }
    ]),
    null
  );
});

test("Bound maximum refresh interval", () => {
  assert.equal(
    getThumbnailRefreshDelay([
      { thumbnail: thumbnail(signed, 3600) }
    ]),
    600000
  );
});

const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const Category = require("../../src/models/Category");
const Collection = require("../../src/models/Collection");

for (const Model of [Category, Collection]) {
  const label = Model.modelName;

  test(`${label}: valid document and defaults`, async () => {
    const document = new Model({
      name: "  Skincare  ",
      slug: "SKINCARE"
    });

    await document.validate();
    assert.equal(document.name, "Skincare");
    assert.equal(document.slug, "skincare");
    assert.equal(document.isActive, true);
    assert.equal(document.displayOrder, 0);
    assert.equal(document.image, null);
  });

  test(`${label}: name is required`, async () => {
    const document = new Model({
      slug: "skincare"
    });

    await assert.rejects(
      document.validate(),
      error => Boolean(error.errors.name)
    );
  });

  test(`${label}: slug is required`, async () => {
    const document = new Model({
      name: "Skincare"
    });

    await assert.rejects(
      document.validate(),
      error => Boolean(error.errors.slug)
    );
  });

  test(`${label}: invalid slug rejected`, async () => {
    const document = new Model({
      name: "Skincare",
      slug: "skin care!"
    });

    await assert.rejects(
      document.validate(),
      error => Boolean(error.errors.slug)
    );
  });

  test(`${label}: negative display order rejected`, async () => {
    const document = new Model({
      name: "Skincare",
      slug: "skincare",
      displayOrder: -1
    });

    await assert.rejects(
      document.validate(),
      error => Boolean(error.errors.displayOrder)
    );
  });

  test(`${label}: fractional display order rejected`, async () => {
    const document = new Model({
      name: "Skincare",
      slug: "skincare",
      displayOrder: 1.5
    });

    await assert.rejects(
      document.validate(),
      error => Boolean(error.errors.displayOrder)
    );
  });

  test(`${label}: SEO title length enforced`, async () => {
    const document = new Model({
      name: "Skincare",
      slug: "skincare",
      seoTitle: "a".repeat(71)
    });

    await assert.rejects(
      document.validate(),
      error => Boolean(error.errors.seoTitle)
    );
  });

  test(`${label}: SEO description length enforced`, async () => {
    const document = new Model({
      name: "Skincare",
      slug: "skincare",
      seoDescription: "a".repeat(161)
    });

    await assert.rejects(
      document.validate(),
      error => Boolean(error.errors.seoDescription)
    );
  });

  test(`${label}: valid image metadata accepted`, async () => {
    const document = new Model({
      name: "Skincare",
      slug: "skincare",
      image: {
        key: "catalog/test-image.webp",
        altText: "Skincare products"
      }
    });

    await document.validate();
  });

  test(`${label}: image requires storage key`, async () => {
    const document = new Model({
      name: "Skincare",
      slug: "skincare",
      image: {
        altText: "Skincare products"
      }
    });

    await assert.rejects(
      document.validate(),
      error => Boolean(error.errors["image.key"])
    );
  });
}

test("Category: root category has no parent", async () => {
  const document = new Category({
    name: "Skincare",
    slug: "skincare"
  });

  assert.equal(document.parentId, null);
});

test("Category: valid parent reference accepted", async () => {
  const document = new Category({
    name: "Face Serum",
    slug: "face-serum",
    parentId: new mongoose.Types.ObjectId()
  });

  await document.validate();
});

test("Category: self-parent reference rejected", async () => {
  const id = new mongoose.Types.ObjectId();

  const document = new Category({
    _id: id,
    name: "Skincare",
    slug: "skincare",
    parentId: id
  });

  await assert.rejects(
      document.validate(),
      error => Boolean(error.errors.parentId)
    );
});

test("Collection: featured defaults to false", async () => {
  const document = new Collection({
    name: "Best Sellers",
    slug: "best-sellers"
  });

  assert.equal(document.isFeatured, false);
});

test("Collection: featured can be enabled", async () => {
  const document = new Collection({
    name: "Best Sellers",
    slug: "best-sellers",
    isFeatured: true
  });

  await document.validate();
  assert.equal(document.isFeatured, true);
});

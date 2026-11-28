const Product = require("../models/Product");
const Category = require("../models/Category");
const Collection = require("../models/Collection");

const CatalogError = require("../utils/catalogError");

const {
  generateSlug
} = require("../validators/catalogValidation");

const {
  withCatalogTransaction
} = require("./catalogTransaction");

function getModel(type) {
  if (type === "categories") return Category;
  if (type === "collections") return Collection;

  throw new Error("Invalid catalog model");
}

function notFound() {
  return new CatalogError(
    404,
    "CATALOG_NOT_FOUND",
    "Catalog record not found"
  );
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function validateParent({
  id,
  parentId,
  session
}) {
  if (!parentId) return;

  if (id && String(id) === String(parentId)) {
    throw new CatalogError(
      400,
      "CATEGORY_SELF_PARENT",
      "Category cannot be its own parent"
    );
  }

  const parent = await Category
    .findById(parentId)
    .session(session);

  if (!parent) {
    throw new CatalogError(
      404,
      "PARENT_CATEGORY_NOT_FOUND",
      "Parent category does not exist"
    );
  }

  if (parent.parentId) {
    throw new CatalogError(
      400,
      "CATEGORY_DEPTH_EXCEEDED",
      "Only two category levels are supported"
    );
  }

  if (id) {
    const hasChildren = await Category
      .exists({ parentId: id })
      .session(session);

    if (hasChildren) {
      throw new CatalogError(
        409,
        "CATEGORY_HAS_CHILDREN",
        "A category with subcategories cannot become a subcategory"
      );
    }
  }
}

async function list(type, options) {
  const Model = getModel(type);

  const filter = {};

  if (options.status !== "all") {
    filter.isActive = options.status === "active";
  }

  if (options.search) {
    const expression = new RegExp(
      escapeRegex(options.search),
      "i"
    );

    filter.$or = [
      { name: expression },
      { slug: expression }
    ];
  }

  if (type === "categories" && options.parentId) {
    filter.parentId =
      options.parentId === "root"
        ? null
        : options.parentId;
  }

  if (
    type === "collections" &&
    options.featured !== undefined
  ) {
    filter.isFeatured = options.featured === "true";
  }

  const direction =
    options.sortOrder === "asc" ? 1 : -1;

  let query = Model.find(filter)
    .sort({
      [options.sortBy]: direction,
      _id: direction
    })
    .skip((options.page - 1) * options.limit)
    .limit(options.limit);

  if (type === "categories") {
    query = query.populate(
      "parentId",
      "name slug isActive"
    );
  }

  const [items, total] = await Promise.all([
    query.lean(),
    Model.countDocuments(filter)
  ]);

  return {
    items,

    pagination: {
      page: options.page,
      limit: options.limit,
      total,
      totalPages: Math.ceil(total / options.limit)
    }
  };
}

async function getById(type, id) {
  const Model = getModel(type);

  let query = Model.findById(id);

  if (type === "categories") {
    query = query.populate(
      "parentId",
      "name slug isActive"
    );
  }

  const item = await query.lean();

  if (!item) throw notFound();

  return item;
}

async function create(type, input) {
  const Model = getModel(type);

  const data = {
    ...input,
    slug: input.slug || generateSlug(input.name)
  };

  return withCatalogTransaction(async session => {
    if (type === "categories") {
      await validateParent({
        parentId: data.parentId,
        session
      });
    }

    const document = new Model(data);

    await document.save({ session });

    return document.toObject();
  });
}

async function update(type, id, input) {
  const Model = getModel(type);

  return withCatalogTransaction(async session => {
    const document = await Model
      .findById(id)
      .session(session);

    if (!document) throw notFound();

    if (
      type === "categories" &&
      Object.hasOwn(input, "parentId")
    ) {
      await validateParent({
        id,
        parentId: input.parentId,
        session
      });
    }

    document.set(input);

    await document.save({ session });

    return document.toObject();
  });
}

async function remove(type, id) {
  const Model = getModel(type);

  return withCatalogTransaction(async session => {
    const document = await Model
      .findById(id)
      .session(session);

    if (!document) throw notFound();

    if (type === "categories") {
      const hasChildren = await Category
        .exists({ parentId: id })
        .session(session);

      if (hasChildren) {
        throw new CatalogError(
          409,
          "CATEGORY_HAS_CHILDREN",
          "Remove or move subcategories before deleting this category"
        );
      }
    }

    const dependencyFilter = type === "categories"
      ? { categoryId: id }
      : { collectionIds: id };

    const hasProducts = await Product
      .exists(dependencyFilter)
      .session(session);

    if (hasProducts) {
      throw new CatalogError(
        409,
        type === "categories"
          ? "CATEGORY_HAS_PRODUCTS"
          : "COLLECTION_HAS_PRODUCTS",
        "Move or remove linked products before deleting this record"
      );
    }

    await Model.deleteOne(
      { _id: id },
      { session }
    );

    return { id };
  });
}

module.exports = {
  list,
  getById,
  create,
  update,
  remove
};

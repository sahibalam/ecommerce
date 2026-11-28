const mongoose = require("mongoose");

const Product = require("../models/Product");

const {
  assertProductVersion,
  getProductVersion
} = require("../utils/productVersion");

const Upload =
  require("../models/ProductImageUpload");

const CatalogError =
  require("../utils/catalogError");

const {
  getStorageConfig
} = require("../config/storage");

const {
  withCatalogTransaction
} = require("./catalogTransaction");

const storage = require("./storageService");

const {
  processImage
} = require("./imageProcessingService");

function fail(status, code, message) {
  return new CatalogError(
    status,
    code,
    message
  );
}

function requireStorage() {
  const config = getStorageConfig();

  if (!config.enabled) {
    throw fail(
      503,
      "STORAGE_DISABLED",
      "Image storage is unavailable"
    );
  }

  return config;
}

async function getDraft(productId, session) {
  const product = await Product
    .findById(productId)
    .session(session);

  if (!product) {
    throw fail(
      404,
      "PRODUCT_NOT_FOUND",
      "Product not found"
    );
  }

  if (product.status !== "draft") {
    throw fail(
      409,
      "PRODUCT_DRAFT_REQUIRED",
      "Only draft products can be modified"
    );
  }

  return product;
}

async function requestUpload(
  productId,
  adminId,
  input,
  expectedVersion
) {
  const config = requireStorage();

  if (input.size > config.maxImageBytes) {
    throw fail(
      400,
      "IMAGE_TOO_LARGE",
      "Image exceeds maximum upload size"
    );
  }

  const imageId =
    new mongoose.Types.ObjectId();

  const pendingKey =
    `uploads/pending/${productId}/${imageId}`;

  const finalKey =
    `products/${productId}/${imageId}.webp`;

  const upload = await withCatalogTransaction(
    async session => {
      const product =
        await getDraft(productId, session);

      if (expectedVersion !== undefined) {
        assertProductVersion(
          product,
          expectedVersion
        );
      } else {
        getProductVersion(product);
      }

      const reservations =
        await Upload.countDocuments({
          productId,

          $or: [
            {
              status: "pending",
              expiresAt: { $gt: new Date() }
            },
            {
              status: "processing"
            }
          ]
        }).session(session);

      if (
        product.images.length +
        reservations >= 10
      ) {
        throw fail(
          409,
          "PRODUCT_IMAGE_LIMIT",
          "Maximum 10 images per product"
        );
      }

      const activeUploads =
        await Upload.countDocuments({
          adminId,

          $or: [
            {
              status: "pending",
              expiresAt: { $gt: new Date() }
            },
            {
              status: "processing"
            }
          ]
        }).session(session);

      if (activeUploads >= 20) {
        throw fail(
          429,
          "IMAGE_UPLOAD_LIMIT",
          "Too many active image uploads"
        );
      }

      const document = new Upload({
        productId,
        adminId,
        imageId,
        pendingKey,
        finalKey,
        contentType: input.contentType,
        declaredSize: input.size,
        reservedProductVersion:
          getProductVersion(product),

        expiresAt: new Date(
          Date.now() +
          config.sessionExpirySeconds * 1000
        )
      });

      await document.save({ session });

      return document.toObject();
    }
  );

  try {
    const permission =
      await storage.createUploadPermission({
        pendingKey,
        contentType: input.contentType,
        declaredSize: input.size
      });

    return {
      uploadId: upload._id,
      productVersion: upload.reservedProductVersion,
      expiresAt: upload.expiresAt,
      ...permission
    };

  } catch (error) {
    await Upload.updateOne(
      {
        _id: upload._id,
        status: "pending"
      },
      {
        $set: {
          status: "failed",
          failureCode: "SIGNING_FAILED",

          purgeAt: new Date(
            Date.now() + 86400000
          )
        }
      }
    );

    throw error;
  }
}

async function confirmUpload(
  productId,
  adminId,
  input,
  expectedVersion
) {
  const config = requireStorage();

  const claim = await withCatalogTransaction(
    async session => {
      const upload = await Upload.findOne({
        _id: input.uploadId,
        productId,
        adminId
      }).session(session);

      if (!upload) {
        throw fail(
          404,
          "IMAGE_UPLOAD_NOT_FOUND",
          "Image upload session not found"
        );
      }

      if (upload.status === "completed") {
        const product = await Product
          .findById(productId)
          .session(session);

        const image =
          product?.images.id(upload.imageId);

        if (!image) {
          throw fail(
            409,
            "IMAGE_NO_LONGER_AVAILABLE",
            "Image is no longer available"
          );
        }

        return {
          completed: true,
          image: image.toObject(),
          processingProductVersion:
            upload.processingProductVersion ?? null,
          productVersion:
            upload.completedProductVersion ?? null,
          concurrentProductChange:
            upload.concurrentProductChange ||
            upload.completedProductVersion == null ||
            getProductVersion(product) !==
              upload.completedProductVersion ||
            (
              expectedVersion !== undefined &&
              expectedVersion !==
                upload.processingProductVersion
            )
        };
      }

      if (upload.status !== "pending") {
        throw fail(
          409,
          "IMAGE_UPLOAD_NOT_PENDING",
          "Image upload cannot be confirmed"
        );
      }

      if (upload.expiresAt <= new Date()) {
        throw fail(
          410,
          "IMAGE_UPLOAD_EXPIRED",
          "Image upload session has expired"
        );
      }

      const product =
        await getDraft(productId, session);

      if (product.images.length >= 10) {
        throw fail(
          409,
          "PRODUCT_IMAGE_LIMIT",
          "Maximum 10 images per product"
        );
      }

      const processingVersion =
        getProductVersion(product);

      if (expectedVersion !== undefined) {
        assertProductVersion(
          product,
          expectedVersion
        );

        if (
          upload.reservedProductVersion == null ||
          upload.reservedProductVersion !==
            expectedVersion
        ) {
          throw fail(
            409,
            "IMAGE_UPLOAD_VERSION_CONFLICT",
            "Product changed since upload was requested. Reload and request a new upload."
          );
        }
      }

      upload.processingProductVersion =
        processingVersion;

      upload.concurrentProductChange =
        upload.reservedProductVersion == null ||
        upload.reservedProductVersion !==
          processingVersion;

      upload.status = "processing";
      upload.processingStartedAt = new Date();

      // Preserve recovery information until
      // finalization has been safely completed.
      upload.cleanupRequired = true;

      await upload.save({ session });

      return {
        completed: false,
        upload: upload.toObject()
      };
    }
  );

  if (claim.completed) {
    return {
      image: claim.image,
      processingProductVersion:
        claim.processingProductVersion,
      productVersion: claim.productVersion,
      concurrentProductChange:
        claim.concurrentProductChange,
      alreadyCompleted: true
    };
  }

  const upload = claim.upload;

  let permanentWriteAttempted = false;

  try {
    const downloaded =
      await storage.downloadPendingImage({
        pendingKey: upload.pendingKey,
        contentType: upload.contentType,
        declaredSize: upload.declaredSize
      });

    const processed = await processImage(
      downloaded.buffer,
      upload.contentType,
      config.maxImageBytes
    );

    // No S3 network operations inside
    // MongoDB transaction callbacks.
    permanentWriteAttempted = true;

    await storage.saveVerifiedImage(
      upload.finalKey,
      processed
    );

    const attachment = await withCatalogTransaction(
      async session => {
        const current = await Upload.findOne({
          _id: upload._id,
          productId,
          adminId,
          status: "processing"
        }).session(session);

        if (!current) {
          throw fail(
            409,
            "IMAGE_UPLOAD_STATE_CHANGED",
            "Upload session state changed"
          );
        }

        const product =
          await getDraft(productId, session);

        if (product.images.length >= 10) {
          throw fail(
            409,
            "PRODUCT_IMAGE_LIMIT",
            "Maximum 10 images per product"
          );
        }

        const versionBeforeAttachment =
          getProductVersion(product);

        const concurrentProductChange =
          Boolean(current.concurrentProductChange) ||
          current.processingProductVersion == null ||
          versionBeforeAttachment !==
            current.processingProductVersion;

        const displayOrder =
          product.images.length
            ? Math.min(
                100000,
                Math.max(
                  ...product.images.map(
                    item => item.displayOrder
                  )
                ) + 1
              )
            : 0;

        product.images.push({
          _id: upload.imageId,
          key: upload.finalKey,
          altText: input.altText,
          displayOrder,
          isPrimary:
            !product.images.some(
              item => item.isPrimary
            )
        });

        await product.save({ session });

        current.status = "completed";
        current.completedAt = new Date();

        current.completedProductVersion =
          getProductVersion(product);

        current.concurrentProductChange =
          concurrentProductChange;

        // Pending object cleanup is still required.
        current.cleanupRequired = true;

        await current.save({ session });

        return {
          image: product.images
            .id(upload.imageId)
            .toObject(),

          processingProductVersion:
            current.processingProductVersion,

          productVersion:
            current.completedProductVersion,

          concurrentProductChange:
            current.concurrentProductChange
        };
      }
    );

    try {
      await storage.deleteStorageObject(
        upload.pendingKey
      );

      await Upload.updateOne(
        {
          _id: upload._id,
          status: "completed"
        },
        {
          $set: {
            cleanupRequired: false,

            purgeAt: new Date(
              Date.now() +
              7 * 86400000
            )
          }
        }
      );
    } catch (error) {
      // Do not undo a committed image attachment.
      // Retain cleanup information for recovery.
      console.error(
        "Pending image cleanup deferred:",
        error.name
      );
    }

    return {
      ...attachment,
      alreadyCompleted: false
    };

  } catch (error) {
    if (!permanentWriteAttempted) {
      try {
        await Upload.updateOne(
          {
            _id: upload._id,
            status: "processing"
          },
          {
            $set: {
              status: "failed",
              failureCode: "VERIFICATION_FAILED",
              cleanupRequired: true
            }
          }
        );
      } catch (updateError) {
        console.error(
          "Upload recovery record retained:",
          updateError.name
        );
      }
    }

    // If a permanent write was attempted,
    // retain the processing record.
    //
    // Do not blindly delete the final object:
    // the database commit outcome may be unknown.
    //
    // A reconciliation worker must verify
    // product references before cleanup.

    throw error;
  }
}

async function listImages(productId) {
  requireStorage();

  const product = await Product
    .findById(productId)
    .select("images __v")
    .lean();

  if (!product) {
    throw fail(
      404,
      "PRODUCT_NOT_FOUND",
      "Product not found"
    );
  }

  const images = await Promise.all(
    product.images.map(async image => ({
      ...image,

      previewUrl:
        await storage.createPreviewUrl(
          image.key
        )
    }))
  );

  return {
    images,
    productVersion: getProductVersion(product),
    previewExpiresIn:
      getStorageConfig().previewExpirySeconds
  };
}

module.exports = {
  requestUpload,
  confirmUpload,
  listImages
};

const sharp = require("sharp");

const CatalogError = require("../utils/catalogError");

const MAX_IMAGE_BYTES = 5242880;
const MAX_INPUT_PIXELS = 25000000;
const MAX_OUTPUT_DIMENSION = 2000;

const mimeFormats = Object.freeze({
  "image/jpeg": "jpeg",
  "image/png": "png",
  "image/webp": "webp"
});

function invalidImage(message) {
  return new CatalogError(
    400,
    "INVALID_PRODUCT_IMAGE",
    message
  );
}

async function processImage(
  buffer,
  declaredContentType,
  maxBytes = MAX_IMAGE_BYTES
) {
  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length === 0 ||
    buffer.length > Math.min(maxBytes, MAX_IMAGE_BYTES)
  ) {
    throw invalidImage("Invalid image file size");
  }

  if (
    !Object.hasOwn(mimeFormats, declaredContentType)
  ) {
    throw invalidImage("Unsupported image format");
  }

  try {
    const image = sharp(buffer, {
      limitInputPixels: MAX_INPUT_PIXELS,
      failOn: "warning",
      sequentialRead: true
    });

    const metadata = await image.metadata();

    if (
      metadata.format !==
      mimeFormats[declaredContentType]
    ) {
      throw invalidImage(
        "Actual image format does not match declared format"
      );
    }

    if (
      !metadata.width ||
      !metadata.height ||
      metadata.width * metadata.height >
        MAX_INPUT_PIXELS
    ) {
      throw invalidImage("Image dimensions exceed limits");
    }

    if ((metadata.pages || 1) > 1) {
      throw invalidImage(
        "Animated images are not supported"
      );
    }

    const result = await image
      .rotate()
      .resize({
        width: MAX_OUTPUT_DIMENSION,
        height: MAX_OUTPUT_DIMENSION,
        fit: "inside",
        withoutEnlargement: true
      })
      .webp({
        quality: 85,
        effort: 4
      })
      .timeout({ seconds: 15 })
      .toBuffer({ resolveWithObject: true });

    if (
      !result.data.length ||
      result.data.length > MAX_IMAGE_BYTES
    ) {
      throw invalidImage(
        "Processed image exceeds file size limit"
      );
    }

    return {
      buffer: result.data,
      contentType: "image/webp",
      extension: "webp",
      size: result.data.length,
      width: result.info.width,
      height: result.info.height
    };
  } catch (error) {
    if (error instanceof CatalogError) {
      throw error;
    }

    throw invalidImage(
      "Image could not be safely decoded"
    );
  }
}

module.exports = {
  processImage,
  MAX_IMAGE_BYTES,
  MAX_INPUT_PIXELS,
  MAX_OUTPUT_DIMENSION
};

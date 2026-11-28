export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export const ALLOWED_IMAGE_TYPES = Object.freeze([
  "image/jpeg",
  "image/png",
  "image/webp"
]);

export function validateImageFile(file) {
  if (
    !file ||
    !(file instanceof Blob) ||
    typeof file.name !== "string"
  ) {
    return "Select a valid image file.";
  }

  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return "Only JPG, PNG and WebP images are supported.";
  }

  if (file.size < 1) {
    return "The selected image is empty.";
  }

  if (file.size > MAX_IMAGE_BYTES) {
    return "Image size cannot exceed 5 MB.";
  }

  return "";
}

export function validateUploadPermission(
  permission,
  productId,
  file
) {
  if (
    typeof productId !== "string" ||
    !/^[a-f0-9]{24}$/i.test(productId)
  ) {
    throw new Error("Invalid product ID");
  }

  if (
    !permission ||
    typeof permission.url !== "string" ||
    typeof permission.uploadId !== "string" ||
    !/^[a-f0-9]{24}$/i.test(permission.uploadId) ||
    !permission.fields ||
    typeof permission.fields !== "object" ||
    Array.isArray(permission.fields)
  ) {
    throw new Error("Invalid image upload permission");
  }

  const url = new URL(permission.url);

  const awsS3Host =
    /^(?:[a-z0-9.-]+\.)?s3(?:[.-][a-z0-9-]+)?\.amazonaws\.com$/;

  if (
    url.protocol !== "https:" ||
    !awsS3Host.test(url.hostname) ||
    url.username ||
    url.password ||
    url.port ||
    url.search ||
    url.hash
  ) {
    throw new Error("Untrusted image upload destination");
  }

  const fields = permission.fields;

  const keyPattern = new RegExp(
    `^uploads/pending/${productId.toLowerCase()}/[a-f0-9]{24}$`
  );

  if (
    typeof fields.key !== "string" ||
    !keyPattern.test(fields.key)
  ) {
    throw new Error("Invalid pending image key");
  }

  if (fields["Content-Type"] !== file.type) {
    throw new Error("Image upload content type mismatch");
  }

  if (
    !Object.keys(fields).some(
      key => key.toLowerCase() === "policy"
    ) ||
    !Object.keys(fields).some(
      key => key.toLowerCase() === "x-amz-signature"
    )
  ) {
    throw new Error("Missing signed upload fields");
  }

  for (const [key, value] of Object.entries(fields)) {
    if (
      typeof value !== "string" ||
      ["file", "success_action_redirect"].includes(
        key.toLowerCase()
      )
    ) {
      throw new Error("Invalid signed upload field");
    }
  }

  return permission;
}

export async function uploadToS3({
  permission,
  productId,
  file,
  signal,
  fetchImpl = globalThis.fetch
}) {
  const error = validateImageFile(file);

  if (error) throw new Error(error);

  validateUploadPermission(
    permission,
    productId,
    file
  );

  const form = new FormData();

  for (const [key, value] of Object.entries(
    permission.fields
  )) {
    form.append(key, value);
  }

  // S3 requires the file field after signed fields.
  form.append("file", file, file.name);

  const response = await fetchImpl(
    permission.url,
    {
      method: "POST",
      body: form,
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
      cache: "no-store",
      signal
    }
  );

  if (!response.ok) {
    throw new Error(
      `Image storage upload failed (${response.status})`
    );
  }

  return { uploaded: true };
}

export function createImageUploader(
  productApi,
  storageUpload = uploadToS3
) {
  return async function uploadProductImage({
    productId,
    file,
    altText = "",
    signal,
    onStage
  }) {
    const error = validateImageFile(file);

    if (error) throw new Error(error);

    if (
      typeof altText !== "string" ||
      altText.trim().length > 200
    ) {
      throw new Error(
        "Image alt text cannot exceed 200 characters."
      );
    }

    signal?.throwIfAborted();

    onStage?.("requesting");

    const permission =
      await productApi.requestImageUpload(
        productId,
        {
          contentType: file.type,
          size: file.size
        }
      );

    signal?.throwIfAborted();

    onStage?.("uploading");

    await storageUpload({
      permission,
      productId,
      file,
      signal
    });

    signal?.throwIfAborted();

    onStage?.("verifying");

    try {
      const result =
        await productApi.confirmImageUpload(
          productId,
          {
            uploadId: permission.uploadId,
            altText: altText.trim()
          }
        );

      onStage?.("completed");

      return result;

    } catch (cause) {
      // Preserve the upload ID for reconciliation.
      // Never automatically create another upload.
      const error = new Error(
        "Image confirmation could not be completed.",
        { cause }
      );

      error.uploadId = permission.uploadId;
      error.stage = "verifying";

      throw error;
    }
  };
}

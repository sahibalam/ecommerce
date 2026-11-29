export function normalizeCustomerOrderImage(image) {
  if (
    !image ||
    typeof image !== "object" ||
    typeof image.url !== "string" ||
    image.url.length > 8192
  ) {
    return null;
  }

  try {
    const url = new URL(image.url);

    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      !url.hostname
    ) {
      return null;
    }

    return {
      url: url.href,
      altText:
        typeof image.altText === "string"
          ? image.altText.trim().slice(0, 200)
          : ""
    };
  } catch {
    return null;
  }
}

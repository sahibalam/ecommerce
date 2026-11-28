export function validateProductCounts(counts) {
  if (!counts || typeof counts !== "object") {
    return null;
  }

  const keys = [
    "total",
    "draft",
    "published",
    "archived"
  ];

  if (
    keys.some(key =>
      !Number.isSafeInteger(counts[key]) ||
      counts[key] < 0
    )
  ) {
    return null;
  }

  if (
    counts.total !==
      counts.draft +
      counts.published +
      counts.archived
  ) {
    return null;
  }

  return counts;
}

export function getThumbnailUrl(thumbnail) {
  if (
    !thumbnail ||
    typeof thumbnail.previewUrl !== "string" ||
    !Number.isInteger(thumbnail.expiresIn) ||
    thumbnail.expiresIn <= 0
  ) {
    return null;
  }

  try {
    const url = new URL(thumbnail.previewUrl);

    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      url.hash
    ) {
      return null;
    }

    const validHost =
      /^s3(?:[.-][a-z0-9-]+)?\.amazonaws\.com$/i
        .test(url.hostname) ||
      /^[a-z0-9.-]+\.s3(?:[.-][a-z0-9-]+)?\.amazonaws\.com$/i
        .test(url.hostname);

    if (
      !validHost ||
      !url.searchParams.has("X-Amz-Signature") ||
      !url.searchParams.has("X-Amz-Expires")
    ) {
      return null;
    }

    return thumbnail.previewUrl;

  } catch {
    return null;
  }
}

export function getThumbnailRefreshDelay(items) {
  const expiries = items
    .filter(item => getThumbnailUrl(item.thumbnail))
    .map(item => item.thumbnail.expiresIn);

  if (!expiries.length) return null;

  return Math.max(
    1000,
    Math.min(
      600000,
      Math.floor(Math.min(...expiries) * 800)
    )
  );
}

function normalize(value) {
  if (Array.isArray(value)) {
    return value.map(normalize);
  }

  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map(key => [key, normalize(value[key])])
    );
  }

  return value;
}

export function createFormSnapshot(form) {
  if (
    !form ||
    typeof form !== "object" ||
    Array.isArray(form)
  ) {
    throw new Error("Invalid product form");
  }

  const copy = { ...form };

  // Ignore the stored slug when automatic generation is enabled.
  if (copy.customSlug === false) {
    delete copy.slug;
  }

  // Collection membership is independent of selection order.
  if (Array.isArray(copy.collectionIds)) {
    copy.collectionIds = [...copy.collectionIds].sort();
  }

  return JSON.stringify(normalize(copy));
}

export function hasUnsavedChanges(form, savedSnapshot) {
  return createFormSnapshot(form) !== savedSnapshot;
}

export function shouldProtectNavigation({
  dirty = false,
  busy = false,
  uncertain = false
} = {}) {
  return Boolean(dirty || busy || uncertain);
}

export function isSameNavigation(current, next) {
  return (
    current.pathname === next.pathname &&
    current.search === next.search &&
    current.hash === next.hash
  );
}

export function getNavigationWarning({
  busy = false,
  uncertain = false
} = {}) {
  if (busy) {
    return "A product operation is in progress. Please wait until it completes.";
  }

  if (uncertain) {
    return "The last operation could not be confirmed. Leaving may interrupt reconciliation.";
  }

  return "You have unsaved product changes. Leaving this page will discard them.";
}

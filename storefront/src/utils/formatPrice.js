export function formatPrice(
  paise,
  locale = "en-IN",
  currency = "INR"
) {
  if (!Number.isSafeInteger(paise) || paise < 0) {
    throw new Error("Invalid price");
  }

  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2
  }).format(paise / 100);
}

export function formatPriceRange(price) {
  const min = formatPrice(price.min);
  const max = formatPrice(price.max);

  return price.min === price.max
    ? min
    : `${min} – ${max}`;
}

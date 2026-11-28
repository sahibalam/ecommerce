export const MAX_PRICE_PAISE = 1000000000;

export function rupeesToPaise(value) {
  const input = String(value ?? "").trim();

  if (!/^\d+(?:\.\d{1,2})?$/.test(input)) {
    throw new Error(
      "Enter a valid amount with up to two decimal places."
    );
  }

  const [whole, fraction = ""] = input.split(".");

  const amount =
    BigInt(whole) * 100n +
    BigInt(fraction.padEnd(2, "0"));

  if (amount > BigInt(MAX_PRICE_PAISE)) {
    throw new Error("Amount exceeds the permitted limit.");
  }

  return Number(amount);
}

export function paiseToRupees(value) {
  if (
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > MAX_PRICE_PAISE
  ) {
    throw new Error("Invalid stored price.");
  }

  const whole = Math.floor(value / 100);
  const fraction = String(value % 100).padStart(2, "0");

  return `${whole}.${fraction}`;
}

export function parseGstRate(value) {
  const input = String(value ?? "").trim();

  if (input === "") return null;

  if (
    !/^\d+(?:\.\d{1,2})?$/.test(input) ||
    Number(input) > 100
  ) {
    throw new Error(
      "GST rate must be between 0 and 100."
    );
  }

  return Number(input);
}

export function calculatePricing({
  mrp,
  sellingPrice,
  gstRate
}) {
  const mrpPaise = rupeesToPaise(mrp);
  const sellingPaise = rupeesToPaise(sellingPrice);
  const rate = parseGstRate(gstRate);

  if (sellingPaise > mrpPaise) {
    throw new Error("Selling price cannot exceed MRP.");
  }

  const discountPaise = mrpPaise - sellingPaise;

  const discountPercent = mrpPaise === 0
    ? 0
    : Math.round(
        discountPaise * 10000 / mrpPaise
      ) / 100;

  let taxableAmount = null;
  let gstAmount = null;

  if (rate !== null) {
    const rateBasisPoints = Math.round(rate * 100);

    const numerator = BigInt(sellingPaise) * 10000n;
    const denominator = BigInt(10000 + rateBasisPoints);

    taxableAmount = Number(
      (numerator + denominator / 2n) / denominator
    );

    gstAmount = sellingPaise - taxableAmount;
  }

  return {
    mrp: mrpPaise,
    sellingPrice: sellingPaise,
    gstRate: rate,
    discountPaise,
    discountPercent,
    taxableAmount,
    gstAmount
  };
}

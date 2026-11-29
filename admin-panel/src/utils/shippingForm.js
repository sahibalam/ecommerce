export function rupeesToPaise(value, maximum) {
  const text = String(value).trim();

  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(text)) {
    throw new Error("Enter a valid amount with up to two decimal places.");
  }

  const [whole, fraction = ""] = text.split(".");

  const paise =
    BigInt(whole) * 100n +
    BigInt(fraction.padEnd(2, "0"));

  if (paise > BigInt(maximum)) {
    throw new Error("Amount exceeds the permitted limit.");
  }

  return Number(paise);
}

export function shippingFormValues(settings) {
  return {
    enabled: settings.enabled,

    standardCharge:
      (settings.standardCharge / 100).toFixed(2),

    freeShippingEnabled:
      settings.freeShippingEnabled,

    freeShippingThreshold:
      (settings.freeShippingThreshold / 100).toFixed(2),

    revision: settings.revision
  };
}

export function shippingPayload(form) {
  const threshold = rupeesToPaise(
    form.freeShippingThreshold,
    1000000000
  );

  if (threshold < 1) {
    throw new Error("Free shipping threshold must be greater than zero.");
  }

  return {
    enabled: form.enabled,

    standardCharge: rupeesToPaise(
      form.standardCharge,
      10000000
    ),

    freeShippingEnabled: form.freeShippingEnabled,

    freeShippingThreshold: threshold,

    revision: form.revision
  };
}

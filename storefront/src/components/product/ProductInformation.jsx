function InformationSection({
  title,
  value,
  open = false
}) {
  if (Array.isArray(value)) {
    if (!value.length) return null;
  } else if (
    typeof value !== "string" || !value.trim()
  ) {
    return null;
  }

  return (
    <details className="pd-information-item" open={open}>
      <summary>{title}</summary>

      <div className="pd-information-content">
        {Array.isArray(value) ? (
          <ul>
            {value.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        ) : (
          <p>{value}</p>
        )}
      </div>
    </details>
  );
}

export default function ProductInformation({
  product,
  variant
}) {
  const attributes = [
    [
      "Net quantity",
      product.productType === "variable"
        ? variant?.netQuantity
        : product.netQuantity
    ],
    ["Shelf life", product.shelfLife],
    ["Country of origin", product.countryOfOrigin],
    ["Manufacturer", product.manufacturer]
  ].filter(([, value]) =>
    typeof value === "string" && value.trim()
  );

  return (
    <section className="pd-information">
      <h2>Discover more about this product</h2>

      <InformationSection
        title="Product description"
        value={product.description}
        open
      />

      <InformationSection
        title="Key benefits"
        value={product.benefits}
      />

      <InformationSection
        title="Ingredients"
        value={product.ingredients}
      />

      <InformationSection
        title="Suitable skin types"
        value={product.skinTypes}
      />

      <InformationSection
        title="Suitable hair types"
        value={product.hairTypes}
      />

      <InformationSection
        title="How to use"
        value={product.howToUse}
      />

      <InformationSection
        title="Safety instructions"
        value={product.safetyInstructions}
      />

      {attributes.length > 0 && (
        <details className="pd-information-item">
          <summary>Product information</summary>

          <dl className="pd-attributes">
            {attributes.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </section>
  );
}

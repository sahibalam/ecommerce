import { displayProductPrice } from "../../utils/variantListPresentation";

import { Link } from "react-router-dom";
import { ArrowLeft, Pencil } from "lucide-react";
import { useState } from "react";

import { ProductSection } from "./ProductFields";
import ProductLifecycle from "./ProductLifecycle";
import ProductDeletion from "./ProductDeletion";
import ProductInventoryStatus from "./ProductInventoryStatus";
import ProductReadOnlyGallery from "./ProductReadOnlyGallery";

import {
  productEditPath
} from "../../utils/productRouting";

import {
  displayValue,
  displayPrice,
  displayDate,
  displayReference,
  getStoredPricing
} from "../../utils/productReadOnly";

import useProductNavigationGuard from
  "../../hooks/useProductNavigationGuard";

import ProductNavigationDialog from
  "./ProductNavigationDialog";

import "../../styles/products.css";
import "../../styles/product-list.css";
import "../../styles/product-readonly.css";

function DetailsGrid({ rows }) {
  return (
    <dl className="readonly-details-grid">
      {rows.map(([label, value]) => (
        <div key={label} className="readonly-detail">
          <dt>{label}</dt>
          <dd>{displayValue(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

function TextDetail({ label, value }) {
  return (
    <div className="readonly-text-detail">
      <h3>{label}</h3>
      <p>{displayValue(value)}</p>
    </div>
  );
}

function DetailTags({ label, values }) {
  return (
    <div className="readonly-text-detail">
      <h3>{label}</h3>

      {Array.isArray(values) && values.length ? (
        <div className="readonly-tags">
          {values.map((value, index) => (
            <span key={index}>
              {displayValue(value)}
            </span>
          ))}
        </div>
      ) : (
        <p>Not configured</p>
      )}
    </div>
  );
}

export default function ProductReadOnlyDetails({
  product,
  onCompleted
}) {
  const [busy, setBusy] = useState(false);
  const [deletionBusy, setDeletionBusy] = useState(false);

  const [uncertain, setUncertain] = useState(false);

  const navigationGuard = useProductNavigationGuard({
    busy: busy || deletionBusy,
    uncertain
  });

  const variable = product.productType === "variable";
  const pricing = variable ? null : getStoredPricing(product);

  const collections = Array.isArray(product.collectionIds)
    ? product.collectionIds
        .map(displayReference)
        .join(", ")
    : "";

  return (
    <div className="product-create-page">
      <div className="readonly-navigation">
        <Link
          to="/products"
          className="product-button product-button-secondary"
          onClick={event => {
            if (busy || deletionBusy) event.preventDefault();
          }}
        >
          <ArrowLeft size={16} />
          Back to Products
        </Link>

        {product.status === "draft" && (
          <Link
            to={productEditPath(product._id)}
            onClick={event => {
              if (busy || deletionBusy) {
                event.preventDefault();
              }
            }}
            className="product-button product-button-primary"
          >
            <Pencil size={16} />
            Edit Draft
          </Link>
        )}
      </div>

      <div className="product-page-heading">
        <div>
          <h1>{product.name}</h1>
          <p>SKU: {product.sku}</p>
        </div>

        <span className={
          `product-status product-status-${product.status}`
        }>
          {product.status}
        </span>
      </div>

      <ProductSection title="Product Overview">
        <div className="readonly-overview">
          <div>
            <small>Selling price</small>
            <strong>
              {displayProductPrice(product)}
            </strong>
          </div>

          <div>
            <small>MRP</small>
            <strong>{displayProductPrice(product, true)}</strong>
          </div>

          <div>
            <small>Discount</small>
            <strong>
              {pricing
                ? `${pricing.discountPercent}%`
                : "—"}
            </strong>
          </div>

          <ProductInventoryStatus product={product} />
        </div>
      </ProductSection>

      <ProductReadOnlyGallery
        key={product._id}
        productId={product._id}
        productName={product.name}
      />

      <ProductSection title="General Information">
        <DetailsGrid rows={[
          ["Product name", product.name],
          ["Product type", variable ? "Variable" : "Simple"],
          ["Brand", product.brandName],
          ["SKU", product.sku],
          ["Barcode", product.barcode],
          ["Slug", product.slug],
          ["Net quantity", product.netQuantity],
          ["Category", displayReference(product.categoryId)],
          ["Collections", collections]
        ]} />

        <TextDetail
          label="Short description"
          value={product.shortDescription}
        />

        <TextDetail
          label="Product description"
          value={product.description}
        />
      </ProductSection>

      <ProductSection title="Pricing & Tax">
        <DetailsGrid rows={[
          ["MRP", displayProductPrice(product, true)],
          ["Selling price", displayProductPrice(product)],
          ["Cost price", variable
            ? "Managed per variant"
            : displayPrice(product.costPrice)],
          ["Currency", product.currency],
          ["GST rate", product.gstRate == null
            ? "Not configured"
            : `${product.gstRate}%`],
          ["Discount amount",
            displayPrice(pricing?.discountPaise)],
          ["Taxable amount",
            displayPrice(pricing?.taxableAmount)],
          ["Included GST",
            displayPrice(pricing?.gstAmount)]
        ]} />

        <p className="product-help">
          GST-inclusive pricing preview.
          Not an invoice calculation.
        </p>
      </ProductSection>

      <ProductSection title="Inventory">
        <DetailsGrid rows={[
          ["Available stock", variable
            ? product.variantSummary?.availableQuantity
            : product.stockQuantity - (product.reservedQuantity ?? 0)],
          ["Low stock threshold", variable
            ? "Managed per variant"
            : product.lowStockThreshold],
          ["Track inventory", product.trackInventory],
          ["Allow backorders", product.allowBackorders]
        ]} />
      </ProductSection>

      <ProductSection title="Beauty & Product Details">
        <DetailTags
          label="Skin types"
          values={product.skinTypes}
        />

        <DetailTags
          label="Hair types"
          values={product.hairTypes}
        />

        <TextDetail
          label="Ingredients"
          value={product.ingredients}
        />

        <DetailTags
          label="Benefits"
          values={product.benefits}
        />

        <TextDetail
          label="How to use"
          value={product.howToUse}
        />

        <TextDetail
          label="Safety instructions"
          value={product.safetyInstructions}
        />
      </ProductSection>

      <ProductSection title="Manufacturing Information">
        <DetailsGrid rows={[
          ["Shelf life", product.shelfLife],
          ["Country of origin", product.countryOfOrigin]
        ]} />

        <TextDetail
          label="Manufacturer"
          value={product.manufacturer}
        />
      </ProductSection>

      <ProductSection title="Search Engine Optimization">
        <DetailsGrid rows={[
          ["SEO title", product.seoTitle],
          ["Product URL path", `/products/${product.slug}`]
        ]} />

        <TextDetail
          label="SEO description"
          value={product.seoDescription}
        />

        <p className="product-help">
          URL path is illustrative until the storefront
          is implemented.
        </p>
      </ProductSection>

      <ProductSection title="Product Visibility">
        <DetailsGrid rows={[
          ["Featured", product.isFeatured],
          ["Best seller", product.isBestSeller],
          ["New arrival", product.isNewArrival]
        ]} />
      </ProductSection>

      <ProductSection title="Product Record">
        <DetailsGrid rows={[
          ["Product ID", product._id],
          ["Created at", displayDate(product.createdAt)],
          ["Last updated", displayDate(product.updatedAt)],
          ["First published", displayDate(product.publishedAt)]
        ]} />
      </ProductSection>

      {product.status === "draft" ? (
        <ProductSection title="Product Publishing">
          <p className="product-help">
            Open the draft editor to publish or archive
            this product.
          </p>

          <Link
            to={productEditPath(product._id)}
            onClick={event => {
              if (busy || deletionBusy) {
                event.preventDefault();
              }
            }}
            className="product-button product-button-primary"
          >
            Open Draft Editor
          </Link>
        </ProductSection>
      ) : (
        <ProductLifecycle
        expectedVersion={product.__v}
          key={`${product._id}-${product.status}`}
          productId={product._id}
          status={product.status}
          disabled={deletionBusy}
          onBusyChange={setBusy}
          onUncertainChange={setUncertain}
          onCompleted={onCompleted}
        />
      )}

      <ProductDeletion
        key={product._id}
        product={product}
        disabled={busy}
        onBusyChange={setDeletionBusy}
      />

      <ProductNavigationDialog
        blocker={navigationGuard.blocker}
        busy={busy || deletionBusy}
        uncertain={uncertain}
      />
    </div>
  );
}

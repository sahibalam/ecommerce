import { useState } from "react";
import { Link } from "react-router-dom";

import {
  Package,
  ArrowRight
} from "lucide-react";

import {
  formatPrice,
  formatPriceRange
} from "../../utils/formatPrice";

import {
  getProductDiscount,
  getProductBadges
} from "../../utils/productCardPresentation";

function ProductThumbnail({ image, name }) {
  const [failed, setFailed] = useState(false);

  if (!image?.url || failed) {
    return (
      <div className="product-image-placeholder">
        <Package
          size={42}
          strokeWidth={1.2}
          aria-hidden="true"
        />
        <span>Image unavailable</span>
      </div>
    );
  }

  return (
    <img
      src={image.url}
      alt={image.altText || name}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

export default function ProductCard({ product }) {
  const discount = getProductDiscount(product);
  const badges = getProductBadges(product);
  const variable = product.productType === "variable";

  return (
    <article className="product-card premium-product-card">
      <Link
        className="premium-product-link"
        to={`/products/${product.slug}`}
        aria-label={`View ${product.name}`}
      >
        <div className="product-image premium-product-image">
          <ProductThumbnail
            key={product.thumbnail?.url || product.id}
            image={product.thumbnail}
            name={product.name}
          />

          {badges.length > 0 && (
            <div className="product-badges">
              {badges.map(badge => (
                <span
                  key={badge.type}
                  className={`product-badge ${badge.type}`}
                >
                  {badge.label}
                </span>
              ))}
            </div>
          )}

          {discount?.percentage > 0 && (
            <span className="product-discount-badge">
              {discount.percentage}% OFF
            </span>
          )}
        </div>

        <div className="product-content premium-product-content">
          {product.brandName && (
            <span className="product-brand-label">
              {product.brandName}
            </span>
          )}

          <h2>{product.name}</h2>

          {!variable && product.netQuantity && (
            <span className="product-net-quantity">
              {product.netQuantity}
            </span>
          )}

          {variable && (
            <span className="product-net-quantity">
              Multiple options available
            </span>
          )}

          <div className="product-price-row">
            <strong>
              {formatPriceRange(product.price)}
            </strong>

            {discount && (
              <del aria-label={`MRP ${formatPrice(discount.mrp)}`}>
                {formatPrice(discount.mrp)}
              </del>
            )}
          </div>

          {discount && (
            <span className="product-savings">
              Save {formatPrice(discount.savings)}
            </span>
          )}

          <div className={
            `product-availability ${
              product.inStock ? "in-stock" : "out-of-stock"
            }`
          }>
            <span
              className="availability-dot"
              aria-hidden="true"
            />

            {product.inStock ? "In stock" : "Out of stock"}
          </div>

          <span className="product-view-button">
            View product
            <ArrowRight size={16} aria-hidden="true" />
          </span>
        </div>
      </Link>
    </article>
  );
}

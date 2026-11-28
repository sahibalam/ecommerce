import { Link } from "react-router-dom";
import { Package } from "lucide-react";
import { formatPriceRange } from "../../utils/formatPrice";

export default function ProductCard({ product }) {
  const image = product.thumbnail;

  return (
    <article className="product-card">
      <Link to={`/products/${product.slug}`}>
        <div className="product-image">
          {image?.url ? (
            <img
              src={image.url}
              alt={image.altText || product.name}
              loading="lazy"
              referrerPolicy="no-referrer"
            />
          ) : (
            <Package size={48} aria-hidden="true" />
          )}
        </div>

        <div className="product-content">
          <small>{product.brandName}</small>
          <h2>{product.name}</h2>
          <strong>{formatPriceRange(product.price)}</strong>
          <p className={
            product.inStock ? "in-stock" : "out-of-stock"
          }>
            {product.inStock ? "In stock" : "Out of stock"}
          </p>
        </div>
      </Link>
    </article>
  );
}

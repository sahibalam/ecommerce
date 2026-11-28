import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";

import ProductCard from "../product/ProductCard";
import { EmptyState } from "../common/AsyncState";

export default function ProductShowcase({
  title,
  eyebrow = "SHOP OUR COLLECTION",
  items,
  showEmpty = false
}) {
  if (!items.length && !showEmpty) return null;

  return (
    <section className="home-section">
      <div className="section-heading section-heading-row">
        <div>
          <span className="section-eyebrow">
            {eyebrow}
          </span>
          <h2>{title}</h2>
        </div>

        <Link className="view-all-link" to="/products">
          View all
          <ArrowRight size={17} aria-hidden="true" />
        </Link>
      </div>

      {items.length ? (
        <div className="product-grid">
          {items.map(product => (
            <ProductCard
              key={product.id}
              product={product}
            />
          ))}
        </div>
      ) : (
        <EmptyState />
      )}
    </section>
  );
}

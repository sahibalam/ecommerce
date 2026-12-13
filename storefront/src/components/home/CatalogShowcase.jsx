import BeautyCategoryShowcase from "./BeautyCategoryShowcase";
import { Link } from "react-router-dom";

import {
  ArrowUpRight,
  Layers,
  Sparkles
} from "lucide-react";

export default function CatalogShowcase({
  title,
  items,
  type
}) {
  if (!items.length) return null;
  if (type === "categories") return <BeautyCategoryShowcase title={title} items={items} />;

  const collection = type === "collections";
  const Icon = collection ? Layers : Sparkles;

  return (
    <section className="home-section">
      <div className="section-heading">
        <span className="section-eyebrow">
          {collection ? "CURATED FOR YOU" : "EXPLORE BEAUTY"}
        </span>

        <h2>{title}</h2>
      </div>

      <div className={
        collection
          ? "collection-showcase-grid"
          : "category-showcase-grid"
      }>
        {items.map((item, index) => (
          <Link
            key={item.id}
            to={`/${type}/${item.slug}`}
            className={`catalog-showcase-card tone-${index % 4}`}
          >
            <div className="catalog-artwork">
              <Icon size={42} strokeWidth={1.2} aria-hidden="true" />
            </div>

            <div className="catalog-showcase-content">
              <div>
                <h3>{item.name}</h3>
                {collection && item.description && (
                  <p>{item.description}</p>
                )}
              </div>

              <ArrowUpRight size={19} aria-hidden="true" />
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

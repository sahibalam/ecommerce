import { useCallback } from "react";
import { Link } from "react-router-dom";

import catalogService from "../../services/catalogService";
import useCatalogQuery from "../../hooks/useCatalogQuery";
import ProductCard from "./ProductCard";

import {
  getRelatedProducts
} from "../../utils/productSelection";

export default function RelatedProducts({ product }) {
  const category = product.category?.slug;

  const loader = useCallback(async signal => {
    if (!category) return [];

    const result = await catalogService.getProducts(
      {
        category,
        limit: 5,
        sort: "newest"
      },
      signal
    );

    return getRelatedProducts(result.items, product.id);
  }, [category, product.id]);

  const { data, loading, error } = useCatalogQuery(loader);

  if (loading || error || !data?.length) return null;

  return (
    <section className="pd-related">
      <div className="pd-related-heading">
        <h2>You may also like</h2>

        <Link to={`/categories/${category}`}>
          Explore more
        </Link>
      </div>

      <div className="product-grid">
        {data.map(item => (
          <ProductCard key={item.id} product={item} />
        ))}
      </div>
    </section>
  );
}

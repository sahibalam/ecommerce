import { useCallback } from "react";

import { brand } from "../config/brand";
import catalogService from "../services/catalogService";
import useCatalogQuery from "../hooks/useCatalogQuery";

import HomeHero from "../components/home/HomeHero";
import CatalogShowcase from "../components/home/CatalogShowcase";
import ProductShowcase from "../components/home/ProductShowcase";
import BrandStory from "../components/home/BrandStory";

import {
  LoadingState,
  ErrorState
} from "../components/common/AsyncState";

const settings = brand.homepage;

export default function HomePage() {
  const loader = useCallback(async signal => {
    const [
      categories,
      collections,
      products,
      featured,
      newArrivals
    ] = await Promise.all([
      catalogService.getCategories(
        { limit: settings.categoryLimit },
        signal
      ),

      catalogService.getCollections(
        { limit: settings.collectionLimit },
        signal
      ),

      catalogService.getProducts(
        { limit: settings.productLimit },
        signal
      ),

      settings.showFeatured
        ? catalogService.getProducts(
            { featured: true, limit: settings.productLimit },
            signal
          )
        : Promise.resolve({ items: [] }),

      settings.showNewArrivals
        ? catalogService.getProducts(
            { newArrival: true, limit: settings.productLimit },
            signal
          )
        : Promise.resolve({ items: [] })
    ]);

    return {
      categories,
      collections,
      products,
      featured,
      newArrivals
    };
  }, []);

  const { data, loading, error, retry } =
    useCatalogQuery(loader);

  const featured = data?.featured.items || [];

  const featuredIds = new Set(
    featured.map(product => product.id)
  );

  const newArrivals = (data?.newArrivals.items || [])
    .filter(product => !featuredIds.has(product.id));

  return (
    <div className="professional-home">
      <HomeHero />

      {loading && <LoadingState />}

      {error && (
        <ErrorState message={error} onRetry={retry} />
      )}

      {data && (
        <>
          <CatalogShowcase
            title={settings.categoryTitle}
            items={data.categories.items}
            type="categories"
          />

          <ProductShowcase
            title={settings.featuredTitle}
            eyebrow="FEATURED PRODUCTS"
            items={featured}
          />

          <CatalogShowcase
            title={settings.collectionTitle}
            items={data.collections.items}
            type="collections"
          />

          <ProductShowcase
            title={settings.newArrivalTitle}
            eyebrow="FRESH DISCOVERIES"
            items={newArrivals}
          />

          <ProductShowcase
            title={settings.productTitle}
            items={data.products.items}
            showEmpty
          />
        </>
      )}

      <BrandStory />
    </div>
  );
}

import { useCallback } from "react";
import { ShieldCheck, Truck, Headset } from "lucide-react";
import { Link } from "react-router-dom";
import { brand } from "../config/brand";
import catalogService from "../services/catalogService";
import useCatalogQuery from "../hooks/useCatalogQuery";
import HomeHero from "../components/home/HomeHero";
import CatalogShowcase from "../components/home/CatalogShowcase";
import ProductShowcase from "../components/home/ProductShowcase";
import { LoadingState, ErrorState } from "../components/common/AsyncState";
import "./compact-homepage.css";
const settings = brand.homepage;
export default function HomePage() {
  const loader = useCallback(async signal => {
    const limit = 4;
    const [categories, products, featured, newArrivals] = await Promise.all([
      catalogService.getCategories({ limit: Math.min(settings.categoryLimit || 4, 4) }, signal),
      catalogService.getProducts({ limit }, signal),
      settings.showFeatured ? catalogService.getProducts({ featured: true, limit }, signal) : Promise.resolve({items: []}),
      settings.showNewArrivals ? catalogService.getProducts({ newArrival: true, limit }, signal) : Promise.resolve({items: []})
    ]);
    return {categories, products, featured, newArrivals};
  }, []);
  const {data, loading, error, retry} = useCatalogQuery(loader);
  const seen = new Set();
  const items = [...(data?.featured.items || []), ...(data?.newArrivals.items || []), ...(data?.products.items || [])].filter(p => { if (seen.has(p.id)) return false; seen.add(p.id); return true; }).slice(0,4);
  return <div className="professional-home compact-homepage">
    <HomeHero />
    {loading && <LoadingState />}
    {error && <ErrorState message={error} onRetry={retry} />}
    {data && <>
      <CatalogShowcase title={settings.categoryTitle} items={data.categories.items} type="categories" />
      <ProductShowcase title="Discover our products" eyebrow="SHOP OUR COLLECTION" items={items} showEmpty />
    </>}
    <section className="compact-trust" aria-label="Shopping information">
      <div><ShieldCheck aria-hidden="true"/><span>Secure checkout</span></div>
      <div><Truck aria-hidden="true"/><span>Order tracking</span></div>
      <Link to="/contact"><Headset aria-hidden="true"/><span>Customer support</span></Link>
    </section>
  </div>;
}

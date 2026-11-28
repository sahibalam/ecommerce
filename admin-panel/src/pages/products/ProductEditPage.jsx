import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, RefreshCw } from "lucide-react";

import ProductCreatePage from "./ProductCreatePage";
import ProductLifecycle from "../../components/products/ProductLifecycle";

import { getProduct } from "../../services/productService";

import {
  isProductId,
  validateLoadedProduct,
  canEditProduct,
  getProductLoadError
} from "../../utils/productRouting";

function ProductEditorLoader({ id }) {
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [lifecycleBusy, setLifecycleBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const item = await getProduct(
          id,
          controller.signal
        );

        if (controller.signal.aborted) return;

        setProduct(validateLoadedProduct(item, id));
      } catch (error) {
        if (!controller.signal.aborted) {
          setError(getProductLoadError(error));
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    const timer = setTimeout(load, 0);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [id, reload]);

  if (loading) {
    return (
      <div className="product-create-page">
        <p role="status">Loading product details...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="product-create-page">
        <div role="alert"
          className="product-alert product-alert-error">
          {error}
        </div>

        <div className="product-list-pagination">
          <Link
            to="/products"
            className="product-button product-button-secondary"
          >
            <ArrowLeft size={16} />
            Back to Products
          </Link>

          <button
            type="button"
            className="product-button product-button-primary"
            onClick={() => {
              setLoading(true);
              setError("");
              setReload(value => value + 1);
            }}
          >
            <RefreshCw size={16} />
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!canEditProduct(product)) {
    return (
      <div className="product-create-page">
        <h1>{product?.name || "Product"}</h1>

        <p>SKU: {product.sku}</p>

        <ProductLifecycle
        expectedVersion={product.__v}
          key={product.status}
          productId={product._id}
          status={product.status}
          onBusyChange={setLifecycleBusy}
          onCompleted={() => {
            setLoading(true);
            setError("");
            setReload(value => value + 1);
          }}
        />

        <div className="product-alert product-alert-error">
          {product?.status === "published"
            ? "Unpublish this product to edit its information."
            : "Archived products cannot be edited."}
        </div>

        <Link
          to="/products"
          onClick={event => {
            if (lifecycleBusy) {
              event.preventDefault();
            }
          }}
          className="product-button product-button-secondary"
        >
          <ArrowLeft size={16} />
          Back to Products
        </Link>
      </div>
    );
  }

  return (
    <ProductCreatePage
      key={product._id}
      initialProduct={product}
    />
  );
}

export default function ProductEditPage() {
  const { id } = useParams();

  if (!isProductId(id)) {
    return (
      <div className="product-create-page">
        <div role="alert"
          className="product-alert product-alert-error">
          Invalid product ID.
        </div>

        <Link
          to="/products"
          className="product-button product-button-secondary"
        >
          Back to Products
        </Link>
      </div>
    );
  }

  return (
    <ProductEditorLoader
      key={id.toLowerCase()}
      id={id.toLowerCase()}
    />
  );
}

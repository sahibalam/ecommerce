import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import ProductReadOnlyDetails from
  "../../components/products/ProductReadOnlyDetails";

import {
  getProduct
} from "../../services/productService";

import {
  isProductId,
  validateLoadedProduct,
  getProductLoadError
} from "../../utils/productRouting";

function DetailsLoader({ id }) {
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const item = await getProduct(
          id,
          controller.signal
        );

        if (!controller.signal.aborted) {
          setProduct(validateLoadedProduct(item, id));
        }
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

  function refresh() {
    setLoading(true);
    setError("");
    setReload(value => value + 1);
  }

  if (loading) {
    return <p role="status">Loading product details...</p>;
  }

  if (error) {
    return (
      <div className="product-create-page">
        <div
          role="alert"
          className="product-alert product-alert-error"
        >
          {error}
        </div>

        <div className="readonly-navigation">
          <Link
            to="/products"
            className="product-button product-button-secondary"
          >
            Back to Products
          </Link>

          <button
            type="button"
            className="product-button product-button-primary"
            onClick={refresh}
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="readonly-navigation">
        <Link
          to={`/products/${product._id}/variants`}
          className="product-button product-button-secondary"
        >
          Manage Variants
        </Link>
      </div>

      <ProductReadOnlyDetails
        product={product}
        onCompleted={refresh}
      />
    </>
  );
}

export default function ProductDetailsPage() {
  const { id } = useParams();

  if (!isProductId(id)) {
    return (
      <div className="product-create-page">
        <div
          role="alert"
          className="product-alert product-alert-error"
        >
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
    <DetailsLoader
      key={id.toLowerCase()}
      id={id.toLowerCase()}
    />
  );
}

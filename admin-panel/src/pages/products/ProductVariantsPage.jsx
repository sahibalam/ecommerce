import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, RefreshCw } from "lucide-react";

import ProductVariantManager from
  "../../components/products/ProductVariantManager";

import ProductNavigationDialog from
  "../../components/products/ProductNavigationDialog";

import useProductVersion from
  "../../hooks/useProductVersion";

import useProductNavigationGuard from
  "../../hooks/useProductNavigationGuard";

import { getProduct } from
  "../../services/productService";

import {
  isProductId,
  validateLoadedProduct,
  getProductLoadError
} from "../../utils/productRouting";

import {
  isValidProductVersion
} from "../../utils/productVersion";

import "../../styles/products.css";

function VariantWorkspace({ initialProduct }) {
  const [product, setProduct] = useState(initialProduct);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  const version = useProductVersion(
    initialProduct.__v
  );

  const blocked =
    version.blocked ||
    !isValidProductVersion(version.version);

  const navigationGuard = useProductNavigationGuard({
    dirty,
    busy,
    uncertain: blocked
  });

  function handleCompleted(result) {
    setProduct(previous => ({
      ...previous,

      productType:
        result?.item?.productType === "variable"
          ? "variable"
          : previous.productType,

      __v: version.controller.getState().version
    }));
  }

  function reload() {
    if (busy) return;

    if (
      dirty &&
      !window.confirm(
        "Reload and discard unsaved variant details?"
      )
    ) return;

    window.location.reload();
  }

  return (
    <div className="product-create-page">
      <div className="variant-heading">
        <Link
          to={`/products/${product._id}`}
          className="product-button product-button-secondary"
        >
          <ArrowLeft size={16} />
          Back to Product
        </Link>

        <button
          type="button"
          className="variant-button"
          disabled={busy}
          onClick={reload}
        >
          <RefreshCw size={16} />
          Reload
        </button>
      </div>

      <div>
        <h1>Manage Product Variants</h1>
        <p className="variant-muted">
          {product.name} | {product.sku}
        </p>
      </div>

      {blocked && (
        <div className="variant-error" role="alert">
          Product data changed or an operation could not
          be verified. Reload before making further changes.
        </div>
      )}

      <ProductVariantManager
        product={product}
        versionController={version.controller}
        disabled={blocked}
        onBusyChange={setBusy}
        onDirtyChange={setDirty}
        onCompleted={handleCompleted}
      />

      <ProductNavigationDialog
        blocker={navigationGuard.blocker}
        busy={busy}
        uncertain={blocked}
        independentDirty={dirty}
        canSave={false}
      />
    </div>
  );
}

function VariantsLoader({ id }) {
  const [product, setProduct] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const abort = new AbortController();

    async function load() {
      try {
        const result = await getProduct(
          id,
          abort.signal
        );

        if (abort.signal.aborted) return;

        const item = validateLoadedProduct(result, id);

        if (!isValidProductVersion(item.__v)) {
          throw new Error("Product version unavailable.");
        }

        setProduct(item);

      } catch (error) {
        if (!abort.signal.aborted) {
          setError(getProductLoadError(error));
        }
      } finally {
        if (!abort.signal.aborted) {
          setLoading(false);
        }
      }
    }

    const timer = setTimeout(load, 0);

    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [id, attempt]);

  if (loading) {
    return <p role="status">Loading product...</p>;
  }

  if (error || !product) {
    return (
      <div className="product-create-page">
        <div className="variant-error" role="alert">
          {error || "Unable to load product."}
        </div>

        <div className="variant-actions">
          <Link
            to="/products"
            className="product-button product-button-secondary"
          >
            Back to Products
          </Link>

          <button
            type="button"
            className="variant-button primary"
            onClick={() => {
              setError("");
              setLoading(true);
              setAttempt(value => value + 1);
            }}
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return <VariantWorkspace initialProduct={product} />;
}

export default function ProductVariantsPage() {
  const { id } = useParams();

  if (!isProductId(id)) {
    return (
      <div className="product-create-page">
        <p role="alert">Invalid product ID.</p>
        <Link to="/products">Back to Products</Link>
      </div>
    );
  }

  return (
    <VariantsLoader
      key={id.toLowerCase()}
      id={id.toLowerCase()}
    />
  );
}

import { useEffect, useState } from "react";
import { Image, RefreshCw } from "lucide-react";

import { ProductSection } from "./ProductFields";

import {
  listProductImages
} from "../../services/productService";

import {
  prepareReadOnlyImages
} from "../../utils/productReadOnly";

import {
  previewRefreshDelay
} from "../../utils/productImages";

function GalleryImage({ image, productName }) {
  const [failedUrl, setFailedUrl] = useState(null);

  return (
    <figure className="readonly-gallery-card">
      <div className="readonly-gallery-image">
        {image.previewUrl &&
          failedUrl !== image.previewUrl ? (
          <img
            src={image.previewUrl}
            alt={image.altText || productName}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() =>
              setFailedUrl(image.previewUrl)
            }
          />
        ) : (
          <Image size={36} aria-hidden="true" />
        )}
      </div>

      <figcaption>
        <strong>
          {image.isPrimary
            ? "Primary image"
            : "Product image"}
        </strong>

        <small>
          {image.altText || "No alt text"}
        </small>
      </figcaption>
    </figure>
  );
}

export default function ProductReadOnlyGallery({
  productId,
  productName
}) {
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let refreshTimer;

    async function load() {
      setLoading(true);
      setError("");

      try {
        const data = await listProductImages(
          productId,
          controller.signal
        );

        if (controller.signal.aborted) return;

        const prepared = prepareReadOnlyImages(data);

        setImages(prepared);

        if (prepared.length) {
          refreshTimer = setTimeout(
            () => setReload(value => value + 1),
            previewRefreshDelay(data.previewExpiresIn)
          );
        }
      } catch {
        if (!controller.signal.aborted) {
          setImages([]);
          setError(
            "Unable to load image previews. Please retry."
          );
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
      clearTimeout(refreshTimer);
      controller.abort();
    };
  }, [productId, reload]);

  return (
    <ProductSection
      title="Product Images"
      description="Read-only previews from private image storage."
    >
      <button
        type="button"
        disabled={loading}
        className="product-button product-button-secondary"
        onClick={() => setReload(value => value + 1)}
      >
        <RefreshCw size={16} />
        Refresh Previews
      </button>

      {loading && (
        <p role="status">Loading images...</p>
      )}

      {error && (
        <div
          role="alert"
          className="product-alert product-alert-error"
        >
          {error}
        </div>
      )}

      {!loading && !error && !images.length && (
        <p className="product-help">
          No product images available.
        </p>
      )}

      <div className="readonly-gallery-grid">
        {images.map(image => (
          <GalleryImage
            key={image._id}
            image={image}
            productName={productName}
          />
        ))}
      </div>
    </ProductSection>
  );
}

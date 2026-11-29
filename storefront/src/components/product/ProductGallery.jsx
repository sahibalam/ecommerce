import { useRef, useState } from "react";

import {
  getProductImage
} from "../../utils/productSelection";

function GalleryImage({ image, name, priority = false }) {
  const [failed, setFailed] = useState(false);

  if (!image?.url || failed) {
    return (
      <div className="pd-image-placeholder">
        Product image unavailable
      </div>
    );
  }

  return (
    <img
      src={image.url}
      alt={image.altText || name}
      referrerPolicy="no-referrer"
      decoding="async"
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : "auto"}
      onError={() => setFailed(true)}
    />
  );
}

export default function ProductGallery({
  product,
  variant
}) {
  const [selectedId, setSelectedId] = useState(null);
  const dialogRef = useRef(null);

  const images = product.images || [];

  const current = images.find(
    image => image.id === selectedId
  ) || getProductImage(product, variant);

  return (
    <div className="pd-gallery">
      <div className="pd-main-image">
        <GalleryImage
          key={current?.url || "empty"}
          image={current}
          name={product.name}
          priority
        />

        {current?.url && (
          <button
            type="button"
            className="pd-zoom-button"
            onClick={() => dialogRef.current?.showModal()}
          >
            Enlarge image
          </button>
        )}
      </div>

      {images.length > 1 && (
        <div className="pd-thumbnails">
          {images.map((image, index) => (
            <button
              key={image.id}
              type="button"
              aria-label={`View product image ${index + 1}`}
              aria-pressed={current?.id === image.id}
              onClick={() => setSelectedId(image.id)}
            >
              <GalleryImage
                key={image.url}
                image={image}
                name={product.name}
              />
            </button>
          ))}
        </div>
      )}

      <dialog
        ref={dialogRef}
        className="pd-zoom-dialog"
        aria-label="Enlarged product image"
      >
        <button
          type="button"
          className="pd-close-zoom"
          onClick={() => dialogRef.current?.close()}
        >
          Close
        </button>

        <GalleryImage
          key={current?.url || "empty"}
          image={current}
          name={product.name}
        />
      </dialog>
    </div>
  );
}

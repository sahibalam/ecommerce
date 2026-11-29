import { useState } from "react";
import { Package } from "lucide-react";

function ProductImage({ image, name }) {
  const [failed, setFailed] = useState(false);

  return (
    <div className="customer-order-thumbnail">
      {image?.url && !failed ? (
        <img
          className="customer-order-product-image"
          src={image.url}
          alt={image.altText || name || "Product"}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <Package
          size={28}
          aria-hidden="true"
        />
      )}
    </div>
  );
}

export default function OrderProductThumbnail({
  image,
  name
}) {
  return (
    <ProductImage
      key={image?.url || "no-image"}
      image={image}
      name={name}
    />
  );
}

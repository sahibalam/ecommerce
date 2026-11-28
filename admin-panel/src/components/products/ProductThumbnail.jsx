import { useState } from "react";
import { Package } from "lucide-react";

import {
  getThumbnailUrl
} from "../../utils/productListPresentation";

export default function ProductThumbnail({ product }) {
  const [failedUrl, setFailedUrl] = useState(null);

  const url = getThumbnailUrl(product.thumbnail);

  return (
    <div className="product-list-thumbnail">
      {url && failedUrl !== url ? (
        <img
          src={url}
          alt={product.thumbnail.altText || product.name}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailedUrl(url)}
        />
      ) : (
        <Package size={24} aria-hidden="true" />
      )}
    </div>
  );
}

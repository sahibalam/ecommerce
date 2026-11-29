import { useState } from "react";
import { ShoppingBag } from "lucide-react";

export default function CartThumbnail({ image, name }) {
  const [failed, setFailed] = useState(false);

  return (
    <div className="cart-item-icon">
      {image?.url && !failed ? (
        <img
          src={image.url}
          alt={image.altText || name}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <ShoppingBag
          size={30}
          strokeWidth={1.2}
          aria-hidden="true"
        />
      )}
    </div>
  );
}

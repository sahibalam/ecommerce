import { useNavigate, useLocation } from "react-router-dom";

import WhatsAppChat from "../common/WhatsAppChat";
import useCart from "../../hooks/useCart";
import { formatPrice } from "../../utils/formatPrice";

import {
  getPurchaseDetails,
  getVariantLabel,
  MAX_PURCHASE_QUANTITY,
  normalizeQuantity
} from "../../utils/productSelection";

export default function ProductPurchase({
  product,
  variant,
  onVariantChange,
  quantity,
  onQuantityChange
}) {
  const details = getPurchaseDetails(product, variant);
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const productUrl = new URL(
    pathname,
    window.location.origin
  ).href;
  const cart = useCart();

  async function addToBag(buyNow = false) {
    const added = await cart.add({
      productId: product.id,
      variantId: variant?.id || null,
      quantity
    });

    if (added && buyNow) navigate("/cart");
  }

  return (
    <div className="pd-purchase">
      {product.brandName && (
        <p className="pd-brand">{product.brandName}</p>
      )}

      <h1>{product.name}</h1>

      {details.netQuantity && (
        <p className="pd-net-quantity">
          {details.netQuantity}
        </p>
      )}

      {details.sellingPrice !== null && (
        <>
          <div className="pd-price">
            <strong>
              {formatPrice(details.sellingPrice)}
            </strong>

            {details.savings > 0 && (
              <>
                <del>{formatPrice(details.mrp)}</del>

                {details.discount > 0 && (
                  <span className="pd-discount">
                    {details.discount}% OFF
                  </span>
                )}
              </>
            )}
          </div>

          {details.savings > 0 && (
            <p className="pd-saving">
              You save {formatPrice(details.savings)}
            </p>
          )}

          <p className="pd-tax-note">
            Inclusive of applicable taxes
          </p>
        </>
      )}

      {product.shortDescription && (
        <p className="pd-short-description">
          {product.shortDescription}
        </p>
      )}

      {product.productType === "variable" && (
        <fieldset className="pd-variants">
          <legend>Select product option</legend>

          <div className="pd-variant-options">
            {product.variants.map(item => (
              <button
                key={item.id}
                type="button"
                data-sold-out={!item.inStock}
                aria-pressed={variant?.id === item.id}
                onClick={() => onVariantChange(item.id)}
              >
                <span>{getVariantLabel(item)}</span>
                <small>
                  {formatPrice(item.sellingPrice)}
                </small>

                {!item.inStock && (
                  <small>Sold out</small>
                )}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      <p
        className={
          details.inStock
            ? "pd-availability available"
            : "pd-availability unavailable"
        }
        aria-live="polite"
      >
        {details.inStock ? "In stock" : "Out of stock"}
      </p>

      <div className="pd-quantity-section">
        <span>Quantity</span>

        <div className="pd-quantity">
          <button
            type="button"
            aria-label="Decrease quantity"
            disabled={!details.inStock || quantity <= 1}
            onClick={() =>
              onQuantityChange(
                normalizeQuantity(quantity - 1)
              )
            }
          >
            −
          </button>

          <output aria-live="polite">{quantity}</output>

          <button
            type="button"
            aria-label="Increase quantity"
            disabled={
              !details.inStock ||
              quantity >= MAX_PURCHASE_QUANTITY
            }
            onClick={() =>
              onQuantityChange(
                normalizeQuantity(quantity + 1)
              )
            }
          >
            +
          </button>
        </div>
      </div>

      <div className="pd-purchase-actions">
        <button
          type="button"
          disabled={cart.disabled || !details.inStock}
          onClick={() => addToBag()}
        >
          {cart.busy ? "Please wait..." : "Add to bag"}
        </button>

        <button
          type="button"
          disabled={cart.disabled || !details.inStock}
          onClick={() => addToBag(true)}
        >
          Buy now
        </button>
      </div>

      <WhatsAppChat
        productName={product.name}
        variantLabel={variant ? getVariantLabel(variant) : ""}
        productUrl={productUrl}
      />

      <p className="pd-checkout-note">
        {cart.error || cart.notice || "Delivery calculated at checkout."}
        {cart.error && (
          <button type="button" onClick={cart.refresh}>
            Refresh bag
          </button>
        )}
      </p>

      {details.sku && (
        <p className="pd-sku">SKU: {details.sku}</p>
      )}
    </div>
  );
}

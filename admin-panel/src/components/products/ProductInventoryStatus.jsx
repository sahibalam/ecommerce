import {
  getInventoryStatus
} from "../../utils/productListFilters";

export default function ProductInventoryStatus({ product }) {
  const inventory = getInventoryStatus(product);

  return (
    <div className="product-inventory-cell">
      {inventory.quantity !== null && (
        <strong>{inventory.quantity} units</strong>
      )}

      <span className={
        `product-inventory-badge product-inventory-${inventory.type}`
      }>
        {inventory.label}
      </span>

      {product.trackInventory &&
        product.allowBackorders && (
          <small>Backorders allowed</small>
        )}
    </div>
  );
}

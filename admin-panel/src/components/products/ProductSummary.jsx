import {
  Package,
  Globe,
  FileText,
  Archive
} from "lucide-react";

import {
  validateProductCounts
} from "../../utils/productListPresentation";

const cards = [
  {
    key: "total",
    label: "Total Products",
    filter: "all",
    icon: Package
  },
  {
    key: "published",
    label: "Published",
    filter: "published",
    icon: Globe
  },
  {
    key: "draft",
    label: "Draft",
    filter: "draft",
    icon: FileText
  },
  {
    key: "archived",
    label: "Archived",
    filter: "archived",
    icon: Archive
  }
];

export default function ProductSummary({
  counts,
  status,
  disabled,
  onSelect
}) {
  const validCounts = validateProductCounts(counts);

  return (
    <div className="product-summary-grid">
      {cards.map(card => {
        const Icon = card.icon;

        return (
          <button
            key={card.key}
            type="button"
            className={
              "product-summary-card " +
              (status === card.filter
                ? "product-summary-active"
                : "")
            }
            disabled={disabled}
            aria-pressed={status === card.filter}
            onClick={() => onSelect(card.filter)}
          >
            <span className={
              `product-summary-icon summary-${card.key}`
            }>
              <Icon size={21} />
            </span>

            <span className="product-summary-content">
              <small>{card.label}</small>

              <strong>
                {validCounts
                  ? validCounts[card.key]
                  : "—"}
              </strong>
            </span>
          </button>
        );
      })}
    </div>
  );
}

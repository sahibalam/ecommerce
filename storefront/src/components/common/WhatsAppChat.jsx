import { MessageCircle } from "lucide-react";

import { brand } from "../../config/brand";
import useWhatsAppConfig from "../../hooks/useWhatsAppConfig";

import {
  buildWhatsAppUrl,
  buildGeneralEnquiry,
  buildProductEnquiry
} from "../../utils/whatsapp";

import "../../styles/whatsapp.css";

export default function WhatsAppChat({
  productName,
  variantLabel,
  productUrl,
  floating = false
}) {
  const config = useWhatsAppConfig();

  const message = productName
    ? buildProductEnquiry({
        productName,
        variantLabel,
        productUrl
      })
    : buildGeneralEnquiry(brand.name);

  const href = buildWhatsAppUrl(
    config.enabled ? config.whatsappNumber : "",
    message
  );

  if (!href) return null;

  const label = floating
    ? "Chat with us"
    : "Ask About This Product";

  return (
    <a
      className={
        floating
          ? "whatsapp-floating"
          : "whatsapp-product-enquiry"
      }
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label + " on WhatsApp (opens in a new tab)"}
    >
      <MessageCircle size={22} aria-hidden="true" />
      <span>{label}</span>
    </a>
  );
}

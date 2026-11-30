import { Link } from "react-router-dom";

import { Mail, Phone, MapPin, MessageCircle } from "lucide-react";
import { Instagram, Facebook, Youtube } from "../common/SocialIcons";

import { brand } from "../../config/brand";
import useWhatsAppConfig from "../../hooks/useWhatsAppConfig";

import {
  buildWhatsAppUrl,
  buildGeneralEnquiry
} from "../../utils/whatsapp";

const copyrightYear = new Date().getFullYear();

const shopLinks = [
  { label: "Home", to: "/" },
  { label: "Shop all products", to: "/products" },
  { label: "About us", to: "/about" },
  { label: "Contact us", to: "/contact" }
];

const customerLinks = [
  { label: "My account", to: "/account" },
  { label: "Shopping bag", to: "/cart" },
  { label: "Customer support", to: "/contact" }
];

function safeHttpsUrl(value) {
  if (!value) return null;

  try {
    const url = new URL(value);

    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password
    ) {
      return null;
    }

    return url.href;
  } catch {
    return null;
  }
}

function FooterLinks({ title, links }) {
  return (
    <div className="footer-column">
      <h2>{title}</h2>

      <ul className="footer-links">
        {links.map(link => (
          <li key={link.label}>
            <Link to={link.to}>{link.label}</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SocialLinks() {
  const links = [
    {
      name: "Instagram",
      url: brand.social.instagram,
      Icon: Instagram
    },
    {
      name: "Facebook",
      url: brand.social.facebook,
      Icon: Facebook
    },
    {
      name: "YouTube",
      url: brand.social.youtube,
      Icon: Youtube
    }
  ].map(link => ({
    ...link,
    url: safeHttpsUrl(link.url)
  })).filter(link => link.url);

  if (!links.length) return null;

  return (
    <div className="footer-social-links">
      {links.map(({ name, url, Icon }) => (
        <a
          key={name}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${name} (opens in a new tab)`}
        >
          <Icon size={19} aria-hidden="true" />
        </a>
      ))}
    </div>
  );
}

function ContactInformation() {
  const contact = brand.contact;
  const config = useWhatsAppConfig();

  const email =
    typeof contact.email === "string" &&
    /^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(contact.email)
      ? contact.email
      : "";

  const phone =
    typeof contact.phone === "string"
      ? contact.phone.replace(/[\s()-]/g, "")
      : "";

  const validPhone = /^\+?[0-9]{7,15}$/.test(phone);

  const whatsappUrl = buildWhatsAppUrl(
    config.enabled ? config.whatsappNumber : "",
    buildGeneralEnquiry(brand.name)
  );

  return (
    <div className="footer-column">
      <h2>Get in touch</h2>

      <ul className="footer-contact-list">
        {email && (
          <li>
            <Mail size={17} aria-hidden="true" />
            <a href={`mailto:${email}`}>{email}</a>
          </li>
        )}

        {validPhone && (
          <li>
            <Phone size={17} aria-hidden="true" />
            <a href={`tel:${phone}`}>{contact.phone}</a>
          </li>
        )}

        {contact.address && (
          <li>
            <MapPin size={17} aria-hidden="true" />
            <span>{contact.address}</span>
          </li>
        )}

        {whatsappUrl && (
          <li>
            <MessageCircle size={17} aria-hidden="true" />
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Chat on WhatsApp
            </a>
          </li>
        )}
      </ul>

      <Link className="footer-contact-link" to="/contact">
        Contact our team
      </Link>

      <SocialLinks />
    </div>
  );
}

export default function StorefrontFooter() {
  return (
    <footer className="site-footer professional-footer">
      <div className="container">
        <div className="professional-footer-grid">
          <div className="footer-brand-column">
            <Link to="/" className="footer-brand-name">
              {brand.name}
            </Link>

            <p className="footer-tagline">
              {brand.tagline}
            </p>

            <p className="footer-description">
              {brand.story.description}
            </p>
          </div>

          <FooterLinks
            title="Explore"
            links={shopLinks}
          />

          <FooterLinks
            title="Customer care"
            links={customerLinks}
          />

          <ContactInformation />
        </div>

        <div className="footer-bottom">
          <small>
            © {copyrightYear} {brand.name}. All rights reserved.
          </small>

          <small>
            {brand.currency} · {brand.locale}
          </small>
        </div>
      </div>
    </footer>
  );
}

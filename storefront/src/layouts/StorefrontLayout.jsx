import { Outlet, useLocation } from "react-router-dom";

import WhatsAppChat from
  "../components/common/WhatsAppChat";

import StorefrontHeader from
  "../components/layout/StorefrontHeader";

import StorefrontFooter from
  "../components/layout/StorefrontFooter";

export default function StorefrontLayout() {
  const { pathname } = useLocation();

  const showWhatsApp =
    !/^\/(checkout|cart|account)(\/|$)/i.test(pathname);

  return (
    <div className="storefront">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>

      <StorefrontHeader />

      <main
        id="main-content"
        className="container main-content"
        tabIndex={-1}
      >
        <Outlet />
      </main>

      <StorefrontFooter />

      {showWhatsApp && <WhatsAppChat floating />}
    </div>
  );
}

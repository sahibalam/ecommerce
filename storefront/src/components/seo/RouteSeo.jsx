import { useLocation } from "react-router-dom";

import { brand } from "../../config/brand";
import { getRouteSeo } from "../../utils/seo";

import PageSeo from "./PageSeo";

export default function RouteSeo() {
  const { pathname, search } = useLocation();

  const seo = getRouteSeo(
    pathname,
    search,
    brand.name
  );

  return (
    <PageSeo
      {...seo}
      path={pathname}
    />
  );
}

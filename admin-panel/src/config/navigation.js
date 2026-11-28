import {
  LayoutDashboard,
  Package,
  Layers,
  Library,
  Boxes,
  ShoppingCart,
  Users,
  CreditCard,
  Truck,
  Ticket,
  Star,
  BarChart3,
  Globe,
  Plug,
  Settings
} from "lucide-react";

const navigation = [
  {
    title: "Overview",
    items: [
      { label: "Dashboard", path: "/dashboard", icon: LayoutDashboard }
    ]
  },
  {
    title: "Catalog",
    items: [
      { label: "Products", path: "/products", icon: Package },
      { label: "Categories", path: "/categories", icon: Layers },
      { label: "Collections", path: "/collections", icon: Library },
      { label: "Inventory", path: "/inventory", icon: Boxes }
    ]
  },
  {
    title: "Sales",
    items: [
      { label: "Orders", path: "/orders", icon: ShoppingCart },
      { label: "Customers", path: "/customers", icon: Users },
      { label: "Payments", path: "/payments", icon: CreditCard },
      { label: "Shipping", path: "/shipping", icon: Truck }
    ]
  },
  {
    title: "Marketing",
    items: [
      { label: "Coupons", path: "/coupons", icon: Ticket },
      { label: "Reviews", path: "/reviews", icon: Star }
    ]
  },
  {
    title: "Management",
    items: [
      { label: "Reports", path: "/reports", icon: BarChart3 },
      { label: "Website", path: "/website", icon: Globe },
      { label: "Integrations", path: "/integrations", icon: Plug },
      { label: "Settings", path: "/settings", icon: Settings }
    ]
  }
];

export default navigation;

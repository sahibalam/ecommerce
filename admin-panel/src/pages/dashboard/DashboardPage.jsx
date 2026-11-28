import { Link } from "react-router-dom";

import {
  IndianRupee,
  ShoppingCart,
  Package,
  Users,
  BarChart3,
  ShoppingBag,
  PackagePlus,
  Layers,
  ArrowRight
} from "lucide-react";

import useAuth from "../../hooks/useAuth";

const metrics = [
  {
    title: "Total Revenue",
    icon: IndianRupee,
    color: "green"
  },
  {
    title: "Total Orders",
    icon: ShoppingCart,
    color: "blue"
  },
  {
    title: "Active Products",
    icon: Package,
    color: "purple"
  },
  {
    title: "Customers",
    icon: Users,
    color: "orange"
  }
];

export default function DashboardPage() {
  const { admin } = useAuth();

  return (
    <div className="dashboard-page">
      <div className="page-heading">
        <div>
          <h1>Dashboard</h1>
          <p>
            Welcome back, {admin?.fullName}.
            Here is your store overview.
          </p>
        </div>
      </div>

      <div className="metric-grid">
        {metrics.map(metric => {
          const Icon = metric.icon;

          return (
            <article className="metric-card" key={metric.title}>
              <div className={`metric-icon metric-${metric.color}`}>
                <Icon size={23} />
              </div>

              <p>{metric.title}</p>
              <strong>—</strong>
              <small>Data not connected</small>
            </article>
          );
        })}
      </div>

      <div className="dashboard-grid">
        <section className="admin-card">
          <div className="card-heading">
            <h2>Sales Overview</h2>
            <span className="neutral-label">Pending integration</span>
          </div>

          <div className="dashboard-empty-state">
            <BarChart3 size={46} />
            <h3>Sales analytics not available yet</h3>
            <p>
              Revenue and sales trends will appear
              when the orders and payments modules are connected.
            </p>
          </div>
        </section>

        <section className="admin-card">
          <div className="card-heading">
            <h2>Quick Actions</h2>
          </div>

          <div className="quick-actions">
            <Link to="/products">
              <PackagePlus size={22} />
              <div>
                <strong>Manage Products</strong>
                <small>Product catalog</small>
              </div>
              <ArrowRight size={17} />
            </Link>

            <Link to="/categories">
              <Layers size={22} />
              <div>
                <strong>Manage Categories</strong>
                <small>Organize your catalog</small>
              </div>
              <ArrowRight size={17} />
            </Link>

            <Link to="/orders">
              <ShoppingCart size={22} />
              <div>
                <strong>View Orders</strong>
                <small>Order management</small>
              </div>
              <ArrowRight size={17} />
            </Link>
          </div>
        </section>
      </div>

      <section className="admin-card">
        <div className="card-heading">
          <h2>Recent Orders</h2>

          <Link className="text-link" to="/orders">
            View all orders
            <ArrowRight size={16} />
          </Link>
        </div>

        <div className="dashboard-empty-state">
          <ShoppingBag size={42} />
          <h3>Order management not connected</h3>
          <p>Recent orders will be displayed here.</p>
        </div>
      </section>
    </div>
  );
}

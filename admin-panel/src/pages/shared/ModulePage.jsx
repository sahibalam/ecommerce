import { Link } from "react-router-dom";
import { Construction, ArrowLeft } from "lucide-react";

export default function ModulePage({ title }) {
  return (
    <div>
      <div className="page-heading">
        <div>
          <h1>{title}</h1>
          <p>Manage your store {title.toLowerCase()}.</p>
        </div>
      </div>

      <section className="admin-card">
        <div className="dashboard-empty-state module-empty">
          <Construction size={48} />
          <h3>{title} module</h3>
          <p>
            This module is planned but not implemented yet.
          </p>

          <Link className="text-link" to="/dashboard">
            <ArrowLeft size={17} />
            Back to dashboard
          </Link>
        </div>
      </section>
    </div>
  );
}

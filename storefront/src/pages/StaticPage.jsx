import { Link } from "react-router-dom";

export default function StaticPage({ title, message }) {
  return (
    <section className="state-panel">
      <h1>{title}</h1>
      <p>{message}</p>
      <Link className="button" to="/products">
        Explore products
      </Link>
    </section>
  );
}

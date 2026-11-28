import { Link } from "react-router-dom";
import { Leaf, ArrowRight } from "lucide-react";
import { brand } from "../../config/brand";

export default function BrandStory() {
  if (!brand.story.enabled) return null;

  return (
    <section className="brand-story">
      <Leaf size={36} strokeWidth={1.3} aria-hidden="true" />

      <span className="section-eyebrow">
        YOUR EVERYDAY RITUAL
      </span>

      <h2>{brand.story.title}</h2>

      <p>{brand.story.description}</p>

      <Link
        className="view-all-link"
        to={brand.story.buttonLink}
      >
        {brand.story.buttonText}
        <ArrowRight size={18} aria-hidden="true" />
      </Link>
    </section>
  );
}

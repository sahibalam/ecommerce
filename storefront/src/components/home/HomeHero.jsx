import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { brand } from "../../config/brand";

export default function HomeHero() {
  const hero = brand.hero;

  const imageUrl = hero.imageUrl ||
    `${import.meta.env.BASE_URL}branding/hero-artwork.svg`;

  return (
    <section className="professional-hero">
      <div className="professional-hero-content">
        <span className="section-eyebrow">
          {hero.eyebrow}
        </span>

        <h1>{hero.title}</h1>

        <p>{hero.description}</p>

        <Link className="button hero-button" to={hero.buttonLink}>
          {hero.buttonText}
          <ArrowRight size={19} aria-hidden="true" />
        </Link>
      </div>

      <div className="professional-hero-media">
        <img
          src={imageUrl}
          alt={hero.imageAlt}
          width="640"
          height="620"
          fetchPriority="high"
          referrerPolicy="no-referrer"
        />
      </div>
    </section>
  );
}

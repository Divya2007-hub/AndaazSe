import { Link } from "react-router-dom";
import { BookOpen, Users, Mic, ArrowRight } from "lucide-react";
import { Start } from "../components/Layout";
import { ShelfPreview, ChaiExample } from "./HomeFeatures";

export default function Home() {
  return (
    <>
      <div className="hero">
        <div
          className="photo"
          role="img"
          aria-label="An Indian family meal of curry, fragrant rice and flatbread"
        />
        <div className="wrap">
          <div className="intro">
            <div className="eyebrow">
              <span />
              Preserving Generations of Taste
            </div>
            <h1>
              Recipes aren't measured. <em>They're remembered.</em>
            </h1>
            <p>
              Record a recipe in a loved one’s voice. Save the steps, the little
              tips and the way they say “just a pinch” in a cookbook your family
              can share.
            </p>
            <div className="actions">
              <Start />
              <Link className="btn outline" to="/cookbook">
                <BookOpen size={18} />
                Explore Cookbook
              </Link>
            </div>
          </div>
        </div>
      </div>
      <section id="how" className="wrap center">
        <div className="eyebrow">From one kitchen to another</div>
        <h2>Keep the voice behind the recipe</h2>
        <div className="steps kitchenTour">
          {[
            {
              Icon: Mic,
              title: "Record the little details",
              text: "Talk through the dish as you cook. Choose to save the original audio so you can hear those familiar instructions again.",
              to: "/studio",
              action: "Start recording",
            },
            {
              Icon: Users,
              title: "Invite your family",
              text: "Create a private circle in Collaborator. Choose which recipes and recordings to share with loved ones. Public cookbooks stay voice-free.",
              to: "/circles",
              action: "Explore Collaborator",
            },
            {
              Icon: BookOpen,
              title: "Find the right amount",
              text: "Say “thoda sa” as you normally would. Andaaz Se compares similar recipes and suggests an amount for your batch. You decide what goes in your book.",
              to: "/discover",
              action: "Discover recipes",
            },
          ].map(({ Icon, title, text, to, action }) => (
            <article key={to}>
              <Icon />
              <h3>{title}</h3>
              <p>{text}</p>
              <Link to={to}>
                {action} <ArrowRight size={16} />
              </Link>
            </article>
          ))}
        </div>
      </section>
      <ShelfPreview />
      <ChaiExample />
      <section className="wrap center">
        <img className="mx-auto w-20" src="/mark.svg" alt="" />
        <h2>Give your family recipes a home.</h2>
        <Link className="btn" to="/studio">
          Start Recording <ArrowRight />
        </Link>
      </section>
    </>
  );
}

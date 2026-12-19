import { Link } from "react-router-dom";
import {
  BookOpen,
  ScrollText,
  ChefHat,
  NotebookPen,
  ArrowRight,
} from "lucide-react";
import { ShelfPreview, ChaiExample } from "./HomeFeatures";
import { Start } from "../components/Layout";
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
              Preserve your grandmother's cooking wisdom. Turn her natural
              cooking instructions into recipes anyone can follow.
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
        <div className="eyebrow">How it works</div>
        <h2>From the kitchen to the page</h2>
        <div className="steps">
          {[
            [
              ChefHat,
              "Cook your way",
              "Speak naturally as you cook. Keep the extra spoonfuls and changes of heart.",
            ],
            [
              NotebookPen,
              "Watch the recipe take shape",
              "See quantities add up live. Mark a handful as an estimate and refine it when you know more.",
            ],
            [
              ScrollText,
              "Keep it in the family",
              "Add a name and a family tip. Save your recipe in the cookbook or print a copy to pass on.",
            ],
          ].map(([Icon, title, text]: any) => (
            <article key={title}>
              <Icon />
              <h3>{title}</h3>
              <p>{text}</p>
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

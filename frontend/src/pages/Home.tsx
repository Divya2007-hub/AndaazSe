import { Link } from "react-router-dom";
import {
  BookOpen,
  ScrollText,
  ChefHat,
  NotebookPen,
  ArrowRight,
  Plus,
  RotateCcw,
} from "lucide-react";
import { useState } from "react";
import { Start } from "../components/Layout";
export default function Home() {
  const [added, set] = useState(false);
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
              Some recipes are
              <br />
              never written down.
              <br />
              <em>Until now.</em>
            </h1>
            <p>
              Turn a handful of this, a pinch of that, and the little details
              only your family knows into a recipe you can pass down.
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
              "Enter ingredients and instructions as you go. Keep the extra spoonfuls and changes of heart.",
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
      <div className="band">
        <section className="wrap split">
          <div>
            <div className="eyebrow">Interactive example</div>
            <h2>
              A little more, <em>andaaz se.</em>
            </h2>
            <p>
              Another handful of carrots changes the running total. The sugar
              stays as you recorded it. A cook’s estimate has its own label, and
              suggestions stay separate until you add them.
            </p>
          </div>
          <article className="paper">
            <h3>Gajar ka halwa</h3>
            <ul aria-live="polite">
              <li>
                Carrots <b>{added ? "1,200" : "1,000"} g</b>
              </li>
              <li>
                Sugar <b>Estimated · 180 g</b>
              </li>
            </ul>
            <button className="btn" onClick={() => set(!added)}>
              {added ? (
                <>
                  <RotateCcw />
                  Reset example
                </>
              ) : (
                <>
                  <Plus />
                  Add 200 g carrots
                </>
              )}
            </button>
          </article>
        </section>
      </div>
      <section className="wrap center">
        <img className="mx-auto w-20" src="/mark.svg" alt="" />
        <h2>Give your family recipes a home.</h2>
        <Link className="btn" to="/studio">
          Start Cooking <ArrowRight />
        </Link>
      </section>
    </>
  );
}

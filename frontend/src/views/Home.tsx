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
      <section className="wrap split">
        <div>
          <h2>Why recipes get lost</h2>
          <p>
            A handwritten list rarely says when the ghee begins to separate or
            how the carrots should feel. Your voice carries those details.
          </p>
        </div>
        <div>
          <h2>A little help with measures</h2>
          <p>
            When you say “a little”, similar recipes can help us suggest an
            amount. Your words stay alongside each suggestion.
          </p>
        </div>
      </section>
      <div className="band">
        <section className="wrap split">
          <div>
            <div className="eyebrow">Try an example</div>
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
                Sugar <b>180 g · Suggested</b>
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
          Start Recording <ArrowRight />
        </Link>
      </section>
    </>
  );
}

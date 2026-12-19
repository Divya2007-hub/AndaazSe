import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, Minus, Plus } from "lucide-react";
import { BookCover, type Design } from "../components/BookCover";
import { ingredientImage } from "../components/foodCatalog";
import type { Recipe } from "../types";
import { Reader } from "./Magazine";
import "./homeFeatures.css";

type Featured = Design & { slug: string };
const sample: Design = {
  title: "My family recipes",
  author: "Your name",
  color: "clay",
  cover: "paneer-butter-masala",
};

export function ShelfPreview() {
  const [books, set] = useState<Featured[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/library/featured", { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : []))
      .then((rows) => set(rows))
      .catch(() => {});
    return () => controller.abort();
  }, []);
  return (
    <section className="wrap shelfPreview" aria-labelledby="shelf-heading">
      <div>
        <div className="eyebrow">Community cookbooks</div>
        <h2 id="shelf-heading">
          One dish, <em>many kitchens.</em>
        </h2>
        <p>
          Search for a favourite dish and see how different families make it.
          Give your own book a name and a cover, then choose which recipes to
          share.
        </p>
        <div className="actions">
          <Link className="btn" to="/discover">
            Discover cookbooks <ArrowRight />
          </Link>
          <Link className="shelfCreate" to="/cookbook">
            Make my own book
          </Link>
        </div>
      </div>
      <div className="homeVolumes">
        {books.length ? (
          books.map((book) => (
            <Link
              key={book.slug}
              aria-label={"Open " + book.title + " by " + book.author}
              className="libVolume"
              to={"/discover?book=" + book.slug}
            >
              <BookCover book={book} eager />
            </Link>
          ))
        ) : (
          <Link
            className="libVolume"
            to="/cookbook"
            aria-label="Customize your own cookbook"
          >
            <BookCover book={sample} />
          </Link>
        )}
      </div>
    </section>
  );
}

const spices = ["Ginger", "Cardamom", "Both"] as const;
const sweetness = ["None", "Light", "Regular"] as const;
type Spice = (typeof spices)[number];
type Sweet = (typeof sweetness)[number];

function chaiRecipe(cups: number, spice: Spice, sweet: Sweet): Recipe {
  const ingredients: Recipe["ingredients"] = [];
  function add(ingredient: string, perCup: number, unit: string) {
    ingredients.push({
      ingredient,
      quantity: String(perCup * cups),
      unit,
      estimated: false,
    });
  }
  add("Water", 120, "ml");
  add("Milk", 120, "ml");
  add("Tea leaves", 1, "tsp");
  if (spice !== "Cardamom") add("Ginger", 3, "g");
  if (spice !== "Ginger") add("Cardamom", 1, cups === 1 ? "pod" : "pods");
  if (sweet !== "None") add("Sugar", sweet === "Regular" ? 1 : 0.5, "tsp");
  const aromatics =
    spice === "Both" ? "ginger and cardamom" : spice.toLowerCase();
  return {
    session_id: "chai-example",
    title: "Masala Chai",
    category: "Tea time",
    cuisine: "Indian",
    duration: "8 min",
    servings: cups,
    ingredients,
    instructions: [
      "Lightly crush the " + aromatics + ". Simmer in the water for 3 minutes.",
      "Stir in the tea leaves and simmer for another minute.",
      "Pour in the milk" +
        (sweet === "None" ? "" : " and stir in the sugar") +
        ". Bring to a gentle boil, then lower the heat and simmer for 2 minutes.",
      "Strain into " +
        (cups === 1 ? "a cup" : cups + " cups") +
        " and serve hot.",
    ],
    tips: "Use a deep saucepan so the milk has room to rise.",
    family: "",
    favorite: false,
    complete: true,
    history: [],
    editable: [],
    latest: null,
    planned: [],
    suggested: [],
    cues: [],
    lots: [],
    context: {
      dish: "Masala Chai",
      provider: "example",
      pending: [],
      version: 0,
    },
    estimation: {
      profile: [],
      settings: {},
      ledger: {},
      estimates: {},
      revisions: {},
      unknown: [],
      ranked: [],
    },
  };
}

function Choice<T extends string>({
  label,
  values,
  value,
  choose,
}: {
  label: string;
  values: readonly T[];
  value: T;
  choose: (value: T) => void;
}) {
  return (
    <fieldset className="chaiChoices">
      <legend>{label}</legend>
      {values.map((option) => (
        <button
          key={option}
          aria-pressed={value === option}
          onClick={() => choose(option)}
        >
          {option}
        </button>
      ))}
    </fieldset>
  );
}

export function ChaiExample() {
  const [cups, count] = useState(2),
    [spice, flavour] = useState<Spice>("Both"),
    [sweet, sugar] = useState<Sweet>("Light");
  const [issue, open] = useState<Recipe[]>();
  const trigger = useRef<HTMLButtonElement>(null);
  const recipe = chaiRecipe(cups, spice, sweet);
  if (issue)
    return (
      <section className="zine">
        <Reader
          publicView
          data={issue}
          destination={issue[0].session_id}
          t={(line) => line}
          update={() => {}}
          close={() => {
            open(undefined);
            requestAnimationFrame(() => {
              trigger.current?.focus({ preventScroll: true });
              trigger.current
                ?.closest("section")
                ?.scrollIntoView({ block: "center" });
            });
          }}
        />
      </section>
    );
  return (
    <div className="band">
      <section className="wrap chaiDemo" aria-labelledby="chai-heading">
        <div>
          <div className="eyebrow">Try an example</div>
          <h2 id="chai-heading">
            How do you take <em>your chai?</em>
          </h2>
          <p>
            Choose your spices and sweetness, then see your recipe on a cookbook
            page.
          </p>
          <div className="chaiCups">
            <b>Cups</b>
            <div>
              <button
                aria-label="Fewer cups"
                disabled={cups === 1}
                onClick={() => count(cups - 1)}
              >
                <Minus size={18} />
              </button>
              <output>{cups}</output>
              <button
                aria-label="More cups"
                disabled={cups === 8}
                onClick={() => count(cups + 1)}
              >
                <Plus size={18} />
              </button>
            </div>
          </div>
          <Choice
            label="Spices"
            values={spices}
            value={spice}
            choose={flavour}
          />
          <Choice
            label="Sugar"
            values={sweetness}
            value={sweet}
            choose={sugar}
          />
        </div>
        <article className="chaiPage">
          <div className="chaiTop">
            <div>
              <div className="eyebrow">Tea time</div>
              <h3>Masala Chai</h3>
              <span>
                {cups} {cups === 1 ? "cup" : "cups"} · 8 min
              </span>
            </div>
            <img
              src="/chai.webp"
              alt="A glass of masala chai on a saucer"
              loading="lazy"
            />
          </div>
          <ul aria-live="polite" aria-label="Chai ingredients">
            {recipe.ingredients.map((i) => (
              <li key={i.ingredient}>
                <img
                  src={ingredientImage(i.ingredient)}
                  alt=""
                  loading="lazy"
                />
                {i.ingredient}
                <b>
                  {i.quantity} {i.unit === "pod" && cups > 1 ? "pods" : i.unit}
                </b>
              </li>
            ))}
          </ul>
          <button ref={trigger} className="btn" onClick={() => open([recipe])}>
            <BookOpen />
            Preview my recipe
          </button>
        </article>
      </section>
    </div>
  );
}

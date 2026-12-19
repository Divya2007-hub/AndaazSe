import { scaled, adjustStep } from "./portions";
import { useState, useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Minus,
  Plus,
  ArrowRight,
  ChefHat,
  Search,
  ArrowLeftRight,
} from "lucide-react";
import { api } from "../services/api";
import { Voice, CircleVoice } from "../components/Voice";
import { ingredientImage, localDish } from "../components/foodCatalog";
import { amount } from "../components/Recipe";
import type { Recipe } from "../types";
import type { Shelf } from "./Circles";
import "./kitchen.css";

type Choice = {
  title: string;
  ingredients: string[];
  session_id: string;
  book?: string;
  author?: string;
};
type Listing = {
  slug: string;
  author: string;
  mine: boolean;
  recipes: Choice[];
};
const swaps: Record<string, string[]> = {
  milk: ["Oat milk", "Soy milk"],
  butter: ["Ghee", "Neutral oil"],
  ghee: ["Butter", "Neutral oil"],
  cream: ["Cashew cream", "Coconut cream"],
  paneer: ["Firm tofu"],
  tofu: ["Paneer"],
  yogurt: ["Plain plant yogurt", "Sour cream"],
  lemon: ["Lime"],
  lime: ["Lemon"],
  sugar: ["Jaggery", "Brown sugar"],
  jaggery: ["Brown sugar"],
  cashew: ["Blanched almonds", "Sunflower seeds"],
  coriander: ["Parsley", "Mint"],
  mint: ["Coriander"],
  ginger: ["Ground ginger"],
  garlic: ["Garlic powder"],
  onion: ["Shallots"],
  tomato: ["Tomato purée"],
  "green-chilli": ["Chilli flakes"],
  "red-chilli-powder": ["Paprika"],
  "black-pepper": ["White pepper"],
  cardamom: ["Cinnamon"],
  rice: ["Millet", "Quinoa"],
  potato: ["Sweet potato"],
  spinach: ["Kale"],
  oil: ["Ghee"],
  almond: ["Cashews"],
  honey: ["Maple syrup"],
  "tea-leaves": ["Tea bags"],
  "dark-chocolate": ["Semi-sweet chocolate"],
  cinnamon: ["Cardamom"],
  cumin: ["Ground cumin"],
  besan: ["Chickpea flour"],
  "coconut-milk": ["Oat cream"],
  "coriander-powder": ["Ground coriander seeds"],
};
function key(s: string) {
  return (
    ingredientImage(s)?.split("/").pop()?.replace(".webp", "") ||
    s.trim().toLowerCase()
  );
}
function items(r: Recipe) {
  return (
    r.estimation.batch?.items ??
    r.ingredients.map((i) => ({
      ...i,
      role: "required",
      phrase: "",
      upper: undefined,
    }))
  );
}
export default function Cook() {
  const [params] = useSearchParams(),
    id = params.get("recipe"),
    circle = params.get("circle"),
    book = params.get("book");
  const [recipe, set] = useState<Recipe>(),
    [error, fail] = useState("");
  useEffect(() => {
    if (!id) return;
    let live = true;
    set(undefined);
    fail("");
    const source = circle
      ? api<Shelf>("/library/circles/" + encodeURIComponent(circle)).then((s) =>
          s.members.flatMap((m) => m.recipes).find((r) => r.session_id === id),
        )
      : book
        ? api<{ recipes: Recipe[] }>(
            "/library/book/" + encodeURIComponent(book),
          ).then((b) => b.recipes.find((r) => r.session_id === id))
        : api<Recipe>("/recipes/" + encodeURIComponent(id));
    source
      .then((r) => {
        if (live) {
          if (!r) fail("This recipe is no longer shared.");
          else set(r);
        }
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [id, circle, book]);
  return (
    <section className="wrap hearth">
      <div className="eyebrow">Cook Mode</div>
      {!id ? (
        <Picker />
      ) : recipe && recipe.session_id === id ? (
        <CookRecipe key={id} r={recipe} circle={circle} book={book} />
      ) : (
        <p>{error || "Opening recipe…"}</p>
      )}
      {id && (
        <Link className="chooseAgain" to="/cook">
          Choose another recipe →
        </Link>
      )}
    </section>
  );
}
function Picker() {
  const [all, set] = useState<Choice[]>([]),
    [query, find] = useState(""),
    [stock, change] = useState(""),
    [ready, done] = useState(false),
    [error, fail] = useState("");
  useEffect(() => {
    Promise.all([
      api<Listing[]>("/library"),
      api<{ name: string | null }>("/auth/me"),
    ])
      .then(async ([books, user]) => {
        const own = user.name ? await api<Recipe[]>("/recipes") : [];
        set([
          ...own.map((r) => ({
            title: r.title,
            session_id: r.session_id,
            ingredients: items(r).map((i) => i.ingredient),
          })),
          ...books
            .filter((b) => !b.mine)
            .flatMap((b) =>
              b.recipes.map((r) => ({ ...r, book: b.slug, author: b.author })),
            ),
        ]);
      })
      .catch(() => fail("Couldn’t load recipes. Refresh to try again."))
      .finally(() => done(true));
  }, []);
  const pantry = new Set(
    stock
      .split(/[,;\n]+/)
      .filter((s) => s.trim())
      .map(key),
  );
  const results = all
    .filter((r) =>
      [r.title, ...r.ingredients]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    )
    .map((r) => {
      const missing = r.ingredients.filter((s) => !pantry.has(key(s)));
      return { r, missing, hits: r.ingredients.length - missing.length };
    })
    .filter((x) => !pantry.size || x.hits)
    .sort((a, b) =>
      pantry.size ? a.missing.length - b.missing.length || b.hits - a.hits : 0,
    );
  return (
    <>
      <h1>What shall we cook?</h1>
      <p>
        Pick a recipe from your cookbook or the community, or{" "}
        <Link to="/studio">record a new one</Link>.
      </p>
      <div className="hearthGrid">
        <label className="paper">
          <Search /> Find a recipe
          <input
            type="search"
            placeholder="Try masala chai"
            value={query}
            onChange={(e) => find(e.target.value)}
          />
        </label>
        <label className="paper">
          <ChefHat /> What’s in my kitchen?
          <input
            placeholder="Milk, ginger, tea leaves"
            value={stock}
            onChange={(e) => change(e.target.value)}
          />
          <small>
            Separate ingredients with commas. Closest matches appear first.
          </small>
        </label>
      </div>
      <h2>{pantry.size ? "From your ingredients" : "Choose a recipe"}</h2>
      {error ||
        (!ready
          ? "Looking through cookbooks…"
          : !results.length
            ? "No matches yet. Try another ingredient or dish."
            : "")}
      <div className="mealGrid">
        {results.map(({ r, missing, hits }) => {
          const image = localDish(r.title);
          return (
            <Link
              key={r.session_id}
              to={
                "/cook?recipe=" +
                r.session_id +
                (r.book ? "&book=" + r.book : "")
              }
            >
              {image ? <img src={"/" + image + ".webp"} alt="" /> : <ChefHat />}
              <div>
                <small>{r.author || "My cookbook"}</small>
                <strong>{r.title}</strong>
                {!!pantry.size && (
                  <small>
                    {hits} matched ·{" "}
                    {missing.length
                      ? "Missing " + missing.join(", ")
                      : "All listed ingredients on hand"}
                  </small>
                )}
              </div>
              <ArrowRight />
            </Link>
          );
        })}
      </div>
    </>
  );
}
function CookRecipe({
  r,
  circle,
  book,
}: {
  r: Recipe;
  circle: string | null;
  book: string | null;
}) {
  const [base, original] = useState(r.servings || 1),
    [portions, serve] = useState(r.servings || 1),
    [step, go] = useState(0),
    [changes, change] = useState<Record<number, string>>({});
  const method = r.directions?.length
    ? r.directions
    : r.reconciliation?.method?.length
      ? r.reconciliation.method.map((m) => m.text)
      : r.instructions || [];
  const scale = (q?: string) => scaled(q, portions / base);
  return (
    <>
      <h1>{r.title}</h1>
      {circle ? (
        <CircleVoice circle={circle} id={r.session_id} clips={r.voice} />
      ) : (
        !book && <Voice id={r.session_id} />
      )}
      <div className="hearthGrid">
        <article className="paper">
          <div className="portion">
            <h2>Servings</h2>
            <button
              aria-label="Decrease servings"
              disabled={portions <= 1}
              onClick={() => serve(portions - 1)}
            >
              <Minus />
            </button>
            <strong>{portions}</strong>
            <button
              aria-label="Increase servings"
              disabled={portions >= 100}
              onClick={() => serve(portions + 1)}
            >
              <Plus />
            </button>
          </div>
          {!r.servings && (
            <label>
              Original servings unknown. Set the starting number
              <input
                type="number"
                min="1"
                max="100"
                defaultValue="1"
                onChange={(e) => {
                  const n = e.target.valueAsNumber;
                  if (Number.isInteger(n) && n >= 1 && n <= 100) {
                    original(n);
                    serve(n);
                  }
                }}
              />
            </label>
          )}
          <p>
            Check off each ingredient. Changes apply to this cooking session
            only.
          </p>
          {items(r).map((item, i) => {
            const choices = swaps[key(item.ingredient)] || [],
              qty =
                amount(scale(item.quantity), item.unit, scale(item.upper)) ||
                item.phrase ||
                "As needed";
            return (
              <div className="shareLine" key={i}>
                <label>
                  <input type="checkbox" />
                  <strong>{changes[i] || item.ingredient}</strong>
                  {item.role && item.role !== "required" && (
                    <small>{item.role}</small>
                  )}
                  <span>{qty}</span>
                </label>
                <details>
                  <summary>
                    <ArrowLeftRight size={14} /> Substitute
                  </summary>
                  {choices.map((s) => (
                    <button
                      className="swap"
                      key={s}
                      onClick={() => change({ ...changes, [i]: s })}
                    >
                      {s}
                    </button>
                  ))}
                  <label>
                    Choose your own
                    <input
                      value={changes[i] || ""}
                      placeholder={item.ingredient}
                      onChange={(e) =>
                        change({ ...changes, [i]: e.target.value })
                      }
                    />
                  </label>
                  {changes[i] && (
                    <button onClick={() => change({ ...changes, [i]: "" })}>
                      Restore {item.ingredient}
                    </button>
                  )}
                </details>
                {changes[i] && (
                  <small>
                    Replacing {item.ingredient}. Amount shown is for the
                    original ingredient. Adjust for taste and texture.
                  </small>
                )}
              </div>
            );
          })}
        </article>
        <article className="paper stepCard">
          <div className="eyebrow">
            {step < method.length
              ? "Step " + (step + 1) + " of " + method.length
              : "Cook Mode"}
          </div>
          <progress
            max={method.length || 1}
            value={Math.min(step + 1, method.length)}
          />
          <h2 aria-live="polite">
            {method.length
              ? method[step]
                ? adjustStep(method[step], items(r), portions / base)
                : "Ready to serve!"
              : "No method recorded. Use the ingredient list as your guide."}
          </h2>
          {base !== portions && (
            <p>
              Follow the scaled ingredient list. Only exact amounts in steps
              update. Recordings stay original.
            </p>
          )}
          {Object.values(changes).some(Boolean) && (
            <p>Steps use the original ingredient names.</p>
          )}
          {!!method.length && (
            <div className="actions">
              <button disabled={!step} onClick={() => go(step - 1)}>
                Previous
              </button>
              <button
                className="btn"
                onClick={() => go(step === method.length ? 0 : step + 1)}
              >
                {step === method.length
                  ? "Start again"
                  : step === method.length - 1
                    ? "Finish"
                    : "Next step"}{" "}
                <ArrowRight />
              </button>
            </div>
          )}
          {r.tips && <p>{r.tips}</p>}
        </article>
      </div>
    </>
  );
}

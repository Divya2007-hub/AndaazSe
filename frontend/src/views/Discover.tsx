import { FoodImage, LocalIllustrations } from "../components/FoodImage";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  BookOpen,
  TrendingUp,
  Sparkles,
  Search,
  ArrowUpRight,
} from "lucide-react";
import { api } from "../services/api";
import type { Recipe } from "../types";
import { BookCover, type Design } from "../components/BookCover";
import { ingredientImage, localDish } from "../components/foodCatalog";
import { Reader } from "./Magazine";

type Dish = {
  session_id: string;
  title: string;
  category: string;
  cuisine: string;
  ingredients: string[];
  reads: number;
};
type Listing = Design & { slug: string; mine: boolean; recipes: Dish[] };
type Edition = Design & { recipes: Recipe[] };
function track(id: string) {
  try {
    const visitor =
      localStorage.getItem("library-reader") || crypto.randomUUID();
    localStorage.setItem("library-reader", visitor);
    void fetch("/api/library/open/" + id, {
      method: "POST",
      headers: { "X-Reader": visitor },
    }).catch(() => {});
  } catch {
    /* Reading still works when storage is blocked. */
  }
}
const clean = (s: string) =>
  s
    .normalize("NFC")
    .toLowerCase()
    .replace(/[-_]+/g, " ")
    .replace(/\bpanner\b/g, "paneer")
    .trim();
const term = (s: string) => ingredientImage(s) ?? clean(s);
export default function Discover() {
  const [params, change] = useSearchParams();
  const slug = params.get("book"),
    tab = params.get("tab") || "books",
    query = params.get("q") || "";
  const [books, list] = useState<Listing[]>(),
    [edition, open] = useState<Edition>(),
    [error, fail] = useState("");
  const [saved, set] = useState<Recipe[]>(),
    [signed, login] = useState(false);
  useEffect(() => {
    let active = true;
    fail("");
    open(undefined);
    const report = (e: Error) => {
      if (active) fail(e.message);
    };
    if (slug)
      api<Edition>("/library/book/" + encodeURIComponent(slug))
        .then((b) => {
          if (active) open(b);
        })
        .catch(report);
    else
      api<Listing[]>("/library")
        .then((b) => {
          if (active) list(b);
        })
        .catch(report);
    return () => {
      active = false;
    };
  }, [slug]);
  useEffect(() => {
    if (tab !== "recommended") return;
    api<{ name: string | null }>("/auth/me")
      .then(async (user) => {
        login(!!user.name);
        set(user.name ? await api<Recipe[]>("/recipes") : []);
      })
      .catch((e) => fail(e.message));
  }, [tab]);
  function navigate(fields: Record<string, string>, replace = false) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(fields))
      value ? next.set(key, value) : next.delete(key);
    change(next, { replace });
  }
  const close = () => navigate({ book: "", recipe: "" }, true);
  if (slug)
    return (
      <section className="zine">
        {error ? (
          <div className="wrap">
            {error} <button onClick={close}>Back to Discover</button>
          </div>
        ) : edition && edition.slug === slug ? (
          <LocalIllustrations.Provider value={true}>
            <Reader
              key={slug}
              data={edition.recipes}
              destination={params.get("recipe") || ""}
              publicView
              book={edition}
              t={(text) => text}
              onRead={track}
              close={close}
            />
          </LocalIllustrations.Provider>
        ) : (
          <p className="wrap">Opening cookbook…</p>
        )}
      </section>
    );
  const words = clean(query).split(/\s+/);
  const alias = ingredientImage(query);

  const matches = (values: string[]) => {
    const line = clean(values.join(" "));
    return words.every((w) => line.includes(w));
  };
  const results = (books || []).flatMap((book) => {
    const dishes = book.recipes.filter(
      (r) =>
        (alias && r.ingredients.some((n) => ingredientImage(n) === alias)) ||
        matches([
          r.title,
          book.title,
          book.author,
          r.category,
          r.cuisine,
          ...r.ingredients,
        ]),
    );
    return dishes.length ? [{ book, dishes }] : [];
  });
  const known = new Set(
    (saved || []).flatMap((r) =>
      (r.estimation.batch?.items || r.ingredients).map((i) =>
        term(i.ingredient),
      ),
    ),
  );
  const tastes = new Set(
    (saved || [])
      .flatMap((r) =>
        [r.cuisine, r.category].filter(Boolean).map((s) => clean(s!)),
      )
      .filter((s) => s !== "family recipe"),
  );
  const alreadyMade = new Set((saved || []).map((r) => clean(r.title)));
  const suggested = new Set<string>();
  const ranked = results.flatMap(({ book, dishes }) =>
    dishes.map((dish) => {
      const common = dish.ingredients.filter(
        (n) =>
          known.has(term(n)) &&
          !["water", "salt", "oil", "sugar"].some((v) => term(n) === term(v)),
      );
      const style = [dish.cuisine, dish.category].find(
        (v) => v && tastes.has(clean(v)),
      );
      return {
        book,
        dish,
        score: common.length * 2 + (style ? 1 : 0),
        reason: common.length
          ? "You cook with " + common.slice(0, 2).join(" and ")
          : "More " + style,
      };
    }),
  );
  const trending = tab === "trending";
  const picks = trending
    ? ranked
        .filter((x) => x.dish.reads > 0)
        .sort((a, b) => b.dish.reads - a.dish.reads)
        .slice(0, 10)
    : ranked
        .filter(
          (x) =>
            !x.book.mine &&
            x.score > 0 &&
            !alreadyMade.has(clean(x.dish.title)),
        )
        .sort((a, b) => b.score - a.score || b.dish.reads - a.dish.reads)
        .filter(({ dish }) => {
          const title = clean(dish.title);
          if (suggested.has(title)) return false;
          suggested.add(title);
          return true;
        });
  return (
    <section className="libPage">
      <div className="wrap">
        <div className="libHead">
          <div className="eyebrow">ANDAAZ SE　✳　COMMUNITY LIBRARY</div>
          <h1>
            The cookbook <em>shelf</em>
          </h1>
          <div className="libSearch">
            <Search size={23} />
            <input
              type="search"
              aria-label="Search community recipes"
              placeholder="Search dishes, ingredients or cooks"
              value={query}
              onChange={(e) => navigate({ q: e.target.value }, true)}
            />
          </div>
        </div>
        <div className="libTabs">
          {(
            [
              ["books", "All books", BookOpen],
              ["trending", "Trending", TrendingUp],
              ["recommended", "Recommended", Sparkles],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              aria-pressed={tab === key}
              onClick={() => navigate({ tab: key })}
            >
              <Icon size={19} />
              {label}
            </button>
          ))}
        </div>
        {error ? (
          <p role="alert">{error}</p>
        ) : !books ? (
          <p>Loading cookbooks…</p>
        ) : (
          <>
            <div className="libLine">
              <h2>
                {tab === "books"
                  ? query.trim()
                    ? results.length +
                      " matching " +
                      (results.length === 1 ? "book" : "books")
                    : "From our kitchens"
                  : trending
                    ? "Top 10 this week"
                    : "Picked for you"}
              </h2>
              <Link to="/cookbook">
                My cookbook <ArrowUpRight size={17} />
              </Link>
            </div>
            {tab === "books" ? (
              <>
                <div className="libGrid">
                  {results.map(({ book, dishes }) => (
                    <article key={book.slug}>
                      <button
                        className="libVolume"
                        aria-label={"Open " + book.title}
                        onClick={() =>
                          navigate({
                            book: book.slug,
                            recipe:
                              query.trim() &&
                              !matches([book.author, book.title])
                                ? dishes[0].session_id
                                : "",
                          })
                        }
                      >
                        <BookCover book={book} />
                      </button>
                      <div className="libMeta">
                        <b>{book.author}</b>
                        <span>
                          {book.recipes.length}{" "}
                          {book.recipes.length === 1 ? "recipe" : "recipes"}
                        </span>
                      </div>
                      {query.trim() ? (
                        dishes.map((d) => (
                          <button
                            className="libMatch"
                            key={d.session_id}
                            onClick={() =>
                              navigate({
                                book: book.slug,
                                recipe: d.session_id,
                              })
                            }
                          >
                            {d.title}
                            <ArrowUpRight size={15} />
                          </button>
                        ))
                      ) : (
                        <p>
                          {dishes
                            .slice(0, 2)
                            .map((d) => d.title)
                            .join(" · ")}
                        </p>
                      )}
                    </article>
                  ))}
                </div>
                {!results.length && (
                  <p>
                    {books.length
                      ? "No matching books. Try another dish or ingredient."
                      : "No public books yet. Choose recipes in My cookbook to share the first one."}
                  </p>
                )}
              </>
            ) : (
              <>
                <p>
                  {trending ? (
                    "Ranked by distinct readers over the past seven days."
                  ) : !saved ? (
                    "Checking your cookbook…"
                  ) : !signed ? (
                    <>
                      <Link to="/cookbook">Sign in</Link> to see suggestions
                      based on what you cook.
                    </>
                  ) : !saved.length ? (
                    "Save your first recipe to get personal suggestions."
                  ) : (
                    "Based on ingredients and cuisines in your saved recipes."
                  )}
                </p>
                {(trending || !!saved?.length) && !picks.length && (
                  <p>
                    {trending
                      ? "No reads yet for these recipes this week."
                      : "No matches yet. Try another search or browse all books."}
                  </p>
                )}
                {picks.map(({ book, dish, reason }, i) => {
                  const photo = localDish(dish.title);
                  return (
                    <button
                      className="libRank"
                      key={dish.session_id}
                      onClick={() =>
                        navigate({ book: book.slug, recipe: dish.session_id })
                      }
                    >
                      {trending && <strong>{i + 1}</strong>}
                      {photo ? (
                        <img src={"/" + photo + ".webp"} alt="" />
                      ) : (
                        <LocalIllustrations.Provider value={true}>
                          <FoodImage name={dish.title} dish>
                            <span className="libMini">
                              <BookCover book={book} />
                            </span>
                          </FoodImage>
                        </LocalIllustrations.Provider>
                      )}
                      <span>
                        <b>{dish.title}</b>
                        <small>
                          {book.title} · {book.author}
                        </small>
                      </span>
                      <span className="libScore">
                        {trending
                          ? dish.reads +
                            " " +
                            (dish.reads === 1 ? "reader" : "readers")
                          : reason}
                      </span>
                      <ArrowUpRight size={20} />
                    </button>
                  );
                })}
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}

import { Link, useParams } from "react-router-dom";
import { useEffect, useState } from "react";
import { Heart, Trash2, BookOpen } from "lucide-react";
import {
  Cover,
  Heading,
  Ingredients,
  Steps,
  Notes,
} from "../components/Recipe";
import { Start } from "../components/Layout";
import { api } from "../services/api";
import type { Recipe } from "../types";
import { Timeline } from "../components/Timeline";
function useLoad<T>(path: string) {
  const [data, set] = useState<T>(),
    [error, fail] = useState("");
  useEffect(() => {
    let active = true;
    api<T>(path)
      .then((d) => {
        if (active) set(d);
      })
      .catch((e) => fail(e.message));
    return () => {
      active = false;
    };
  }, [path]);
  return { data, set, error, fail };
}
export function Cookbook() {
  const { data, set, error, fail } = useLoad<Recipe[]>("/recipes");
  const [search, find] = useState(""),
    [category, filter] = useState(""),
    [fav, toggle] = useState(false),
    [busy, lock] = useState(false);
  const list = data?.filter(
    (r) =>
      (!category || category === r.category) &&
      (!fav || r.favorite) &&
      [
        r.title,
        r.family,
        ...r.ingredients.map((i) => i.ingredient),
        ...(r.estimation?.variables || []).map((v) => v.ingredient),
      ]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  async function change(r: Recipe, remove = false) {
    if (remove && !confirm("Delete “" + r.title + "” from the cookbook?"))
      return;
    lock(true);
    fail("");
    try {
      await api(
        "/recipes/" + r.session_id,
        remove ? "DELETE" : "PATCH",
        remove ? undefined : { favorite: !r.favorite },
      );
      set(await api<Recipe[]>("/recipes"));
    } catch (e) {
      fail(String(e));
    } finally {
      lock(false);
    }
  }
  return (
    <section className="wrap workspace library">
      <div className="eyebrow">Your private collection</div>
      <h1>Family Cookbook</h1>
      <div className="actions filters">
        <input
          type="search"
          placeholder="Search recipes, family or ingredients"
          aria-label="Search recipes"
          onChange={(e) => find(e.target.value)}
        />
        <select aria-label="Category" onChange={(e) => filter(e.target.value)}>
          <option value="">All categories</option>
          {[...new Set(data?.map((r) => r.category))].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <button
          className={"btn " + (!fav ? "outline" : "")}
          aria-pressed={fav}
          onClick={() => toggle(!fav)}
        >
          <Heart />
          Favorites
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!data && !error && "Loading cookbook…"}
      {list && !list.length && (
        <section className="center">
          <BookOpen className="mx-auto" />
          <h2>
            {data?.length ? "No matching recipes" : "Your first page awaits"}
          </h2>
          {!data?.length && <Start />}
        </section>
      )}
      <div className="books">
        {list?.map((r) => (
          <article key={r.session_id} className="book paper">
            <Cover title={r.title} />
            <button
              className="heart"
              disabled={busy}
              aria-label={"Favorite " + r.title}
              aria-pressed={r.favorite}
              onClick={() => change(r)}
            >
              <Heart fill={r.favorite ? "currentColor" : "none"} />
            </button>
            <div className="bookText">
              <div className="eyebrow">{r.category}</div>
              <h3>{r.title}</h3>
              {r.family && <p className="byline">From {r.family}</p>}
              {(r.tips || r.preparation || r.method_notes) && (
                <p className="shortNote">
                  {r.tips || r.preparation || r.method_notes}
                </p>
              )}
              <div className="line">
                <Link to={"/recipe/" + r.session_id}>Open Recipe →</Link>
                <button
                  disabled={busy}
                  aria-label={"Delete " + r.title}
                  onClick={() => change(r, true)}
                >
                  <Trash2 size={19} />
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
import { Breakdown } from "../components/Quantities";
import { Export } from "../components/Export";
export function Viewer() {
  const { id } = useParams(),
    { data: r, error } = useLoad<Recipe>("/recipes/" + id);
  if (!r)
    return <section className="wrap">{error || "Opening recipe…"}</section>;
  return (
    <section className="wrap page recipePage">
      <div className="recipeNav tools">
        <Link to="/cookbook">← Family Cookbook</Link>
        <Link
          to={"/review/" + id + "?edit"}
          onClick={() => {
            const {
              cuisine,
              prep_time,
              servings,
              title,
              family,
              category,
              tips,
              duration,
              preparation,
              method_notes,
              explanations,
            } = r;
            sessionStorage.setItem(
              "draft:" + id,
              JSON.stringify({
                cuisine,
                prep_time,
                servings,
                title,
                family,
                category,
                tips,
                duration,
                preparation,
                method_notes,
                explanations,
              }),
            );
          }}
        >
          Edit Recipe
        </Link>
      </div>
      <Heading r={r}>
        <Export r={r} />
      </Heading>
      <article className="paper recipeBody">
        <Ingredients s={r} />
        {r.preparation && (
          <>
            <h3>Preparation</h3>
            <p className="whitespace-pre-wrap">{r.preparation}</p>
          </>
        )}
        <Steps s={r} />
        <Notes r={r} />
      </article>
      <Timeline s={r} />
      {r.estimation && (
        <details className="fold tools">
          <summary>About the measurements &amp; sources</summary>
          <Breakdown d={r.estimation} explain={!!r.explanations} />
        </details>
      )}
    </section>
  );
}

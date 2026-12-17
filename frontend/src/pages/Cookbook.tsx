import { Link, useParams } from "react-router-dom";
import { useEffect, useState } from "react";
import { Heart, Trash2, Printer, BookOpen } from "lucide-react";
import { Ingredients, Steps } from "../components/Recipe";
import { Start } from "../components/Layout";
import { api } from "../services/api";
import type { Recipe } from "../types";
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
      [r.title, r.family, ...r.ingredients.map((i) => i.ingredient)]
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
    <section className="wrap workspace">
      <div className="eyebrow">Saved on this device</div>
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
      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {list?.map((r) => (
          <article className="paper card" key={r.session_id}>
            <div className="line">
              <small>{r.category}</small>
              <button
                disabled={busy}
                aria-label={"Favorite " + r.title}
                aria-pressed={r.favorite}
                onClick={() => change(r)}
              >
                <Heart fill={r.favorite ? "currentColor" : "none"} />
              </button>
            </div>
            <Link to={"/recipe/" + r.session_id}>
              <h3>{r.title}</h3>
              {r.family && <p>From {r.family}</p>}
            </Link>
            <div className="line">
              <Link to={"/recipe/" + r.session_id}>Open recipe →</Link>
              <button
                disabled={busy}
                aria-label={"Delete " + r.title}
                onClick={() => change(r, true)}
              >
                <Trash2 />
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
import { Breakdown } from "../components/Quantities";
export function Viewer() {
  const { id } = useParams(),
    { data: r, error } = useLoad<Recipe>("/recipes/" + id);
  if (!r)
    return <section className="wrap">{error || "Opening recipe…"}</section>;
  return (
    <section className="wrap viewer">
      <div className="line tools">
        <Link to="/cookbook">← Family Cookbook</Link>
        <button className="btn" onClick={() => window.print()}>
          <Printer />
          Print or Save as PDF
        </button>
      </div>
      <article className="paper">
        <img width="78" className="mx-auto" src="/mark.svg" alt="Andaaz Se" />
        <div className="center">
          <div className="eyebrow">{r.category}</div>
          <h1>{r.title}</h1>
          {r.family && <p>From the kitchen of {r.family}</p>}
        </div>
        <div className="columns2">
          <div>
            <Ingredients s={r} />
            {r.estimation && (
              <Breakdown d={r.estimation} explain={!!r.explanations} />
            )}
          </div>
          <div>
            <Steps s={r} />
            {r.tips && (
              <>
                <h3>Traditional tips</h3>
                <p className="whitespace-pre-wrap">{r.tips}</p>
              </>
            )}
          </div>
        </div>
      </article>
    </section>
  );
}

import { Voice } from "../components/Voice";
import { Link, useParams } from "react-router-dom";
import { useEffect, useState } from "react";
import { lazy, Suspense } from "react";
const Magazine = lazy(() => import("./Magazine"));
import { Heading, Ingredients, Steps, Notes } from "../components/Recipe";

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
        ...(r.estimation?.batch?.items || []).map((i) => i.ingredient),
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
    <Suspense fallback={<p className="wrap">Opening your cookbook…</p>}>
      <Magazine
        update={(recipe) =>
          set((old) =>
            old?.map((r) => (r.session_id === recipe.session_id ? recipe : r)),
          )
        }
        {...{
          data,
          list,
          search,
          find,
          category,
          filter,
          fav,
          toggle,
          error,
          busy,
          change,
        }}
      />
    </Suspense>
  );
}
import { PhotoPicker } from "../components/VisualEditor";
import { Breakdown } from "../components/Quantities";
import { Export } from "../components/Export";
export function EditRecipe({ r }: { r: Recipe }) {
  return (
    <Link
      to={"/review/" + r.session_id + "?edit"}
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
          changes,
          directions,
          explanations,
        } = r;
        sessionStorage.setItem(
          "draft:" + r.session_id,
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
            changes,
            directions,
            explanations,
          }),
        );
      }}
    >
      Edit Recipe
    </Link>
  );
}
export function Viewer() {
  const { id } = useParams(),
    { data: r, error, set } = useLoad<Recipe>("/recipes/" + id);
  if (!r)
    return <section className="wrap">{error || "Opening recipe…"}</section>;
  return (
    <section className="wrap page recipePage">
      <div className="recipeNav tools">
        <Link to="/cookbook">← Family Cookbook</Link>
        <EditRecipe r={r} />
      </div>
      <Heading r={r}>
        <PhotoPicker
          r={r}
          slot="cover"
          update={(photos) => set({ ...r, photos })}
        />
        <Link className="btn" to={"/cook?recipe=" + r.session_id}>
          Cook this recipe
        </Link>
        <Voice key={r.session_id} id={r.session_id} />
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

import { bilingual, recipeLocale } from "../components/foodCatalog";
import { DraftImages } from "../components/FoodImage";
import { Intelligence } from "../components/Intelligence";
import {
  IngredientNode,
  MethodEditor,
  PhotoPicker,
  projectRecipe,
} from "../components/VisualEditor";
import { useEffect, useLayoutEffect, useState, useRef } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { Undo2, Mic, BookmarkCheck } from "lucide-react";
import { api, event } from "../services/api";
import { useSession } from "../hooks/useSession";
import {
  Dialog,
  Ingredients,
  Steps,
  Heading,
  Notes,
} from "../components/Recipe";

import type { Entry, State, Recipe } from "../types";

import { Timeline } from "../components/Timeline";
import Capture from "../components/Capture";
import { Recorder, StudioStatus } from "../components/StudioArt";
export function Begin() {
  const go = useNavigate(),
    [error, set] = useState(""),
    [busy, lock] = useState(false);
  const create = async () => {
    lock(true);
    try {
      const s = await api<State>("/sessions", "POST");
      localStorage.setItem("active", s.session_id);
      go("/studio/" + s.session_id);
    } catch (e) {
      set(String(e));
      lock(false);
    }
  };
  const last = localStorage.getItem("active");
  return (
    <section className="studioSpread studioStart">
      <h1>Record a recipe</h1>
      <p>Choose a language, then talk us through your dish.</p>
      <Recorder>
        {last && (
          <Link className="btn outline" to={"/studio/" + last}>
            Continue my recipe
          </Link>
        )}{" "}
        <button className="btn" disabled={busy} onClick={create}>
          <Mic />
          {busy ? "Starting…" : "New recording"}
        </button>
      </Recorder>
      {error && (
        <p className="studioWelcome" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
export default function Studio({ review = false }: { review?: boolean }) {
  const { id } = useParams();
  return (
    <DraftImages.Provider value={true}>
      <Session key={id} id={id!} review={review} />
    </DraftImages.Provider>
  );
}
function Session({ id, review }: { id: string; review: boolean }) {
  const { state: s, error, busy, send, run, accept } = useSession(id),
    go = useNavigate();
  const [editing, edit] = useState<Entry>(),
    [processing, processRecipe] = useState(false),
    [draft, setDraft] = useState(() =>
      JSON.parse(sessionStorage.getItem("draft:" + id) || "{}"),
    );
  const [details, openDetails] = useState(
    review && new URLSearchParams(location.search).has("edit"),
  );
  const [photos, setPhotos] = useState<Record<string, string>>({});
  useEffect(() => {
    let live = true;
    api<Record<string, string>>("/recipes/" + id + "/photos")
      .then((data) => {
        if (live) setPhotos(data);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [id, review]);
  function changeDraft(update: Partial<Recipe>) {
    const next = { ...draft, ...update };
    setDraft(next);
    sessionStorage.setItem("draft:" + id, JSON.stringify(next));
  }
  const drain = useRef<() => Promise<void>>(async () => {});
  useLayoutEffect(() => {
    if (review) window.scrollTo(0, 0);
    if (review || error) processRecipe(false);
  }, [review, error]);
  if (!s)
    return review && !error ? (
      <section className="studioPage">
        <StudioStatus stage="Preparing your recipe" />
      </section>
    ) : (
      <section className="wrap">{error || "Loading session…"}</section>
    );
  function finish() {
    processRecipe(true);
    void run(async () => {
      await drain.current();
      const current = await api<State>("/sessions/" + id);
      if (
        !current.ingredients.length &&
        !current.history.some((e) => e.source === "speech") &&
        !(await api<{ segments: unknown[] }>("/sessions/" + id + "/capture"))
          .segments.length &&
        !current.estimation.variables?.length &&
        !current.estimation?.unknown.length &&
        !current.context.pending.length &&
        !current.complete
      )
        throw Error("I didn’t catch an ingredient. Try recording again.");
      if (!current.complete) await send("/complete", event("Cooking complete"));
      const final = await api<State>("/sessions/" + id + "/final");
      accept(final);
      // Keep the progress view until the review route commits.
      await go("/review/" + id);
    });
  }
  const record = (data: object) => send("/events", data);
  if (processing && !review && !error)
    return (
      <section className="studioPage">
        <StudioStatus stage="Preparing your recipe" />
      </section>
    );
  const undo = () =>
    send("/events/" + s.latest + "/undo", event("Undo last event"));
  function correct(e: Entry) {
    const original =
      e.action === "confirm" ? s!.history.find((x) => x.id === e.target)! : e;
    const active: Entry[] = [];
    for (const item of s!.history) {
      if (item.action === "undo") active.pop();
      else active.push(item);
    }
    const latest =
      active
        .reverse()
        .find((item) => item.action === "correct" && item.target === e.id) ||
      original;
    edit({
      ...original,
      id: e.id,
      ingredient: original.replacement || original.ingredient,
      quantity: latest.quantity,
      estimated: latest.estimated,
    });
  }
  const meta = {
    title: s.estimation.dish || s.context.dish || "",
    servings: s.estimation.settings?.servings || undefined,
    category: "Family recipe",
    ...s.reconciliation?.overview,
    ...draft,
  };
  const projected = projectRecipe(s, { ...meta, photos });
  const displayed = review ? projected : s;
  const node = (i: number, text: string) => {
    const batch = s.estimation.batch!;
    const accepted = batch.optional
      .map((_, n) => 500 + n)
      .filter(
        (n) => draft.changes?.[n] && draft.changes[n].decision !== "rejected",
      );
    const key =
      i >= 500 || i < batch.items.length ? i : accepted[i - batch.items.length];
    return (
      <IngredientNode
        text={text}
        index={i}
        r={projected}
        base={s}
        fallback={ginger && i === missingGinger ? gingerGrams : undefined}
        refresh={accept}
        apply={(change) => {
          const changes = { ...draft.changes };
          if (change) changes[key] = change;
          else delete changes[key];
          changeDraft({ changes });
        }}
      />
    );
  };
  const pendingAmounts =
    projected.estimation.batch?.items.flatMap((item, index) =>
      item.estimated && item.quantity && item.unit && !item.upper
        ? [{ item, index }]
        : [],
    ) ?? [];
  const missingGinger =
    projected.estimation.batch?.items.findIndex(
      (i) =>
        !i.quantity &&
        /^(ginger|adrak|अदरक|આદુ)$/i.test(i.ingredient.trim()) &&
        (!i.role || i.role === "required"),
    ) ?? -1;
  const tea = /\b(chai|tea)\b|चाय|ચા/i.test(
    meta.title +
      " " +
      projected.estimation.batch?.items.map((i) => i.ingredient).join(" "),
  );
  const ginger =
    tea && missingGinger >= 0
      ? projected.estimation.batch?.items[missingGinger]
      : undefined;
  const gingerGrams = String(
    Math.max(1, Math.round(2 * Number(meta.servings || 1))),
  );
  const save = () =>
    run(async () => {
      if (!meta.title.trim()) {
        openDetails(true);
        return;
      }
      if (ginger || pendingAmounts.length) {
        document.getElementById("confirmAmounts")?.focus();
        return;
      }
      const final = s.complete
        ? s
        : await send("/complete", event("Review complete"));
      const result = await api<State>("/sessions/" + id + "/final");
      if (result.history.length !== final.history.length)
        throw Error("Your recipe changed. Please review it again.");
      await api<Recipe>("/recipes/" + id, "PUT", {
        ...meta,
        directions: projected.directions,
        servings: meta.servings || null,
        version: final.history.length,
      });
      if (localStorage.getItem("active") === id)
        localStorage.removeItem("active");
      sessionStorage.removeItem("draft:" + id);
      go("/recipe/" + id);
    });
  const canEdit = review || !s.complete;
  const hasFood = !!(
    s.ingredients.length ||
    s.estimation.variables?.length ||
    s.estimation.unknown.length
  );
  return (
    <section
      className={
        review
          ? "wrap page recipePage draftReview"
          : "wrap page recorder studioPage"
      }
    >
      {review && s.complete && (
        <div className="studioReady" role="status">
          ✳ Your recipe is ready
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {review ? (
        <Heading draft r={projected}>
          {!details && (
            <PhotoPicker r={projected} slot="cover" update={setPhotos} />
          )}
        </Heading>
      ) : s.complete ? (
        <div className="studioStatus">
          <h1>Your recipe is ready</h1>
          <button className="btn" onClick={finish}>
            Review recipe
          </button>
        </div>
      ) : (
        <Capture
          id={id}
          complete={s.complete}
          accept={accept}
          finish={finish}
          drain={drain}
        />
      )}
      {details && (
        <Dialog title="Edit Recipe" close={() => openDetails(false)}>
          <PhotoPicker r={projected} slot="cover" update={setPhotos} />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              const next = {
                ...Object.fromEntries(form),
                explanations: form.has("explanations"),
              };
              changeDraft(next);
              openDetails(false);
            }}
          >
            {["Family details", "More about the recipe"].map((group, index) => {
              const fields = (
                <div className="noteFields">
                  {Object.entries({
                    title: "Recipe title",
                    family: "Family member",
                    servings: "Servings",
                    duration: "Cooking duration",
                    tips: "Traditional tips",
                    category: "Category",
                    cuisine: "Cuisine",
                    prep_time: "Preparation time",
                    preparation: "Preparation",
                    method_notes: "Additional method notes",
                  })
                    .filter((_, i) => (index === 0 ? i < 5 : i >= 5))
                    .map(([key, label]) => (
                      <label key={key}>
                        {label}
                        {["preparation", "method_notes", "tips"].includes(
                          key,
                        ) ? (
                          <textarea
                            name={key}
                            defaultValue={meta[key]}
                            maxLength={3000}
                          />
                        ) : (
                          <input
                            type={key === "servings" ? "number" : "text"}
                            min={1}
                            max={1000}
                            name={key}
                            defaultValue={meta[key]}
                            required={key === "title" || key === "category"}
                            maxLength={
                              key === "title" ? 120 : key === "family" ? 80 : 50
                            }
                          />
                        )}
                      </label>
                    ))}
                </div>
              );
              return index === 0 ? (
                <div key={group}>{fields}</div>
              ) : (
                <details key={group}>
                  <summary>{group}</summary>
                  {fields}
                </details>
              );
            })}
            <label>
              <input
                type="checkbox"
                name="explanations"
                defaultChecked={meta.explanations}
              />{" "}
              Include measurement notes
            </label>
            <div className="dialogBottom">
              <button className="btn">Apply changes</button>
            </div>
          </form>
        </Dialog>
      )}
      <fieldset disabled={busy} className="stack">
        {(review ||
          hasFood ||
          s.instructions.length > 0 ||
          s.planned.length > 0) && (
          <article className="paper recipeBody">
            {review && (ginger || pendingAmounts.length > 0) && (
              <section tabIndex={-1} id="confirmAmounts">
                <h3>Confirm before saving</h3>
                <p>Tap an amount to change it, or confirm it as shown.</p>
                {[
                  ...pendingAmounts,
                  ...(ginger ? [{ item: ginger, index: missingGinger }] : []),
                ].map(({ item, index }) => {
                  const suggestion = index === missingGinger && ginger;
                  const quantity = suggestion ? gingerGrams : item.quantity!;
                  const unit = suggestion ? "g" : item.unit!;
                  return (
                    <div className="line" key={index}>
                      <span>
                        {bilingual(item.ingredient, recipeLocale(projected))}
                        {item.comparison && (
                          <small className="block font-normal">
                            {item.comparison}
                          </small>
                        )}
                      </span>
                      {node(
                        index,
                        bilingual(
                          quantity +
                            " " +
                            (unit === "pod" && quantity !== "1"
                              ? "pods"
                              : unit),
                          recipeLocale(projected),
                          true,
                        ),
                      )}
                      <button
                        type="button"
                        className="btn"
                        onClick={() =>
                          changeDraft({
                            changes: {
                              ...draft.changes,
                              [index]: {
                                original:
                                  s.estimation.batch!.items[index].ingredient,
                                ingredient: item.ingredient,
                                quantity,
                                unit,
                                decision: suggestion ? "edited" : "accepted",
                              },
                            },
                          })
                        }
                      >
                        Confirm
                      </button>
                    </div>
                  );
                })}
              </section>
            )}
            <Ingredients
              visual={review ? node : undefined}
              pending={
                review
                  ? new Set([
                      ...pendingAmounts.map((p) => p.index),
                      ...(ginger ? [missingGinger] : []),
                    ])
                  : undefined
              }
              s={displayed}
              onEdit={canEdit ? correct : undefined}
              correct={
                canEdit
                  ? (key, data) =>
                      run(async () => {
                        await send("/directions/" + key, data, "PUT");
                      })
                  : undefined
              }
            />
            {[
              ...s.planned.filter(
                (e) =>
                  !s.complete ||
                  !s.estimation.batch?.items.some((i) => i.ids.includes(e.id)),
              ),
              ...(review ? [] : s.suggested),
            ].map((e) => (
              <div className="line" key={e.id}>
                {e.action === "plan" ? "Planned" : "Suggested"} · {e.ingredient}{" "}
                · {e.quantity} {e.unit}
                {e.action === "plan" && !s.complete && (
                  <button
                    onClick={() =>
                      run(async () => {
                        await record({
                          ...event("Confirm " + e.ingredient),
                          action: "confirm",
                          target: e.id,
                        });
                      })
                    }
                  >
                    Confirm
                  </button>
                )}
              </div>
            ))}
            {review && meta.preparation && (
              <>
                <h3>Preparation</h3>
                <p>{meta.preparation}</p>
              </>
            )}
            <Steps s={displayed} />
            {review &&
              !draft.directions &&
              !!s.reconciliation?.questions?.length && (
                <details>
                  <summary>Check these details before saving</summary>
                  <ul>
                    {s.reconciliation.questions.map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ul>
                  <p>
                    Use the ingredient or step editor below to add any missing
                    details.
                  </p>
                </details>
              )}
            {review && (
              <MethodEditor
                r={projected}
                apply={(directions) => changeDraft({ directions })}
              />
            )}
            {review && <Notes r={meta} />}
          </article>
        )}
        {!review && (
          <Intelligence
            s={s}
            resolve={(pid, data) =>
              run(async () => {
                await send("/proposals/" + pid, data);
              })
            }
          />
        )}
        {editing && (
          <Dialog
            title={"Edit " + editing.ingredient}
            close={() => edit(undefined)}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget),
                  quantity = f.get("quantity");
                run(async () => {
                  if (s.complete) await undo();
                  await send(
                    "/events/" + editing.id,
                    {
                      ...event(
                        [
                          "Correct",
                          editing.ingredient,
                          "to",
                          quantity,
                          editing.unit,
                        ].join(" "),
                      ),
                      quantity,
                      estimated: f.has("estimated"),
                    },
                    "PATCH",
                  );
                  if (review) await send("/complete", event("Review updated"));
                  edit(undefined);
                });
              }}
            >
              <label>
                Amount ({editing.unit})
                <input
                  required
                  name="quantity"
                  type="number"
                  step="any"
                  min=".000001"
                  defaultValue={editing.quantity}
                />
              </label>
              <label>
                <input
                  name="estimated"
                  type="checkbox"
                  defaultChecked={editing.estimated}
                />{" "}
                This is an estimate
              </label>
              <button className="btn">Apply correction</button>
            </form>
          </Dialog>
        )}
        {review && (
          <form
            className="saveRow"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <button className="btn" disabled={!hasFood || !!editing}>
              <BookmarkCheck />
              Save Recipe
            </button>
          </form>
        )}
        <Timeline s={s} />
        <div className="line tools">
          {review && !s.complete && (
            <Link to={"/studio/" + id}>Back to recording</Link>
          )}
          {s.latest && (
            <button
              onClick={() =>
                run(async () => {
                  await undo();
                  edit(undefined);
                  if (s.complete && review) go("/studio/" + id);
                })
              }
            >
              <Undo2 size={17} />
              {s.complete ? "Continue recording" : "Undo last change"}
            </button>
          )}
        </div>
      </fieldset>
    </section>
  );
}

import { Voice } from "../components/Voice";
import { DraftImages } from "../components/FoodImage";
import { Calibration } from "../components/Quantities";
import { Intelligence } from "../components/Intelligence";
import {
  IngredientNode,
  MethodEditor,
  PhotoPicker,
  projectRecipe,
} from "../components/VisualEditor";
import { useEffect, useState, useRef } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { Undo2, Pencil, Mic, BookmarkCheck } from "lucide-react";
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

import { Archive, Timeline } from "../components/Timeline";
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
      <div className="studioWelcome">
        {error && <p role="alert">{error}</p>}
        <Archive />
      </div>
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
  if (!s)
    return <section className="wrap">{error || "Loading session…"}</section>;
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
      await api("/sessions/" + id + "/final");
      go("/review/" + id);
    }).finally(() => processRecipe(false));
  }
  const record = (data: object) => send("/events", data);
  if (processing)
    return (
      <section className="studioPage">
        <StudioStatus stage="Checking quantities and cooking steps" />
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
  const node = (i: number, compact = false) => {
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
        compact={compact}
        index={i}
        r={projected}
        base={s}
        refresh={accept}
        update={setPhotos}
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
        review ? "wrap page recipePage" : "wrap page recorder studioPage"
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
          <Voice id={id} />
          <button className="editLink" onClick={() => openDetails(true)}>
            <Pencil size={18} />
            Edit Recipe
          </button>
          <small className="block">Save your recipe to download the PDF.</small>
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
      {!review && (
        <div className="paper draftPhoto">
          {photos.cover && (
            <img
              alt="Draft dish"
              width={120}
              src={"/api/recipes/" + id + "/photos/cover?v=" + photos.cover}
            />
          )}
          <PhotoPicker r={projected} slot="cover" update={setPhotos} />
        </div>
      )}
      {details && (
        <Dialog title="Edit Recipe" close={() => openDetails(false)}>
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
            {review && (
              <>
                <PhotoPicker r={projected} slot="cover" update={setPhotos} />
                <p className="editorHint">
                  Select an ingredient to change its name, amount, unit or
                  photo. Save Recipe to keep edits. Photos save immediately.
                </p>
              </>
            )}
            {review && (ginger || pendingAmounts.length > 0) && (
              <section tabIndex={-1} id="confirmAmounts">
                <h3>Confirm before saving</h3>
                <p>Accept these suggestions or adjust each ingredient below.</p>
                {ginger && (
                  <div className="line">
                    <span>
                      {ginger.ingredient} · {gingerGrams} g{" "}
                      <small>
                        Suggested · 2 g per serving of tea
                        {!meta.servings && " (assuming one serving)"}
                      </small>
                    </span>
                    <button
                      type="button"
                      className="btn"
                      onClick={() =>
                        changeDraft({
                          changes: {
                            ...draft.changes,
                            [missingGinger]: {
                              original:
                                s.estimation.batch!.items[missingGinger]
                                  .ingredient,
                              ingredient: ginger.ingredient,
                              quantity: gingerGrams,
                              unit: "g",
                              decision: "edited",
                            },
                          },
                        })
                      }
                    >
                      Use {gingerGrams} g
                    </button>
                  </div>
                )}
                {pendingAmounts.map(({ item, index }) => (
                  <div className="line" key={index}>
                    {item.ingredient} · {item.quantity} {item.unit}
                    <button
                      className="btn"
                      type="button"
                      onClick={() =>
                        changeDraft({
                          changes: {
                            ...draft.changes,
                            [index]: {
                              original: item.ingredient,
                              ingredient: item.ingredient,
                              quantity: item.quantity,
                              unit: item.unit,
                              decision: "accepted",
                            },
                          },
                        })
                      }
                    >
                      Confirm
                    </button>
                  </div>
                ))}
              </section>
            )}
            <Ingredients
              visual={review ? node : undefined}
              optionalVisual={
                review
                  ? (name) =>
                      node(
                        500 +
                          s.estimation.batch!.optional.findIndex(
                            (v) => v.ingredient === name,
                          ),
                      )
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
              ...s.suggested,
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
        <Intelligence
          s={s}
          resolve={(pid, data) =>
            run(async () => {
              await send("/proposals/" + pid, data);
            })
          }
        />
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
        <details className="fold">
          <summary>Personal measurements &amp; recipe sources</summary>
          <Calibration
            s={s}
            change={(path, data, method) =>
              run(async () => {
                await send(path, data, method);
              })
            }
          />
        </details>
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

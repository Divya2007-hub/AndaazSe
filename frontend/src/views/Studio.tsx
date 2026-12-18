import { Calibration } from "../components/Quantities";
import { Intelligence } from "../components/Intelligence";
import { useState, useRef } from "react";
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
import { Orb, StudioTitle, StudioStatus } from "../components/StudioArt";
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
      <div className="voiceStage">
        <StudioTitle />
        <Orb>
          <button
            className="voiceMic"
            aria-label="Set up a fresh session"
            disabled={busy}
            onClick={create}
          >
            <Mic aria-hidden />
          </button>
        </Orb>
      </div>
      <div className="studioWelcome">
        <h2>Start a session</h2>
        <p>
          Choose your language, then start recording. Speak naturally and pause
          whenever you need.
        </p>
        {last && (
          <Link className="btn outline" to={"/studio/" + last}>
            Continue my recipe
          </Link>
        )}{" "}
        <button className="btn" disabled={busy} onClick={create}>
          <Mic />
          {busy ? "Starting…" : "New recording"}
        </button>
        {error && <p role="alert">{error}</p>}
        <Archive />
      </div>
    </section>
  );
}
export default function Studio({ review = false }: { review?: boolean }) {
  const { id } = useParams();
  return <Session key={id} id={id!} review={review} />;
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
    ...draft,
  };
  const save = () =>
    run(async () => {
      if (!meta.title.trim()) {
        openDetails(true);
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
        <Heading r={meta}>
          <button className="editLink" onClick={() => openDetails(true)}>
            <Pencil size={18} />
            Edit Recipe
          </button>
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
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              const next = {
                ...Object.fromEntries(form),
                explanations: form.has("explanations"),
              };
              setDraft(next);
              sessionStorage.setItem("draft:" + id, JSON.stringify(next));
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
            <Ingredients
              s={s}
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
            <Steps s={s} />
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

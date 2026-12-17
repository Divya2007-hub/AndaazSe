import { Calibration } from "../components/Quantities";
import { Intelligence } from "../components/Intelligence";
import { useEffect, useState, useRef } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { Undo2, Clock3 } from "lucide-react";
import { api, event } from "../services/api";
import { useSession } from "../hooks/useSession";
import { History, Ingredients, Steps } from "../components/Recipe";
import Manual from "../components/Manual";
import type { Entry, State, Recipe } from "../types";

function Timer({ id }: { id: string }) {
  const [start] = useState(() => {
    const key = "timer:" + id;
    const t = Number(localStorage.getItem(key)) || Date.now();
    localStorage.setItem(key, String(t));
    return t;
  });
  const [now, set] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => set(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const seconds = Math.floor((now - start) / 1000);
  return (
    <span className="inline-flex items-center gap-2">
      <Clock3 size={16} />
      {Math.floor(seconds / 60)}m {seconds % 60}s
    </span>
  );
}
import Capture from "../components/Capture";
export function Begin() {
  const go = useNavigate(),
    [error, set] = useState(""),
    [busy, lock] = useState(false);
  const last = localStorage.getItem("active");
  return (
    <section className="wrap center">
      <h1>Live Cooking Studio</h1>
      <p>
        Choose camera, microphone or typed entry in the studio. Devices start
        off.
      </p>
      {last && (
        <Link className="btn outline" to={"/studio/" + last}>
          Resume last session
        </Link>
      )}{" "}
      <button
        className="btn"
        disabled={busy}
        onClick={async () => {
          lock(true);
          try {
            const s = await api<State>("/sessions", "POST");
            localStorage.setItem("active", s.session_id);
            go("/studio/" + s.session_id, { replace: true });
          } catch (e) {
            set(String(e));
            lock(false);
          }
        }}
      >
        {busy ? "Starting…" : "New session"}
      </button>
      <p role="alert">{error}</p>
    </section>
  );
}
export default function Studio({ review = false }: { review?: boolean }) {
  const { id } = useParams();
  return <Session key={id} id={id!} review={review} />;
}
function Session({ id, review }: { id: string; review: boolean }) {
  const { state: s, error, busy, live, send, run, accept } = useSession(id),
    go = useNavigate();
  const [editing, edit] = useState<Entry>(),
    [draft, setDraft] = useState(() =>
      JSON.parse(sessionStorage.getItem("draft:" + id) || "{}"),
    );
  const drain = useRef<() => Promise<void>>(async () => {});
  if (!s)
    return <section className="wrap">{error || "Loading session…"}</section>;
  function finish() {
    void run(async () => {
      await drain.current();
      const current = await api<State>("/sessions/" + id);
      if (
        !current.ingredients.length &&
        !current.estimation?.unknown.length &&
        !current.context.pending.length &&
        !current.complete
      )
        throw Error("Confirm an ingredient before finishing.");
      if (!current.complete) await send("/complete", event("Cooking complete"));
      await api("/sessions/" + id + "/final");
      go("/review/" + id);
    });
  }
  const record = (data: object) => send("/events", data);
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
  return (
    <section className="wrap workspace">
      <div className="eyebrow">
        Version {s.history.length} · {live ? "Live updates" : "Reconnecting…"}{" "}
        {!s.complete && <Timer id={id} />}
      </div>
      <h1>{review ? "Review your recipe" : "Live Cooking Studio"}</h1>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <fieldset disabled={busy} className="grid gap-6">
        <div className="actions">
          {s.latest && (
            <button
              className="btn outline"
              onClick={() =>
                run(async () => {
                  await undo();
                  edit(undefined);
                })
              }
            >
              <Undo2 />
              Undo last event
            </button>
          )}
          {review ? (
            <Link className="btn outline" to={"/studio/" + id}>
              Back to studio
            </Link>
          ) : (
            <button className="btn" onClick={finish}>
              {s.complete ? "Review recipe" : "Finish Cooking"}
            </button>
          )}
        </div>
        <div className="columns2">
          <div className="stack">
            {review ? (
              <form
                className="paper"
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = Object.fromEntries(
                    new FormData(e.currentTarget),
                  );
                  run(async () => {
                    const final = s.complete
                      ? s
                      : await send("/complete", event("Review complete"));
                    const result = await api<State>(
                      "/sessions/" + id + "/final",
                    );
                    if (result.history.length !== final.history.length)
                      throw Error("Recipe changed. Review again.");
                    await api<Recipe>("/recipes/" + id, "PUT", {
                      ...data,
                      version: final.history.length,
                    });
                    if (localStorage.getItem("active") === id)
                      localStorage.removeItem("active");
                    go("/recipe/" + id);
                  });
                }}
              >
                <h3>Family notes</h3>
                <label>
                  <input type="checkbox" name="explanations" /> Include estimate
                  explanations
                </label>
                {Object.entries({
                  title: "Recipe title",
                  family: "Family member",
                  category: "Category",
                  tips: "Traditional tips",
                }).map(([key, label]) => {
                  const props = {
                    name: key,
                    value:
                      draft[key] ??
                      (key === "title" ? s.context?.dish || "" : ""),
                    onChange: (e: { target: { value: string } }) => {
                      const next = { ...draft, [key]: e.target.value };
                      setDraft(next);
                      sessionStorage.setItem(
                        "draft:" + id,
                        JSON.stringify(next),
                      );
                    },
                  };
                  return (
                    <label key={key}>
                      {label}
                      {key === "tips" ? (
                        <textarea {...props} maxLength={3000} />
                      ) : (
                        <input
                          {...props}
                          required={key === "title" || key === "category"}
                          maxLength={
                            key === "title" ? 120 : key === "family" ? 80 : 50
                          }
                        />
                      )}
                    </label>
                  );
                })}
                <label>
                  <input key={s.history.length} type="checkbox" required /> I’ve
                  reviewed the quantities and method
                </label>
                {!!s.context?.pending.length && (
                  <p>
                    Confirm or dismiss the remaining suggestions before saving.
                  </p>
                )}
                <button
                  className="btn"
                  disabled={
                    (!s.ingredients.length && !s.estimation?.unknown.length) ||
                    !!editing ||
                    !!s.context?.pending.length
                  }
                >
                  Save Recipe
                </button>
              </form>
            ) : (
              <>
                <Capture
                  id={id}
                  complete={s.complete}
                  accept={accept}
                  finish={finish}
                  drain={drain}
                />
                {s.complete ? (
                  <p>Session complete. Undo completion to continue cooking.</p>
                ) : (
                  <Manual
                    submit={async (data) => {
                      let ok = false;
                      await run(async () => {
                        await record(data);
                        ok = true;
                      });
                      return ok;
                    }}
                  />
                )}
              </>
            )}
          </div>
          <div className="stack">
            <Calibration
              s={s}
              change={(path, data, method) =>
                run(async () => {
                  await send(path, data, method);
                })
              }
            />
            <Intelligence
              s={s}
              resolve={(pid, data) =>
                run(async () => {
                  await send("/proposals/" + pid, data);
                })
              }
            />
            <article className="paper">
              <Ingredients s={s} />
              {[...s.planned, ...s.suggested].map((e) => (
                <div className="line" key={e.id}>
                  {e.action === "plan" ? "Planned" : "Suggested"} ·{" "}
                  {e.ingredient} · {e.quantity} {e.unit}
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
              {(review || !s.complete) && s.editable.length > 0 && (
                <>
                  <h3>Edit additions</h3>
                  {s.history
                    .filter((e) => s.editable.includes(e.id))
                    .map((e) => (
                      <div className="line" key={e.id}>
                        {e.transcript}
                        <button onClick={() => correct(e)}>Edit</button>
                      </div>
                    ))}
                </>
              )}
              {editing && (
                <form
                  key={editing.id}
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
                      edit(undefined);
                    });
                  }}
                >
                  <label>
                    Correct {editing.ingredient} ({editing.unit})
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
                    Estimated
                  </label>
                  <button className="btn">Apply correction</button>{" "}
                  <button type="button" onClick={() => edit(undefined)}>
                    Cancel
                  </button>
                </form>
              )}
            </article>
            <article className="paper">
              <Steps s={s} />
            </article>
          </div>
        </div>
        <article className="paper">
          <History s={s} />
        </article>
      </fieldset>
    </section>
  );
}

import { Estimate } from "./Quantities";
import type { State, Proposal } from "../types";
import { useState } from "react";
import { Check, NotebookPen } from "lucide-react";

type Resolve = (id: string, fields: object) => void;

function Card({ p, resolve, s }: { p: Proposal; resolve: Resolve; s: State }) {
  const measurement = ["add", "correct", "replace", "plan"].includes(p.action);
  const lot = s.lots.find((x) => x.id === p.target);
  return (
    <form
      className="proposal"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        resolve(p.id, {
          ...Object.fromEntries(f),
          estimated: f.has("estimated"),
        });
      }}
    >
      <small>
        {new Date(p.timestamp).toLocaleTimeString()} ·{" "}
        {p.action === "correct" ? "Suggested correction" : p.action}
      </small>
      <blockquote>“{p.phrase}”</blockquote>
      <p>
        {p.summary}
        {lot && (
          <>
            {" "}
            · Currently {lot.ingredient} ? {lot.quantity} {lot.unit}
          </>
        )}
      </p>
      {p.original !== p.phrase && (
        <details>
          <summary>Original transcript</summary>
          {p.original}
        </details>
      )}
      {p.evidence.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {p.evidence.map((key) => (
            <img
              key={key}
              width="90"
              alt="Nearby frame"
              src={"/api/sessions/" + s.session_id + "/frames/" + key}
            />
          ))}
        </div>
      )}
      {p.action === "replace" && (
        <b>
          Replace {p.ingredient} with {p.replacement}
        </b>
      )}
      {["add", "plan"].includes(p.action) && (
        <label>
          Ingredient
          <input
            name="ingredient"
            required
            maxLength={100}
            defaultValue={p.ingredient || ""}
          />
        </label>
      )}
      <Estimate s={s} p={p} resolve={resolve} />
      {measurement && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <label>
              Amount
              <input
                required
                type="number"
                min=".000001"
                step="any"
                name="quantity"
                defaultValue={p.quantity || ""}
              />
            </label>
            <label>
              Unit
              <select required name="unit" defaultValue={p.unit || ""}>
                <option value="">Choose</option>
                {[
                  "g",
                  "kg",
                  "ml",
                  "litre",
                  "l",
                  "tsp",
                  "tbsp",
                  "cup",
                  "piece",
                ].map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </label>
          </div>
          <label>
            <input type="checkbox" name="estimated" /> Estimated amount
          </label>
        </>
      )}
      <div className="actions">
        <button className="btn">
          <Check />
          Confirm {p.action}
        </button>
        <button type="button" onClick={() => resolve(p.id, { dismiss: true })}>
          {s.estimation?.estimates[p.id] ? "Reject addition" : "Dismiss"}
        </button>
      </div>
    </form>
  );
}

export function Intelligence({ s, resolve }: { s: State; resolve: Resolve }) {
  const c = s.context;
  const [open, toggle] = useState(true);
  if (!c) return null;
  const count = c.pending.filter((p) =>
    ["add", "correct", "plan", "replace"].includes(p.action),
  ).length;
  return (
    <article className="paper intelligence">
      <div className="eyebrow">{c.provider}</div>
      <h3>{c.dish || "Recipe context"}</h3>
      <p aria-live="polite">
        {count} unresolved {count === 1 ? "quantity" : "quantities"} ·{" "}
        {c.pending.length} to review
      </p>
      {c.pending.length > 0 && (
        <>
          <button aria-expanded={open} onClick={() => toggle(!open)}>
            <NotebookPen size={18} />
            {open ? "Hide" : "Show"} suggestions
          </button>
          {open &&
            c.pending.map((p) => (
              <Card key={p.id} p={p} s={s} resolve={resolve} />
            ))}
        </>
      )}
    </article>
  );
}

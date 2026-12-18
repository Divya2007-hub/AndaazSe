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
      <blockquote>“{p.phrase}”</blockquote>
      <p>
        {p.action === "correct"
          ? "Check this correction"
          : "Does this sound right?"}
        {lot && (
          <>
            {" "}
            · Currently {lot.ingredient} · {lot.quantity} {lot.unit}
          </>
        )}
      </p>
      {p.original !== p.phrase && (
        <details>
          <summary>Original transcript</summary>
          {p.original}
        </details>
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
          Confirm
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
  const [open, toggle] = useState(false);
  const questions = c.pending.filter(
    (p) => !s.estimation.batch?.covered.includes(p.id),
  );
  if (!questions.length) return null;
  return (
    <article className="paper intelligence">
      <button aria-expanded={open} onClick={() => toggle(!open)}>
        <NotebookPen size={20} />
        {open ? "Hide questions" : "Optional review"} ({questions.length})
      </button>
      {open &&
        questions.map((p) => (
          <details key={p.id}>
            <summary>{p.ingredient || p.phrase}</summary>
            <Card p={p} s={s} resolve={resolve} />
          </details>
        ))}
    </article>
  );
}

import { useState } from "react";
import { event } from "../services/api";
export default function Manual({
  submit,
}: {
  submit: (e: object) => Promise<boolean>;
}) {
  const [action, select] = useState("add");
  const amount = ["add", "suggest", "plan", "replace"].includes(action);
  return (
    <form
      className="paper"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget,
          f = new FormData(form),
          fields = Object.fromEntries(f);
        const transcript = String(
          fields.transcript ||
            [
              action,
              fields.ingredient,
              fields.replacement ? "with " + fields.replacement : "",
              fields.estimated ? "about" : "",
              fields.quantity,
              fields.unit,
            ]
              .filter(Boolean)
              .join(" "),
        );
        if (
          await submit({
            ...fields,
            ...event(transcript),
            action,
            estimated: f.has("estimated"),
          })
        )
          form.reset();
      }}
    >
      <div className="eyebrow">Development / test mode</div>
      <h3>Manual recipe event</h3>
      <label>
        Action
        <select value={action} onChange={(e) => select(e.target.value)}>
          {[
            "add",
            "plan",
            "suggest",
            "remove",
            "replace",
            "instruction",
            "cue",
          ].map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
      </label>
      {(amount || action === "remove") && (
        <label>
          Ingredient
          <input name="ingredient" required />
        </label>
      )}
      {action === "replace" && (
        <label>
          Replace with
          <input name="replacement" required />
        </label>
      )}
      {amount && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <label>
              Quantity
              <input
                name="quantity"
                type="number"
                min=".000001"
                step="any"
                required
              />
            </label>
            <label>
              Unit
              <select name="unit">
                {["g", "kg", "ml", "litre", "tsp", "tbsp", "cup", "piece"].map(
                  (u) => (
                    <option key={u}>{u}</option>
                  ),
                )}
              </select>
            </label>
          </div>
          <label>
            <input name="estimated" type="checkbox" /> Estimated quantity
          </label>
        </>
      )}
      <label>
        Original words {amount || action === "remove" ? "(optional)" : ""}
        <input name="transcript" required={!amount && action !== "remove"} />
      </label>
      <button className="btn">Record event</button>
    </form>
  );
}

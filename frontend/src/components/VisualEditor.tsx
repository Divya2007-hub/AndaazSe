import { useState } from "react";
import { ImagePlus as PhotoIcon } from "lucide-react";
import type { Recipe, State, Change } from "../types";
import { Dialog, photoUrl } from "./Recipe";
import { KitchenArt, vessels } from "./KitchenArt";
import { api } from "../services/api";
import "./editor.css";

export function projectRecipe(s: State, draft: Partial<Recipe>): Recipe {
  const r = { ...s, ...draft } as Recipe;
  const b = s.estimation.batch;
  if (b)
    r.estimation = {
      ...s.estimation,
      batch: {
        ...b,
        items: b.items.map((item, i) => {
          const c = draft.changes?.[i];
          if (!c || c.original !== item.ingredient) return item;
          if (c.decision === "rejected")
            return {
              ...item,
              estimated: false,
              quantity: item.spoken_quantity,
              unit: item.spoken_quantity ? item.unit : undefined,
              note: item.spoken_quantity
                ? "Extra amount unconfirmed"
                : "Quantity needed",
              decision: c.decision,
            };
          return {
            ...item,
            estimated: false,
            upper: undefined,
            quantity: c.quantity || undefined,
            unit: c.unit,
            ingredient: c.ingredient,
            decision: c.decision,
            note: [c.utensil, c.capacity && c.capacity + " ml each"]
              .filter(Boolean)
              .join(" · "),
          };
        }),
      },
    };
  // Keep the default method in sync with ingredient edits without touching
  // the original recording or replacing instructions edited by the cook.
  if (s.reconciliation && draft.changes && !draft.directions) {
    let changed = false;
    const method = s.reconciliation.method.map((step) => {
      let updated = step.text;
      for (const edit of Object.values(draft.changes || {})) {
        if (edit?.decision !== "edited") continue;
        const escaped = edit.original.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const amount = String.raw`(?:\d+(?:\.\d+)?\s*(?:kg|g|ml|l|litres?|grams?|kilograms?|cups?|spoons?|bowls?|pieces?|tbsp|tsp|packets?|glasses?)\s+(?:of\s+)?)?`;
        const token = new RegExp(
          "(?<![\\p{L}\\p{M}\\d])" + amount + escaped + "(?![\\p{L}\\p{M}])",
          "giu",
        );
        updated = updated.replace(token, () => edit.ingredient);
      }
      if (updated !== step.text) changed = true;
      return { ...step, text: updated };
    });
    if (changed) {
      r.reconciliation = { ...s.reconciliation, method };
      r.directions = method.map((step) => step.text);
    }
  }
  if (s.reconciliation && draft.directions)
    r.reconciliation = {
      ...s.reconciliation,
      method: draft.directions.map((text, i) => ({
        text,
        kind: "edited",
        id: String(i),
      })),
    };
  if (b && r.estimation.batch) {
    const items = r.estimation.batch.items;
    r.estimation.batch.optional = b.optional.filter((v, i) => {
      const edit = draft.changes?.[500 + i];
      if (!edit || edit.original !== v.ingredient) return true;
      if (edit.decision !== "rejected")
        items.push({
          ingredient: edit.ingredient,
          quantity: edit.quantity || undefined,
          unit: edit.unit,
          estimated: false,
          decision: edit.decision,
          ids: [],
          recorded: [],
          phrase: "",
          note: [edit.utensil, edit.capacity && edit.capacity + " ml each"]
            .filter(Boolean)
            .join(" · "),
        });
      return false;
    });
  }
  return r;
}

type Images = Record<string, string>;
export function PhotoPicker({
  r,
  slot,
  update,
}: {
  r: Recipe;
  slot: string;
  update: (images: Images) => void;
}) {
  const [msg, set] = useState(""),
    [busy, lock] = useState(false);
  const existing = r.photos?.[slot];
  async function send(file?: File) {
    if (!file && !confirm("Remove this photograph?")) return;
    if (file && file.size > 8000000) {
      set("Choose a photo under 8 MB.");
      return;
    }
    lock(true);
    try {
      const res = await fetch(photoUrl(r, slot), {
        method: file ? "PUT" : "DELETE",
        body: file,
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.detail || "Couldn’t update the image");
      update(data);
      set(file ? "Photo saved" : "Photo removed");
    } catch (e) {
      set(String(e));
    } finally {
      lock(false);
    }
  }
  return (
    <div className="photoPicker">
      <label>
        <PhotoIcon size={18} />
        {existing ? "Replace" : "Upload"}{" "}
        {slot === "cover" ? "recipe" : "ingredient"} photo
        <input
          disabled={busy}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void send(file);
            e.target.value = "";
          }}
        />
      </label>
      {existing && (
        <button type="button" disabled={busy} onClick={() => send()}>
          Remove photo
        </button>
      )}
      <small>
        Food only · Up to 8 MB. Compressed to {slot === "cover" ? "200" : "32"}{" "}
        KB or less and screened by Google Gemini before storage.
      </small>
      <small role="status">{busy ? "Checking photo…" : msg}</small>
    </div>
  );
}

export function IngredientNode({
  compact,
  r,
  index,
  base,
  apply,
  update,
  refresh,
}: {
  r: Recipe;
  compact?: boolean;
  index: number;
  base: State;
  apply: (c?: Change) => void;
  update: (images: Images) => void;
  refresh: (s: State) => void;
}) {
  const batch = base.estimation.batch!;
  const extra = index >= batch.items.length;
  const accepted = batch.optional
    .map((_, n) => 500 + n)
    .filter((n) => r.changes?.[n] && r.changes[n].decision !== "rejected");
  const key =
    index >= 500 || !extra ? index : accepted[index - batch.items.length];
  const optionalIndex = key - 500;
  const orig: Row = extra
    ? {
        ...batch.optional[optionalIndex],
        estimated: true,
        ids: [],
        recorded: [],
        phrase: "",
        note: "",
      }
    : batch.items[index];
  const item = index >= 500 ? orig : r.estimation.batch!.items[index],
    slot = "i" + key;
  const [open, show] = useState(false);
  const label =
    item.decision === "edited"
      ? "Edited"
      : item.decision === "accepted"
        ? "Accepted"
        : !item.quantity
          ? "Needs confirmation"
          : item.estimated
            ? "AI suggestion"
            : item.spoken_quantity
              ? "Spoken"
              : "Confirmed";
  const art = r.photos?.[slot] ? (
    <img className="kArt" src={photoUrl(r, slot)} alt="" />
  ) : (
    <KitchenArt name={item.ingredient} category={item.category} />
  );
  const edit = (
    decision: Change["decision"],
    quantity = item.quantity,
    unit = item.unit,
  ) =>
    apply({
      decision,
      ingredient: item.ingredient,
      original: orig.ingredient,
      quantity: quantity || null,
      unit: unit || "",
    });
  return (
    <div className="ingredientNode">
      <button
        type="button"
        aria-label={"Adjust " + item.ingredient}
        onClick={() => show(true)}
      >
        {!compact && art}
        <span>{compact ? "Edit extra" : label}</span>
      </button>
      {item.estimated && !item.upper && (
        <div className="decide">
          <button type="button" onClick={() => edit("accepted")}>
            Accept
          </button>
          <button type="button" onClick={() => edit("rejected")}>
            Reject
          </button>
        </div>
      )}
      {open && (
        <Dialog title={"Adjust " + item.ingredient} close={() => show(false)}>
          <div className="artLine">
            {art}
            <div>
              {label}
              <br />
              {item.upper
                ? item.quantity +
                  "–" +
                  item.upper +
                  " " +
                  item.unit +
                  " · Enter a single value to replace this range."
                : item.phrase}
            </div>
          </div>
          <PhotoPicker r={r} slot={slot} update={update} />
          <MeasureForm
            {...{ item, orig, base, refresh }}
            prior={r.changes?.[key]}
            save={(c) => {
              apply(c);
              show(false);
            }}
          />
        </Dialog>
      )}
    </div>
  );
}

type Row = NonNullable<State["estimation"]["batch"]>["items"][number];
function MeasureForm({
  item,
  orig,
  base,
  prior,
  save,
  refresh,
}: {
  item: Row;
  orig: Row;
  base: State;
  prior?: Change;
  save: (c?: Change) => void;
  refresh: (s: State) => void;
}) {
  const [name, rename] = useState(item.ingredient),
    [q, amount] = useState(item.upper ? "" : item.quantity || ""),
    [unit, setUnit] = useState(item.unit || ""),
    [utensil, pick] = useState(prior?.utensil || ""),
    [capacity, size] = useState(prior?.capacity || ""),
    [error, fail] = useState(""),
    [remember, keep] = useState(false),
    [saving, lock] = useState(false);
  const household = /bowl|katori|spoon|cup|glass|pinch|handful|tsp|tbsp/.test(
    unit,
  );
  const total = Number(q) * Number(capacity);
  const [sizes, setSizes] = useState<Record<string, string>>({});
  const vesselKey = (v: string) => JSON.stringify([base.session_id, name, v]);
  async function submit() {
    lock(true);
    try {
      if (remember && capacity && utensil)
        refresh(
          await api<State>(
            "/sessions/" + base.session_id + "/calibrations",
            "PUT",
            {
              ingredient: name,
              measure: unit,
              quantity: capacity,
              unit: "ml",
              confirmed: true,
            },
          ),
        );
      if (utensil && capacity) {
        try {
          sessionStorage.setItem(vesselKey(utensil), capacity);
        } catch {
          /* Private storage disabled */
        }
      }
      save({
        original: orig.ingredient,
        ingredient: name.trim(),
        quantity: q,
        unit: unit.trim(),
        decision: "edited",
        utensil,
        capacity: capacity || null,
      });
    } catch (e) {
      fail(String(e));
    } finally {
      lock(false);
    }
  }
  return (
    <form
      className="measureForm"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <label>
        Ingredient name
        <input
          value={name}
          onChange={(e) => rename(e.target.value)}
          required
          maxLength={100}
        />
      </label>
      <div className="amountInputs">
        <label>
          Quantity
          <input
            type="number"
            min=".000001"
            max="10000000"
            step=".000001"
            value={q}
            onChange={(e) => amount(e.target.value)}
            required
          />
        </label>
        <label>
          Unit
          <input
            list="kitchenUnits"
            value={unit}
            required
            maxLength={35}
            onChange={(e) => {
              setUnit(e.target.value);
              size("");
              pick("");
              keep(false);
            }}
          />
        </label>
      </div>
      {Number(orig.quantity) > 0 && unit === orig.unit && Number(q) > 0 && (
        <div
          className="amountGraph"
          aria-label="Compare amounts for this ingredient"
        >
          {[
            [orig.estimated ? "Suggested" : "Original", orig.quantity],
            ["Your amount", q],
          ].map(([label, value]) => (
            <div key={label}>
              <span>{label}</span>
              <div>
                <i
                  style={{
                    width:
                      (100 * Number(value)) /
                        Math.max(Number(q), Number(orig.quantity)) +
                      "%",
                  }}
                />
              </div>
              <b>
                {value} {unit}
              </b>
            </div>
          ))}
        </div>
      )}
      <datalist id="kitchenUnits">
        {[
          "g",
          "kg",
          "ml",
          "litre",
          "piece",
          "cup",
          "bowl",
          "spoon",
          "glass",
          "tbsp",
          "tsp",
          "packet",
          "pinch",
          "handful",
        ].map((u) => (
          <option key={u}>{u}</option>
        ))}
      </datalist>
      {utensil && Number(q) > 0 && (
        <div className="vesselCount" aria-label={q + " × " + utensil}>
          {Array.from(
            { length: Math.min(5, Math.floor(Number(q))) },
            (_, i) => (
              <KitchenArt key={i} name={utensil} vessel />
            ),
          )}
          {Number(q) > Math.min(5, Math.floor(Number(q))) && (
            <span>
              +{" "}
              {Number(
                (Number(q) - Math.min(5, Math.floor(Number(q)))).toFixed(6),
              )}
            </span>
          )}
        </div>
      )}
      <details open={household || !!utensil}>
        <summary>Choose your utensil</summary>
        <p>
          Household sizes vary. Only standard measures show an approximate
          capacity.
        </p>
        <div className="vesselGrid">
          {vessels.map((v) => (
            <button
              type="button"
              key={v[0]}
              aria-pressed={utensil === v[0]}
              onClick={() => {
                if (utensil) setSizes({ ...sizes, [utensil]: capacity });
                pick(v[0]);
                setUnit(v[1]);
                keep(false);
                const personal = base.estimation.profile?.find(
                  (m) =>
                    m.measure === v[1] &&
                    m.ingredient === name &&
                    m.unit === "ml",
                );
                let saved = "";
                try {
                  saved = sessionStorage.getItem(vesselKey(v[0])) || "";
                } catch {
                  /* Storage unavailable */
                }
                size(
                  sizes[v[0]] ??
                    (saved ||
                      (v[0] === prior?.utensil && prior.capacity) ||
                      (v[3] ? String(v[3]) : personal?.quantity || "")),
                );
              }}
            >
              <KitchenArt vessel name={v[0]} />
              {v[0]} {v[3] && <small>≈ {v[3]} ml</small>}
            </button>
          ))}
        </div>
        {utensil && (
          <>
            <label>
              Measured capacity per {utensil.toLowerCase()} (ml, optional)
              <input
                type="number"
                min=".001"
                max={10000}
                step=".001"
                value={capacity}
                onChange={(e) => size(e.target.value)}
              />
            </label>
            {total > 0 && (
              <p>
                {q} × {capacity} ml ≈ {Number(total.toFixed(3))} ml
              </p>
            )}
            {base.estimation.settings?.profile && capacity && (
              <label>
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => keep(e.target.checked)}
                />{" "}
                I measured this. Save as my {unit} size for {name} in{" "}
                {base.estimation.settings.profile}.
              </label>
            )}
          </>
        )}
      </details>
      {error && <p role="alert">{error}</p>}
      <button className="btn" disabled={saving || !name.trim() || !unit.trim()}>
        Apply ingredient
      </button>
      {prior && (
        <button type="button" onClick={() => save()}>
          Restore original
        </button>
      )}
    </form>
  );
}

export function MethodEditor({
  r,
  apply,
}: {
  r: Recipe;
  apply: (lines: string[]) => void;
}) {
  const [opened, set] = useState(false);
  return (
    <>
      <button type="button" className="editLink" onClick={() => set(true)}>
        Edit cooking steps
      </button>
      {opened && (
        <Dialog title="Edit cooking steps" close={() => set(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const steps = String(new FormData(e.currentTarget).get("steps"))
                .split("\n")
                .map((l) => l.trim())
                .filter(Boolean);
              if (
                steps.length &&
                steps.every((l) => l.length <= 2000) &&
                steps.length <= 500
              ) {
                apply(steps);
                set(false);
              } else alert("Enter 1–500 steps, each up to 2,000 characters.");
            }}
          >
            <label>
              One step per line, in cooking order
              <textarea
                name="steps"
                rows={10}
                required
                defaultValue={(
                  r.reconciliation?.method.map((m) => m.text) ?? r.instructions
                ).join("\n")}
              />
            </label>
            <button className="btn">Apply steps</button>
          </form>
        </Dialog>
      )}
    </>
  );
}

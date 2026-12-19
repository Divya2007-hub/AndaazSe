import { useState } from "react";
import type { State, Proposal } from "../types";

type Measure = {
  id: string;
  measure: string;
  ingredient: string;
  quantity: string;
  unit: string;
};
type Guess = {
  reference_mean?: string;
  reference_remaining?: string;
  id: string;
  phrase: string;
  range?: string[];
  quantity?: string;
  unit?: string;
  source: string;
  method: string;
  confidence: string;
  reference_ids: string[];
  matches: number;
  revision?: number;
  created?: string;
  session_version: number;
};
type Citation = { id: string; source: string; url: string; reason?: string };
type Target = {
  dish: string;
  target: string[];
  mean: string;
  median: string;
  deviation: string;
  confidence: string;
  remaining: string;
  personal?: string;
  personal_remaining?: string;
  percent: string;
  found: number;
  matches: number;
  excluded: Citation[];
  rows: (Citation & {
    original: string;
    normalized: string;
    value: string;
    bases: string[];
    notes: string;
    quality: string;
    license?: string;
  })[];
};
type Row = {
  history?: string[];
  conversion?: string;
  confirmed: string;
  estimated: string;
  unknown: string[];
  recorded: string;
  total: string[];
  unit?: string;
  reference?: Target;
  remaining?: string[];
  shared_gap?: string[];
  pooled?: string[];
  incompatible?: boolean;
};
export type Projection = {
  batch?: {
    items: {
      ingredient: string;
      quantity?: string;
      unit?: string;
      estimated: boolean;
      note: string;
      phrase: string;
      ids: string[];
      recorded: string[];
      comparison?: string;
      spoken_quantity?: string;
      upper?: string;
      role?: "required" | "conditional" | "optional";
      category?: string;
      decision?: string;
    }[];
    optional: { ingredient: string; quantity: string; unit: string }[];
    covered: string[];
  };
  variables?: {
    id: string;
    ingredient: string;
    original_expression: string;
    quantity?: string;
    unit?: string;
    status: string;
    scope: string;
    confidence: number;
    explanation: string;
  }[];
  main?: string;
  issues?: Record<string, Citation[]>;
  profiles?: string[];
  preferences?: {
    dish: string;
    ingredient: string;
    quantity: string;
    unit: string;
    event: string;
  }[];
  dish?: string;
  profile: Measure[];
  settings: {
    variant?: string;
    method?: string;
    adjustments?: Record<string, number>;
    profile?: string;
    region?: string;
    servings?: number;
  };
  ledger: Record<string, Row>;
  estimates: Record<string, Guess>;
  revisions: Record<string, Guess[]>;
  unknown: Proposal[];
  ranked: {
    id: string;
    source: string;
    dish: string;
    provenance: string;
    score: number;
    url?: string;
    reasons: Record<string, number>;
  }[];
};
type Change = (path: string, data?: object, method?: string) => void;
const range = (v?: string[]) => (v?.[0] === v?.[1] ? v?.[0] : v?.join("–"));

function Sources({ data, ids }: { data: Projection; ids?: string[] }) {
  return (
    <ul>
      {data.ranked
        .filter((r) => !ids || ids.includes(r.id))
        .slice(0, ids ? undefined : 6)
        .map((r) => (
          <li key={r.id}>
            <span>
              {r.dish}
              <br />
              {r.url ? (
                <a href={r.url} target="_blank" rel="noreferrer">
                  {r.source} ↗
                </a>
              ) : (
                "Synthetic test fixture"
              )}
            </span>
          </li>
        ))}
    </ul>
  );
}

export function Estimate({
  p,
  s,
  resolve,
}: {
  p: Proposal;
  s: State;
  resolve: (id: string, data: object) => void;
}) {
  const d = s.estimation,
    e = d?.estimates[p.id];
  if (!e) return null;
  return (
    <div className="estimate-note">
      <b>
        {e.range
          ? "Suggested · " + range(e.range) + " " + e.unit
          : "Quantity needed"}
      </b>
      <details>
        <summary>Why this estimate?</summary>
        <p>
          {e.source.replace(/ [a-f0-9-]{36}$/, "")}. {e.method}. {e.matches}{" "}
          supporting references.
        </p>
        {!!e.matches && <Sources data={d} ids={e.reference_ids} />}
      </details>
      <div className="actions">
        {e.quantity && (
          <button
            type="button"
            onClick={() =>
              resolve(p.id, {
                estimated: true,
                quantity: e.quantity,
                unit: e.unit,
                revision: d.revisions[p.id]?.at(-1)?.revision,
              })
            }
          >
            Use suggestion · {e.quantity} {e.unit}
          </button>
        )}
        <button
          type="button"
          onClick={() => resolve(p.id, { keep_unknown: true })}
        >
          Leave unspecified
        </button>
      </div>
      <small>
        Enter a measurement below to override. Dismiss only if nothing was
        added.
      </small>
    </div>
  );
}

export function Breakdown({
  d,
  explain = true,
}: {
  d: Projection;
  explain?: boolean;
}) {
  return (
    <div className="measurements">
      {Object.entries(d.ledger).map(([name, r]) => (
        <div className="portion" key={name}>
          <strong className="capitalize">{name}</strong>
          {r.incompatible ? (
            " · Incompatible units"
          ) : (
            <>
              {r.unit && (
                <div>
                  Confirmed {r.confirmed} · Estimated {r.estimated} {r.unit}
                  <br />
                  Recorded total {r.recorded} {r.unit}
                </div>
              )}
              {r.conversion && <small>Approximate mass · {r.conversion}</small>}
              {!!r.unknown.length && (
                <div>
                  {r.unknown.length} unmeasured addition(s)
                  {r.pooled
                    ? " · Combined estimate " +
                      range(r.pooled) +
                      " " +
                      r.unit +
                      " · Provisional total " +
                      range(r.total) +
                      " " +
                      r.unit
                    : r.shared_gap
                      ? " · Shared reference gap only"
                      : r.unit && r.total[1] !== r.recorded
                        ? " · Provisional total " +
                          range(r.total) +
                          " " +
                          r.unit
                        : ""}
                </div>
              )}
              {r.history?.length && (
                <p>
                  From your confirmed recipes at this scale ·{" "}
                  {r.history.join(", ")} {r.unit}
                </p>
              )}
              {r.reference?.mean && <Comparison t={r.reference} r={r} />}
            </>
          )}
        </div>
      ))}
      {Object.entries(d.issues || {})
        .filter(
          ([name, rows]) =>
            rows.some((x) => x.reason?.includes("Conflicting")) ||
            !!d.ledger[name]?.unknown.length,
        )
        .map(([name, rows]) => (
          <details key={name}>
            <summary>{name} · No reliable estimate</summary>
            {rows.map((x) => (
              <p key={x.id}>
                {x.source} · {x.reason}
              </p>
            ))}
            <small>Check the dish and confirmed measurements.</small>
          </details>
        ))}
      {explain &&
        d.variables
          ?.filter((v) => v.status === "INFERRED")
          .map((v) => (
            <p key={v.id}>
              You said “{v.original_expression}”. We suggested {v.quantity}{" "}
              {v.unit} for {v.ingredient}.
            </p>
          ))}
      {d.unknown.map((p) => (
        <p key={p.id}>Quantity needed · “{p.phrase}”</p>
      ))}
    </div>
  );
}

export function Calibration({ s, change }: { s: State; change: Change }) {
  const d = s.estimation;
  const [editing, set] = useState<Measure>();
  if (!d) return null;
  return (
    <article className="paper measurements">
      <h3>Cooking measurements</h3>
      {!s.complete && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            change(
              "/dish",
              { name: f.get("name"), discover: f.has("discover") },
              "PUT",
            );
          }}
        >
          <label>
            Dish name
            <input
              key={s.context.dish}
              name="name"
              required
              maxLength={100}
              defaultValue={s.context.dish || ""}
              placeholder="What are you making?"
            />
          </label>
          <label>
            <input type="checkbox" name="discover" /> Search the online cookbook
            if local sources are limited
          </label>
          <button>Find measurements</button>
          {s.context.dish && !d.dish && (
            <p>
              No compatible source found for {s.context.dish}. Enter
              measurements or keep them unknown.
            </p>
          )}
          {d.main && !Number(d.ledger[d.main]?.confirmed) && (
            <small>
              Confirm a measurement for {d.main} to scale the recipe.
            </small>
          )}
        </form>
      )}
      <p>
        {d.dish
          ? "Likely dish · " + d.dish
          : "Tell us what you’re making to find similar recipes."}
      </p>
      <Breakdown d={d} />
      {!!d.ranked.length && (
        <details>
          <summary>Similar recipes</summary>
          <Sources data={d} />
        </details>
      )}
      <details>
        <summary>My bowls, spoons & preferences</summary>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            change(
              "/settings",
              { ...Object.fromEntries(f), servings: f.get("servings") || null },
              "PUT",
            );
            set(undefined);
          }}
        >
          <label>
            Profile name
            <input
              key={d.settings.profile || "none"}
              list="cooks"
              name="profile"
              maxLength={80}
              defaultValue={d.settings.profile}
            />
          </label>
          <label>
            Region
            <input
              name="region"
              maxLength={80}
              defaultValue={d.settings.region}
            />
          </label>
          <label>
            Servings
            <input
              name="servings"
              type="number"
              min="1"
              max="1000"
              defaultValue={d.settings.servings}
            />
          </label>
          <datalist id="cooks">
            {d.profiles?.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </datalist>
          <label>
            Recipe variant
            <select name="variant" defaultValue={d.settings.variant}>
              {["standard", "mava", "khova", "condensed milk"].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            Cooking method
            <input
              name="method"
              defaultValue={d.settings.method}
              placeholder="Optional, e.g. steam"
            />
          </label>
          <button>Apply profile</button>
        </form>
        {d.settings.profile && (
          <>
            <p>Measurements for {d.settings.profile}</p>
            <button
              onClick={() => {
                const name = prompt("New profile name");
                if (name) change("/profile", { name }, "PATCH");
              }}
            >
              Rename profile
            </button>{" "}
            <button
              onClick={() => {
                if (
                  confirm(
                    "Delete profile and its measurements across all sessions?",
                  )
                )
                  change("/profile", undefined, "DELETE");
              }}
            >
              Delete profile
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                change(
                  "/taste",
                  {
                    ingredient: f.get("ingredient"),
                    percent: Number(f.get("percent")),
                    confirmed: true,
                  },
                  "PUT",
                );
              }}
            >
              <label>
                Preference ingredient
                <input
                  name="ingredient"
                  required
                  placeholder="sugar or salt"
                  maxLength={80}
                />
              </label>
              <label>
                Percentage of the suggested amount
                <input
                  name="percent"
                  type="number"
                  required
                  min="0"
                  max="300"
                  defaultValue="100"
                />
              </label>
              <label>
                <input type="checkbox" required /> Confirm this taste preference
              </label>
              <button>Save preference</button>
              {Object.entries(d.settings.adjustments || {}).map(
                ([name, pct]) => (
                  <p key={name}>
                    {name} · {pct}%
                  </p>
                ),
              )}
            </form>
            {d.preferences?.map((m) => (
              <p key={m.event}>
                Previously confirmed for {m.dish} · {m.ingredient} {m.quantity}{" "}
                {m.unit} per addition. For comparison only.
              </p>
            ))}
            {s.history
              .filter(
                (e) =>
                  e.action === "correct" &&
                  !e.estimated &&
                  s.lots.some(
                    (l) => l.id === e.target && l.quantity === e.quantity,
                  ),
              )
              .map((e) => (
                <button
                  key={e.id}
                  onClick={() => {
                    const dish = prompt(
                      "Confirm dish to remember this correction for",
                      d.dish,
                    );
                    if (dish)
                      change(
                        "/remember",
                        { dish, event: e.id, confirmed: true },
                        "POST",
                      );
                  }}
                >
                  Remember · {e.transcript}
                </button>
              ))}
            {d.profile.map((m) => (
              <div className="line" key={m.id}>
                {m.ingredient} · {m.measure} · {m.quantity} {m.unit}
                <button onClick={() => set(m)}>Edit size</button>
                <button
                  onClick={() => {
                    change("/calibrations/" + m.id, undefined, "DELETE");
                    set(undefined);
                  }}
                >
                  Delete size
                </button>
              </div>
            ))}
            <form
              key={editing?.id || d.settings.profile}
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                change(
                  "/calibrations",
                  { ...Object.fromEntries(f), confirmed: true },
                  "PUT",
                );
                set(undefined);
                e.currentTarget.reset();
              }}
            >
              <label>
                Measured ingredient
                <input
                  name="ingredient"
                  required
                  maxLength={80}
                  defaultValue={editing?.ingredient}
                />
              </label>
              <label>
                Measure
                <select name="measure" defaultValue={editing?.measure}>
                  {[
                    "bowl",
                    "spoon",
                    "pinch",
                    "handful",
                    "piece",
                    "cup",
                    "glass",
                    "tsp",
                    "tbsp",
                  ].map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </select>
              </label>
              <label>
                Size
                <input
                  type="number"
                  name="quantity"
                  step=".001"
                  min=".001"
                  max="10000"
                  required
                  defaultValue={editing?.quantity}
                />
              </label>
              <label>
                Measurement unit
                <select name="unit" defaultValue={editing?.unit}>
                  <option>g</option>
                  <option>ml</option>
                </select>
              </label>
              <label>
                <input required type="checkbox" /> I measured this ingredient
                and size
              </label>
              <button>Save measurement</button>
            </form>
          </>
        )}
      </details>
    </article>
  );
}

function Comparison({ t, r }: { t: Target; r: Row }) {
  return (
    <div className="estimate-note">
      <b>
        Suggested amount for the whole recipe · {t.mean} {r.unit}
      </b>
      <p>
        Based on {t.matches} similar {t.matches === 1 ? "recipe" : "recipes"}
      </p>
      <p>
        Suggested remaining · {t.remaining} {r.unit}
        {r.unknown.length > 0 ? " before unmeasured additions" : ""}
      </p>
      {t.personal && (
        <p>
          Personal Andaaz · {t.percent}% → {t.personal} {r.unit} total ·{" "}
          {t.personal_remaining} {r.unit} left
        </p>
      )}
      <details>
        <summary>How was this estimated?</summary>
        <p>
          {t.dish} · {t.found} found · {t.matches} compared ·{" "}
          {t.excluded.length} excluded
        </p>
        <div style={{ overflowX: "auto" }}>
          <table style={{ fontSize: 14, textAlign: "left" }}>
            <thead>
              <tr>
                <th>Source and confirmed scale</th>
                <th>Original</th>
                <th>Scaled</th>
              </tr>
            </thead>
            <tbody>
              {t.rows.map((x) => (
                <tr key={x.id}>
                  <td>
                    <a href={x.url} target="_blank" rel="noreferrer">
                      {x.source} ↗
                    </a>
                    <br />
                    {x.bases.join(" and ")}
                    <br />
                    {x.license &&
                      !x.license.startsWith("https://") &&
                      x.license}
                    {x.license?.startsWith("https://") && (
                      <>
                        <br />
                        <a href={x.license} target="_blank" rel="noreferrer">
                          Source terms
                        </a>
                      </>
                    )}
                  </td>
                  <td>
                    {x.original}
                    <br />
                    {x.normalized}
                    <br />
                    {x.notes}
                  </td>
                  <td>
                    {x.value} {r.unit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          ({t.rows.map((x) => x.value).join(" + ")}) ÷ {t.matches} ≈ {t.mean}{" "}
          {r.unit}
        </p>
        <p>
          Range {t.target.join("–")} · Median {t.median} · Standard deviation{" "}
          {t.deviation} {r.unit}
        </p>
        {t.excluded.map((x) => (
          <p key={x.id}>
            <a href={x.url} rel="noreferrer" target="_blank">
              {x.source}
            </a>{" "}
            · {x.reason}
          </p>
        ))}
        <small>
          Each source counts once. Compatible anchor ratios are averaged within
          a source. Recommendations never record additions.
        </small>
      </details>
    </div>
  );
}

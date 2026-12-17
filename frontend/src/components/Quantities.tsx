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
type Target = {
  target: string[];
  central: string;
  scale: string[];
  scaling: string;
  scale_unit: string;
  weighted_mean: string;
  weighted_median: string;
  reference_ids: string[];
};
type Row = {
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
  dish?: string;
  profile: Measure[];
  settings: { profile?: string; region?: string; servings?: number };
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
              {r.dish} · {r.id}
              <br />
              {r.url ? (
                <a href={r.url} target="_blank" rel="noreferrer">
                  {r.source} ↗
                </a>
              ) : (
                "Synthetic test fixture"
              )}
            </span>
            <span>
              Score {r.score} ·{" "}
              {Object.entries(r.reasons)
                .filter(([, n]) => n)
                .map(([key, n]) => key + " " + n)
                .join(", ")}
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
          ? "Estimated addition · " + range(e.range) + " " + e.unit
          : "Unable to estimate reliably"}
      </b>
      {!!e.matches &&
        d.ranked.some(
          (r) => e.reference_ids.includes(r.id) && r.provenance === "fixture",
        ) && (
          <div>Low-confidence demo range · includes synthetic references</div>
        )}
      <details>
        <summary>Why this estimate?</summary>
        <p>
          {e.source} · {e.confidence} confidence. {e.method}. {e.matches}{" "}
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
            Accept estimate · {e.quantity} {e.unit}
          </button>
        )}
        <button
          type="button"
          onClick={() => resolve(p.id, { keep_unknown: true })}
        >
          Keep unknown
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
              {explain && r.reference && (
                <details>
                  <summary>
                    Reference target · {range(r.reference.target)} {r.unit}
                  </summary>
                  <p>
                    Scaled from {range(r.reference.scale)}{" "}
                    {r.reference.scale_unit} {r.reference.scaling}. Median
                    target {r.reference.central} {r.unit}. Reference gap{" "}
                    {range(r.remaining)} {r.unit} before unmeasured additions.
                  </p>
                  <p>
                    Weighted ratios · median{" "}
                    {Number(r.reference.weighted_median).toPrecision(4)}, mean{" "}
                    {Number(r.reference.weighted_mean).toPrecision(4)}.
                    Reference targets are not recorded amounts.
                  </p>
                  <Sources data={d} ids={r.reference.reference_ids} />
                </details>
              )}
            </>
          )}
        </div>
      ))}
      {d.unknown.map((p) => (
        <p key={p.id}>Quantity unknown · “{p.phrase}”</p>
      ))}
      {explain && Object.keys(d.revisions).length > 0 && (
        <details>
          <summary>Estimate revision history</summary>
          {Object.values(d.revisions)
            .flat()
            .map((e) => (
              <p key={e.revision}>
                #{e.revision} · “{e.phrase}” ·{" "}
                {e.range ? range(e.range) + " " + e.unit : "Unresolved"} ·{" "}
                {e.source}. {e.method}.
              </p>
            ))}
        </details>
      )}
    </div>
  );
}

export function Calibration({ s, change }: { s: State; change: Change }) {
  const d = s.estimation;
  const [editing, set] = useState<Measure>();
  if (!d) return null;
  return (
    <article className="paper measurements">
      <h3>Quantity ledger</h3>
      <p>
        {d.dish
          ? "Likely dish · " + d.dish
          : "Dish uncertain · waiting for more evidence"}
      </p>
      <Breakdown d={d} />
      {!!d.ranked.length && (
        <details>
          <summary>Similar recipes</summary>
          <Sources data={d} />
        </details>
      )}
      <details>
        <summary>Cooking profile & calibration</summary>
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
          <button>Apply profile</button>
        </form>
        {d.settings.profile && (
          <>
            <p>Measurements for {d.settings.profile} · this device</p>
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
                  {["bowl", "spoon", "pinch", "handful", "piece"].map((u) => (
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

import {
  localDish,
  baseName,
  printAmount,
  ingredientGroups,
  bilingual,
  recipeLocale,
} from "./foodCatalog";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  BookOpen,
  Clock3,
  Users,
  Info,
  Pencil,
  X,
  ChefHat,
} from "lucide-react";
import { KitchenArt, localFood } from "./KitchenArt";
import { FoodImage, CreditLink } from "./FoodImage";
import type { State, Recipe, Entry } from "../types";

export function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="dialogBody">
        <div className="dialogTop">
          <h3>{title}</h3>
          <button type="button" onClick={close} aria-label="Close">
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function photoUrl(r: Partial<Recipe>, slot: string) {
  return (
    "/api/recipes/" +
    r.session_id +
    "/photos/" +
    slot +
    "?v=" +
    r.photos?.[slot]
  );
}
export function Cover({ title }: { title: string }) {
  const photo = localDish(title);
  return photo ? (
    <img
      className="cover"
      src={"/" + photo + ".webp"}
      alt={title + " · illustrative serving suggestion"}
    />
  ) : (
    <FoodImage name={title} dish className="cover">
      <div className="cover blankCover" aria-hidden>
        <img src="/sprig.svg" alt="" />
        <BookOpen size={55} strokeWidth={1.25} />
        <img src="/sprig.svg" alt="" />
      </div>
    </FoodImage>
  );
}
export function Heading({
  r,
  children,
  draft = false,
}: {
  draft?: boolean;
  r: Partial<Recipe>;
  children?: ReactNode;
}) {
  return (
    <div className="recipeHeading">
      {r.photos?.cover ? (
        <img className="cover" src={photoUrl(r, "cover")} alt={r.title} />
      ) : (
        <Cover title={r.title || ""} />
      )}
      <div>
        <div className="eyebrow">{r.category || "Family recipe"}</div>
        <h1>{r.title || "Name your recipe"}</h1>
        {!draft && r.title && !r.photos?.cover && !localDish(r.title) && (
          <CreditLink name={r.title} dish />
        )}
        {r.family && (
          <p className="byline">
            From the kitchen of <em>{r.family}</em>
          </p>
        )}
        <div className="facts">
          {r.cuisine && <span>{r.cuisine}</span>}
          {!!r.servings && (
            <span>
              <Users size={18} />
              Serves {r.servings}
            </span>
          )}
          {r.prep_time && <span>Prep · {r.prep_time}</span>}
          {r.duration && (
            <span>
              <Clock3 size={18} />
              Cook · {r.duration}
            </span>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}
export function amount(q?: string, u?: string, upper?: string) {
  if (q && upper)
    return q + "–" + upper + " " + (u === "piece" ? "pieces" : u || "");
  if (!q) return "";
  const n = Number(q);
  if (u === "piece" && n < 1)
    return (
      ({ "0.25": "¼", "0.5": "½", "0.75": "¾" } as Record<string, string>)[
        String(n)
      ] || String(n)
    );
  if (n >= 1000 && (u === "g" || u === "ml"))
    return n / 1000 + " " + (u === "g" ? "kg" : "L");
  return (
    String(n) +
    " " +
    (u || "") +
    (n !== 1 && ["cup", "bowl", "spoon", "piece", "handful"].includes(u || "")
      ? "s"
      : "")
  );
}
export function Ingredients({
  s,
  correct,
  visual,
  optionalVisual,
  onEdit,
}: {
  s: State;
  visual?: (index: number, extra?: boolean) => ReactNode;
  optionalVisual?: (name: string) => ReactNode;
  correct?: (id: string, data: object) => void;
  onEdit?: (e: Entry) => void;
}) {
  const [pick, choose] = useState<string>(),
    [info, show] = useState<string>();
  const v = s.estimation.variables?.find((v) => v.id === pick);
  const variables = s.estimation.variables || [];
  const target = info ? s.estimation.ledger[info]?.reference : undefined;
  const locale = recipeLocale(s);
  function row(
    key: string,
    name: string,
    q?: string,
    u?: string,
    suggested = false,
    phrase = "",
    edit?: () => void,
    note = "",
    index = -1,
    extra = false,
  ) {
    const item = s.estimation.batch?.items[index];
    const ref = s.estimation.ledger[name]?.reference;
    return (
      <li
        key={key}
        className={
          (visual && index >= 0 ? "illustratedRow " : "") +
          (extra ? "extraPart" : "")
        }
      >
        {visual &&
          index >= 0 &&
          (index === 500 ? optionalVisual?.(name) : visual(index, extra))}
        <span className="ingredientName">
          {!extra &&
            !visual &&
            s.complete &&
            !(s as Recipe).photos?.["i" + index] && (
              <KitchenArt name={name} category={item?.category} />
            )}
          {!extra &&
            !visual &&
            index >= 0 &&
            (s as Recipe).photos?.["i" + index] && (
              <img
                className="kArt"
                src={photoUrl(s as Recipe, "i" + index)}
                alt=""
              />
            )}
          {extra && <small className="extraTag">+ Extra </small>}
          {bilingual(extra ? baseName(name) : name || "Ingredient", locale)}
          {item && (
            <small
              className="block font-normal"
              style={{ textTransform: "capitalize" }}
            >
              {item.role || "required"}
            </small>
          )}
          {note && <small className="block font-normal">{note}</small>}
          {!visual &&
            index >= 0 &&
            s.estimation.batch?.items[index]?.decision && (
              <small className="block font-normal">
                {s.estimation.batch.items[index].decision === "accepted"
                  ? "Accepted suggestion"
                  : s.estimation.batch.items[index].decision === "edited"
                    ? "Edited"
                    : "Suggestion declined"}
              </small>
            )}
        </span>
        <div className="measure">
          {bilingual(amount(q, u, item?.upper), locale, true) ||
            (/to taste|स्वाद अनुसार|स्वादानुसार|as required/i.test(phrase)
              ? "Adjust to taste"
              : extra && item
                ? printAmount(item, locale)
                : "Quantity needed")}
          {suggested && <span className="suggested">Suggested</span>}
        </div>
        {ref && (
          <button
            type="button"
            aria-label={"How we estimated " + name}
            onClick={() => show(name)}
          >
            <Info size={19} />
          </button>
        )}
        {edit && (
          <button type="button" aria-label={"Edit " + name} onClick={edit}>
            <Pencil size={17} />
          </button>
        )}
      </li>
    );
  }
  const [group, pickGroup] = useState<string>();
  const entries = (name: string) =>
    s.history.filter(
      (x) =>
        s.editable.includes(x.id) &&
        (x.replacement ||
          x.ingredient ||
          s.history.find((y) => y.id === x.target)?.ingredient) === name,
    );
  return (
    <>
      <h3>Ingredients</h3>
      <ul className="ingredientList">
        {s.estimation.batch ? (
          ingredientGroups(s.estimation.batch.items).flatMap((group) =>
            group.map((index, pos) => {
              const item = s.estimation.batch!.items[index];
              const edits = item.recorded.flatMap(entries);
              const direction = variables.find(
                (v) => v.scope === "direction" && item.ids.includes(v.id),
              );
              return row(
                item.ingredient + index,
                item.ingredient,
                item.quantity,
                item.unit,
                item.estimated,
                item.phrase,
                !item.decision && onEdit && edits.length
                  ? () =>
                      edits.length === 1
                        ? onEdit(edits[0])
                        : pickGroup(item.recorded[0])
                  : !item.decision && correct && direction
                    ? () => choose(direction.id)
                    : undefined,
                pos && !item.quantity && /enter|not specified/i.test(item.note)
                  ? ""
                  : item.note,
                index,
                pos > 0,
              );
            }),
          )
        ) : (
          <>
            {s.ingredients.map((i) => {
              const edits = entries(i.ingredient);
              return row(
                i.ingredient,
                i.ingredient,
                i.quantity,
                i.unit,
                i.estimated,
                "",
                onEdit && edits.length
                  ? () =>
                      edits.length === 1
                        ? onEdit(edits[0])
                        : pickGroup(i.ingredient)
                  : undefined,
              );
            })}
            {variables.map((v) =>
              row(
                v.id,
                v.ingredient,
                v.quantity,
                v.unit,
                !!v.quantity && v.status !== "CONFIRMED",
                v.original_expression,
                correct && v.scope === "direction"
                  ? () => choose(v.id)
                  : undefined,
              ),
            )}
            {s.estimation.unknown.map((p) =>
              row(
                p.id,
                p.ingredient || p.phrase,
                undefined,
                undefined,
                false,
                p.phrase,
              ),
            )}
          </>
        )}
      </ul>
      {!visual &&
        s.complete &&
        s.estimation.batch?.items.some(
          (i, n) =>
            !localFood(i.ingredient) && !(s as Recipe).photos?.["i" + n],
        ) && (
          <details>
            <summary>Illustration sources</summary>
            <small>
              Category icons appear when a verified reference photo is
              unavailable.
            </small>
            {s.estimation.batch.items.map(
              (i, n) =>
                !localFood(i.ingredient) &&
                !(s as Recipe).photos?.["i" + n] && (
                  <CreditLink key={n} name={i.ingredient} />
                ),
            )}
          </details>
        )}
      {s.complete && !!s.estimation.batch?.optional.length && (
        <details>
          <summary>Other ingredients to consider</summary>
          <p>Common in similar recipes, but not mentioned in yours.</p>
          <ul className="ingredientList">
            {s.estimation.batch.optional.map((i) =>
              row(
                i.ingredient,
                i.ingredient,
                i.quantity,
                i.unit,
                true,
                "",
                undefined,
                "",
                500,
              ),
            )}
          </ul>
        </details>
      )}
      {!s.estimation.batch?.items.length &&
        !s.ingredients.length &&
        !variables.length &&
        !s.estimation.unknown.length && (
          <p>Ingredients will appear here as you speak.</p>
        )}
      {group && onEdit && (
        <Dialog title={"Edit " + group} close={() => pickGroup(undefined)}>
          <p>Which addition would you like to change?</p>
          {entries(group).map((x) => (
            <button
              className="line"
              key={x.id}
              onClick={() => {
                pickGroup(undefined);
                onEdit(x);
              }}
            >
              {x.transcript}
              <Pencil size={18} />
            </button>
          ))}
        </Dialog>
      )}
      {target && (
        <Dialog title={"About the " + info} close={() => show(undefined)}>
          <p>
            For the whole recipe, similar dishes suggest{" "}
            <b>
              {target.mean} {s.estimation.ledger[info!].unit}
            </b>
            . This is a guide, separate from what you said.
          </p>
          <h4>Recipes we used</h4>
          {target.rows.map((r) => (
            <p key={r.id}>
              <a href={r.url} target="_blank" rel="noreferrer">
                {r.source}
              </a>{" "}
              · {r.value} {s.estimation.ledger[info!].unit} for your recipe
              <br />
              <small>Original amount · {r.original}</small>
            </p>
          ))}
        </Dialog>
      )}
      {v && correct && (
        <Dialog title="Edit ingredient" close={() => choose(undefined)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              correct(v.id, {
                ...Object.fromEntries(new FormData(e.currentTarget)),
                confirmed: true,
              });
              choose(undefined);
            }}
          >
            <p>“{v.original_expression}”</p>
            <label>
              Ingredient
              <input name="ingredient" defaultValue={v.ingredient} required />
            </label>
            <label>
              Amount
              <input
                type="number"
                name="quantity"
                min=".000001"
                step="any"
                defaultValue={v.quantity || ""}
                required
              />
            </label>
            <label>
              Unit
              <select name="unit" defaultValue={v.unit || "g"}>
                {[
                  "g",
                  "kg",
                  "ml",
                  "litre",
                  "piece",
                  "cup",
                  "bowl",
                  "glass",
                  "packet",
                  "sachet",
                  "spoon",
                  "tsp",
                  "tbsp",
                  "pinch",
                  "handful",
                ].map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </label>
            <button className="btn">Confirm measurement</button>
          </form>
        </Dialog>
      )}
    </>
  );
}
export function Steps({ s }: { s: State }) {
  const lines = s.reconciliation?.method.map((m) => m.text) ?? [
    ...s.instructions,
    ...s.cues,
  ];
  return lines.length ? (
    <>
      <h3>How to make it</h3>
      <ol className="directions">
        {lines.map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ol>
    </>
  ) : null;
}
export function Notes({ r }: { r: Partial<Recipe> }) {
  return (
    <>
      {r.method_notes && (
        <p className="whitespace-pre-wrap">{r.method_notes}</p>
      )}
      {r.tips && (
        <aside className="tips">
          <h3>
            <ChefHat />
            Family tips
          </h3>
          <p>{r.tips}</p>
        </aside>
      )}
    </>
  );
}

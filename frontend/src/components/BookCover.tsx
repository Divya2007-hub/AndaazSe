import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Brush, Check, Globe2, LockKeyhole } from "lucide-react";
import { api } from "../services/api";
import { Dialog } from "./Recipe";
import type { Recipe } from "../types";
import "../library.css";

const covers = [
  "paneer-butter-masala",
  "poha",
  "chai",
  "halwa",
  "dal",
  "chaat",
  "feast",
];
const editions = [
  ["Royal thali", "ink", "royal-thali"],
  ["Mango season", "rose", "mango-season"],
  ["Cocoa studio", "clay", "cocoa-studio"],
];
const colors = ["clay", "olive", "berry", "ink", "saffron", "rose"];
export type Design = {
  title: string;
  author: string;
  cover: string;
  color: string;
  slug?: string;
};
export type Settings = Design & { selected: string[] };
const blank: Settings = {
  title: "My family table",
  author: "",
  cover: covers[0],
  color: "clay",
  selected: [],
};
export function BookCover({
  book,
  eager = false,
  hindi = false,
}: {
  book: Design;
  eager?: boolean;
  hindi?: boolean;
}) {
  if (editions.some((e) => e[2] === book.cover))
    return (
      <span
        className={"libCover premium " + book.cover}
        style={{
          backgroundImage:
            "linear-gradient(#160b11ab,transparent 60%,#120608b8),url(/" +
            book.cover +
            ".webp)",
        }}
      >
        <span className="issueTop">
          ANDAAZ SE ✳ {hindi ? "विशेष अंक" : "SPECIAL EDITION"}
        </span>
        <strong
          style={{
            fontSize:
              book.title.length > 28
                ? "8cqw"
                : book.title.length > 17
                  ? "11cqw"
                  : "14cqw",
          }}
        >
          {book.title}
        </strong>
        <span className="issueBy">{book.author || "Your pen name"}</span>
      </span>
    );
  return (
    <span className={"libCover " + book.color + " edition-" + book.cover}>
      <span className="libImprint">
        ANDAAZ SE <span>✳</span> {hindi ? "रसोई" : "COOKBOOKS"}
      </span>
      <strong
        style={{
          fontSize:
            book.title.length > 30
              ? "8cqw"
              : book.title.length > 19
                ? "10cqw"
                : "12cqw",
        }}
      >
        {book.title}
      </strong>
      <img
        loading={eager ? "eager" : "lazy"}
        src={"/" + book.cover + (book.cover === "feast" ? ".jpg" : ".webp")}
        alt=""
      />
      <span className="libAuthor">{book.author || "Your pen name"}</span>
    </span>
  );
}
export function useBook() {
  const [book, set] = useState<Settings | null>();
  const [loading, wait] = useState(true);
  useEffect(() => {
    api<Settings | null>("/library/mine")
      .then(set)
      .catch(() => set(undefined))
      .finally(() => wait(false));
  }, []);
  return { book, set, loading };
}
export function Customize({
  book,
  recipes,
  save,
}: {
  book: Settings | null | undefined;
  recipes: Recipe[];
  save: (b: Settings) => void;
}) {
  const [sharing, share] = useState(false);
  const [draft, edit] = useState<Settings>();
  const [error, fail] = useState("");
  const [busy, lock] = useState(false);
  const selected = draft?.selected || [];
  async function submit() {
    if (!draft) return;
    lock(true);
    fail("");
    try {
      const { title, author, color, cover } = draft;
      const result = await api<Settings>(
        sharing ? "/library/mine" : "/library/mine?design_only=true",
        "PUT",
        {
          title,
          author,
          color,
          cover,
          selected,
        },
      );
      save(result);
      edit(undefined);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <div className="libSettings">
      <button
        className="libEdit"
        disabled={book === undefined}
        onClick={() => {
          fail("");
          share(false);
          edit(book ?? blank);
        }}
      >
        <Brush size={18} /> Customize book
      </button>
      <button
        className="libEdit"
        disabled={book === undefined}
        onClick={() => {
          fail("");
          share(true);
          edit(book ?? blank);
        }}
      >
        <Globe2 size={18} />
        Public recipes
      </button>
      {book === undefined ? (
        <small>Book settings unavailable</small>
      ) : book?.selected.length ? (
        <Link to={"/discover?book=" + book.slug}>
          <Globe2 size={16} />
          {book.selected.length} public · View book
        </Link>
      ) : (
        <span>
          <LockKeyhole size={15} /> Private
        </span>
      )}
      {draft && (
        <Dialog
          title={sharing ? "Public recipes" : "Customize your cookbook"}
          close={() => {
            if (!busy) edit(undefined);
          }}
        >
          <form
            className="libForm"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <div className="libDesign">
              <div>
                <BookCover book={draft} />
              </div>
              <div>
                <label>
                  Book title
                  <input
                    required
                    maxLength={48}
                    value={draft.title}
                    onChange={(e) => edit({ ...draft, title: e.target.value })}
                  />
                </label>
                <label>
                  Author or pen name
                  <input
                    required
                    maxLength={32}
                    placeholder="How readers will know you"
                    value={draft.author}
                    onChange={(e) => edit({ ...draft, author: e.target.value })}
                  />
                </label>
                {!sharing && (
                  <>
                    <div className="editions">
                      <h4>Premium covers</h4>
                      <div>
                        {editions.map(([title, color, cover]) => (
                          <button
                            type="button"
                            key={title}
                            aria-label={title}
                            aria-pressed={draft.cover === cover}
                            onClick={() => edit({ ...draft, color, cover })}
                          >
                            <BookCover
                              eager
                              book={{ ...draft, title, color, cover }}
                            />
                            {title}
                          </button>
                        ))}
                      </div>
                    </div>
                    <fieldset>
                      <legend>Cover colour</legend>
                      {colors.map((color) => (
                        <button
                          type="button"
                          key={color}
                          aria-label={color}
                          aria-pressed={
                            covers.includes(draft.cover) &&
                            draft.color === color
                          }
                          className={color}
                          onClick={() =>
                            edit({
                              ...draft,
                              color,
                              cover: covers.includes(draft.cover)
                                ? draft.cover
                                : covers[0],
                            })
                          }
                        >
                          {covers.includes(draft.cover) &&
                            draft.color === color && <Check size={16} />}
                        </button>
                      ))}
                    </fieldset>
                    <fieldset>
                      <legend>Cover photo</legend>
                      {covers.map((cover) => (
                        <button
                          type="button"
                          key={cover}
                          aria-label={cover}
                          aria-pressed={draft.cover === cover}
                          onClick={() => edit({ ...draft, cover })}
                        >
                          <img
                            src={
                              "/" +
                              cover +
                              (cover === "feast" ? ".jpg" : ".webp")
                            }
                            alt=""
                          />
                        </button>
                      ))}
                    </fieldset>
                  </>
                )}
              </div>
            </div>
            {sharing && (
              <>
                <h3>Share in Discover</h3>
                <p>
                  Anyone can read the selected recipes, including their
                  ingredients, steps and tips. Your book title, cover and pen
                  name will be visible. Recordings, transcripts and personal
                  photos stay private.
                </p>
                {recipes.length ? (
                  <div className="libPick">
                    {recipes.map((r) => (
                      <label key={r.session_id}>
                        <input
                          type="checkbox"
                          checked={selected.includes(r.session_id)}
                          onChange={(e) =>
                            edit({
                              ...draft,
                              selected: e.target.checked
                                ? [...selected, r.session_id]
                                : selected.filter((id) => id !== r.session_id),
                            })
                          }
                        />
                        {r.title}
                      </label>
                    ))}
                  </div>
                ) : (
                  <p>Save a recipe to start sharing.</p>
                )}
                {selected.length > 0 && (
                  <button
                    type="button"
                    onClick={() => edit({ ...draft, selected: [] })}
                  >
                    Clear selection
                  </button>
                )}
                <p>
                  Save again after edits to refresh the public copies. Clear the
                  selection and save to make the whole book private.
                </p>
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <button className="btn" disabled={busy}>
              {busy
                ? "Saving…"
                : !sharing
                  ? "Save design"
                  : selected.length
                    ? "Publish " + selected.length + " selected"
                    : book?.selected.length
                      ? "Unpublish and save privately"
                      : "Save private book"}
            </button>
          </form>
        </Dialog>
      )}
    </div>
  );
}

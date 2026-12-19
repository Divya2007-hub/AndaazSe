import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Users, Headphones, BookOpen, Copy } from "lucide-react";
import { api } from "../services/api";
import type { Recipe } from "../types";
import { BookCover, type Design } from "../components/BookCover";
import { LocalIllustrations } from "../components/FoodImage";
import { Reader } from "./Magazine";
import "./kitchen.css";

type Member = Design & {
  ref: string;
  mine: boolean;
  host: boolean;
  recipes: Recipe[];
};
export type Shelf = {
  title: string;
  host: boolean;
  members: Member[];
  selected: Record<string, boolean>;
};
const base = "/library/circles";
export default function Circles() {
  const [params, set] = useSearchParams(),
    cid = params.get("id"),
    book = params.get("book");
  const [list, load] = useState<{ id: string; title: string }[]>([]),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  useEffect(() => {
    if (!cid)
      api<typeof list>(base)
        .then(load)
        .catch((e) => fail(e.message));
  }, [cid]);
  if (cid)
    return (
      <Circle
        key={cid}
        cid={cid}
        refId={book}
        select={(ref) => set(ref ? { id: cid, book: ref } : { id: cid })}
      />
    );
  return (
    <section className="wrap hearth">
      <div className="eyebrow">Collaborators</div>
      <h1>Kitchen circles</h1>
      <p>
        Bring your favourite cooks together. Members can read shared recipes and
        listen to the voices each cook chooses to include.
      </p>
      {list.map((item) => (
        <Link
          key={item.id}
          className="circleLine"
          to={"/circles?id=" + item.id}
        >
          <Users />
          {item.title}
          <span>Open →</span>
        </Link>
      ))}
      {error && <p role="alert">{error}</p>}
      <div className="hearthGrid">
        {[false, true].map((join) => (
          <form
            key={String(join)}
            className="paper"
            onSubmit={async (e) => {
              e.preventDefault();
              lock(true);
              fail("");
              try {
                const result = await api<{ id: string }>(
                  base + "?join=" + join,
                  "POST",
                  Object.fromEntries(new FormData(e.currentTarget)),
                );
                set({ id: result.id });
              } catch (e) {
                fail((e as Error).message);
              } finally {
                lock(false);
              }
            }}
          >
            <h2>{join ? "Join a circle" : "Start a circle"}</h2>
            <label>
              {join ? "Invitation code" : "Circle name"}
              <input
                name="code"
                required
                maxLength={64}
                placeholder={
                  join ? "Paste your one-time code" : "Sunday lunches"
                }
              />
            </label>
            <label>
              Your name in this circle
              <input
                name="alias"
                required
                maxLength={32}
                placeholder="Name or nickname"
              />
            </label>
            <button disabled={busy} className="btn">
              {join ? "Join circle" : "Create circle"}
            </button>
          </form>
        ))}
      </div>
    </section>
  );
}
function Circle({
  cid,
  refId,
  select,
}: {
  cid: string;
  refId: string | null;
  select: (ref?: string) => void;
}) {
  const path = base + "/" + encodeURIComponent(cid);
  const [shelf, show] = useState<Shelf>(),
    [recipes, set] = useState<Recipe[]>([]),
    [selection, choose] = useState<Record<string, boolean>>({}),
    [code, invite] = useState(""),
    [error, fail] = useState(""),
    [notice, tell] = useState(""),
    [busy, lock] = useState(false);
  async function refresh() {
    const [data, all] = await Promise.all([
      api<Shelf>(path),
      api<Recipe[]>("/recipes"),
    ]);
    show(data);
    choose(data.selected);
    set(all);
  }
  async function run(work: () => Promise<void>) {
    lock(true);
    fail("");
    tell("");
    try {
      await work();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    void run(refresh);
  }, [path]);
  const member = shelf?.members.find((m) => m.ref === refId);
  if (member?.recipes.length)
    return (
      <section className="zine">
        <LocalIllustrations.Provider value={true}>
          <Reader
            publicView
            circle={cid}
            book={member}
            data={member.recipes}
            destination="contents"
            close={() => select()}
            t={(t) => t}
            update={() => {}}
          />
        </LocalIllustrations.Provider>
      </section>
    );
  return (
    <section className="wrap hearth">
      <Link to="/circles">← All circles</Link>
      {error && <p role="alert">{error}</p>}
      {!shelf && !error && <p>Opening circle…</p>}
      {shelf && (
        <>
          <h1>{shelf.title}</h1>
          <p>
            Private shelf · {shelf.members.length}{" "}
            {shelf.members.length === 1 ? "member" : "members"}
          </p>
          <div className="shelfRow">
            {shelf.members.map((m) => (
              <button
                key={m.ref}
                disabled={!m.recipes.length}
                onClick={() => select(m.ref)}
              >
                <BookCover book={m} />
                <strong>
                  {m.author}
                  {m.mine ? " (you)" : ""}
                </strong>
                <small>
                  {m.recipes.length
                    ? m.recipes.length +
                      (m.recipes.length === 1 ? " recipe" : " recipes")
                    : "Nothing shared yet"}{" "}
                  {m.recipes.some((r) => r.voice?.length) && (
                    <Headphones size={16} />
                  )}
                </small>
              </button>
            ))}
          </div>
          <div className="hearthGrid">
            <article className="paper">
              <h2>My shared recipes</h2>
              <p>
                Only checked recipes are visible here. Members see saved edits,
                your book title and cover. Your photos and transcripts stay
                private.
              </p>
              {recipes.length === 0 && (
                <Link to="/studio">Record a recipe →</Link>
              )}
              {recipes.map((r) => (
                <div className="shareLine" key={r.session_id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={r.session_id in selection}
                      onChange={(e) => {
                        const next = { ...selection };
                        if (e.target.checked) next[r.session_id] = false;
                        else delete next[r.session_id];
                        choose(next);
                      }}
                    />
                    {r.title}
                  </label>
                  {r.session_id in selection && (
                    <ClipChoice
                      id={r.session_id}
                      enabled={selection[r.session_id]}
                      toggle={(value) =>
                        choose({ ...selection, [r.session_id]: value })
                      }
                    />
                  )}
                </div>
              ))}
              <p>
                <small>
                  Share voice only with the speaker’s permission. Current and
                  future members can listen and may copy audio. New recordings
                  need a fresh save.
                </small>
              </p>
              <button
                className="btn"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api(path, "PUT", { recipes: selection });
                    await refresh();
                    tell("Sharing updated");
                  })
                }
              >
                <BookOpen size={17} />
                Save sharing
              </button>
              {notice && <p role="status">{notice}</p>}
            </article>
            <article className="paper">
              <h2>Members</h2>
              {shelf.members.map((m) => (
                <div className="circleLine" key={m.ref}>
                  <strong>
                    {m.author}
                    {m.host ? " · Host" : ""}
                  </strong>
                  {(m.mine || shelf.host) && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        const action = m.host
                          ? "Delete this entire circle"
                          : m.mine
                            ? "Leave the circle"
                            : "Remove " + m.author;
                        if (
                          confirm(
                            action +
                              "? Shared access ends immediately. Personal recipes remain saved.",
                          )
                        )
                          run(async () => {
                            await api(path + "/" + m.ref, "DELETE");
                            if (m.mine) location.assign("/circles");
                            else await refresh();
                          });
                      }}
                    >
                      {m.host ? "Delete circle" : m.mine ? "Leave" : "Remove"}
                    </button>
                  )}
                </div>
              ))}
              {shelf.host && (
                <>
                  <h3>Invite a cook</h3>
                  <p>
                    Send the code privately. It works once for 24 hours. A new
                    code cancels the previous one.
                  </p>
                  <button
                    className="btn outline"
                    disabled={busy}
                    onClick={() =>
                      run(async () =>
                        invite(
                          (
                            await api<{ code: string }>(
                              path + "/invite",
                              "POST",
                            )
                          ).code,
                        ),
                      )
                    }
                  >
                    Create invite code
                  </button>
                  {code && (
                    <>
                      <input
                        readOnly
                        aria-label="Invitation code"
                        value={code}
                        onFocus={(e) => e.target.select()}
                      />
                      <button
                        onClick={async (e) => {
                          const b = e.currentTarget;
                          try {
                            await navigator.clipboard.writeText(code);
                            b.textContent = "Copied";
                          } catch {
                            fail("Select the code and copy it manually.");
                          }
                        }}
                      >
                        <Copy size={16} /> Copy
                      </button>
                    </>
                  )}
                  <button
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await api(path + "/invite?revoke=true", "POST");
                        invite("");
                        tell("Invite cancelled");
                      })
                    }
                  >
                    Cancel invite
                  </button>
                </>
              )}
            </article>
          </div>
          {error && <p role="alert">{error}</p>}
        </>
      )}
    </section>
  );
}
function ClipChoice({
  id,
  enabled,
  toggle,
}: {
  id: string;
  enabled: boolean;
  toggle: (value: boolean) => void;
}) {
  const [count, set] = useState<number>();
  useEffect(() => {
    api<{ recordings: string[] }>("/sessions/" + id + "/cloud")
      .then((r) => set(r.recordings.length))
      .catch(() => set(-1));
  }, [id]);
  if (count === -1 && !enabled)
    return <small>Recording status unavailable</small>;
  if (!enabled && !count)
    return (
      <small>
        {count === 0 ? "No saved voice recording" : "Checking recordings…"}
      </small>
    );
  return (
    <label>
      <input
        type="checkbox"
        checked={enabled}
        onChange={(e) => toggle(e.target.checked)}
      />
      Include cook’s voice {count && count > 0 ? "(" + count + " clips)" : ""}
    </label>
  );
}

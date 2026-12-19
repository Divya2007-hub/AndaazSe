import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  BookOpen,
  Heart,
  LogOut,
  Pencil,
  Trophy,
} from "lucide-react";
import { api } from "../services/api";
import { resetPrivateData } from "../components/Account";
import type { Recipe } from "../types";
import "./profile.css";

type Dish = { title: string; id: string };
type Community = {
  top: (Dish & { count: number })[];
  favorites: (Dish & { author: string; slug: string })[];
};
type Data = Community & { name: string; recipes: Recipe[] };
export default function Profile() {
  const [data, set] = useState<Data>(),
    [error, fail] = useState(""),
    [draft, edit] = useState<string | null>(null),
    [busy, lock] = useState(false);
  useEffect(() => {
    Promise.all([
      api<{ name: string }>("/auth/me"),
      api<Recipe[]>("/recipes"),
      api<Community>("/library/profile"),
    ])
      .then(([user, recipes, community]) =>
        set({ ...community, ...user, recipes }),
      )
      .catch(() => fail("Unable to load your recipes. Refresh to retry."));
  }, []);
  const favorites = data
    ? [
        ...data.recipes
          .filter((r) => r.favorite)
          .map((r) => ({
            title: r.title,
            author: "My Cookbook",
            link: "/recipe/" + r.session_id,
          })),
        ...data.favorites.map((r) => ({
          title: r.title,
          author: r.author,
          link: "/discover?book=" + r.slug + "&recipe=" + r.id,
        })),
      ]
    : [];
  return (
    <section className="wrap myProfile">
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p>Opening your profile…</p>}
      {data && (
        <>
          <div className="profileIntro">
            <div>
              <div className="eyebrow">My profile</div>
              {draft === null ? (
                <div className="profileName">
                  <h1>{data.name}</h1>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => edit(data.name)}
                  >
                    <Pencil size={16} /> Edit name
                  </button>
                </div>
              ) : (
                <form
                  className="profileNameForm"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    if (busy || !draft.trim()) return;
                    lock(true);
                    fail("");
                    try {
                      const user = await api<{ name: string }>(
                        "/auth/me",
                        "PATCH",
                        { name: draft },
                      );
                      set({ ...data, name: user.name });
                      edit(null);
                    } catch {
                      fail("Couldn’t save your name. Please try again.");
                    } finally {
                      lock(false);
                    }
                  }}
                >
                  <label>
                    Display name
                    <input
                      autoFocus
                      required
                      maxLength={80}
                      value={draft}
                      disabled={busy}
                      onFocus={(event) => event.target.select()}
                      onChange={(event) => edit(event.target.value)}
                    />
                  </label>
                  <small>
                    Your sign-in and cookbook author name stay the same.
                  </small>
                  <div className="profileName">
                    <button className="btn" disabled={busy || !draft.trim()}>
                      Save name
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        edit(null);
                        fail("");
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </div>
            <Link to="/cookbook">
              <BookOpen size={22} />
              <strong>{data.recipes.length}</strong> Total recipes{" "}
              <ArrowUpRight size={17} />
            </Link>
          </div>
          <div className="profileLists">
            <article>
              <h2>
                <Trophy /> Top recipes
              </h2>
              <p>Ranked by how many other cooks saved each public recipe.</p>
              {data.top.length ? (
                data.top.map((r, i) => (
                  <Link key={r.id} to={"/recipe/" + r.id}>
                    <b>{String(i + 1).padStart(2, "0")}</b>
                    <strong>{r.title}</strong>
                    <span aria-label={r.count + " favorites"}>
                      <Heart size={17} fill="currentColor" />
                      {r.count}
                    </span>
                  </Link>
                ))
              ) : (
                <div className="emptyShelf">
                  Your first reader favorite will appear here.
                  <Link to="/cookbook">
                    Manage public recipes <ArrowUpRight size={16} />
                  </Link>
                </div>
              )}
            </article>
            <article>
              <h2>
                <Heart /> Favorite recipes <small>{favorites.length}</small>
              </h2>
              <p>From your family cookbook and the community.</p>
              {favorites.length ? (
                favorites.map((r) => (
                  <Link key={r.link} to={r.link}>
                    <div>
                      <strong>{r.title}</strong>
                      <small>{r.author}</small>
                    </div>
                    <ArrowUpRight size={18} />
                  </Link>
                ))
              ) : (
                <div className="emptyShelf">
                  Tap the heart on a recipe to keep it here.
                  <Link to="/discover">
                    Explore cookbooks <ArrowUpRight size={16} />
                  </Link>
                </div>
              )}
            </article>
          </div>
        </>
      )}
      <button
        className="btn outline"
        disabled={busy}
        onClick={async () => {
          lock(true);
          try {
            await api("/auth/logout", "POST");
            history.replaceState(null, "", "/");
            resetPrivateData();
          } catch {
            fail("Couldn’t sign out. Try again.");
            lock(false);
          }
        }}
      >
        <LogOut size={18} />
        Sign out
      </button>
    </section>
  );
}

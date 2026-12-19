import { useEffect, useState } from "react";
import { Heart } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../services/api";
type Status = {
  count: number;
  saved: boolean;
  signed_in: boolean;
  mine: boolean;
};
export function PublicHeart({ id, hindi }: { id: string; hindi: boolean }) {
  const [state, set] = useState<Status>(),
    [busy, lock] = useState(false),
    [error, fail] = useState(false);
  const url = "/library/favorite/" + id;
  useEffect(() => {
    api<Status>(url)
      .then(set)
      .catch(() => fail(true));
  }, [url]);
  if (!state) return error ? <small>Favorites unavailable</small> : null;
  if (!state.signed_in)
    return (
      <Link to="/profile">{hindi ? "साइन इन करें" : "Sign in to favorite"}</Link>
    );
  const title = hindi
    ? state.saved
      ? "पसंदीदा से हटाएँ"
      : "पसंदीदा"
    : state.saved
      ? "Remove from favorites"
      : "Add to favorites";
  return (
    <>
      <button
        className="publicHeart"
        disabled={busy || state.mine}
        aria-label={state.mine ? "Reader favorites" : title}
        title={state.mine ? "Reader favorites" : title}
        aria-pressed={state.saved}
        onClick={async () => {
          lock(true);
          fail(false);
          try {
            set(await api<Status>(url, state.saved ? "DELETE" : "PUT"));
          } catch {
            fail(true);
          } finally {
            lock(false);
          }
        }}
      >
        <Heart size={19} fill={state.saved ? "currentColor" : "none"} />
        {state.count}
      </button>
      {error && <small role="alert">Couldn’t save. Try again.</small>}
    </>
  );
}

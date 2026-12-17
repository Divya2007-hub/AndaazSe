import type { State, Entry } from "../types";
export function Ingredients({ s }: { s: State }) {
  return (
    <>
      <h3>Ingredients</h3>
      <ul>
        {s.ingredients.map((i) => (
          <li key={i.ingredient}>
            <strong className="capitalize">{i.ingredient}</strong>
            <span className={i.estimated ? "estimate" : "tag"}>
              {i.estimated ? "Estimated" : "Confirmed"}
            </span>
            <b>
              {i.quantity.replace(/(\.\d*?[1-9])0+$|\.0+$/, "$1")} {i.unit}
            </b>
          </li>
        ))}
      </ul>
      {!s.ingredients.length && <p>No ingredients recorded yet.</p>}
    </>
  );
}
export function Steps({ s }: { s: State }) {
  return (
    <>
      <h3>Method</h3>
      {s.instructions.length ? (
        <ol>
          {s.instructions.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ol>
      ) : (
        <p>No instructions recorded.</p>
      )}
      {!!s.cues.length && (
        <>
          <h3>Visual cues</h3>
          {s.cues.map((t, i) => (
            <p key={i}>{t}</p>
          ))}
        </>
      )}
    </>
  );
}
export function History({ s, edit }: { s: State; edit?: (e: Entry) => void }) {
  return (
    <>
      <h3>Transcript & evidence</h3>
      <ul>
        {s.history.map((e) => (
          <li key={e.id}>
            <small>
              {new Date(e.timestamp).toLocaleTimeString()} · {e.source} ·{" "}
              {e.action}
            </small>
            <span className="flex-1">{e.transcript}</span>
            {edit && s.editable.includes(e.id) && (
              <button onClick={() => edit(e)}>Correct</button>
            )}
          </li>
        ))}
      </ul>
      {!s.history.length && (
        <p>Manual entries will appear here with timestamps.</p>
      )}
    </>
  );
}

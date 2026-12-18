import { useState } from "react";
import { api } from "../services/api";

export function resetPrivateData() {
  for (const storage of [localStorage, sessionStorage]) {
    for (const key of Object.keys(storage))
      if (/^(active$|timer:|draft:|pending:)/.test(key))
        storage.removeItem(key);
  }
  localStorage.setItem("account-change", crypto.randomUUID());
  location.reload();
}
export function Account() {
  const [register, switchMode] = useState(false),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  return (
    <section className="wrap workspace" style={{ maxWidth: 510 }}>
      <div className="eyebrow">Your private kitchen</div>
      <h1>{register ? "Create account" : "Sign in"}</h1>
      <form
        className="paper stack"
        onSubmit={async (e) => {
          e.preventDefault();
          lock(true);
          try {
            await api(
              "/auth/" + (register ? "register" : "login"),
              "POST",
              Object.fromEntries(new FormData(e.currentTarget)),
            );
            resetPrivateData();
          } catch (e) {
            fail(String(e));
            lock(false);
          }
        }}
      >
        <label>
          Username
          <input
            required
            name="name"
            autoComplete="username"
            minLength={3}
            maxLength={48}
          />
        </label>
        <label>
          Password
          <input
            type="password"
            required
            name="password"
            autoComplete={register ? "new-password" : "current-password"}
            minLength={15}
            maxLength={256}
          />
        </label>
        <small>
          Use at least 15 characters. Keep your password safe. Recovery is
          unavailable.
        </small>
        {error && <p role="alert">{error}</p>}
        <button className="btn" disabled={busy}>
          {register ? "Register" : "Sign in"}
        </button>
        <button
          type="button"
          onClick={() => {
            switchMode(!register);
            fail("");
          }}
        >
          {register ? "Return to sign in" : "Create account"}
        </button>
      </form>
    </section>
  );
}

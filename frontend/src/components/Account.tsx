import { Eye, EyeOff } from "lucide-react";
import { useEffect, useState } from "react";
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
  const [shown, show] = useState(false),
    [providers, setProviders] = useState<string[]>([]);
  useEffect(() => {
    api<string[]>("/auth/providers")
      .then(setProviders)
      .catch(() => setProviders([]));
  }, []);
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
          Username or email
          <input
            required
            name="name"
            autoComplete="username"
            minLength={3}
            maxLength={48}
          />
        </label>
        <div>
          <label htmlFor="account-password">Password</label>
          <div style={{ position: "relative" }}>
            <input
              id="account-password"
              style={{ paddingRight: 54, width: "100%", margin: 0 }}
              type={shown ? "text" : "password"}
              required
              name="password"
              autoComplete={register ? "new-password" : "current-password"}
              minLength={15}
              maxLength={256}
            />
            <button
              type="button"
              style={{
                position: "absolute",
                right: 3,
                top: "50%",
                transform: "translateY(-50%)",
                width: 44,
                justifyContent: "center",
              }}
              aria-label={shown ? "Hide password" : "Show password"}
              onClick={() => show(!shown)}
            >
              {shown ? <EyeOff /> : <Eye />}
            </button>
          </div>
        </div>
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
            show(false);
            switchMode(!register);
            fail("");
          }}
        >
          {register ? "Return to sign in" : "Create account"}
        </button>
      </form>
      {location.search.includes("signin=failed") && (
        <p role="alert">Sign-in didn’t finish. Please try again.</p>
      )}
      {providers.map((key) => (
        <a
          key={key}
          className="btn outline"
          style={{ width: "100%", marginTop: 12, justifyContent: "center" }}
          href={
            "/api/auth/social/" +
            key +
            "?destination=" +
            encodeURIComponent(location.pathname) +
            (location.hostname === "localhost" ? "&local=true" : "")
          }
        >
          {key === "google"
            ? "Sign in with Google"
            : key === "github"
              ? "Continue with GitHub"
              : "Continue with Microsoft"}
        </a>
      ))}
    </section>
  );
}

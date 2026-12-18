import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { Menu, X, ArrowUpRight, BookOpen } from "lucide-react";
import { useEffect, useState } from "react";
import { Account, resetPrivateData } from "./Account";
import { api } from "../services/api";
export function Brand() {
  return (
    <Link to="/" className="brand">
      <img src="/mark.svg" alt="" />
      Andaaz Se
    </Link>
  );
}
export function Start() {
  return (
    <Link className="btn" to="/studio">
      Start Recording <ArrowUpRight size={18} />
    </Link>
  );
}
export function Layout() {
  const [user, setUser] = useState<string | null>();
  useEffect(() => {
    api<{ name: string | null }>("/auth/me")
      .then((r) => setUser(r.name))
      .catch(() => setUser(null));
    const refresh = (e: StorageEvent) => {
      if (e.key === "account-change") {
        sessionStorage.clear();
        window.location.reload();
      }
    };
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, []);
  const [open, toggle] = useState(false),
    location = useLocation();
  useEffect(() => {
    toggle(false);
    if (location.hash)
      document.getElementById(location.hash.slice(1))?.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [location]);
  return (
    <>
      <header>
        <div className="wrap bar">
          <Brand />
          <nav className={open ? "open" : ""}>
            <NavLink to="/">Home</NavLink>
            {location.pathname === "/" && <Link to="/#how">How it works</Link>}
            <NavLink to="/cookbook">
              <BookOpen size={17} />
              Family Cookbook
            </NavLink>
            {user && (
              <button
                onClick={() =>
                  api("/auth/logout", "POST")
                    .then(resetPrivateData)
                    .catch(() => alert("Logout failed. Retry."))
                }
              >
                Sign out
              </button>
            )}
          </nav>
          {!location.pathname.startsWith("/studio") &&
            !location.pathname.startsWith("/review") && <Start />}
          <button
            className="hamb"
            aria-label="Menu"
            aria-expanded={open}
            onClick={() => toggle(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </header>
      <main>
        {location.pathname === "/" || user ? (
          <Outlet />
        ) : user === undefined ? (
          <p>Opening your kitchen…</p>
        ) : (
          <Account />
        )}
      </main>
      <footer>
        <div className="wrap bar">
          <Brand />
          <span>Preserving Generations of Taste.</span>
          <Link to="/cookbook">Family Cookbook</Link>
        </div>
      </footer>
    </>
  );
}

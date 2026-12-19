import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
  useNavigationType,
} from "react-router-dom";
import {
  Compass,
  Users,
  ChefHat,
  CircleUserRound,
  Menu,
  X,
  ArrowUpRight,
  BookOpen,
  ArrowLeft,
} from "lucide-react";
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
// Only revisit entries opened in this kitchen, never an external history entry.
function PageControls() {
  const { key, pathname } = useLocation();
  const action = useNavigationType();
  const go = useNavigate();
  const [trail, setTrail] = useState({ keys: [key], index: 0 });
  useEffect(() => {
    setTrail(({ keys, index }) => {
      if (keys[index] === key) return { keys, index };
      if (action === "POP") {
        const at = keys.indexOf(key);
        return at < 0 ? { keys: [key], index: 0 } : { keys, index: at };
      }
      if (action === "REPLACE") {
        return { keys: keys.map((k, i) => (i === index ? key : k)), index };
      }
      return { keys: [...keys.slice(0, index + 1), key], index: index + 1 };
    });
  }, [key, action]);
  if (
    pathname === "/" ||
    pathname === "/cookbook" ||
    pathname === "/discover" ||
    pathname === "/circles" ||
    pathname === "/profile"
  )
    return null;
  const parent = pathname.startsWith("/recipe/")
    ? "/cookbook"
    : pathname.startsWith("/studio/")
      ? "/studio"
      : pathname.startsWith("/review/")
        ? pathname.replace("/review/", "/studio/")
        : "/";
  return (
    <div
      className="wrap pageControls"
      role="navigation"
      aria-label="Page navigation"
    >
      <button
        disabled={trail.index === 0 && pathname === "/"}
        onClick={() => (trail.index ? go(-1) : go(parent, { replace: true }))}
      >
        <ArrowLeft size={19} /> Back
      </button>
    </div>
  );
}

export function Layout() {
  const [user, setUser] = useState<string | null>();
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("signin") === "ok") {
      history.replaceState(history.state, "", window.location.pathname);
      resetPrivateData();
      return;
    }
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
          {user ? (
            <>
              <nav className={open ? "open" : ""}>
                <NavLink to="/discover">
                  <Compass size={17} />
                  Discover
                </NavLink>
                <NavLink to="/cookbook">
                  <BookOpen size={17} />
                  My Cookbook
                </NavLink>
                <NavLink to="/circles">
                  <Users size={17} />
                  Collaborator
                </NavLink>
                <NavLink to="/cook">
                  <ChefHat size={17} />
                  Cook Mode
                </NavLink>
                <NavLink to="/profile">
                  <CircleUserRound size={18} />
                  Profile
                </NavLink>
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
            </>
          ) : user === null && location.pathname === "/" ? (
            <Link className="btn outline" to="/discover">
              Sign in <ArrowUpRight size={17} />
            </Link>
          ) : null}
        </div>
      </header>
      <main>
        <PageControls />
        {location.pathname === "/" ||
        (location.pathname === "/discover" &&
          !!new URLSearchParams(location.search).get("book")) ||
        (location.pathname === "/cook" &&
          !!new URLSearchParams(location.search).get("book") &&
          !new URLSearchParams(location.search).has("circle")) ||
        user ? (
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
          <Link to="/cookbook">My Cookbook</Link>
        </div>
      </footer>
    </>
  );
}

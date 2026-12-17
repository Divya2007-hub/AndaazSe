import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { Menu, X, ArrowUpRight, BookOpen } from "lucide-react";
import { useEffect, useState } from "react";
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
      Start Cooking <ArrowUpRight size={18} />
    </Link>
  );
}
export function Layout() {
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
            <Link to="/#how">How It Works</Link>
            <NavLink to="/cookbook">
              <BookOpen size={17} />
              Family Cookbook
            </NavLink>
          </nav>
          <Start />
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
        <Outlet />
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

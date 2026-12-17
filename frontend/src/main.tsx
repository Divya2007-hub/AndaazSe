import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route, Link } from "react-router-dom";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/fraunces/wght-italic.css";
import "@fontsource-variable/dm-sans";
import "./style.css";
import { Layout } from "./components/Layout";
import Home from "./pages/Home";
import Studio, { Begin } from "./pages/Studio";
import { Cookbook, Viewer } from "./pages/Cookbook";
createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="studio" element={<Begin />} />
        <Route path="studio/:id" element={<Studio />} />
        <Route path="review/:id" element={<Studio review />} />
        <Route path="cookbook" element={<Cookbook />} />
        <Route path="recipe/:id" element={<Viewer />} />
        <Route
          path="*"
          element={
            <section className="wrap">
              <Link to="/">Page not found. Return home</Link>
            </section>
          }
        />
      </Route>
    </Routes>
  </BrowserRouter>,
);

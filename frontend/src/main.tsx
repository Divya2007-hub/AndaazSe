"use client";
import { useState } from "react";
import {
  createBrowserRouter,
  createRoutesFromElements,
  RouterProvider,
  Route,
  Link,
} from "react-router-dom";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/fraunces/wght-italic.css";
import "@fontsource-variable/dm-sans";

import { Layout } from "./components/Layout";
import Cook from "./views/Cook";
import Circles from "./views/Circles";
import Profile from "./views/Profile";
import Discover from "./views/Discover";
import Home from "./views/Home";
import Studio, { Begin } from "./views/Studio";
import { Cookbook, Viewer } from "./views/Cookbook";
export default function Kitchen() {
  const [router] = useState(() =>
    createBrowserRouter(
      createRoutesFromElements(
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="studio" element={<Begin />} />
          <Route path="studio/:id" element={<Studio />} />
          <Route path="review/:id" element={<Studio review />} />
          <Route path="cook" element={<Cook />} />
          <Route path="circles" element={<Circles />} />
          <Route path="profile" element={<Profile />} />
          <Route path="discover" element={<Discover />} />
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
        </Route>,
      ),
    ),
  );
  return <RouterProvider router={router} />;
}

import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { ingredientImage, localDish } from "../src/components/foodCatalog.ts";

test("every bundled ingredient resolves and has a WebP header", () => {
  const dir = new URL("../public/ingredients/", import.meta.url);
  const files = readdirSync(dir).filter((file) => file.endsWith(".webp"));
  assert.ok(files.length >= 215);
  for (const file of files) {
    assert.equal(ingredientImage(file.slice(0, -5)), "/ingredients/" + file);
    assert.equal(
      readFileSync(new URL(file, dir)).toString("ascii", 8, 12),
      "WEBP",
    );
  }
});

test("food forms and translations stay distinct", () => {
  for (const [name, slug] of Object.entries({
    Panner: "paneer",
    पनीर: "paneer",
    પનીર: "paneer",
    "paneer cubes": "paneer",
    Doodh: "milk",
    "milk chocolate": "milk-chocolate",
    "milk powder": "milk-powder",
    "finely chopped coriander leaves": "coriander",
    "dhaniya powder": "coriander-powder",
    "coriander seeds": "coriander-seeds",
    "Garlic Cloves": "garlic-cloves",
    cloves: "cloves",
    "Lal Mirch": "red-chilli",
    "red chili powder": "red-chilli-powder",
    haldi: "turmeric-powder",
    दही: "yogurt",
    cashews: "cashew",
    "peanut butter": "peanut-butter",
    tomatoes: "tomato",
  }))
    assert.equal(ingredientImage(name), "/ingredients/" + slug + ".webp", name);
  for (const name of [
    "paneer curry",
    "chocolate milk",
    "butter chicken",
    "coconut milk",
    "unknown",
  ])
    assert.equal(ingredientImage(name), undefined);
  assert.equal(localDish("Paneer Butter Masala"), "paneer-butter-masala");
  assert.equal(localDish("Paneer Tikka Masala"), undefined);
});

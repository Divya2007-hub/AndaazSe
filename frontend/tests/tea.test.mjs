import test from "node:test";
import assert from "node:assert/strict";
import {
  ingredientGroups,
  bilingual,
  recipeLocale,
  printAmount,
} from "../src/components/foodCatalog.ts";
test("conditional milk is attached without combining milk powder or changing indexes", () => {
  assert.deepEqual(
    ingredientGroups([
      { ingredient: "Milk" },
      { ingredient: "Milk powder" },
      { ingredient: "milk", role: "conditional" },
      { ingredient: "Extra milk" },
    ]),
    [[0, 2, 3], [1]],
  );
});
test("tea labels follow recording language without changing quantities", () => {
  assert.equal(recipeLocale({ recording_language: "en-IN" }), "en");
  assert.equal(bilingual("milk", "en"), "milk");
  assert.equal(bilingual("milk", "hi"), "दूध (milk)");
  assert.equal(bilingual("2 cups", "hi", true), "2 कप (2 cups)");
  assert.equal(bilingual("milk", "gu"), "દૂધ (milk)");
  assert.equal(
    printAmount({ ingredient: "milk", phrase: "thoda sa" }),
    "A little",
  );
});

import test from "node:test";
import assert from "node:assert/strict";
import { scaled, adjustStep } from "../src/views/portions.ts";

test("scale servings without changing times or partial additions", () => {
  const milk = { ingredient: "milk", quantity: "200", unit: "ml" };
  assert.equal(
    adjustStep(
      "Add 200 ml milk and simmer for 5 minutes. Reserve 20 ml milk.",
      [milk],
      2,
    ),
    "Add 400 ml milk and simmer for 5 minutes. Reserve 20 ml milk.",
  );
  assert.equal(
    adjustStep("Use 200 ml milk", [milk, { ...milk, quantity: "400" }], 2),
    "Use 400 ml milk",
  );
  assert.equal(scaled("0.25", 3), "0.75");
  assert.equal(scaled(undefined, 3), undefined);
  assert.equal(
    adjustStep("200 ml milk", [Object.assign({}, milk, { upper: "300" })], 2),
    "200 ml milk",
  );
});

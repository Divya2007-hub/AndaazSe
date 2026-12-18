# Phase 7.1 reference measurements

The [source index](catalog.md) lists 114 measured subsets representing 103 titles. The 27 Indian records cover 16 dishes. The other 87 come from the JSON Cookbook collection. Raw selection and source terms are in backend/data/references.json. The 30 records in fixtures.json are excluded from retrieval and the Docker build. The illustrative five-reference mean is tested separately. Automated validation checks structure, units and provenance fields. It does not independently authenticate authors or kitchen-test recipes. Some source spellings and units are standardized, including the original Phase 7 subsets. Empty region or method, missing secondary anchors and unspecified cuisine mean no reliable annotation was supplied. The retrieval date identifies dataset ingestion. Original publication dates can differ.

## Using the studio

Choose a dish under Quantity ledger, or speak its name. Give a completed measurement such as “मैंने एक किलो गाजर ली है।” An unnamed dish can be inferred from ingredient overlap. Check the identified dish, particularly when it has only one source. For limited evidence tick Search the online cookbook and choose Find measurements. Enter an exact title such as Apple Carrot Soup. If absent, enter your own measurements or keep unknown. In Cooking profile & calibration choose a method or variant when known. Apply a cook and explicitly confirm a sugar or salt preference as a percentage of the reference mean. The adjustment is separate from both the database mean and the cook’s actual additions.

## Arithmetic

1. Explicit title or alias takes priority. Otherwise rank using anchor, ingredient overlap, method, region and servings. Reject unclear matches. Ranking orders evidence and does not weight calculations.
2. Retrieve all records for the selected dish. Exclude unverified rows, different variants, conflicting known methods, missing measurements, incompatible units, duplicate URLs and identical normalized ingredient sets. Missing method metadata cannot prove compatibility. If no observed target unit exists, choose the largest comparable dimension group, preferring grams on ties. Show other dimensions as exclusions. Do not convert a spoon of ghee to grams without density evidence.
3. Use only confirmed measurements for anchors. For each source calculate current anchor divided by source anchor. Multiple anchors use the arithmetic mean of factors if the largest is at most 1.10 times the smallest. This tolerance is a product heuristic. Otherwise exclude the conflicting source and show the reason. Multiply that one factor by the ingredient measurement. A reference contributes once per ingredient.
4. Use Decimal arithmetic. Sum the scaled values and divide by the included count. Round output to six decimal places. Display population standard deviation, range, median and evidence count separately. No high or low value is removed solely for being unusual. Single-source values are explicitly flagged. Quality scores are heuristic labels.
5. Subtract recorded confirmed and estimated additions from the mean, bounded at zero. Leave unknown additions unresolved. A changed anchor cannot mutate a prior event. Unspecified small additions receive no automatic amount. Old percentage and weighted statistics functions exist for Phase 5 regression tests only.
6. The two standard carrot halwa records imply 175 g of sugar per kilogram. The mava version is a separate variant. The five illustrative examples give 210 g per kilogram. Neither figure establishes the amount someone actually added.

## Retrieval and privacy

The initial provider downloads one fixed HTTPS JSON feed, with no caller-controlled URL, credentials, redirects, ambient proxy, search term or transcript. Only allowlisted source hosts are accepted. The app stores parsed measurement fields and attribution. It does not feed recipe articles into a model. The request has a six-second network timeout, ten-second elapsed check between chunks and 600000-byte cap. Cache successful data for a day with five minutes between failed attempts. The API checks for fewer than two local validated variant matches before an explicit online lookup. This is a title lookup in a bounded dataset. Add a reviewed implementation of the Provider protocol for another licensed feed. Do not pass arbitrary links. The account SQLite catalog persists matched records. Session selection is separate from the shared public feed cache. Automatic anchor selection for new recipes uses title words, units and relative ingredient size. Validate the anchor with the cook before relying on it.

## Verification

Run the ordinary tests and smoke test from README. The additional live check uses an isolated temporary database. The browser script requires Microsoft Edge and Playwright installed externally, simulated devices and a mock browser recognizer. It creates a local QA account and temporary PDF. It does not contact AWS.

```powershell
.\.venv\Scripts\python.exe -m backend.tests.live_reference
npm.cmd install --prefix "$env:TEMP/andaaz-tests" playwright
$env:NODE_PATH="$env:TEMP/andaaz-tests/node_modules"
node frontend/tests/audio-only.cjs
docker build -t andaazse:phase71 .
```

## Measurement conventions and evidence

The project uses metric mass and volume and a fixed kitchen convention of 240 ml per cup, 15 ml per tablespoon and 5 ml per teaspoon. Household bowls, unspecified spoons, handfuls and pinches need a calibration. The [King Arthur weight chart](https://www.kingarthurbaking.com/learn/ingredient-weight-chart) supplies cup weights for granulated sugar (198 g), all-purpose flour (120 g) and whole almonds (142 g). Density conversions are approximate and specific to the named form. Packing varies. Other ingredients retain their native dimension. A 1 ml to 1 g fallback is never used.

The [Canadian Nutrient File](https://food-nutrition.canada.ca/cnf-fce/serving-portion?id=2380) gives illustrative edible weights of 50 g and 72 g for small and large raw carrots. Two carrots therefore contribute a provisional 100–144 g, not a universal bound. Other counts remain counts unless calibrated. A visible estimate includes the phrase, method, support, stage context, calibration ID when used. Confidence is heuristic.

## Review and calibration

Choose a local profile name and explicitly confirm a quantity for an ingredient and measure. Saving the same combination updates its value. Delete size removes the preference. Only sessions explicitly using that profile reuse it. Profiles are private to each account. Old decisions and revision evidence remain auditable. No implicit learning takes place.

Accept estimate records the proposed midpoint with its estimated flag. Enter a different amount to correct it, choosing the estimated flag when appropriate. Keep unknown preserves the phrase without adding a number. Reject addition excludes an event that did not happen. Resolve pending decisions before saving. Cookbook snapshots preserve the ledger and historical evidence, excluding profile settings. The optional explanation checkbox controls display in the viewer. Instructions retain their original event order.

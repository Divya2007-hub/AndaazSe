# Phase 5 quantity estimation

## Reference data and reuse

[The JSON catalog](../backend/data/references.json) contains 36 small records covering 15 dishes. Each has an ID, dish, aliases, region, short method tags, servings if known, main scaling ingredient, ingredient map with quantity and unit, source name, nullable URL, provenance, quality weight and notes. The first 30 are two original test variations per dish, labelled fixture and weighted 0.25. These are synthetic inputs for exercising the software. They are not verified family recipes, training data or culinary advice. No outside license applies to these original fixtures. No separate license is granted here.

Six published records use selected factual measurements and links. Source authors retain rights in their text and images. This dataset does not redistribute their instructions, photographs or complete articles, or assert that the sites license their content for unrestricted reuse. Published records have a manually assigned weight of 0.85. We did not kitchen-test them. Method tags and aliases are project annotations. Unspecified regional origins are intentional.

| ID | Source | Scope |
| --- | --- | --- |
| gh-au | [Authentic Urban](https://authenticurban.com/index.php/blog/cooking-recipes/gajar-ka-halwa-recipe) | Carrot halwa, metric quantities |
| gh-f | [Farmah's](https://indiensupermarkt.com/gajar-halwa/) | Carrot halwa, milk reduction, optional khoya omitted |
| chai-f | [Farmah's](https://indiensupermarkt.com/masala-chai/) | Masala chai, sugar option at low end of stated range |
| kheer-n | [Nestlé Professional](https://www.nestleprofessional.in/recipes/rice-kheer) | Rice kheer with condensed milk. Condensed milk is distinct from sugar. |
| kh-m | [MCTC Magazine, p. 57](https://mctconsultancy.com/wp-content/uploads/2025/08/MCTC_Magazine-Design_Digital.pdf#page=57) | Khichdi, rice, moong dal and water |
| poha-c | [Cookeryonline](https://www.cookeryonline.com/recipes/southern-indian-recipes/poha.html) | Poha with peanuts |

Only these five dishes have published measurements. Other dishes rely entirely on fixtures. Even within these five, some ingredient ratios have only fixture support. Never interpret a target as evidence that a cook used that amount.

## Import

Run from the project root using the same ANDAAZ_DB as the server. Use new IDs, lowercase English ingredient keys, positive quantities, the same units as the examples, and a main key present in the ingredient map. Source URLs are required for published rows. The importer validates the whole array with Pydantic, rejects duplicate IDs in the file and skips existing SQLite IDs. Restarting the API seeds missing built-in IDs. Inspect GET /references in FastAPI docs.

```powershell
.\.venv\Scripts\python.exe -m backend.app.database.references backend\data\references.json
```

Catalog.all is the storage boundary. A future DynamoDB reader can return the same validated records. QuantityTools exposes retrieve and estimate in Python. There is no provider invocation, cloud storage or agent registration here.

## Retrieval and math

1. Use active contributions and pending ingredient mentions. Match case-folded dish names or aliases (+50), main ingredient (+24), ingredient Jaccard overlap (up to 30), method token overlap (+6), supplied region (+5), and matching servings (+4). These are ranking points, not probabilities. Use the best variant per dish to compare competitors. With no dish name, require a main ingredient and at least seven points of separation. A lone anchor shared across dishes remains uncertain.
2. Keep one dish and one anchor. For each compatible target unit, divide each normalized ingredient amount by that recipe's normalized anchor. Never merge unlike units or substitute one ingredient for another. Require at least two supporting rows. With at least three, remove ratios farther than the larger of four median absolute deviations or half the median from the median. Suppress targets with more than fourfold spread.
3. Multiply each similarity score by the record quality. The weighted mean is the sum of weighted ratios divided by total weight. The weighted median is the first sorted ratio reaching half the weight. Scale the median by the midpoint of the anchor interval. Multiply the smallest and largest retained ratios by the lower and upper anchor amounts for an illustrative target envelope. This is not a statistical confidence interval.
4. Compute a nonnegative reference gap after recorded contributions and provisional physical conversions. Keep plans separate. For a single small addition such as thodi, the demo prior uses 5–15% of the residual, with its midpoint available for explicit acceptance. These percentages are an original product assumption with no empirical validation. The display labels the range low confidence. The midpoint is a convenience, not a precise measurement.
5. For n unallocated small additions, show a combined range only, from lower gap × (1 − 0.95^n) to upper gap × (1 − 0.85^n). Never add that range to the deterministic total. When phrases are incompatible or the anchor is missing, keep individual amounts unresolved. Other uncalibrated phrases do not get the small-addition rule.
6. The session ledger groups active lots into confirmed and estimated contributions. The projection also exposes provisional amounts, unmeasured IDs, planned events, reference targets and remaining gaps. Recompute on state retrieval and broadcast. Changed proposals append SQLite history while unchanged reads do not. A revision ID guards acceptance against stale UI submissions. Accepted estimates become ordinary estimated additions. User corrections and undo follow the existing event log. A later change to carrots cannot modify a recorded sugar event.

## Measurement conventions and evidence

The project uses metric mass and volume and a fixed kitchen convention of 240 ml per cup, 15 ml per tablespoon and 5 ml per teaspoon. Household bowls, unspecified spoons, handfuls and pinches need a calibration. The [King Arthur weight chart](https://www.kingarthurbaking.com/learn/ingredient-weight-chart) supplies cup weights for granulated sugar (198 g), all-purpose flour (120 g) and whole almonds (142 g). Density conversions are approximate and specific to the named form. Packing varies. Other ingredients retain their native dimension. A 1 ml to 1 g fallback is never used.

The [Canadian Nutrient File](https://food-nutrition.canada.ca/cnf-fce/serving-portion?id=2380) gives illustrative edible weights of 50 g and 72 g for small and large raw carrots. Two carrots therefore contribute a provisional 100–144 g, not a universal bound. Other counts remain counts unless calibrated. A visible estimate includes the phrase, method, support, stage context, calibration ID when used and available frame IDs in the API. Images are not analyzed. Confidence is heuristic.

## Review and calibration

Choose a local profile name and explicitly confirm a quantity for an ingredient and measure. Saving the same combination updates its value. Delete size removes the preference. Only sessions explicitly using that profile reuse it. Profiles share the local database and are not authenticated identities. Old decisions and revision evidence remain auditable. No implicit learning takes place.

Accept estimate records the proposed midpoint with its estimated flag. Enter a different amount to correct it, choosing the estimated flag when appropriate. Keep unknown preserves the phrase without adding a number. Reject addition excludes an event that did not happen. Resolve pending decisions before saving. Cookbook snapshots preserve the ledger and historical evidence, excluding profile settings. The optional explanation checkbox controls display in the viewer. Instructions retain their original event order.

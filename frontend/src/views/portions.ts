type Measure = {
  ingredient: string;
  quantity?: string;
  unit?: string;
  upper?: string;
};
export function scaled(q: string | undefined, ratio: number) {
  if (!q || ratio === 1 || !Number.isFinite(Number(q))) return q;
  return String(Number((Number(q) * ratio).toPrecision(5)));
}
// Only adjust an explicit quantity + unit + ingredient matching the original recipe.
// Times, temperatures and ambiguous partial additions remain untouched.
export function adjustStep(text: string, items: Measure[], ratio: number) {
  if (ratio === 1) return text;
  const escape = (s: string) => s.replace(/[.*+?^\x24{}()|[\]\\]/g, "\\$&");
  const edits = new Set<string>();
  for (const { ingredient, quantity, unit, upper } of items) {
    if (
      !ingredient ||
      !quantity ||
      !unit ||
      upper ||
      !Number.isFinite(Number(quantity))
    )
      continue;
    const token =
      escape(quantity) +
      "\\s*" +
      escape(unit) +
      "s?\\s+(?:of\\s+)?" +
      escape(ingredient);
    edits.add(token);
  }
  if (!edits.size) return text;
  const pattern = new RegExp(
    "(?<![\\p{L}\\p{M}\\d./–-])(?:" +
      [...edits.keys()].join("|") +
      ")(?![\\p{L}\\p{M}\\d])",
    "giu",
  );
  return text.replace(pattern, (match) =>
    match.replace(/^\d+(?:\.\d+)?/, (q) => scaled(q, ratio)!),
  );
}

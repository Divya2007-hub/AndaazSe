import { Download, Share2 } from "lucide-react";
import { amount } from "./Recipe";
import { useState } from "react";
import type { Recipe } from "../types";

export function sections(r: Recipe) {
  const overview = [
    r.family,
    r.cuisine,
    r.servings && "Serves " + r.servings,
    r.prep_time && "Preparation · " + r.prep_time,
    r.duration && "Cooking · " + r.duration,
  ]
    .filter(Boolean)
    .join("  ·  ");
  const ingredients = r.estimation.batch
    ? r.estimation.batch.items.map((i) =>
        [
          i.ingredient,
          amount(i.quantity, i.unit) || i.phrase || "Quantity needed",
          i.estimated ? "Suggested" : i.quantity ? "Confirmed" : "",
          i.note,
        ]
          .filter(Boolean)
          .join(" · "),
      )
    : [
        ...r.ingredients.map(
          (i) =>
            i.ingredient +
            " · " +
            amount(i.quantity, i.unit) +
            " · " +
            (i.estimated ? "Suggested" : "Confirmed"),
        ),
        ...(r.estimation.variables || [])
          .filter((x) => x.scope === "direction")
          .map(
            (v) =>
              v.ingredient +
              " · " +
              (amount(v.quantity, v.unit) || v.original_expression) +
              " · " +
              (v.status === "INFERRED"
                ? "Suggested"
                : v.status === "CONFIRMED"
                  ? "Confirmed"
                  : "Quantity needed"),
          ),
        ...r.estimation.unknown.map((p) => p.phrase + " · Quantity needed"),
      ];
  const method = (
    r.reconciliation?.method.map((m) => m.text) || r.instructions
  ).map((m, i) => i + 1 + ". " + m);
  return [
    [r.title, overview],
    ["Ingredients", ...ingredients],
    ["Preparation", r.preparation],
    ["Method", ...method, r.method_notes],
    ["Family wisdom", r.tips],
  ]
    .map((s) => s.filter(Boolean) as string[])
    .filter((s) => s.length > 1 || s[0] === r.title);
}
async function pdf(r: Recipe) {
  const { jsPDF } = await import("jspdf");
  await document.fonts.ready;
  const doc = new jsPDF(),
    canvas = document.createElement("canvas");
  canvas.width = 1240;
  canvas.height = 1754;
  const c = canvas.getContext("2d")!;
  let y = 0;
  function page() {
    c.fillStyle = "#faf5e9";
    c.fillRect(0, 0, 1240, 1754);
    c.strokeStyle = "#dca42e";
    c.lineWidth = 3;
    c.strokeRect(48, 48, 1144, 1658);
    c.fillStyle = "#a9482c";
    c.font = '52px "Fraunces Variable", Georgia';
    c.fillText("Andaaz Se", 110, 150);
    c.font = "26px Georgia";
    c.fillText("Preserving Generations of Taste", 110, 1650);
    y = 220;
  }
  function write() {
    doc.addImage(canvas.toDataURL("image/jpeg", 0.95), "JPEG", 0, 0, 210, 297);
  }
  page();
  for (const section of sections(r)) {
    y += 24;
    for (const [i, line] of section.entries()) {
      const font = i
        ? '32px "DM Sans Variable",sans-serif'
        : '44px "Fraunces Variable",Georgia';
      function emit(text: string) {
        if (y > 1570) {
          write();
          doc.addPage();
          page();
        }
        c.fillStyle = i ? "#362820" : "#a9482c";
        c.font = font;
        c.fillText(text, 110, y, 1010);
        y += i ? 50 : 67;
      }
      c.font = font;
      let row = "";
      for (const word of line.split(/\s+/)) {
        if (row && c.measureText(row + " " + word).width > 1000) {
          emit(row);
          row = "";
        }
        row += (row ? " " : "") + word;
      }
      emit(row);
    }
  }
  write();
  return doc.output("blob");
}
export function Export({ r, compact }: { r: Recipe; compact?: boolean }) {
  const [message, set] = useState("");
  async function run(kind: string) {
    try {
      const text = sections(r)
        .map((s) => s.join("\n"))
        .join("\n\n");
      if (kind === "Share" && navigator.share) {
        await navigator.share({ title: r.title, text });
        return;
      }
      if (kind === "Save private PDF and recipe to S3") {
        if (
          !confirm("Upload the recipe document and PDF privately to Amazon S3?")
        )
          return;
        set("Saving your cookbook files…");
        const res = await fetch(
          "/api/recipes/" + r.session_id + "/documents?consent=true",
          { method: "POST", body: await pdf(r) },
        );
        if (!res.ok) throw Error("Private save could not be verified.");
        set("Both files saved privately.");
        return;
      }
      if (kind !== "Download PDF") {
        await navigator.clipboard.writeText(text);
        set(
          kind === "Share"
            ? "Recipe copied. Paste it into a message to share."
            : "Recipe copied",
        );
        return;
      }
      set("Preparing your PDF…");
      const file = await pdf(r),
        a = document.createElement("a");
      a.href = URL.createObjectURL(file);
      a.download = "Andaaz-Se.pdf";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      set("PDF ready");
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      set("Couldn’t finish. Please try again.");
    }
  }
  return (
    <div className="tools export">
      <div className="actions">
        <button className="btn" onClick={() => run("Download PDF")}>
          <Download />
          Download PDF
        </button>
        {!compact && (
          <button className="btn outline" onClick={() => run("Share")}>
            <Share2 />
            Share Recipe
          </button>
        )}
      </div>
      {!compact && (
        <details>
          <summary>More options</summary>
          <button onClick={() => run("Copy recipe")}>Copy recipe</button>
          <button onClick={() => window.print()}>Print recipe</button>
          <button onClick={() => run("Save private PDF and recipe to S3")}>
            Save a private copy online
          </button>
        </details>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  );
}

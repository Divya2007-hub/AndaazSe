import "@fontsource/noto-sans-devanagari/devanagari-400.css";
import { bilingual, recipeLocale, printAmount } from "./foodCatalog";
import { Download, Share2 } from "lucide-react";
import { amount, photoUrl } from "./Recipe";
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
          amount(i.quantity, i.unit, i.upper) || "Unconfirmed",
          i.role,
          i.estimated
            ? "Suggested"
            : i.decision === "accepted"
              ? "Accepted suggestion"
              : i.decision === "edited"
                ? "Edited"
                : i.quantity
                  ? "Confirmed"
                  : "Needs confirmation",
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
              (amount(v.quantity, v.unit) || "Unconfirmed") +
              " · " +
              (v.status === "INFERRED"
                ? "Suggested"
                : v.status === "CONFIRMED"
                  ? "Confirmed"
                  : "Quantity needed"),
          ),
        ...r.estimation.unknown.map(
          (p) => (p.ingredient || "Ingredient") + " · Needs confirmation",
        ),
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
  await document.fonts.load('32px "Noto Sans Devanagari"', "मात्रा");
  await document.fonts.ready;
  const doc = new jsPDF(),
    canvas = document.createElement("canvas");
  canvas.width = 1240;
  canvas.height = 1754;
  const c = canvas.getContext("2d")!;
  let y = 0,
    number = 0;
  const photo = r.photos?.cover ? new Image() : null;
  if (photo) {
    photo.src = photoUrl(r, "cover");
    await photo.decode();
  }

  function page() {
    c.fillStyle = "#faf5e9";
    c.fillRect(0, 0, 1240, 1754);
    c.strokeStyle = "#dca42e";
    c.lineWidth = 3;
    c.strokeRect(48, 48, 1144, 1658);
    c.lineWidth = 1;
    c.strokeStyle = "#9c3e24";
    c.strokeRect(62, 62, 1116, 1630);
    for (const x of [62, 1178])
      for (const yy of [62, 1692]) {
        c.save();
        c.translate(x, yy);
        c.scale(x === 62 ? 1 : -1, yy === 62 ? 1 : -1);
        c.fillStyle = "#596442";
        for (const angle of [0.15, 0.78, 1.42]) {
          c.save();
          c.rotate(angle);
          c.beginPath();
          c.ellipse(22, 0, 18, 5, 0, 0, Math.PI * 2);
          c.fill();
          c.restore();
        }
        c.restore();
      }
    c.fillStyle = "#a9482c";
    c.font = '52px "Fraunces Variable", Georgia';
    c.fillText("Andaaz Se", 110, 150);
    c.font = "26px Georgia";
    c.fillText("Preserving Generations of Taste", 110, 1650);
    c.textAlign = "right";
    c.fillText("Page " + ++number, 1120, 1650);
    c.textAlign = "left";
    c.fillStyle = "#daa337";
    c.fillRect(110, 180, 1020, 2);
    c.fillRect(110, 1600, 1020, 2);
    y = 222;
  }
  // Canvas preserves browser shaping for Indic scripts. Mirror each run with
  // PDF ActualText (UTF-16BE) so selection and search use the original Unicode.
  const runs: {
    text: string;
    x: number;
    y: number;
    width: number;
    size: number;
  }[] = [];
  function draw(text: string, x: number, baseline: number, max: number) {
    const width = Math.min(max, c.measureText(text).width);
    c.fillText(text, x, baseline, max);
    if (text.trim())
      runs.push({
        text,
        x: c.textAlign === "center" ? x - width / 2 : x,
        y: baseline,
        width,
        size: Number(c.font.match(/([0-9]+)px/)?.[1] || 32),
      });
  }
  function write() {
    doc.addImage(canvas.toDataURL("image/jpeg", 0.95), "JPEG", 0, 0, 210, 297);
    const stream = doc.internal as typeof doc.internal & {
      write: (s: string) => void;
    };
    for (const r of runs.splice(0)) {
      const hex = r.text
        .split("")
        .map((ch) => ch.charCodeAt(0).toString(16).padStart(4, "0"))
        .join("");
      stream.write("/Span << /ActualText <FEFF" + hex + "> >> BDC");
      doc.setFontSize((r.size * 595.28) / 1240);
      const proxy = r.text.replace(/[^ -~]/g, "x");
      doc.text(proxy, (r.x * 210) / 1240, (r.y * 297) / 1754, {
        renderingMode: "invisible",
        horizontalScale: (r.width * 210) / 1240 / doc.getTextWidth(proxy),
      });
      stream.write("EMC");
    }
  }
  page();
  const parts = sections(r);
  for (const [sectionIndex, section] of parts.entries()) {
    if (y > 1410) {
      write();
      doc.addPage();
      page();
    }
    const title = sectionIndex === 0;

    y += 24;
    for (const [i, line] of section.entries()) {
      const font =
        title && !i
          ? '600 58px "Fraunces Variable","Noto Sans Devanagari",Georgia'
          : i
            ? '32px "DM Sans Variable","Noto Sans Devanagari",sans-serif'
            : '44px "Fraunces Variable","Noto Sans Devanagari",Georgia';
      function emit(text: string) {
        if (y > 1570) {
          write();
          doc.addPage();
          page();
        }
        c.fillStyle = i ? "#362820" : "#a9482c";
        c.font = font;
        c.textAlign = title ? "center" : "left";
        draw(text, title ? 620 : 110, y, 1010);
        c.textAlign = "left";
        y += i ? 50 : 67;
      }
      c.font = font;
      if (section[0] === "Ingredients" && i && r.estimation.batch) {
        const item = r.estimation.batch.items[i - 1];
        const cols = [
          bilingual(item.ingredient, recipeLocale(r)) +
            (item.role && item.role !== "required"
              ? " (" + item.role + ")"
              : ""),
          bilingual(
            amount(item.quantity, item.unit, item.upper),
            recipeLocale(r),
            true,
          ) || printAmount(item, recipeLocale(r)),
        ];
        function wrap(value: string, width: number) {
          const rows: string[] = [];
          let current = "";
          for (const word of value.split(/\s+/)) {
            if (current && c.measureText(current + " " + word).width > width) {
              rows.push(current);
              current = "";
            }
            current += (current ? " " : "") + word;
          }
          if (current) rows.push(current);
          return rows;
        }
        const widths = [490, 490];
        const cells = cols.map((text, n) => wrap(text, widths[n]));
        const note = wrap(
          item.quantity &&
            !/enter|calibrate|before saving|confirm|measure needed/i.test(
              item.note,
            )
            ? item.note || ""
            : "",
          1000,
        );
        const height = Math.max(...cells.map((cell) => cell.length)) * 46;
        if (y + height + note.length * 41 > 1570) {
          write();
          doc.addPage();
          page();
          y += 24;
        }
        c.font = font;
        cells.forEach((cell, n) => {
          c.fillStyle = n === 1 ? "#596442" : "#362820";
          cell.forEach((text, k) =>
            draw(text, [110, 630][n], y + k * 46, widths[n]),
          );
        });
        y += height;
        for (const text of note) {
          draw(text, 110, y, 1000);
          y += 41;
        }
        c.fillStyle = "#dca42e";
        c.fillRect(110, y - 24, 1020, 1);
        y += 16;
        continue;
      }
      const lines: string[] = [];
      let row = "";
      for (const word of line.split(/\s+/)) {
        if (row && c.measureText(row + " " + word).width > 1000) {
          lines.push(row);
          row = "";
        }
        row += (row ? " " : "") + word;
      }
      lines.push(row);
      const last =
        sectionIndex === parts.length - 1 && i === section.length - 1;
      if (
        y + (lines.length - 1) * (i ? 50 : 67) + (last ? 112 : 0) > 1570 &&
        lines.length < 23
      ) {
        write();
        doc.addPage();
        page();
      }
      for (const line of lines) emit(line);
    }
    if (title && photo) {
      const scale = Math.min(
        970 / photo.naturalWidth,
        422 / photo.naturalHeight,
      );
      const width = photo.naturalWidth * scale,
        height = photo.naturalHeight * scale;
      c.drawImage(photo, (1240 - width) / 2, y, width, height);
      y += height + 65;
    }
  }
  if (y > 1530) {
    write();
    doc.addPage();
    page();
  }
  c.textAlign = "center";
  c.fillStyle = "#596442";
  c.font = 'italic 34px "Fraunces Variable","Noto Sans Devanagari",Georgia';
  draw("Thank you for keeping traditional recipes alive.", 620, y + 40, 1010);
  write();
  return doc.output("blob");
}
export function Export({ r, compact }: { r: Recipe; compact?: boolean }) {
  const [message, set] = useState("");
  async function run(kind: string) {
    try {
      if (
        (kind === "Download PDF" ||
          kind === "Save private PDF and recipe to S3") &&
        r.estimation.batch?.items.some(
          (i) =>
            i.estimated ||
            (!i.quantity &&
              (!i.role || i.role === "required") &&
              printAmount(i) === "Amount unspecified"),
        )
      ) {
        set(
          "Open Edit Recipe to confirm suggested amounts and fill missing measurements before downloading.",
        );
        return;
      }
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

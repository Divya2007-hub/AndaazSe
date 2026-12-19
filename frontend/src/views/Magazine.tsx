import {
  BookCover,
  Customize,
  useBook,
  type Design,
} from "../components/BookCover";
import { localDish } from "../components/foodCatalog";
import "@fontsource/anton/latin-400.css";
import "@fontsource/caveat/latin-700.css";
import {
  useEffect,
  useRef,
  useState,
  useMemo,
  type CSSProperties,
} from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  Heart,
  Search,
  Trash2,
  X,
  Headphones,
} from "lucide-react";
import Flip from "react-pageflip";
import { FoodImage } from "../components/FoodImage";
import { KitchenArt } from "../components/KitchenArt";
import { photoUrl } from "../components/Recipe";
import {
  ingredientGroups,
  bilingual,
  printAmount,
} from "../components/foodCatalog";
import { PhotoPicker } from "../components/VisualEditor";
import { sections, Export } from "../components/Export";
import { Start } from "../components/Layout";
import { api } from "../services/api";
import { EditRecipe } from "./Cookbook";
import type { Recipe } from "../types";

type Props = {
  data?: Recipe[];
  list?: Recipe[];
  search: string;
  find: (v: string) => void;
  category: string;
  filter: (v: string) => void;
  fav: boolean;
  toggle: (v: boolean) => void;
  error: string;
  busy: boolean;
  update: (r: Recipe) => void;
  change: (r: Recipe, remove?: boolean) => void;
};
const palettes = [
  ["#ff98c8", "#ff6623", "#671637"],
  ["#ffdf43", "#a8552a", "#4c2114"],
  ["#c0ef64", "#ffe42f", "#18391c"],
  ["#2447b4", "#ff842c", "#fff8e1"],
  ["#ff6c31", "#ffb4de", "#48152a"],
  ["#ffe570", "#fa5134", "#471925"],
];
function art(title: string) {
  const photo = localDish(title);
  const index = [
    "halwa",
    "chai",
    "poha",
    "dal",
    "chaat",
    "paneer-butter-masala",
  ].indexOf(photo ?? "");
  const [paper, pop, ink] = /berry|berries|बेरी/i.test(title)
    ? ["#ff98c8", "#ffdf43", "#671637"]
    : palettes[
        index < 0
          ? Array.from(title).reduce(
              (n, c) => (n * 31 + c.charCodeAt(0)) >>> 0,
              0,
            ) % palettes.length || 0
          : index
      ];
  return {
    variant: (index < 0 ? title.length : index) % 3,
    photo,
    style: { "--paper": paper, "--pop": pop, "--type": ink } as CSSProperties,
  };
}
function Jacket({ hindi = false }: { hindi?: boolean }) {
  return (
    <div className="jacket">
      <div className="mast">ANDAAZ SE.</div>
      <div className="issue">
        {hindi ? "अंक" : "VOL."} 01{" "}
        <span>{hindi ? "परिवार विशेष" : "THE FAMILY ISSUE"}</span> ₹ 0
      </div>
      <div className="slogan">
        {hindi ? "बिना नाप के" : "NO MEASUREMENTS."}
        <br />
        {hindi ? "अंदाज़ से।" : "JUST VIBES."}
      </div>
      <img className="plate" src="/chaat.webp" alt="Samosa chaat" />
      <img className="pepper" src="/chilli.webp" alt="" />
      <b className="burst">
        100%
        <br />
        {hindi ? "देसी" : "DESI"}
        <br />
        {hindi ? "जोश" : "ENERGY"}
      </b>
      <div className="scribble">
        {hindi ? "दादी को पहले से पता था।" : "Dadi knew it first."}
      </div>
      <div className="bottomline">
        {hindi ? "पुराने व्यंजन।" : "Old-school recipes."}
        <br />
        {hindi ? "नया अंदाज़।" : "New-school energy."}
      </div>
      <i className="barcode" />
    </div>
  );
}
function Audio({ id }: { id: string }) {
  const [clips, set] = useState<string[]>(),
    [url, play] = useState(""),
    [error, fail] = useState("");
  const base = "/sessions/" + id;
  useEffect(() => {
    let live = true;
    api<{ recordings: string[] }>(base + "/cloud")
      .then((d) => {
        if (live) set(d.recordings);
      })
      .catch(() => fail("Couldn’t check recordings."));
    return () => {
      live = false;
    };
  }, [base]);
  async function listen(key: string) {
    fail("");
    try {
      play(
        (await api<{ url: string }>(base + "/private/" + key + "/link", "POST"))
          .url,
      );
    } catch {
      fail("Couldn’t open audio. Try again.");
    }
  }
  if (!clips?.length && !error) return null;
  return (
    <div className="zAudio">
      {clips?.map((key, i) => (
        <button key={key} onClick={() => listen(key)}>
          <Headphones size={18} />
          Original audio {clips.length > 1 ? i + 1 : ""}
        </button>
      ))}
      {url && (
        <audio
          controls
          autoPlay
          src={url}
          onError={() => fail("Playback failed. Reopen the recording.")}
        />
      )}{" "}
      {error && <span role="alert">{error}</span>}
    </div>
  );
}

type Row = NonNullable<Recipe["estimation"]["batch"]>["items"][number];
function rows(r: Recipe): Row[] {
  const { batch, variables, unknown } = r.estimation;
  const empty = {
    ids: [],
    recorded: [],
    phrase: "",
    note: "",
    estimated: false,
  };
  if (batch)
    return [
      ...batch.items,
      ...(batch.optional || []).map((i) => ({
        ...empty,
        ...i,
        estimated: true,
        role: "optional" as const,
      })),
    ];
  return [
    ...r.ingredients.map((i) => ({ ...empty, ...i })),
    ...(variables || [])
      .filter((v) => v.scope === "direction")
      .map((v) => ({ ...empty, ...v, estimated: v.status !== "CONFIRMED" })),
    ...unknown.map((v) => ({ ...empty, ingredient: v.ingredient || v.phrase })),
  ];
}
function label(i: Row, locale = "en") {
  return [
    bilingual(
      [i.quantity, i.upper].filter(Boolean).join("–") +
        (i.quantity && i.unit
          ? " " +
            (Number(i.upper ?? i.quantity) > 1 &&
            /^(cup|piece|packet|bowl)$/.test(i.unit)
              ? i.unit + "s"
              : i.unit)
          : ""),
      locale,
      true,
    ),
    !i.quantity
      ? printAmount(i, locale)
      : i.estimated
        ? "AI suggestion"
        : i.decision === "accepted"
          ? "Accepted suggestion"
          : "",
    i.role === "optional"
      ? "Optional"
      : i.role === "conditional"
        ? "Conditional"
        : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
type Block = { heading?: boolean; text: string; item?: Row; slot?: string };
type Translate = (text: string) => string;
const original: Translate = (text) => text;
function paginate(
  r: Recipe,
  w: number,
  h: number,
  ctx: CanvasRenderingContext2D,
  t: Translate,
) {
  const pages: Block[][] = [[]];
  let left = h - 104;
  function reserve(height: number) {
    if (left < height) {
      pages.push([]);
      left = h - 104;
    }
  }
  function add(b: Block, height: number) {
    reserve(height);
    pages.at(-1)!.push(b);
    left -= height;
  }
  function lines(text: string, width: number) {
    const result: string[] = [];
    let line = "";
    for (const word of text.trim().split(/\s+/)) {
      if (ctx.measureText(line + " " + word).width > width && line) {
        result.push(line);
        line = "";
      }
      if (ctx.measureText(word).width > width) {
        for (const char of word) {
          if (ctx.measureText(line + char).width > width) {
            result.push(line);
            line = "";
          }
          line += char;
        }
      } else line += (line ? " " : "") + word;
    }
    if (line) result.push(line);
    return result;
  }
  function paragraph(text: string) {
    ctx.font = '16px "DM Sans Variable",sans-serif';
    const rest = lines(text, w - 88);
    while (rest.length) {
      reserve(34);
      const part = rest.splice(0, Math.floor((left - 9) / 24));
      add({ text: part.join(" ") }, 24 * part.length + 9);
    }
  }
  const info = sections(
    r.reconciliation && !r.reconciliation.method.length && r.instructions.length
      ? { ...r, reconciliation: undefined }
      : r,
  );
  if (t(r.title).length > 32 || info[0].map(t).join(" ").length > 88)
    paragraph(info[0].map(t).join(" · "));
  const items = rows(r);
  const locale = "en";
  ingredientGroups(items).forEach(([index, ...extras]) => {
    const item = items[index];
    const name = bilingual(t(item.ingredient), locale);
    ctx.font = 'bold 17px "DM Sans Variable",sans-serif';
    const height = Math.max(
      62,
      24 *
        (lines(name, w - 144).length +
          lines(t(label(item, locale)), w - 144).length) +
        14,
    );
    if (!index) {
      reserve(49 + height);
      add({ heading: true, text: t("Ingredients") }, 49);
    }
    const count = r.estimation.batch?.items.length ?? items.length;
    add(
      {
        item,
        text: name,
        slot: "i" + (index < count ? index : 500 + index - count),
      },
      height,
    );
    for (const n of extras) {
      const extra = items[n];
      paragraph(
        "+ " +
          t("Extra") +
          " " +
          t(extra.ingredient) +
          " · " +
          t(label(extra, locale)),
      );
    }
    if (
      item.quantity &&
      item.note &&
      !/enter|calibrate|before saving/i.test(item.note)
    )
      paragraph(t(item.note));
  });
  for (const [heading, ...body] of info.slice(1)) {
    if (heading === "Ingredients") continue;
    reserve(98);
    add({ heading: true, text: t(heading) }, 49);
    body.forEach((line) => paragraph(t(line)));
  }
  return pages;
}
// Page zero is the jacket. Every desktop feature begins on a left leaf.
function layout(
  data: Recipe[],
  w: number,
  h: number,
  step: number,
  t: Translate,
) {
  const ctx = document.createElement("canvas").getContext("2d")!;
  const contents: Recipe[][] = [[]];
  let space = h - 170;
  ctx.font = 'bold 18px "DM Sans Variable",sans-serif';
  for (const r of data) {
    const cost = Math.max(
      64,
      24 *
        Math.ceil(ctx.measureText(t(r.title)).width / Math.max(60, w - 200)) +
        32,
    );
    if (space < cost && contents.at(-1)!.length) {
      contents.push([]);
      space = h - 170;
    }
    contents.at(-1)!.push(r);
    space -= cost;
  }
  if (step === 2 && contents.length % 2) contents.push([]);
  let cursor = 1 + contents.length;
  const entries = data.map((r) => {
    const sheets = paginate(r, w, h, ctx, t),
      start = cursor;
    if (step === 2 && sheets.length % 2 === 0) sheets.push([]);
    cursor += 1 + sheets.length;
    return { r, start, sheets };
  });
  return {
    entries,
    contents,
    last: cursor - step,
    starts: new Map(entries.map((e) => [e.r.session_id, e.start])),
  };
}
// Hidden leaves are mounted by PageFlip. Defer remote lookups and decoding.
function Art(props: { r: Recipe; slot?: string; item?: Row }) {
  const marker = useRef<HTMLSpanElement>(null);
  const [visible, show] = useState(false);
  useEffect(() => {
    if (!marker.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          show(true);
          observer.disconnect();
        }
      },
      { rootMargin: "400px" },
    );
    observer.observe(marker.current);
    return () => observer.disconnect();
  }, []);
  return visible ? (
    <ResolvedArt key={props.r.photos?.[props.slot || "cover"]} {...props} />
  ) : (
    <span ref={marker} className="zMarker" />
  );
}
function ResolvedArt({
  r,
  slot = "cover",
  item,
}: {
  r: Recipe;
  slot?: string;
  item?: Row;
}) {
  const local = item ? undefined : art(r.title).photo;
  const sources = [
    r.photos?.[slot] && photoUrl(r, slot),
    local && "/" + local + ".webp",
  ].filter(Boolean) as string[];
  const [index, next] = useState(0);
  if (sources[index])
    return (
      <img
        loading="lazy"
        decoding="async"
        src={sources[index]}
        alt={item?.ingredient || r.title}
        onError={() => next(index + 1)}
      />
    );
  if (item)
    return <KitchenArt name={item.ingredient} category={item.category} />;
  const category = /drink|smoothie|tea|beverage|juice/i.test(
    r.category + " " + r.title,
  )
    ? "beverage"
    : /dessert|sweet/i.test(r.category)
      ? "dessert"
      : "dish";
  return (
    <FoodImage name={r.title} dish category={category}>
      {category === "beverage" ? (
        <svg viewBox="0 0 180 180" role="img" aria-label="Drink illustration">
          <g stroke="var(--type)" strokeWidth="4" strokeLinejoin="round">
            <path d="M40 46L53 160Q87 172 127 160L140 46" fill="#fff9ed" />
            <path
              d="M49 65L60 152Q90 161 120 152L131 65Z"
              fill="var(--paper)"
              stroke="none"
            />
            <ellipse cx="90" cy="46" rx="50" ry="12" fill="var(--paper)" />
            <path d="M104 44L122 9H160" fill="none" strokeWidth="10" />
            <path
              d="M104 44L122 9H160"
              fill="none"
              stroke="#fff"
              strokeWidth="4"
            />
            <path
              d="M62 75L68 131"
              stroke="white"
              strokeLinecap="round"
              strokeWidth="8"
            />
          </g>
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <circle
              key={i}
              cx={78 + ((i * 13) % 37)}
              cy={78 + i * 9}
              r={2 + (i % 3)}
              fill="var(--type)"
              opacity=".45"
            />
          ))}
        </svg>
      ) : null}
    </FoodImage>
  );
}
function size() {
  const small = window.innerWidth < 800;
  const w = Math.floor(
    Math.min(
      small ? window.innerWidth - 32 : (window.innerWidth - 96) / 2,
      506,
      Math.max(365, (window.innerHeight - 180) / 1.32),
    ),
  );
  return { small, w, h: Math.round(Math.max(484, w * 1.32)) };
}
type Engine = {
  flip: (n: number) => void;
  flipNext: () => void;
  flipPrev: () => void;
  turnToPage: (n: number) => void;
  destroy: () => void;
};
function useBookLanguage(data?: Recipe[], book?: Design | null) {
  const [translation, setTranslation] = useState<{
    t: Translate;
    language: string;
  }>();
  const [message, status] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  function cancelTranslation() {
    request.current?.abort();
    status("");
  }

  const print = translation;
  const sourceKey = data?.map((r) => r.session_id).join(",");
  useEffect(() => {
    if (!data?.length) return;
    const needsEnglish = /[\u0900-\u097f\u0a80-\u0aff]/.test(
      [
        book?.title,
        ...data.flatMap((r) => [...sections(r).flat(), r.category, r.cuisine]),
      ].join(" "),
    );
    if (needsEnglish) void language("en", true);
    return () => request.current?.abort();
  }, [sourceKey]);
  async function language(value: string, automatic = false) {
    if (!data) return;
    status("");
    if (!value) {
      setTranslation(undefined);
      return;
    }
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    status("Translating…");
    try {
      const t = await translateBook(
        data,
        value,
        controller.signal,
        book?.title,
        automatic,
      );
      if (controller.signal.aborted) return;
      setTranslation({ t, language: value });
      status("");
    } catch {
      if (controller.signal.aborted) return;
      status("Translation unavailable. Saved text retained.");
    }
  }

  return { print, language, message, cancelTranslation };
}
type ReaderProps = {
  data: Recipe[];
  book?: Design | null;
  publicView?: boolean;
  onRead?: (id: string) => void;
  destination: string;
  t: Translate;
  close: () => void;
  update: (r: Recipe) => void;
  control?: ReturnType<typeof useBookLanguage>;
};
export function Reader(props: ReaderProps) {
  const local = useBookLanguage(
    props.control ? undefined : props.data,
    props.book,
  );
  const control = props.control ?? local;
  const pageRef = useRef(props.destination);
  const lang = control.print?.language ?? "";
  return (
    <BookPages
      {...props}
      key={lang}
      t={control.print?.t ?? original}
      destination={pageRef.current}
      remember={(id) => (pageRef.current = id)}
      control={control}
    />
  );
}
function BookPages({
  remember,
  control,
  book,
  publicView = false,
  onRead,
  data,
  destination,
  t,
  close,
  update,
}: {
  remember: (id: string) => void;
  control: ReturnType<typeof useBookLanguage>;
  data: Recipe[];
  book?: Design | null;
  publicView?: boolean;
  onRead?: (id: string) => void;
  destination: string;
  t: Translate;
  close: () => void;
  update: (r: Recipe) => void;
}) {
  const hindi = control.print?.language === "hi";
  const [{ w, h, small }, resize] = useState(size);
  const reduced = useReducedMotion();
  const [page, turn] = useState(0),
    [closing, shut] = useState(false),
    [ready, init] = useState(false);
  const engine = useRef<Engine | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const step = small ? 1 : 2;
  const [fonts, loaded] = useState(false);
  const { entries, contents, starts, last } = useMemo(
    () => layout(data, w, h, step, t),
    [data, w, h, step, fonts, t],
  );
  const [goal, go] = useState<string | null>(destination);
  const target = goal ? (starts.get(goal) ?? 1) : 1;
  const r = entries.findLast((e) => e.start <= page)?.r;
  useEffect(() => {
    if (r && goal === null && !closing) onRead?.(r.session_id);
  }, [r, goal, closing, onRead]);
  const swipe = useRef<{ id: number; x: number; y: number } | null>(null);
  const bookmark = useRef(destination);
  useEffect(() => {
    if (page && goal === null) {
      bookmark.current = r?.session_id ?? "";
      remember(bookmark.current);
    }
  }, [page, r, goal]);
  useEffect(() => {
    document.fonts.ready.then(() => loaded(true));
    root.current?.focus({ preventScroll: true });
    root.current?.scrollIntoView({
      block: "start",
      behavior: reduced ? "instant" : "smooth",
    });
    let previous = size();
    function adapt() {
      const d = size();
      if (previous.w === d.w && previous.small === d.small) return;
      previous = d;
      init(false);
      go((current) => current ?? bookmark.current);
      resize(d);
    }
    window.addEventListener("resize", adapt);
    return () => window.removeEventListener("resize", adapt);
  }, []);
  useEffect(
    () => () => {
      const e = engine.current;
      engine.current = null;
      e?.destroy();
    },
    [w, h, small],
  );
  useEffect(() => {
    if (!ready || !engine.current) return;
    const to = closing ? 0 : target;
    if (!closing && goal === null) return;
    if (page === to) {
      if (!closing) {
        go(null);
        return;
      }
      const timer = setTimeout(close, reduced ? 0 : 470);
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(
      () => {
        const e = engine.current;
        if (reduced) e?.turnToPage(to);
        else if (!page) e?.flipNext();
        else e?.flip(to);
      },
      reduced ? 0 : page === 0 ? 470 : 120,
    );
    return () => clearTimeout(timer);
  }, [ready, page, closing, target, reduced, goal]);
  function move(dir: number) {
    if (closing || goal !== null || !page) return;
    if (dir < 0 && page === 1) {
      shut(true);
      return;
    }
    if (dir > 0 && page >= last) return;
    const e = engine.current;
    if (reduced) e?.turnToPage(page + step * dir);
    else if (dir > 0) e?.flipNext();
    else e?.flipPrev();
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.target instanceof HTMLAudioElement ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey
      )
        return;
      if (e.key === "Escape") shut(true);
      if (e.key === "ArrowLeft") move(-1);
      if (e.key === "ArrowRight") move(1);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const leaves = useMemo(() => {
    const out = [
      <div key="cover" data-density="hard">
        {book ? (
          <BookCover book={{ ...book, title: t(book.title) }} hindi={hindi} />
        ) : (
          <Jacket hindi={hindi} />
        )}
      </div>,
    ];
    contents.forEach((group, i) =>
      out.push(
        group.length ? (
          <div key={"toc" + i} className="zText zToc">
            <small>
              {book
                ? t(book.title)
                : hindi
                  ? "परिवार की रसोई"
                  : "FAMILY COOKBOOK"}{" "}
              <b>{i + 1}</b>
            </small>
            <h3>{hindi ? "विषय सूची" : "Contents"}</h3>
            {group.map((recipe) => (
              <button
                key={recipe.session_id}
                onClick={() => go(recipe.session_id)}
              >
                <small className="recipeNumber">
                  {String(data.indexOf(recipe) + 1).padStart(2, "0")}
                </small>
                <Thumb r={recipe} />
                <strong>{t(recipe.title)}</strong>
                <b>{starts.get(recipe.session_id)}</b>
              </button>
            ))}
          </div>
        ) : (
          <div key="divider" className="zIntro">
            <span>
              ANDAAZ
              <br />
              SE.
            </span>
          </div>
        ),
      ),
    );
    for (const { r, start, sheets } of entries) {
      const { style, variant } = art(r.title);
      const garnish = rows(r).slice(0, 2);
      out.push(
        <div key={r.session_id}>
          <div style={style} className={"zFeature variant" + variant}>
            <small>
              {hindi ? "अंक" : "VOL."} 01　✳　{t(r.cuisine || r.category)}　/　
              {start}
            </small>
            <div className="zDish">
              <Art r={r} />
            </div>
            <div className="zGarnish">
              {garnish.map((item, i) => (
                <span key={i}>
                  <Art r={r} item={item} slot={"i" + i} />
                </span>
              ))}
            </div>
            <div className="zCaption">
              <h2
                style={{
                  fontSize: t(r.title).length > 19 ? "9cqw" : undefined,
                }}
              >
                {t(r.title).length > 32
                  ? t(r.title).slice(0, 29) + "…"
                  : t(r.title)}
              </h2>
              {sections(r)[0].map(t).join(" ").length <= 88 && (
                <p>{t(sections(r)[0][1] || r.category)}</p>
              )}
            </div>
          </div>
        </div>,
      );
      sheets.forEach((blocks, i) =>
        out.push(
          <div key={r.session_id + "-" + i} className="zText">
            <small>
              ANDAAZ SE. <b>✳　{String(start + i + 1).padStart(2, "0")}</b>
            </small>
            {!blocks.length && (
              <div className="zNotes">
                <h3>{t("Kitchen notes")}</h3>
              </div>
            )}
            {blocks.map((b, j) =>
              b.item ? (
                <div className="zIngredient" key={j}>
                  <Art r={r} slot={b.slot} item={b.item} />
                  <div>
                    <strong>{b.text}</strong>
                    <span>{t(label(b.item))}</span>
                  </div>
                </div>
              ) : b.heading ? (
                <h3 key={j}>{b.text}</h3>
              ) : (
                <p key={j}>{b.text}</p>
              ),
            )}
          </div>,
        ),
      );
    }
    if (!small)
      out.push(
        <div key="back" data-density="hard" className="zIntro">
          <span>✳</span>
        </div>,
      );
    return out;
  }, [entries, contents, starts, small, t, book]);
  return (
    <div
      ref={root}
      tabIndex={-1}
      className={"zReader " + (!!r ? "arrived" : "")}
    >
      <div className="zRail">
        <button onClick={() => shut(true)}>
          <X size={19} /> {hindi ? "बंद करें" : "Close issue"}
        </button>
        <button
          className="contents"
          disabled={closing || !page}
          onClick={() => go("")}
        >
          {hindi ? "विषय सूची" : "Contents"}
        </button>
        <label className="bookLanguage">
          Language
          <select
            aria-label="Book language"
            value={control.print?.language ?? "en"}
            disabled={control.message === "Translating…"}
            onChange={(e) => control.language(e.target.value)}
          >
            <option value="en">English</option>
            <option value="hi">हिन्दी</option>
          </select>
        </label>
        {control.message && (
          <small role="status">
            {control.message}
            {control.message.startsWith("Translation unavailable") && (
              <button onClick={() => control.language("en")}>
                Retry English
              </button>
            )}
            {control.message === "Translating…" && (
              <button onClick={control.cancelTranslation}>Cancel</button>
            )}
          </small>
        )}
        <span aria-live="polite">
          {page && !closing
            ? page + " / " + (last + step - 1)
            : hindi
              ? "परिवार की रसोई"
              : "Family Cookbook"}
        </span>
        <button
          disabled={closing || !page}
          aria-label="Previous page"
          onClick={() => move(-1)}
        >
          <ArrowLeft />
        </button>
        <button
          aria-label="Next page"
          disabled={closing || !page || page >= last}
          onClick={() => move(1)}
        >
          <ArrowRight />
        </button>
      </div>
      <motion.div
        className={"zStage " + (page === 0 ? "shut" : "")}
        initial={
          reduced ? false : { scale: 0.82, rotate: -5, x: small ? 0 : -w * 0.8 }
        }
        animate={{
          x: !small && page === 0 ? (closing ? -w * 0.8 : -w * 0.5) : 0,
          scale: closing && page === 0 ? 0.82 : 1,
          rotate: closing && page === 0 ? -5 : 0,
        }}
        transition={{ duration: reduced ? 0 : 0.43 }}
        style={{
          width: w * step,
          height: h,
          touchAction: small ? "pan-y pinch-zoom" : undefined,
        }}
        onPointerDown={(e) => {
          if (
            !small ||
            !e.isPrimary ||
            e.button !== 0 ||
            (e.target as Element).closest("button")
          )
            return;
          swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerCancel={() => {
          swipe.current = null;
        }}
        onPointerUp={(e) => {
          const origin = swipe.current;
          if (!small || !origin || origin.id !== e.pointerId) return;
          swipe.current = null;
          const dx = e.clientX - origin.x;
          if (
            Math.abs(dx) > 35 &&
            Math.abs(dx) > Math.abs(e.clientY - origin.y) * 1.5
          )
            move(dx < 0 ? 1 : -1);
        }}
      >
        {fonts && (
          <Flip
            key={w + "-" + small}
            className="zFlip"
            style={{}}
            width={w}
            height={h}
            size="stretch"
            minWidth={w - 1}
            maxWidth={w}
            minHeight={h - 1}
            maxHeight={h}
            autoSize={false}
            showCover
            usePortrait={small}
            startPage={0}
            startZIndex={1}
            drawShadow
            maxShadowOpacity={0.38}
            flippingTime={reduced ? 1 : 530}
            mobileScrollSupport
            swipeDistance={25}
            useMouseEvents={!small && !reduced}
            showPageCorners={!reduced}
            clickEventForward
            disableFlipByClick={false}
            onInit={(e) => {
              engine.current = e.object;
              turn(0);
              init(true);
            }}
            onFlip={(e) => {
              if (
                e.data > last ||
                (e.data === 0 &&
                  engine.current &&
                  engine.current === e.object &&
                  e.object.getState() === "flipping")
              ) {
                shut(true);
              }
              turn(e.data);
            }}
          >
            {leaves}
          </Flip>
        )}
      </motion.div>
      {r && !publicView && (
        <div
          key={r.session_id}
          className="zTools"
          style={{ maxWidth: w * step }}
        >
          <Audio id={r.session_id} />
          <Link to={"/recipe/" + r.session_id}>Review recipe</Link>
          <EditRecipe r={r} />
          <Export compact r={r} />
          <PhotoPicker
            slot="cover"
            r={r}
            update={(photos) => update({ ...r, photos })}
          />
        </div>
      )}
    </div>
  );
}
// Only translate printed fields. Saved measurements, audio, transcript and PDF stay original.
async function translateBook(
  data: Recipe[],
  targetLanguage: string,
  signal: AbortSignal,
  title?: string,
  automatic = false,
): Promise<Translate> {
  type Model = {
    translate: (text: string) => Promise<string>;
    destroy: () => void;
  };
  const api = (
    window as Window & {
      Translator?: {
        create: (options: {
          sourceLanguage: string;
          targetLanguage: string;
          signal: AbortSignal;
        }) => Promise<Model>;
      };
    }
  ).Translator;
  const model = await api
    ?.create({
      sourceLanguage: targetLanguage === "hi" ? "en" : "hi",
      targetLanguage,
      signal,
    })
    .catch(() => undefined);
  const dictionary = new Map<string, string>();
  try {
    const strings = new Set<string>(["Ingredients", "Kitchen notes", "Extra"]);
    if (title) strings.add(title);
    for (const r of data) {
      strings.add(r.category);
      if (r.cuisine) strings.add(r.cuisine);
      sections(r)
        .filter((section) => section[0] !== "Ingredients")
        .flat()
        .forEach((line) => strings.add(line));
      for (const item of rows(r)) {
        strings.add(item.ingredient);
        strings.add(label(item));
        if (item.note) strings.add(item.note);
      }
    }
    if (
      targetLanguage === "en" &&
      ![...strings].some((line) => /[\u0900-\u097f\u0a80-\u0aff]/.test(line))
    )
      return original;
    if (!model || [...strings].some((line) => /[\u0a80-\u0aff]/.test(line))) {
      if (automatic) throw Error();
      if (
        !confirm(
          "On-device translation is unavailable. If signed in, send the printed cookbook text to Google Gemini for translation?",
        )
      )
        throw Error();
      const lines = [...strings].filter((line) => line?.trim());
      while (lines.length) {
        const batch: string[] = [];
        let length = 0;
        while (
          lines.length &&
          batch.length < 80 &&
          length + lines[0].length <= 12000
        ) {
          const next = lines.shift()!;
          batch.push(next);
          length += next.length;
        }
        if (!batch.length) throw Error();
        const response = await fetch("/api/recipes/translate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ language: targetLanguage, lines: batch }),
          signal,
        });
        if (!response.ok) throw Error();
        const result: string[] = await response.json();
        batch.forEach((line, index) => dictionary.set(line, result[index]));
      }
      return (line) => dictionary.get(line) ?? line;
    }
    for (const line of strings) {
      signal.throwIfAborted();
      if (!(targetLanguage === "hi" ? /[a-z]/i : /[\u0900-\u097f]/).test(line))
        continue;
      const translated = await model.translate(line);
      const numbers = (value: string) =>
        value.match(/\d+(?:[.,]\d+)?/g)?.join("|");
      if (numbers(line) !== numbers(translated)) throw Error();
      dictionary.set(line, translated);
    }
    return (line) => dictionary.get(line) ?? line;
  } finally {
    model?.destroy();
  }
}
export default function Magazine({
  data,
  list,
  search,
  find,
  category,
  filter,
  fav,
  toggle,
  error,
  busy,
  change,
  update,
}: Props) {
  const navigate = useNavigate();
  const [selected, select] = useState<string>(),
    [pending, pick] = useState(""),
    [focus, setFocus] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const { book, set, loading } = useBook();
  const { print, language, message, cancelTranslation } = useBookLanguage(
    data,
    book,
  );
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!pending || message === "Translating…") return;
    const t = setTimeout(
      () => {
        select(pending);
        pick("");
        setFocus(false);
      },
      reduced ? 0 : 225,
    );
    return () => clearTimeout(t);
  }, [pending, data, reduced, message]);
  if (loading)
    return (
      <p className="wrap" role="status">
        Opening your cookbook…
      </p>
    );
  return (
    <section className="zine">
      <h1 className="sr-only">Family Cookbook</h1>
      {selected && data?.length ? (
        <Reader
          book={book}
          data={data}
          destination={selected}
          control={{ print, language, message, cancelTranslation }}
          t={print?.t ?? original}
          update={update}
          close={() => {
            select(undefined);
            requestAnimationFrame(() =>
              input.current?.focus({ preventScroll: true }),
            );
          }}
        />
      ) : (
        <>
          <div className="bookSearchRow">
            <button
              className="bookBack"
              aria-label="Back"
              onClick={() =>
                history.state?.idx > 0
                  ? navigate(-1)
                  : navigate("/", { replace: true })
              }
            >
              <ArrowLeft size={19} />
              <span>Back</span>
            </button>
            <div
              className="zSearch"
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) setFocus(false);
              }}
            >
              <Search />
              <input
                ref={input}
                type="search"
                aria-label="Search recipes"
                placeholder="What are we craving today?"
                value={search}
                onFocus={() => setFocus(true)}
                onChange={(e) => {
                  find(e.target.value);
                  setFocus(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && list?.length)
                    pick(list[0].session_id);
                  if (e.key === "Escape") setFocus(false);
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    input.current?.parentElement
                      ?.querySelector("button")
                      ?.focus();
                  }
                }}
              />
              {focus && search.trim() && (
                <div
                  className="zSuggestions"
                  onKeyDown={(e) => {
                    const item = e.target as HTMLElement;
                    if (e.key === "Escape") {
                      input.current?.focus();
                      setFocus(false);
                    }
                    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                      e.preventDefault();
                      const el =
                        e.key === "ArrowDown"
                          ? item.nextElementSibling
                          : item.previousElementSibling || input.current;
                      if (el instanceof HTMLElement) el.focus();
                    }
                  }}
                >
                  {list?.map((r) => (
                    <button
                      key={r.session_id}
                      className={pending === r.session_id ? "chosen" : ""}
                      onClick={() => pick(r.session_id)}
                    >
                      <Thumb r={r} />
                      {print ? print.t(r.title) : r.title}
                      <ArrowRight />
                    </button>
                  ))}
                  {!list?.length && "No matching recipes"}
                </div>
              )}
            </div>
            {error && <p role="alert">{error}</p>}
          </div>
          <Customize book={book} recipes={data ?? []} save={set} />
          <div className="zDesk">
            <button
              className="zClosed"
              aria-label="Open magazine"
              disabled={!data?.length || message === "Translating…"}
              onClick={() => pick("contents")}
              onPointerMove={(e) => {
                if (reduced || e.pointerType !== "mouse") return;
                const b = e.currentTarget.getBoundingClientRect();
                e.currentTarget.style.transform =
                  "rotate(-5deg) rotateY(" +
                  ((e.clientX - b.x) / b.width - 0.5) * 18 +
                  "deg) rotateX(" +
                  (0.5 - (e.clientY - b.y) / b.height) * 16 +
                  "deg)";
              }}
              onPointerLeave={(e) => (e.currentTarget.style.transform = "")}
            >
              {book ? (
                <BookCover
                  eager
                  book={{
                    ...book,
                    title: print ? print.t(book.title) : book.title,
                  }}
                  hindi={print?.language === "hi"}
                />
              ) : (
                <Jacket hindi={print?.language === "hi"} />
              )}
            </button>
            <div className="zIndex">
              <div className="zKicker">
                {book
                  ? print
                    ? print.t(book.title)
                    : book.title
                  : print?.language === "hi"
                    ? "परिवार की रसोई"
                    : "FAMILY COOKBOOK"}{" "}
                / {print?.language === "hi" ? "अंक" : "VOL."} 01
              </div>
              <h2>
                {print?.language === "hi" ? "विषय सूची" : "Contents"}
                <span>✳</span>
              </h2>
              <div className="zFilters">
                <label className="bookLanguage">
                  Language
                  <select
                    aria-label="Magazine language"
                    value={print?.language ?? "en"}
                    disabled={!data?.length || message === "Translating…"}
                    onChange={(e) => language(e.target.value)}
                  >
                    <option value="en">English</option>
                    <option value="hi">हिन्दी</option>
                  </select>
                </label>
                {message && (
                  <span role="status">
                    {message}
                    {message.startsWith("Translation unavailable") && (
                      <button onClick={() => language("en")}>
                        Retry English
                      </button>
                    )}
                  </span>
                )}
                {message === "Translating…" && (
                  <button onClick={cancelTranslation}>
                    Cancel translation
                  </button>
                )}
                <select
                  aria-label="Category"
                  value={category}
                  onChange={(e) => filter(e.target.value)}
                >
                  <option value="">
                    {print?.language === "hi" ? "सभी श्रेणियाँ" : "All categories"}
                  </option>
                  {[...new Set(data?.map((r) => r.category))].map((c) => (
                    <option key={c} value={c}>
                      {print ? print.t(c) : c}
                    </option>
                  ))}
                </select>
                <button aria-pressed={fav} onClick={() => toggle(!fav)}>
                  <Heart size={16} fill={fav ? "currentColor" : "none"} />{" "}
                  {print?.language === "hi" ? "पसंदीदा" : "Favorites"}
                </button>
              </div>
              {!data && !error && "Loading cookbook…"}
              {list &&
                !list.length &&
                (data?.length ? (
                  <p>No matching recipes</p>
                ) : (
                  <>
                    <p>
                      Your first page awaits. Record a recipe to open this
                      issue.
                    </p>
                    <Start />
                  </>
                ))}
              {list?.map((r, i) => (
                <article
                  className={
                    "book zEntry " + (pending === r.session_id ? "chosen" : "")
                  }
                  key={r.session_id}
                >
                  <button
                    aria-label={"Read " + r.title}
                    onClick={() => pick(r.session_id)}
                  >
                    <small>
                      {String((data?.indexOf(r) ?? i) + 1).padStart(2, "0")}
                    </small>
                    <Thumb r={r} />
                    <strong>{print ? print.t(r.title) : r.title}</strong>
                    <ArrowRight size={19} />
                  </button>
                  <button
                    disabled={busy}
                    aria-label={"Favorite " + r.title}
                    aria-pressed={r.favorite}
                    onClick={() => change(r)}
                  >
                    <Heart
                      size={18}
                      fill={r.favorite ? "currentColor" : "none"}
                    />
                  </button>
                  <button
                    disabled={busy}
                    aria-label={"Delete " + r.title}
                    onClick={() => change(r, true)}
                  >
                    <Trash2 size={16} />
                  </button>
                  <Link to={"/recipe/" + r.session_id}>Open Recipe ↗</Link>
                </article>
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
function Thumb({ r }: { r: Recipe }) {
  const { style } = art(r.title);
  return (
    <span style={style} className="zThumb">
      <Art r={r} />
    </span>
  );
}

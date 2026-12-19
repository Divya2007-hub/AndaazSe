import "@fontsource/anton/latin-400.css";
import "@fontsource/caveat/latin-700.css";
import {
  useEffect,
  useRef,
  useState,
  useMemo,
  type CSSProperties,
} from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  Heart,
  Search,
  Trash2,
  X,
  Headphones,
  Utensils,
} from "lucide-react";
import Flip from "react-pageflip";
import { FoodImage } from "../components/FoodImage";
import { photoUrl } from "../components/Recipe";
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
  const index = [
    /gajar (ka |ki )?halwa|carrot halwa|गाजर का हलवा/i,
    /masala chai|मसाला चाय/i,
    /\bpoha\b|पोहा/i,
    /dal tadka|दाल तड़का/i,
    /samosa chaat|समोसा चाट/i,
  ].findIndex((re) =>
    new RegExp("^(?:" + re.source + ")$", "i").test(title.trim()),
  );
  const [paper, pop, ink] =
    palettes[
      index < 0
        ? Array.from(title).reduce(
            (n, c) => (n * 31 + c.charCodeAt(0)) >>> 0,
            0,
          ) % palettes.length || 0
        : index
    ];
  return {
    variant: (index < 0 ? title.length : index) % 3,
    photo: ["halwa", "chai", "poha", "dal", "chaat"][index],
    style: { "--paper": paper, "--pop": pop, "--type": ink } as CSSProperties,
  };
}
function Jacket() {
  return (
    <div className="jacket">
      <div className="mast">ANDAAZ SE.</div>
      <div className="issue">
        VOL. 01 <span>THE FAMILY ISSUE</span> ₹ 0
      </div>
      <div className="slogan">
        NO MEASUREMENTS.
        <br />
        JUST VIBES.
      </div>
      <img className="plate" src="/chaat.webp" alt="Samosa chaat" />
      <img className="pepper" src="/chilli.webp" alt="" />
      <b className="burst">
        100%
        <br />
        DESI
        <br />
        ENERGY
      </b>
      <div className="scribble">Dadi knew it first.</div>
      <div className="bottomline">
        Old-school recipes.
        <br />
        New-school energy.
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
type Block = { heading: boolean; text: string };
// Measure using the printed typeface. Split even one very long instruction across leaves.
function paginate(r: Recipe, w: number, h: number) {
  const ctx = document.createElement("canvas").getContext("2d")!;
  const pages: Block[][] = [[]];
  let left = h - 98;
  const next = () => {
    pages.push([]);
    left = h - 98;
  };
  const content = sections(r).slice(1);
  if (r.title.length > 32 || sections(r)[0].join(" ").length > 88)
    content.unshift(["The dish", ...sections(r)[0]]);
  for (const [heading, ...lines] of content) {
    if (left < 110) next();
    pages.at(-1)!.push({ heading: true, text: heading });
    left -= 49;
    ctx.font = '16px "DM Sans Variable", sans-serif';
    for (const line of lines) {
      let chunk = "",
        row = "";
      const flush = () => {
        if (chunk) {
          pages.at(-1)!.push({ heading: false, text: chunk.trim() });
          chunk = "";
          left -= 9;
        }
      };
      for (const word of line.split(/\s+/)) {
        const parts =
          ctx.measureText(word).width > w - 85 ? Array.from(word) : [word];
        for (const [i, part] of parts.entries()) {
          const token = (i === 0 && chunk ? " " : "") + part;
          if (!row || ctx.measureText(row + token).width > w - 85) {
            if (left < 34) {
              flush();
              next();
            }
            row = "";
            left -= 24;
          }
          row += token;
          chunk += token;
        }
      }
      flush();
    }
  }
  return pages;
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
  flipNext: () => void;
  flipPrev: () => void;
  turnToPage: (n: number) => void;
  destroy: () => void;
};
function Reader({ r, close }: { r: Recipe; close: () => void }) {
  const [{ w, h, small }, resize] = useState(size);
  const reduced = useReducedMotion();
  const [page, turn] = useState(0),
    [closing, shut] = useState(false),
    [ready, init] = useState(false);
  const engine = useRef<Engine | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const step = small ? 1 : 2,
    target = 1 + step * 2;
  const [fonts, loaded] = useState(false);
  const sheets = useMemo(() => paginate(r, w, h), [r, w, h, fonts]);
  const { photo, style, variant } = art(r.title);
  const last = target + Math.floor(sheets.length / step) * step;
  useEffect(() => {
    document.fonts.ready.then(() => loaded(true));
    root.current?.focus({ preventScroll: true });
    root.current?.scrollIntoView({
      block: "start",
      behavior: reduced ? "instant" : "smooth",
    });
    function adapt() {
      const d = size();
      resize((prev) => {
        if (prev.w === d.w && prev.small === d.small) return prev;
        return d;
      });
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
    if (closing && page === 0) {
      const t = setTimeout(close, reduced ? 0 : 470);
      return () => clearTimeout(t);
    }
    if (!closing && page >= target) return;
    const t = setTimeout(
      () => {
        const e = engine.current;
        if (!e) return;
        if (reduced) e.turnToPage(closing ? 0 : target);
        else if (closing) {
          if (page > target) e.turnToPage(target);
          else e.flipPrev();
        } else e.flipNext();
      },
      reduced ? 0 : page === 0 ? 470 : 120,
    );
    return () => clearTimeout(t);
  }, [ready, page, closing, target, reduced]);
  function move(dir: number) {
    if (closing || page < target) return;
    if (dir < 0 && page === target) {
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
        <Jacket />
      </div>,
    ];
    for (let n = 1; n < target; n++)
      out.push(
        <div key={"intro" + n} className="zIntro">
          <span>{n % 2 ? "ANDAAZ" : "SE."}</span>
          <img src={n % 2 ? "/lime.webp" : "/chilli.webp"} alt="" />
        </div>,
      );
    out.push(
      <div key="feature" className={"zFeature variant" + variant}>
        <small>VOL. 01　✳　{r.cuisine || r.category}</small>
        <div className="zDish">
          {r.photos?.cover || photo ? (
            <img
              src={
                r.photos?.cover ? photoUrl(r, "cover") : "/" + photo + ".webp"
              }
              alt={
                r.photos?.cover ? r.title : "Illustrative serving suggestion"
              }
            />
          ) : (
            <FoodImage name={r.title} dish>
              <Utensils size="58%" strokeWidth={1} />
            </FoodImage>
          )}
        </div>
        <img
          className={
            "zGarnish " + (photo === "halwa" || photo === "chai" ? "sweet" : "")
          }
          src={
            photo === "poha" || photo === "dal"
              ? "/lime.webp"
              : photo === "halwa" || photo === "chai"
                ? "/sprig.svg"
                : "/chilli.webp"
          }
          alt=""
        />
        <div className="zCaption">
          <h2 style={{ fontSize: r.title.length > 19 ? "9cqw" : undefined }}>
            {r.title.length > 32 ? r.title.slice(0, 29) + "…" : r.title}
          </h2>
          {sections(r)[0].join(" ").length <= 88 && (
            <p>
              {[
                r.family && "From " + r.family,
                r.servings && "Serves " + r.servings,
                r.prep_time && "Prep " + r.prep_time,
                r.duration && "Cook " + r.duration,
              ]
                .filter(Boolean)
                .join(" • ") || r.category}
            </p>
          )}
        </div>
      </div>,
    );
    sheets.forEach((blocks, i) =>
      out.push(
        <div key={i} className="zText">
          <small>
            ANDAAZ SE. <b>✳　{String(i + 1).padStart(2, "0")}</b>
          </small>
          {blocks.map((b, j) =>
            b.heading ? <h3 key={j}>{b.text}</h3> : <p key={j}>{b.text}</p>,
          )}
        </div>,
      ),
    );
    if (!small && out.length % 2 === 0)
      out.push(
        <div key="end" className="zIntro">
          <span>बस!</span>
          <img src="/lime.webp" alt="" />
        </div>,
      );
    if (!small)
      out.push(
        <div key="back" data-density="hard" className="zIntro">
          <span>✳</span>
        </div>,
      );
    return out;
  }, [r, sheets, small, target]);
  return (
    <div
      ref={root}
      tabIndex={-1}
      className={"zReader " + (page >= target ? "arrived" : "")}
      style={style}
    >
      <div className="zRail">
        <button onClick={() => shut(true)}>
          <X size={19} /> Close issue
        </button>
        <span aria-live="polite">
          {page < target || closing
            ? "Family Cookbook"
            : page -
              target +
              1 +
              (small || page - target >= sheets.length
                ? ""
                : "–" + (page - target + 2)) +
              " / " +
              (sheets.length + 1)}
        </span>
        <button
          disabled={closing || page < target}
          aria-label="Previous page"
          onClick={() => move(-1)}
        >
          <ArrowLeft />
        </button>
        <button
          aria-label="Next page"
          disabled={closing || page < target || page >= last}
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
        style={{ width: w * step, height: h }}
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
            useMouseEvents={!reduced}
            showPageCorners={!reduced}
            clickEventForward
            disableFlipByClick={false}
            onInit={(e) => {
              engine.current = e.object;
              turn(0);
              init(true);
            }}
            onFlip={(e) => {
              if (e.data > last) {
                shut(true);
              }
              turn(e.data);
            }}
          >
            {leaves}
          </Flip>
        )}
      </motion.div>
      <div className="zTools" style={{ maxWidth: w * step }}>
        <Audio id={r.session_id} />
        <Link to={"/recipe/" + r.session_id}>Review recipe</Link>
        <EditRecipe r={r} />
        <Export compact r={r} />
      </div>
    </div>
  );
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
}: Props) {
  const [selected, select] = useState<Recipe>(),
    [pending, pick] = useState(""),
    [focus, setFocus] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(
      () => {
        select(data?.find((r) => r.session_id === pending));
        pick("");
        setFocus(false);
      },
      reduced ? 0 : 225,
    );
    return () => clearTimeout(t);
  }, [pending, data, reduced]);
  return (
    <section className="zine">
      <h1 className="sr-only">
        Family Cookbook{selected ? " — " + selected.title : ""}
      </h1>
      {selected ? (
        <Reader
          r={selected}
          close={() => {
            select(undefined);
            requestAnimationFrame(() =>
              input.current?.focus({ preventScroll: true }),
            );
          }}
        />
      ) : (
        <>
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
                if (e.key === "Enter" && list?.length) pick(list[0].session_id);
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
                {list?.slice(0, 6).map((r) => (
                  <button
                    key={r.session_id}
                    className={pending === r.session_id ? "chosen" : ""}
                    onClick={() => pick(r.session_id)}
                  >
                    <Thumb r={r} />
                    {r.title}
                    <ArrowRight />
                  </button>
                ))}
                {!list?.length && "No matching recipes"}
              </div>
            )}
          </div>
          {error && <p role="alert">{error}</p>}
          <div className="zDesk">
            <button
              className="zClosed"
              aria-label="Open magazine"
              disabled={!list?.length}
              onClick={() => list?.length && pick(list[0].session_id)}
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
              <Jacket />
            </button>
            <div className="zIndex">
              <div className="zKicker">FAMILY COOKBOOK　/　VOL. 01</div>
              <h2>
                Contents<span>✳</span>
              </h2>
              <div className="zFilters">
                <select
                  aria-label="Category"
                  value={category}
                  onChange={(e) => filter(e.target.value)}
                >
                  <option value="">All categories</option>
                  {[...new Set(data?.map((r) => r.category))].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
                <button aria-pressed={fav} onClick={() => toggle(!fav)}>
                  <Heart size={16} fill={fav ? "currentColor" : "none"} />{" "}
                  Favorites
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
                    <small>{String(i + 1).padStart(2, "0")}</small>
                    <Thumb r={r} />
                    <strong>{r.title}</strong>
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
  const { photo, style } = art(r.title);
  return (
    <span style={style} className="zThumb">
      {r.photos?.cover || photo ? (
        <img
          src={r.photos?.cover ? photoUrl(r, "cover") : "/" + photo + ".webp"}
          alt=""
        />
      ) : (
        <FoodImage name={r.title} dish>
          <Utensils size={20} />
        </FoodImage>
      )}
    </span>
  );
}

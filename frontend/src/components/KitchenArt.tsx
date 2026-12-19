import { ingredientImage } from "./foodCatalog";
import { useId, useState } from "react";
import { FoodImage } from "./FoodImage";
export function localFood(name: string) {
  return (
    !!ingredientImage(name) ||
    /^(?:water|pani|पानी|milk|doodh|दूध|oil|ghee|तेल|turmeric|haldi|हल्दी|chilli powder|paprika|cumin|cinnamon|masala|jeera|pepper|spice|cardamom|mustard seeds|sugar|salt|rice|flour|wheat flour|atta|चावल|चीनी|नमक|आटा|tomato(?:es)?|tamatar|टमाटर|onions?|pyaaz|प्याज|potato(?:es)?|aloo|आलू|carrots?|gajar|गाजर|chill?i|mirch|मिर्च|coriander|dhania|धनिया)$/i.test(
      name.trim(),
    )
  );
}

export const vessels = [
  ["Small katori", "bowl", 0.61],
  ["Medium katori", "bowl", 0.8],
  ["Large katori", "bowl", 1],
  ["Small bowl", "bowl", 0.74],
  ["Medium bowl", "bowl", 0.87],
  ["Large bowl", "bowl", 1],
  ["Small glass", "glass", 0.72],
  ["Large glass", "glass", 1],
  ["Tea cup", "cup", 0.78],
  ["Measuring cup", "cup", 1, 240],
  ["Teaspoon", "tsp", 0.65, 5],
  ["Tablespoon", "tbsp", 0.8, 15],
  ["Serving spoon", "spoon", 1],
  ["Ladle", "spoon", 1],
  ["Pinch", "pinch", 1],
  ["Handful", "handful", 1],
] as const;

export function KitchenArt({
  name,
  vessel = false,
  category,
}: {
  name: string;
  vessel?: boolean;
  category?: string;
}) {
  const id = useId(),
    n = name.toLowerCase(),
    v = vessels.find((x) => x[0] === name);
  const [failed, fail] = useState("");
  const src = !vessel && ingredientImage(name);
  if (src && failed !== src)
    return (
      <img
        className="kArt foodCutout"
        src={src}
        alt={name + " illustration"}
        loading="lazy"
        decoding="async"
        onError={() => fail(src)}
      />
    );
  if (!vessel && (!localFood(n) || src))
    return <FoodImage name={name} category={category} className="kArt" />;
  const metal = "url(#" + id + ")";
  const food = /water|pani|पानी/.test(n)
    ? "#9ed5de"
    : /milk|doodh|दूध/.test(n)
      ? "#fffdf4"
      : /oil|ghee|तेल/.test(n)
        ? "#efb632"
        : /turmeric|haldi|हल्दी/.test(n)
          ? "#f69914"
          : /chilli powder|paprika/.test(n)
            ? "#b42e10"
            : /cumin|cinnamon|masala|jeera|pepper|spice|cardamom|mustard/.test(
                  n,
                )
              ? "#90512a"
              : /sugar|salt|rice|flour|atta|चावल|चीनी|नमक|आटा/.test(n)
                ? "#fffaf0"
                : "";
  const bowl = () => (
    <>
      <path
        d="M10 43 Q14 89 50 88 Q86 89 90 43Z"
        fill={metal}
        stroke="#8c8676"
      />
      <ellipse
        cx="50"
        cy="43"
        rx="40"
        ry="14"
        fill="#68645b"
        stroke="#f2ede1"
        strokeWidth="3"
      />
      {food && (
        <>
          <ellipse cx="50" cy="45" rx="37" ry="11" fill={food} />
          {!/oil|water|milk|ghee/.test(n) &&
            Array.from({ length: 40 }, (_, i) => (
              <ellipse
                key={i}
                cx={21 + ((i * 23) % 58)}
                cy={40 + ((i * 7) % 12)}
                rx={/rice/.test(n) ? 3 : 1}
                ry="1"
                fill={i % 2 ? "#41281d36" : "#ffffff95"}
              />
            ))}
        </>
      )}
    </>
  );
  let shape;
  if (vessel && v) {
    const kind = v[1];
    shape =
      kind === "bowl" ? (
        bowl()
      ) : kind === "glass" || kind === "cup" ? (
        <>
          {kind === "cup" && (
            <path
              d="M68 30Q111 22 77 63L64 67"
              fill="none"
              stroke="#985239"
              strokeWidth="7"
            />
          )}
          <path
            d="M19 16H74L68 87Q46 96 26 87Z"
            fill={kind === "cup" ? "#fff0db" : "#c3dedb"}
            stroke="#817666"
            strokeWidth="2"
          />
          <ellipse cx="46.5" cy="16" rx="27.5" ry="7" fill="#817666" />
          <path d="M31 30L35 78" stroke="white" strokeWidth="4" />
          {name === "Measuring cup" && (
            <path
              d="M54 34h17M59 45h12M54 56h16M59 67h10"
              stroke="#a9482c"
              strokeWidth="3"
            />
          )}
        </>
      ) : kind === "pinch" || kind === "handful" ? (
        <>
          <path
            d={
              kind === "pinch"
                ? "M13 82Q9 45 39 32L77 18Q93 19 82 30L54 45L81 42Q94 45 84 54L54 63L35 90Z"
                : "M10 56L14 34Q16 25 23 35L30 46L29 17Q34 9 39 19L43 41L48 12Q55 6 57 18L56 42L66 19Q76 16 75 28L69 53L84 41Q96 40 87 57L65 87H29Z"
            }
            fill="#d99768"
            stroke="#904c34"
            strokeWidth="2"
          />
          <ellipse
            cx={kind === "pinch" ? 78 : 48}
            cy={kind === "pinch" ? 37 : 56}
            rx={kind === "pinch" ? 6 : 19}
            ry={kind === "pinch" ? 5 : 11}
            fill="#fff9dc"
          />
        </>
      ) : (
        <g transform="rotate(40 50 50)">
          <rect x="45" y="1" width="10" height="69" rx="5" fill={metal} />
          <ellipse
            cx="50"
            cy="73"
            rx={name === "Ladle" ? 25 : 16}
            ry="22"
            fill={metal}
            stroke="#928775"
          />
          <ellipse cx="50" cy="74" rx="12" ry="16" fill="#64554966" />
        </g>
      );
  } else if (/tomato|tamatar|टमाटर/.test(n))
    shape = (
      <>
        <ellipse cx="50" cy="54" rx="39" ry="34" fill="#e94423" />
        <path
          d="M49 23L29 12L41 27L25 35L48 31L62 42L57 28L78 21L54 22L58 7Z"
          fill="#467535"
        />
        <ellipse cx="28" cy="45" rx="5" ry="9" fill="#fff5" />
      </>
    );
  else if (/onion|pyaaz|प्याज/.test(n))
    shape = (
      <>
        <path
          d="M47 5C49 33 11 26 14 61C17 99 82 99 86 61C88 26 54 30 54 5Z"
          fill="#ac537b"
        />
        {[-25, -10, 9, 26].map((i) => (
          <path
            key={i}
            d={`M50 18 Q${50 + i * 2} 54 50 87`}
            fill="none"
            stroke="#f4bada"
            strokeWidth="2"
          />
        ))}
      </>
    );
  else if (/potato|aloo|आलू/.test(n))
    shape = (
      <>
        <ellipse
          cx="49"
          cy="51"
          rx="42"
          ry="31"
          transform="rotate(-32 50 50)"
          fill="#d8a85a"
        />
        {[22, 43, 64, 72, 54].map((x, i) => (
          <circle
            key={x}
            cx={x}
            cy={34 + ((i * 29) % 35)}
            r="2"
            fill="#916029"
          />
        ))}
      </>
    );
  else if (/carrot|gajar|गाजर/.test(n))
    shape = (
      <>
        <path d="M10 92Q42 15 63 30Q93 51 10 92" fill="#f67321" />
        <path
          d="M61 33Q50 5 64 5L70 23Q86 -3 90 13L75 29Q101 23 91 38Z"
          fill="#528740"
        />
        <path d="M36 48l10 10M23 70l6 6" stroke="#ffc375" strokeWidth="3" />
      </>
    );
  else if (food) shape = bowl();
  else if (/chill?i|mirch|मिर्च/.test(n))
    shape = (
      <>
        <path d="M9 84Q43 72 56 26Q88 9 77 40Q62 80 9 84" fill="#47833a" />
        <path
          d="M66 23Q64 9 79 6"
          stroke="#385227"
          strokeWidth="6"
          fill="none"
        />
      </>
    );
  else if (/coriander|dhania|धनिया/.test(n))
    shape = (
      <>
        {[24, 48, 72].map((x) => (
          <g key={x}>
            <path d={`M47 92L${x} 25`} stroke="#648f32" strokeWidth="4" />
            {[0, 1, 2, 3, 4].map((i) => (
              <circle
                key={i}
                cx={x + 11 * Math.sin(i * 1.25)}
                cy={31 + 12 * Math.cos(i * 1.25)}
                r="10"
                fill={x === 48 ? "#75a444" : "#448443"}
              />
            ))}
          </g>
        ))}
      </>
    );
  else return <FoodImage name={name} category={category} className="kArt" />;
  return (
    <svg className="kArt" viewBox="0 0 100 100" aria-hidden>
      <defs>
        <linearGradient id={id}>
          <stop stopColor="#817563" />
          <stop offset=".31" stopColor="#f7f5ed" />
          <stop offset=".65" stopColor="#a69883" />
          <stop offset=".88" stopColor="#f3efde" />
          <stop offset="1" stopColor="#716758" />
        </linearGradient>
      </defs>
      <g
        transform={
          v
            ? `translate(${50 * (1 - v[2])} ${90 * (1 - v[2])}) scale(${v[2]})`
            : undefined
        }
      >
        {shape}
      </g>
    </svg>
  );
}

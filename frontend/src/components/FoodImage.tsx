import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  Apple,
  CakeSlice,
  Bean,
  Carrot,
  CookingPot,
  CupSoda,
  Droplets,
  Leaf,
  Milk,
  Nut,
  Package,
  Wheat,
  Flame,
} from "lucide-react";
import { api } from "../services/api";

type Credit = {
  image?: string;
  author: string;
  license: string;
  source: string;
  licenseUrl: string;
};
const pending = new Map<string, Promise<Credit>>();
const icons: Record<string, typeof Apple> = {
  dessert: CakeSlice,
  fruit: Apple,
  vegetable: Carrot,
  grain: Wheat,
  pulse: Bean,
  dairy: Milk,
  spice: Flame,
  herb: Leaf,
  nut: Nut,
  beverage: CupSoda,
  sauce: Droplets,
  packaged: Package,
};
const aliases: Record<string, string> = {
  पोहा: "flattened rice",
  poha: "flattened rice",
  "rice flakes": "flattened rice",
  मूंगफली: "peanuts",
  मूँगफली: "peanuts",
  moongfali: "peanuts",
  केला: "banana",
  केले: "banana",
  kela: "banana",
  शहद: "honey",
  shahad: "honey",
  स्ट्रॉबेरी: "strawberry",
  बर्फ: "ice cube",
  दही: "yogurt",
  पुदीना: "mint",
  badam: "almond",
  बादाम: "almond",
  पालक: "spinach",
  palak: "spinach",
  लहसुन: "garlic",
  अदरक: "ginger",
  नींबू: "lemon",
};
const symbols: Record<string, string> = {
  "flattened rice": "🌾",
  oats: "🌾",
  "instant noodles": "🍜",
  "maggi noodles": "🍜",
  yogurt: "🥛",
  milk: "🥛",
  noodles: "🍜",
  salt: "🧂",
  cheese: "🧀",
  rice: "🍚",
  carrot: "🥕",
  peanut: "🥜",
  banana: "🍌",
  bananas: "🍌",
  strawberry: "🍓",
  strawberries: "🍓",
  honey: "🍯",
  "ice cubes": "🧊",
  "ice cube": "🧊",
  ice: "🧊",
  cucumber: "🥒",
  cucumbers: "🥒",
  egg: "🥚",
  eggs: "🥚",
  lemon: "🍋",
  avocado: "🥑",
  apple: "🍎",
  apples: "🍎",
  garlic: "🧄",
  ginger: "🫚",
  mango: "🥭",
  mushroom: "🍄",
  grapes: "🍇",
  butter: "🧈",
  peanuts: "🥜",
  beans: "🫘",
  corn: "🌽",
};
// Public readers have no authenticated photo lookup. Never send them to a
// private endpoint or trigger the account-expiry reload on an unfamiliar dish.
export const LocalIllustrations = createContext(false);
function usePhoto(name: string, dish: boolean) {
  const localOnly = useContext(LocalIllustrations);
  if (localOnly) name = "";
  const key = "/food-image?dish=" + dish + "&name=" + encodeURIComponent(name);
  const [result, set] = useState<{ key: string; data: Credit }>();
  useEffect(() => {
    let active = true;
    if (!name) return;
    if (!pending.has(key)) {
      if (pending.size >= 100) pending.delete(pending.keys().next().value!);
      pending.set(
        key,
        api<Credit>(key).catch(() => ({}) as Credit),
      );
    }
    pending.get(key)!.then((data) => {
      if (active) set({ key, data });
    });
    return () => {
      active = false;
    };
  }, [key, name]);
  return result?.key === key ? result.data : undefined;
}
export const DraftImages = createContext(false);
export function FoodImage({
  name,
  dish = false,
  category = "",
  className,
  children,
}: {
  name: string;
  dish?: boolean;
  category?: string;
  className?: string;
  children?: ReactNode;
}) {
  const draft = useContext(DraftImages);
  const original = name.toLowerCase().trim(),
    term = dish ? original : aliases[original] || original;
  const photo = usePhoto(term, dish);
  const [failed, fail] = useState("");
  if (photo?.image && failed !== term) {
    const byline = [
      photo.author,
      photo.license,
      photo.licenseUrl,
      photo.source,
      "Resized WebP",
    ]
      .filter(Boolean)
      .join(" · ");
    return (
      <img
        src={"data:image/webp;base64," + photo.image}
        title={draft ? undefined : byline}
        alt={name + " · illustrative photo"}
        className={className}
        style={{ objectFit: "cover", borderRadius: dish ? undefined : "50%" }}
        onError={() => fail(term)}
      />
    );
  }
  if (children) return <>{children}</>;
  const Icon = icons[category] || (dish ? CookingPot : Package);
  if (!dish && symbols[term])
    return (
      <span
        className="kArt"
        style={{ display: "grid", placeItems: "center", fontSize: 32 }}
        aria-hidden
      >
        {symbols[term]}
      </span>
    );
  return (
    <Icon
      className={className}
      aria-label={(category || "ingredient") + " illustration"}
      color="var(--leaf)"
    />
  );
}
export function CreditLink({
  name,
  dish = false,
}: {
  name: string;
  dish?: boolean;
}) {
  const term = name.toLowerCase().trim();
  const photo = usePhoto(dish ? term : aliases[term] || term, dish);
  if (!photo?.image) return null;
  return (
    <small className="block">
      Illustration ·{" "}
      <a href={photo.source} target="_blank" rel="noreferrer">
        {name} · {photo.author || "Wikimedia Commons"}
      </a>{" "}
      ·{" "}
      <a href={photo.licenseUrl} target="_blank" rel="noreferrer">
        {photo.license}
      </a>{" "}
      · resized
    </small>
  );
}

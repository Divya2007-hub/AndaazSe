// The first entry in each row is a bundled WebP filename. Only match complete
// ingredient names, so milk powder, milk chocolate and milk remain distinct.
const catalog = `
paneer|panner|panir|paneer cubes|panner cubes|cottage cheese|indian cottage cheese|पनीर|પનીર
tomato|tomatoes|tamatar|टमाटर|ટામેટા
garlic|lahsun|lehsun|लहसुन|લસણ
ginger|adrak|अदरक|આદુ|ginger root
onion|red onion|red onions|pyaz|pyaaz|प्याज|प्याज़|પ્યાજ
butter|makhan|makkhan|मक्खन|salted butter|unsalted butter
green-chilli|green chillies|green chili|green chilies|chilli|chili|chillies|chilies|hari mirch|हरी मिर्च|mirch
coriander|coriander leaves|cilantro|cilantro leaves|dhaniya|dhania|hara dhaniya|धनिया|हरा धनिया|धनिया पत्ती|कोथमीर|કોથમીર
water|pani|paani|पानी|પાણી|warm water|hot water|cold water
cashew|kaju|काजू|cashew nut|cashew nuts
red-chilli-powder|chili powder|chilli powder|red chili powder|kashmiri red chilli powder|kashmiri chilli powder|lal mirch powder|लाल मिर्च पाउडर
turmeric-powder|turmeric|haldi|haldi powder|हल्दी|हल्दी पाउडर|હળદર
milk|doodh|dudh|दूध|દૂધ|whole milk|full fat milk|full cream milk|warm milk|cold milk
yogurt|curd|curds|yoghurt|dahi|दही|દહીં|greek yogurt|plain yogurt|hung curd
cream|heavy cream|heavy whipping cream|double cream|whipping cream|क्रीम
ghee|clarified butter|desi ghee|घी|ઘી
cheese|processed cheese|swiss cheese|cheese cubes|चीज़
mozzarella|mozzarella cheese
dark-chocolate|dark chocolate bar|bittersweet chocolate
milk-chocolate|chocolate|chocolate bar|chocolates|चॉकलेट
white-chocolate|white chocolate bar
cocoa-powder|cocoa|unsweetened cocoa powder|cacao powder
chocolate-chips|choco chips|chocolate chip|dark chocolate chips
vanilla-ice-cream|ice cream|vanilla icecream
tofu|tofu cubes
cream-cheese
buttermilk|chaas|chhach|छाछ
feta|feta cheese
cheddar|cheddar cheese|grated cheddar cheese|shredded cheese|grated cheese
whipped-cream
red-chilli|lal mirch|लाल मिर्च|red chili|red chillies|red chilies
dried-red-chilli|dry red chilli|dry red chillies|dried red chillies|dried red chilies|dry red chili
mint|pudina|पुदीना|mint leaves
curry-leaves|curry leaf|kadi patta|kari patta|करी पत्ता|कड़ी पत्ता
lemon|nimbu|नींबू|नीम्बू
lime
cumin|jeera|jeera seeds|cumin seeds|जीरा
coriander-seeds|whole coriander|dhaniya seeds|sabut dhaniya|साबुत धनिया
cardamom|elaichi|green cardamom|cardamom pods|green cardamom pods|इलायची
cinnamon|dalchini|cinnamon stick|cinnamon sticks|दालचीनी
cloves|clove|laung|लौंग
black-peppercorns|peppercorns|whole black pepper|black peppercorn
mustard-seeds|rai|sarson|black mustard seeds|राई|सरसों
fennel-seeds|saunf|सौंफ
fenugreek-seeds|methi dana|मेथी दाना
bay-leaf|bay leaves|tej patta|tejpatta|तेज पत्ता|तेजपत्ता
star-anise|chakri phool
saffron|kesar|केसर|saffron strands
garam-masala|garam masala powder|गरम मसाला|गर्म मसाला
coriander-powder|ground coriander|dhaniya powder|dhania powder|धनिया पाउडर
cumin-powder|ground cumin|jeera powder|जीरा पाउडर
black-pepper|pepper|kali mirch|black pepper powder|pepper powder|ground black pepper|काली मिर्च
mustard-powder
chilli-flakes|chili flakes|red pepper flakes
salt|table salt|namak|नमक|મીઠું
pink-salt|rock salt|sendha namak|सेंधा नमक
sugar|white sugar|granulated sugar|cheeni|chini|चीनी|શક્કર
brown-sugar
jaggery|gur|gud|गुड़|ગોળ
powdered-sugar|icing sugar
turmeric-root|raw turmeric|fresh turmeric|kacchi haldi
nutmeg|jaiphal|जायफल
black-cardamom|badi elaichi|बड़ी इलायची
basil|basil leaves
parsley
rosemary
sesame-seeds|til|तिल|white sesame seeds
black-sesame-seeds
oregano
kasuri-methi|kasoori methi|dried fenugreek leaves|dry fenugreek leaves|कसूरी मेथी
poppy-seeds|khus khus
flax-seeds|flaxseeds|alsi
apple|seb|सेब
banana|kela|केला|केले|કેળા
strawberry|strawberries|स्ट्रॉबेरी
mango|mangoes|aam|आम|કેરી
pineapple|ananas|अनानास
watermelon|tarbooz|तरबूज
orange|santra|संतरा
grapes|grape|angoor|अंगूर
pear|नाशपाती
peach|peaches
pomegranate|anar|अनार
kiwi
blueberry|blueberries
raspberry|raspberries
blackberry|blackberries
cherry|cherries
plum
apricot
papaya|papita|पपीता
guava|amrood|अमरूद
coconut|nariyal|नारियल
avocado
lychee|litchi|लीची
dragon-fruit
fig|anjeer|अंजीर
dates|date|khajoor|खजूर
raisins|raisin|kishmish|किशमिश
cantaloupe|muskmelon|kharbuja
green-grapes
green-apple
passion-fruit
jackfruit|kathal|कटहल
star-fruit
mandarin
amla|indian gooseberry|आंवला
tamarind|imli|इमली
potato|potatoes|aloo|alu|आलू|બટાકા
carrot|gajar|गाजर|ગાજર
broccoli
cauliflower|gobi|gobhi|phool gobhi|फूलगोभी
eggplant|aubergine|brinjal|baingan|बैंगन
cucumber|kheera|खीरा
spinach|palak|पालक|spinach leaves
peas|green peas|matar|मटर
green-capsicum|capsicum|bell pepper|green bell pepper|shimla mirch|शिमला मिर्च
red-capsicum|red bell pepper
yellow-capsicum|yellow bell pepper
cabbage|patta gobhi|पत्ता गोभी
okra|bhindi|ladyfinger|lady finger|भिंडी
bottle-gourd|lauki|लौकी|dudhi
bitter-gourd|karela|करेला
green-beans|french beans
radish|radishes|mooli|मूली
beetroot|beet|beets|chukandar
pumpkin|kaddu|कद्दू
zucchini|courgette
sweet-potato|sweet potatoes|shakarkandi
mushroom|button mushrooms
corn|corn on the cob|bhutta
spring-onion|scallions|green onions
lettuce
celery
asparagus
baby-corn
leek
brussels-sprouts
red-cabbage
garlic-cloves|garlic clove|cloves of garlic|clove of garlic|लहसुन की कलियां|लहसुन की कलियाँ
jalapeno
shallot
snow-peas
corn-kernels|sweet corn|sweetcorn
rice|basmati rice|white rice|raw rice|chawal|चावल
brown-rice
poha|flattened rice|rice flakes|पोहा
oats|rolled oats|oatmeal
flour|atta|wheat flour|whole wheat flour|maida|all purpose flour|plain flour|आटा|मैदा
besan|gram flour|chickpea flour|बेसन
yellow-dal|toor dal|arhar dal|tuvar dal|pigeon peas|अरहर दाल|तूर दाल
masoor-dal|red lentils|मसूर दाल
mung-beans|whole moong|green gram|green moong dal|sabut moong
chickpeas|chana|chole|kabuli chana|chickpea|छोले
kidney-beans|rajma|red kidney beans|राजमा
urad-dal|black gram|black lentils|whole urad dal|उड़द दाल
peanuts|peanut|groundnuts|moongfali|मूंगफली|मूँगफली
almonds|almond|badam|बादाम
pistachios|pistachio|pista|पिस्ता
walnuts|walnut|akhrot|अखरोट
hazelnuts|hazelnut
sunflower-seeds
bread|white bread|bread slices
chapati|roti|chapatti|रोटी
spaghetti
penne|penne pasta
instant-noodles|maggi|maggi noodles|instant ramen
eggs|egg|anda|अंडा|अंडे
honey|shahad|शहद
oil|cooking oil|vegetable oil|refined oil|sunflower oil|tel|तेल
ketchup|tomato ketchup
soy-sauce|soya sauce
green-chutney|hari chutney
peanut-butter
coffee-beans
ice|ice cube|ice cubes|बर्फ
chocolate-cookies
shredded-coconut|grated coconut
chia-seeds
tea-leaves|tea|black tea leaves|chai patti|चायपत्ती|चाय पत्ती
chai|masala chai|चाय
instant-coffee|coffee powder|instant coffee powder
lassi
rose-milk
condensed-milk|sweetened condensed milk
khoya|mawa|khoa|मावा|खोया
milk-powder|powdered milk
malai|मलाई
chocolate-spread|hazelnut spread
kulfi
cooked-rice|steamed rice
ajwain|carom seeds|अजवाइन
hing|asafoetida|heeng|हींग
kalonji|nigella seeds
chaat-masala|chat masala|चाट मसाला
chai-masala|tea masala
tandoori-masala
pav-bhaji-masala
amchur|amchoor|dry mango powder|amchur powder
ginger-powder|ground ginger|sonth
garlic-paste|lahsun paste
ginger-garlic-paste|garlic ginger paste|adrak lahsun paste|अदरक लहसुन पेस्ट
tomato-puree|tomato purée
chana-dal|split chickpeas|चना दाल
white-urad-dal|split urad dal
moong-dal|yellow moong dal|split mung beans|मूंग दाल
sabudana|sago|tapioca pearls|साबूदाना
semolina|rava|sooji|suji|सूजी
makhana|fox nuts|मखाना
chicken|chicken breast|boneless chicken
fish|fish fillet
shrimp|prawns|prawn
lamb|lamb cubes
boiled-egg|boiled eggs|hard boiled egg
paneer-tikka
`
  .trim()
  .split("\n");

function normalize(name: string) {
  return name
    .normalize("NFC")
    .toLowerCase()
    .replace(/[-_,–—]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
const translations = new Map<string, string[]>();
const images = new Map<string, string>();
for (const row of catalog) {
  const names = row.split("|");
  translations.set(names[0], names);
  for (const name of names) images.set(normalize(name), names[0]);
}

export function ingredientImage(name: string) {
  const key = normalize(name);
  const plain = key
    .replace(
      /^(?:(?:finely|roughly|fresh|chopped|sliced|diced|cubed|peeled|grated|minced|crushed|small|large|medium|ripe|frozen) )+/,
      "",
    )
    .replace(
      / (?:finely |roughly )?(?:chopped|sliced|diced|cubed|peeled|grated|minced|to taste|for garnish|optional)$/,
      "",
    );
  const slug =
    images.get(key) ?? images.get(plain) ?? images.get(plain.replace(/s$/, ""));
  return slug ? "/ingredients/" + slug + ".webp" : undefined;
}

const dishes: [string, RegExp][] = [
  ["halwa", /^(gajar (ka |ki )?halwa|carrot halwa|गाजर का हलवा)$/],
  ["chai", /^(masala chai|मसाला चाय)$/],
  ["poha", /^(poha|पोहा)$/],
  ["dal", /^(dal tadka|दाल तड़का)$/],
  ["chaat", /^(samosa chaat|समोसा चाट)$/],
  [
    "paneer-butter-masala",
    /^((paneer|panner|panir) butter masala|butter paneer masala|पनीर बटर मसाला)$/,
  ],
];
export function localDish(name: string) {
  const key = normalize(name);
  return dishes.find(([, pattern]) => pattern.test(key))?.[0];
}
type Part = { ingredient: string; role?: string; phrase?: string };
export const baseName = (name: string) =>
  name
    .trim()
    .replace(
      /^(extra|additional|optional|more|अतिरिक्त|थोड़ा और|और|વધારાનું)\s+/i,
      "",
    )
    .replace(/\s+\(?(optional|extra|if needed)\)?$/i, "");
export function ingredientGroups(items: Part[]) {
  const groups = new Map<number, number[]>();
  const keys = items.map((i) =>
    normalize(baseName(i.ingredient)).replace(/^(doodh|dudh|दूध|દૂધ)$/, "milk"),
  );
  const extra = (i: Part) =>
    i.role === "conditional" ||
    i.role === "optional" ||
    baseName(i.ingredient) !== i.ingredient.trim();
  items.forEach((item, n) => {
    const parent = extra(item)
      ? items.findIndex(
          (candidate, j) => keys[n] === keys[j] && !extra(candidate),
        )
      : -1;
    const key = parent < 0 ? n : parent;
    if (!groups.has(key)) groups.set(key, [key]);
    if (parent >= 0) groups.get(key)!.push(n);
  });
  return Array.from(groups.values());
}
const hi = /[\u0900-\u097f]/,
  gu = /[\u0a80-\u0aff]/;
export function recipeLocale(s: {
  recording_language?: string;
  history?: { transcript: string }[];
}) {
  const code = s.recording_language?.split("-")[0];
  if (code && code !== "multi") return code;
  const text = s.history?.map((h) => h.transcript).join(" ") || "";
  return hi.test(text) ? "hi" : gu.test(text) ? "gu" : "en";
}
const units: Record<string, string[]> = {
  cup: ["कप", "કપ"],
  bowl: ["कटोरी", "વાટકી"],
  spoon: ["चम्मच", "ચમચી"],
  pod: ["फली", "ફળી"],
  piece: ["टुकड़ा", "ટુકડો"],
  handful: ["मुट्ठी", "મુઠ્ઠી"],
  pinch: ["चुटकी", "ચપટી"],
  tsp: ["छोटी चम्मच", "નાની ચમચી"],
  tbsp: ["बड़ी चम्मच", "મોટી ચમચી"],
  g: ["ग्राम", "ગ્રામ"],
  kg: ["किलो", "કિલો"],
  ml: ["मिलीलीटर", "મિલીલીટર"],
  l: ["लीटर", "લિટર"],
  teaspoon: ["छोटी चम्मच", "નાની ચમચી"],
  tablespoon: ["बड़ी चम्मच", "મોટી ચમચી"],
};
const guNames: Record<string, string> = {
  "tea-leaves": "ચાની પત્તી",
  cardamom: "એલચી",
  cloves: "લવિંગ",
  cinnamon: "તજ",
  "black-pepper": "કાળા મરી",
  rice: "ચોખા",
};
export function bilingual(text: string, locale: string, measure = false) {
  if (locale !== "hi" && locale !== "gu") return text;
  const hindi = locale === "hi";
  if (measure) {
    const translated = text.replace(
      /[a-z]+$/i,
      (u) => units[u.toLowerCase().replace(/s$/, "")]?.[hindi ? 0 : 1] || u,
    );
    return translated === text ? text : translated + " (" + text + ")";
  }
  const slug = ingredientImage(text)?.split("/").pop()?.replace(".webp", "");
  if (!slug) return text;
  const local =
    translations.get(slug)?.find((n) => (hindi ? hi : gu).test(n)) ||
    (!hindi && guNames[slug]);
  if (!local) return text;
  const english =
    hi.test(text) || gu.test(text) ? slug.replaceAll("-", " ") : text;
  return local + " (" + english + ")";
}
export function printAmount(item: Part, locale = "en") {
  const phrase = (en: string, hi: string, gu: string) =>
    locale === "hi"
      ? hi + " (" + en + ")"
      : locale === "gu"
        ? gu + " (" + en + ")"
        : en;
  if (/to taste|स्वाद\s*(?:अनुसार|ानुसार)|swa+d|svaad|સ્વાદ/i.test(item.phrase || ""))
    return phrase("To taste", "स्वादानुसार", "સ્વાદ મુજબ");
  if (/as needed|as required|आवश्यक|जरूरत|ज़रूरत|zar(?:u|oo)rat/i.test(item.phrase || ""))
    return phrase("As needed", "आवश्यकतानुसार", "જરૂર મુજબ");
  if (/थोड़|thod[ai]|thora|slightly|a little|थोड़|થોડ/i.test(item.phrase || ""))
    return phrase("A little", "थोड़ा सा", "થોડું");
  return item.role === "conditional"
    ? phrase("As needed", "आवश्यकतानुसार", "જરૂર મુજબ")
    : "Amount unspecified";
}

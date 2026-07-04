/* =============================================================================
 * ai-cake.js — "AI" cake designer.
 * describeToState(text) turns a plain-English description into a real, DOABLE
 * cake state the 3D engine can render (shape, tiers, colours, flavour, piping,
 * drip, decorations, topper + message). Runs fully on-device, instantly.
 *
 * This is the "brain": to upgrade to a true LLM later, swap this function for a
 * Claude API call that returns the same {shape,tiers,...} JSON — nothing else
 * needs to change.
 * ========================================================================== */

const DEFAULT = {
  shape: "round", tiers: 2, width: 1.0, length: 1.0, height: 1.0,
  sponge: "vanilla", filling: "vanillacream", frosting: "buttercream",
  frostingColor: "#f1d3d4", finish: "smooth", piping: "none", drip: "none",
  decorations: [], topper: "none", candles: 0, message: "", messageColor: "#ff3f93",
  messageFont: "'Fredoka'", view: "whole",
};

const NUM = { a: 1, an: 1, one: 1, single: 1, two: 2, double: 2, three: 3, triple: 3, four: 4, five: 5, six: 6, "1": 1, "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7, "8": 8 };

/* colour words → hex. Compound/most-specific FIRST so "baby pink" wins over "pink". */
const COLORS = [
  ["hot pink|magenta|fuchsia|fuschia", "#ff2f8e", "hot pink"],
  ["baby pink|light pink|pastel pink|soft pink", "#ffc7de", "baby pink"],
  ["rose gold|rosegold", "#e6a58f", "rose gold"],
  ["blush", "#ff9ec2", "blush"],
  ["pink", "#ff6fb2", "pink"],
  ["burgundy|maroon|wine", "#7a2036", "burgundy"],
  ["ruby|crimson|scarlet", "#d8324c", "ruby"],
  ["red", "#e23a53", "red"],
  ["coral|salmon", "#ff7a6b", "coral"],
  ["peach|apricot", "#ffbf9e", "peach"],
  ["orange|tangerine", "#ff9a3d", "orange"],
  ["gold|golden|champagne", "#e6b64c", "gold"],
  ["yellow|lemon|sunshine", "#ffd84d", "yellow"],
  ["mint|seafoam", "#9fe6cf", "mint"],
  ["sage|olive", "#c6d3ac", "sage"],
  ["emerald|forest green|dark green|hunter green", "#1f9d6b", "emerald"],
  ["green", "#5fd39a", "green"],
  ["teal|turquoise|aqua|cyan", "#3fc7c7", "teal"],
  ["baby blue|light blue|sky blue|powder blue|pastel blue", "#a9dcf5", "baby blue"],
  ["navy|dark blue|royal blue|midnight", "#2f5bd0", "navy"],
  ["blue", "#5fa8f2", "blue"],
  ["lavender|lilac", "#c9a7ef", "lavender"],
  ["purple|violet|grape|plum", "#9a5fe0", "purple"],
  ["chocolate|mocha|cocoa", "#5a3a24", "chocolate"],
  ["brown|caramel|tan", "#8a5a30", "brown"],
  ["beige|nude", "#e6d3b3", "beige"],
  ["ivory|cream|off white|off-white|vanilla", "#f6efe3", "ivory"],
  ["white", "#fff6fb", "white"],
  ["charcoal|black|noir", "#3a3540", "charcoal"],
  ["grey|gray|silver", "#c9c6d0", "grey"],
];

/* occasion / theme presets — merged first, then explicit words override */
const THEMES = [
  { k: "wedding|bride|married|nikah", s: { shape: "round", tiers: 3, frostingColor: "#f6efe3", piping: "swag", decorations: ["flowers", "pearls"], finish: "smooth" }, label: "Wedding", icon: "💍" },
  { k: "engagement|proposal", s: { shape: "round", tiers: 2, frostingColor: "#ffc7de", piping: "swag", decorations: ["flowers", "pearls"] }, label: "Engagement", icon: "💍" },
  { k: "baby shower|baby|newborn|christening|baptism|communion", s: { frostingColor: "#a9dcf5", decorations: ["pearls", "sprinkles"], piping: "beads" }, label: "Baby", icon: "🍼" },
  { k: "gender reveal", s: { decorations: ["sprinkles"], piping: "rosette" }, label: "Gender reveal", icon: "🎈" },
  { k: "graduation|grad|congrats|congratulation", s: { shape: "square", decorations: ["sprinkles"] }, label: "Graduation", icon: "🎓" },
  { k: "communion|baptism|christening|confirmation|baptismal", s: { frostingColor: "#f6efe3", piping: "beads", decorations: ["flowers", "pearls"] }, label: "Communion", icon: "✝️" },
  { k: "princess|castle|tiara", s: { shape: "round", frostingColor: "#ffc7de", decorations: ["flowers", "pearls"], piping: "rosette" }, label: "Princess", icon: "👑" },
  { k: "unicorn|rainbow", s: { decorations: ["sprinkles"], piping: "rosette", _rainbow: true }, label: "Rainbow", icon: "🌈" },
  { k: "floral|flowers|garden|bloom", s: { decorations: ["flowers"], piping: "rosette" }, label: "Floral", icon: "🌸" },
  { k: "minimal|minimalist|simple|clean|classy|chic", s: { finish: "smooth", decorations: [], piping: "none" }, label: "Minimal", icon: "◻️" },
  { k: "elegant|luxury|luxe|glam|posh|premium", s: { frostingColor: "#f6efe3", drip: "gold", decorations: ["goldleaf", "flowers"] }, label: "Luxury", icon: "✨" },
  { k: "vintage|lambeth|retro", s: { shape: "vintage", piping: "swag", decorations: ["pearls"] }, label: "Vintage", icon: "🕰️" },
  { k: "corporate|company|business|logo", s: { shape: "square", finish: "smooth", decorations: [] }, label: "Corporate", icon: "💼" },
  { k: "eid|ramadan", s: { frostingColor: "#2fcca6", drip: "gold", decorations: ["goldleaf", "flowers"], message: "Eid Mubarak" }, label: "Eid", icon: "🌙" },
  { k: "christmas|xmas|noel", s: { frostingColor: "#e23a53", decorations: ["fruit", "pearls"], drip: "white" }, label: "Christmas", icon: "🎄" },
];

const SHAPES = [
  ["heart|love", "heart"], ["star", "star"], ["square", "square"],
  ["rectangle|rectangular|sheet|slab", "rectangle"], ["hexagon|hexagonal", "hexagon"],
  ["octagon", "octagon"], ["oval|ellipse", "oval"], ["flower shaped|flower-shaped|daisy|petal", "flower"],
  ["round|circle|circular", "round"],
];

const SPONGES = [
  ["red velvet|redvelvet", "redvelvet"], ["pistachio", "pistachio"],
  ["chocolate|nutella|oreo|brownie|fudge", "chocolate"], ["vanilla|lotus|biscoff|plain|classic", "vanilla"],
];

const FILLINGS = [
  ["salted caramel|caramel", "salted"], ["ganache|nutella|chocolate filling", "ganache"],
  ["berry|strawberr|raspberr|fruit filling|jam", "berry"], ["cream|custard|vanilla cream", "vanillacream"],
];

const DECOR = [
  ["flower|floral|rose|peony|bloom|daisy", "flowers"],
  ["macaron", "macarons"],
  ["chocolate ball|chocolate piece|ferrero|malteser|chocolates|chocolate bar", "chocolates"],
  ["fruit|berries|strawberr|blueberr", "fruit"],
  ["gold leaf|gold flake|edible gold|gold detail", "goldleaf"],
  ["sprinkle|confetti|jimmies|hundreds and thousands", "sprinkles"],
  ["pearl|beads", "pearls"],
  ["figurine|toy|character|figure|number topper", "figurine"],
];

const PIPINGS = [
  ["garland|swag|drape|lambeth|string work", "swag"],
  ["rosette|rose swirl|swirl", "rosette"],
  ["shell border|shell", "shell"],
  ["ruffle|frill", "ruffle"],
  ["pearl border|bead border|dot border", "beads"],
  ["rope border|rope", "rope"],
  ["piping|piped border|border", "shell"],
];

const RAINBOW = ["#ff8fb3", "#8fd6f5", "#ffd24a", "#9fe6cf", "#c9a7ef"];

/* ---- helpers ---- */
const titleCase = (s) => s.replace(/\b\w/g, (c) => c.toUpperCase());

function findColors(t) {
  let tw = " " + t + " ";
  const found = [];
  for (const [words, hex, name] of COLORS) {
    const re = new RegExp("\\b(" + words + ")\\b", "i");
    const idx = tw.search(re);
    if (idx >= 0) { found.push({ hex, name, idx }); tw = tw.replace(new RegExp("\\b(" + words + ")\\b", "ig"), " "); }
  }
  return found.sort((a, b) => a.idx - b.idx);
}

function findTiers(t) {
  const m = t.match(/(\d+|one|two|three|four|five|six|single|double|triple)[\s-]*(tier|layer|level|storey|story)/i);
  if (m) return Math.min(6, NUM[m[1].toLowerCase()] || parseInt(m[1]) || 2);
  if (/\bsingle\b|\bone[\s-]?tier\b/i.test(t)) return 1;
  if (/\btiered\b|\bstacked\b/i.test(t)) return 3;
  return null;
}

function findMessage(t, raw) {
  let msg = "";
  const q = raw.match(/["'“”‘’]([^"'“”‘’]{1,28})["'“”‘’]/);
  if (q) msg = q[1];
  if (!msg) {
    const m = raw.match(/\b(?:says?|saying|reads?|reading|message|text|writing|write|with the words?)\b[:,]?\s+([^.,;\n!?]{2,28})/i);
    if (m) msg = m[1].trim();
  }
  if (!msg) {
    const occ = raw.match(/\b(happy birthday|happy anniversary|congratulations|congrats|welcome baby|eid mubarak|merry christmas|just married|i love you|mr\s*&\s*mrs)\b(\s+[a-z]{2,14})?/i);
    if (occ) msg = occ[0].trim();
  }
  return msg ? titleCase(msg.replace(/\s+/g, " ")).slice(0, 24) : "";
}

/* ---- the "AI": description → doable cake state ---- */
export function describeToState(text) {
  const raw = (text || "").trim();
  const t = " " + raw.toLowerCase() + " ";
  const has = (...w) => w.some((x) => t.includes(x));
  const state = { ...DEFAULT, decorations: [] };
  const chips = [];
  let rainbow = false, explicitColor = false;

  // 1) occasion / theme presets (merge, remember for chips)
  const themeLabels = [];
  for (const th of THEMES) {
    if (new RegExp("\\b(" + th.k + ")", "i").test(t)) {
      const { _rainbow, message, ...rest } = th.s;
      Object.assign(state, rest);
      if (_rainbow) rainbow = true;
      if (message) state.message = message;
      state.decorations = [...new Set([...(state.decorations || []), ...(th.s.decorations || [])])];
      themeLabels.push({ icon: th.icon, label: th.label });
    }
  }
  if (themeLabels.length) chips.push(...themeLabels);

  // 2) shape
  for (const [w, id] of SHAPES) { if (new RegExp("\\b(" + w + ")", "i").test(t)) { state.shape = id; break; } }

  // 3) tiers
  const tiers = findTiers(t); if (tiers) state.tiers = tiers;

  // 4) size
  if (has("tiny", "mini", "miniature")) state.width = 0.72;
  else if (has(" small ", "petite")) state.width = 0.85;
  else if (has("huge", "giant", "massive", "grand")) state.width = 1.7;
  else if (has(" big ", "large", "tall statement")) state.width = 1.4;
  if (has(" tall ", "towering", "extra tall")) state.height = 1.4;
  if (has(" short ", " flat ")) state.height = 0.82;

  // 5) colours (per-tier if several)
  const colors = findColors(raw.toLowerCase());
  if (colors.length) {
    explicitColor = true;
    state.frostingColor = colors[0].hex;
    if (colors.length > 1 && state.tiers > 1) {
      state.layers = Array.from({ length: state.tiers }, (_, i) => ({ shape: state.shape, frostingColor: colors[Math.min(i, colors.length - 1)].hex }));
    }
    chips.push({ icon: "🎨", label: colors.map((c) => c.name).slice(0, 3).join(" · ") });
  }
  if (rainbow && !explicitColor) {
    state.layers = Array.from({ length: Math.max(2, state.tiers) }, (_, i) => ({ shape: state.shape, frostingColor: RAINBOW[i % RAINBOW.length] }));
    state.tiers = Math.max(2, state.tiers); state.frostingColor = RAINBOW[0];
    chips.push({ icon: "🌈", label: "Rainbow tiers" });
  }

  // 6) sponge + filling
  for (const [w, id] of SPONGES) { if (new RegExp("\\b(" + w + ")", "i").test(t)) { state.sponge = id; chips.push({ icon: "🍰", label: titleCase(id === "redvelvet" ? "red velvet" : id) }); break; } }
  for (const [w, id] of FILLINGS) { if (new RegExp("\\b(" + w + ")", "i").test(t)) { state.filling = id; break; } }

  // 7) finish
  if (has("matte")) state.finish = "matte";
  else if (has("glossy", "shiny", "mirror")) state.finish = "glossy";
  else if (has("ombre", "ombré", "gradient")) state.finish = "ombre";
  else if (has("textured", "spatula", "rustic", "buttercream texture")) state.finish = "textured";
  if (has("naked", "semi naked", "semi-naked")) state.frosting = "naked";
  if (has("fondant")) state.frosting = "fondant";

  // 8) piping
  for (const [w, id] of PIPINGS) { if (new RegExp("\\b(" + w + ")", "i").test(t)) { state.piping = id; break; } }

  // 9) drip
  if (has("gold drip", "golden drip")) state.drip = "gold";
  else if (has("chocolate drip", "choc drip")) state.drip = "choc";
  else if (has("white chocolate drip", "white drip")) state.drip = "white";
  else if (has("red drip", "ruby drip", "pink drip")) state.drip = "ruby";
  else if (has(" drip", "dripping")) state.drip = state.sponge === "chocolate" ? "choc" : "gold";

  // 10) decorations
  for (const [w, id] of DECOR) { if (new RegExp("\\b(" + w + ")", "i").test(t)) state.decorations.push(id); }
  state.decorations = [...new Set(state.decorations)].slice(0, 5);
  if (state.decorations.length) chips.push({ icon: "✨", label: state.decorations.map((d) => titleCase(d)).join(" · ") });

  // 11) candles
  const cm = t.match(/(\d+)\s*candle/); if (cm) state.candles = Math.min(12, parseInt(cm[1]));
  else if (has("candle")) state.candles = 6;

  // 12) message + topper
  const msg = findMessage(t, raw); if (msg) state.message = msg;
  if (state.message) {
    state.topper = has("chocolate plaque", "choc plaque") ? "choc"
      : has("sugar plaque", "plaque") ? "sugar" : "text";
    state.messageColor = explicitColor ? colors[0].hex : "#ff3f93";
    if (has("script", "cursive", "elegant writing", "calligraphy")) state.messageFont = "'Pacifico'";
    else if (has("modern", "clean font")) state.messageFont = "'Poppins'";
    chips.push({ icon: "✍️", label: `"${state.message}"` });
  } else if (has("topper", "cake topper")) {
    state.topper = has("gold topper") ? "gold" : "acrylic";
  }

  // shape/tier chip (always)
  chips.unshift({ icon: "🎂", label: `${state.tiers}-tier ${state.shape}` });

  // sensible fallback if the description was basically empty
  if (!raw || raw.length < 4) {
    Object.assign(state, { tiers: 2, shape: "round", frostingColor: "#ff9ec2", piping: "shell", decorations: ["sprinkles", "flowers"] });
  }

  const summary = buildSummary(state, colors, msg);
  return { state, chips, summary };
}

/* Turn the description into a rich prompt for a text-to-image model, in the
   Candy Bunch luxury-buttercream style. Quoted messages are stripped (AI text
   on cakes comes out garbled — the real message lives on the orderable model). */
/* Known themes → concrete, disambiguating decoration hints. This is what makes
   the image ON-THEME and precise (e.g. Bumblebee = the robot, not the insect). */
const THEME_DETAILS = [
  [/sonic/i, "Sonic the Hedgehog (a blue hedgehog with green eyes) as a fondant figurine on top; plus any friend mentioned such as Tails (an orange two-tailed fox) as a second figurine beside him — all characters clearly visible"],
  [/\bmario\b|luigi|nintendo/i, "Super Mario video-game characters as colourful fondant figurines on top"],
  [/pokemon|pikachu/i, "Pokemon characters such as Pikachu as fondant figurines on top"],
  [/paw ?patrol/i, "Paw Patrol pup characters as fondant figurines on top"],
  [/transformer|bumblebee|optimus|autobot|robot/i, "a sculpted yellow and black Transformers robot character standing on top, mechanical armour detail (a robot, NOT a bee insect)"],
  [/football|soccer|world ?cup|fifa|messi|ronaldo/i, "a soccer ball, a green football pitch with white lines, mini goal posts and team colours"],
  [/basketball|nba/i, "a basketball, an orange court and a hoop"],
  [/formula ?1|\bf1\b|grand prix|\bracing\b|race ?car|motorsport|nascar/i, "a sculpted Formula 1 open-wheel racing car (a single-seater with a large rear wing and slick racing tyres) on top, a black-and-white checkered flag pattern, team racing colours, dynamic motorsport theme"],
  [/cars movie|lightning mcqueen/i, "a sculpted Lightning McQueen style cartoon race car on top, a road and a checkered flag"],
  [/\bcar\b|\bcars\b|automobile|vehicle/i, "a sculpted detailed car on top, a road and a checkered flag"],
  [/spider ?man|spiderman/i, "a Spider-Man theme in red and blue with a web pattern and mask"],
  [/superhero|marvel|avengers|batman|superman/i, "bold comic-book superhero emblems and colours"],
  [/princess|castle/i, "a fondant castle with turrets, a crown and pastel details"],
  [/unicorn/i, "a unicorn horn and ears with a mane of colourful buttercream swirls"],
  [/mermaid|under the sea|ocean/i, "a mermaid tail, seashells and blue ocean waves"],
  [/dinosaur|dino|jurassic/i, "sculpted fondant dinosaurs in a green jungle scene"],
  [/frozen|elsa/i, "an icy pale-blue theme with snowflakes and sparkle"],
  [/barbie/i, "a glamorous hot-pink Barbie theme"],
  [/chanel|louis vuitton|gucci|dior|handbag|designer|fashion/i, "a luxury designer handbag sculpted in fondant with brand-style details"],
  [/graduation|grad\b/i, "a fondant graduation cap and a rolled diploma"],
  [/communion|baptism|christening|confirmation|baptismal/i, "an elegant religious celebration cake with a fondant cross, a white dove and delicate white-and-gold details, tasteful and refined"],
  [/wildflower|floral|flowers|garden|botanical/i, "delicate hand-painted buttercream wildflowers and greenery"],
  [/wedding|bride/i, "elegant tiers with sugar flowers and pearls"],
  [/baby ?shower|newborn/i, "soft pastel baby details, tiny booties and clouds"],
  [/gaming|playstation|xbox|fortnite|minecraft/i, "gaming controllers and pixel-art fondant details"],
];

/* Vibe presets — steer the whole aesthetic of the shot in one tap. */
export const STYLE_PRESETS = [
  { id: "signature", label: "Signature", cue: "on an elegant cake stand, soft diffused natural light, shallow depth of field, tasteful pastel styled backdrop, award-winning modern patisserie, editorial food photography" },
  { id: "luxury", label: "Luxury", cue: "on a marble pedestal with gold accents, dramatic soft lighting, opulent and glamorous, champagne tones, high-end editorial magazine photography" },
  { id: "fun", label: "Fun", cue: "bright playful colours, festive party styling, joyful and vibrant, colourful confetti backdrop, professional photography" },
  { id: "rustic", label: "Rustic", cue: "on a natural wood table with greenery, soft window light, organic artisanal styling, warm and cosy, professional photography" },
  { id: "minimal", label: "Minimal", cue: "clean white studio, minimalist styling with lots of negative space, modern and refined, soft even lighting, professional photography" },
];

export function buildImagePrompt(text, state, style = "signature") {
  // keep the customer's exact words (that's the intent), just drop stray quotes
  const clean = (text || "").replace(/["'“”‘’]/g, "").replace(/\s+/g, " ").trim() || "an elegant celebration cake";
  const tiers = state.tiers > 1 ? `${state.tiers}-tier ` : "";
  let hint = "";
  for (const [re, d] of THEME_DETAILS) { if (re.test(clean)) { hint = d; break; } }
  const styleCue = (STYLE_PRESETS.find((s) => s.id === style) || STYLE_PRESETS[0]).cue;
  // Lead with the FULL request, add a concrete theme hint, then FORCE every
  // described element (all characters, colours, patterns) to appear — this is
  // what fixes "only one character showed up" / "the pattern got ignored".
  return `A ${tiers}custom celebration cake — ${clean}.${hint ? " " + hint + "." : ""} IMPORTANT: every character, colour and pattern described must be clearly visible and accurate — if two characters are mentioned, show BOTH as separate figurines. Beautifully sculpted fondant and buttercream, flawless professional cake design, ${styleCue}, hyper-detailed, tack sharp focus, ultra realistic, exquisite craftsmanship, 8k, no text, no lettering, no watermark.`;
}

function buildSummary(s, colors, msg) {
  const bits = [];
  bits.push(`a ${s.tiers > 1 ? s.tiers + "-tier " : ""}${s.shape} cake`);
  if (colors && colors.length) bits.push(`in ${colors.slice(0, 3).map((c) => c.name).join(", ")}`);
  if (s.sponge && s.sponge !== "vanilla") bits.push(`with ${s.sponge === "redvelvet" ? "red velvet" : s.sponge} sponge`);
  if (s.piping && s.piping !== "none") bits.push(`${s.piping} piping`);
  if (s.drip && s.drip !== "none") bits.push(`a ${s.drip === "gold" ? "gold" : s.drip} drip`);
  if (s.decorations && s.decorations.length) bits.push(s.decorations.join(", "));
  if (msg) bits.push(`saying “${msg}”`);
  return "Here's " + bits.join(", ") + ".";
}

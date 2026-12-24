// How shots are grouped. Rules match the shot title; overrides win over rules.
// A shot can sit in several categories (e.g. "Blink logo" is Blink + Logos & Brand).

export const CATEGORIES = ["Blink", "Adopting Bitcoin", "Logos & Brand", "Web", "Mobile", "Print"];
export const MONEY = ["Bitcoin", "Fiat"];

// Categories that also get one page with all their shots together.
// With `whole`, the group is one project: its shots open the group page, not their own.
export const GROUPS = [
  { name: "Blink", slug: "blink", whole: true, site: "https://blink.sv" },
  { name: "Adopting Bitcoin", slug: "adopting-bitcoin", site: "https://adoptingbitcoin.org" },
];

// Shot id → the live site of the project, when there is one. Group sites cover their shots.
const SITES = {
  25248377: "https://travelwithbitcoin.com",
  24728412: "https://bitcoinbeach.com",
  23923506: "https://mostro.network",
  20969068: "https://1ml.com",
  16684311: "https://lnmarkets.com",
  16655924: "https://lnmarkets.com",
  12020955: "https://gaspuchov.sk",
  7775195: "https://rozak.sk",
  6697120: "https://byvaniefim.sk",
  27661530: "https://x.com/FBCEglobal",
  26905671: "https://x.com/SHCompute",
  27449913: "https://www.btcsessions.ca/",
  25551124: "https://www.btcsessions.ca/",
  26520915: "https://x.com/BitcoinCoast_sv",
  25722184: "https://x.com/SchellingP21",
  26527273: "https://x.com/EconomiaBtc",
  24206697: "https://x.com/EconomiaBtc",
  23985161: "https://x.com/EconomiaBtc",
  23349996: "https://x.com/vbtc_club",
  23182344: "https://x.com/BitcoinVicFalls",
  23259244: "https://x.com/BitcoinBerlinSV",
  23087423: "https://x.com/BitcoinBerlinSV",
};

// Shot ids left off the site; their pages show the not-found page.
const HIDDEN = new Set([
  6697120, // ByvanieFim.sk
]);

// New shot id → old shot id of the same project. The old one folds into the new
// one's page, below it, and loses its own page.
const MERGES = {
  26905761: 23621416, // The Standard: logo design (new) ← logo for airbnb for bitcoiners (old)
};

const label = (text, shot) => ({ type: "text", paragraphs: [`${text} · ${shot.posted.slice(-4)}`] });

function mergeShots(shots) {
  const byId = new Map(shots.map((s) => [Number(s.id), s]));
  const folded = new Set(Object.values(MERGES));
  return shots
    .filter((s) => !folded.has(Number(s.id)))
    .map((s) => {
      const old = byId.get(MERGES[s.id]);
      return old ? { ...s, blocks: [label("New", s), ...s.blocks, label("Old", old), ...old.blocks] } : s;
    });
}

// Shot id → its URL path, where the title doesn't shorten well on its own.
const PATH_OVERRIDES = {
  27955308: "blink-send-flow-redesign",
  25162249: "adoptingbitcoin-org-mobile",
  23923506: "mostro-network",
  21704326: "cornhole-print-design",
  16684311: "lnmarkets-brand-guidelines",
  16655924: "lnmarkets-logo",
  6481493: "prefabricated-homes",
  4838052: "crypto-exchange-logo",
};

// Short paths like /logos-2019: the title up to " - ", made URL-safe and unique.
const RESERVED = new Set([...GROUPS.map((g) => g.slug), "shots", "media", "src"]);

function assignPaths(shots) {
  const taken = new Set(RESERVED);
  return shots.map((shot) => {
    const base =
      PATH_OVERRIDES[shot.id] ??
      shot.title
        .split(" - ")[0]
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
    let path = base;
    for (let n = 2; taken.has(path); n++) path = `${base}-${n}`;
    taken.add(path);
    return { ...shot, path };
  });
}

const RULES = {
  Blink: /\bblink\b|receive screen/i,
  "Adopting Bitcoin": /adopting/i,
  "Logos & Brand": /logo|\bloga\b|brand|visual style|mostro/i,
  Web: /\bweb|website|landing page|homepage|title page|development and real estate/i,
  Mobile: /mobile|screen|flow|\bui\b|lnstats/i,
  Print: /poster|flyer|print|banner|brochure|cover|rollup|catalo|presentation/i,
};

const BITCOIN = /bitcoin|bitocin|bicoin|\bbtc|lightning|\bln|sats|blink|nostr|coinos/i;

// Shot id → categories, replacing what the rules found.
const CATEGORY_OVERRIDES = {
  16655924: ["Logos & Brand"], // LNmarkets.com — trading platform logo
};

// Shot id → categories added to what the rules found.
const CATEGORY_EXTRAS = {
  25162249: ["Web"], // AdoptingBitcoin.org — mobile
  23923506: ["Web"], // Mostro.network
};

// Shot id → title shown instead of the Dribbble one.
const TITLE_OVERRIDES = {
  16636327: "Coinos logo exploration",
};

// Shot id → "Bitcoin" | "Fiat", replacing the keyword guess.
const MONEY_OVERRIDES = {
  26905761: "Bitcoin", // The Standard — airbnb for bitcoiners
  25722184: "Bitcoin", // Schelling Point logo
  23087423: "Bitcoin", // Bitcoin Berlín logo redesign
  4838052: "Bitcoin", // Logo for a cryptocurrency exchange
};

// Emoji don't belong in headings, e.g. "✍ Exploration of logo…".
const tidyTitle = (title) =>
  title.replace(/[\p{Extended_Pictographic}\uFE0F]/gu, "").replace(/\s+/g, " ").trim();

function classify(raw) {
  const shot = { ...raw, title: TITLE_OVERRIDES[raw.id] ?? tidyTitle(raw.title) };
  let categories = CATEGORY_OVERRIDES[shot.id];
  if (!categories) {
    categories = CATEGORIES.filter((c) => RULES[c].test(shot.title));
    if (!categories.length) categories = ["Logos & Brand"];
  }
  const extras = CATEGORY_EXTRAS[shot.id] ?? [];
  categories = CATEGORIES.filter((c) => categories.includes(c) || extras.includes(c));
  const money =
    MONEY_OVERRIDES[shot.id] ?? (BITCOIN.test(`${shot.title} ${shot.tags}`) ? "Bitcoin" : "Fiat");
  const group = GROUPS.find((g) => g.site && categories.includes(g.name));
  const site = SITES[shot.id] ?? group?.site;
  const year = (shot.posted || "").slice(-4);
  return { ...shot, categories, money, site, year };
}

// A shot with no content blocks shows its cover instead.
const withBlocks = (shot) => (shot.blocks.length ? shot : { ...shot, blocks: [{ type: "image", src: shot.cover }] });

// Raw scraped shots → what the site shows, in order.
export const loadShots = (raw) =>
  assignPaths(mergeShots(raw.filter((s) => !HIDDEN.has(Number(s.id))).map(withBlocks)).map(classify));

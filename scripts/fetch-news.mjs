// Holt die offiziellen RSS-Feeds und schreibt site/news.json.
// Es werden nur Titel, Kurztext, Datum und Link gespeichert, keine ganzen Artikel.
// Jeder Beitrag bekommt einen Bereich: "at" (Österreich) oder "world" (International).
import { XMLParser } from "fast-xml-parser";
import { writeFile, mkdir } from "node:fs/promises";

// scope:  Standard-Bereich der Quelle, wenn ein Beitrag keine Hinweise liefert
// feeds:  Gruppen von Adressen. Pro Gruppe wird die erste funktionierende genommen.
//         region in einer Gruppe legt den Bereich aller Beiträge dieses Feeds fest.
// drop:   Beiträge, deren Link oder Rubrik hierauf passt, werden verworfen
//         (z. B. deutsche Innenpolitik bei der Tagesschau)
export const SOURCES = [
  {
    id: "orf", name: "ORF", scope: "at", home: "https://orf.at/",
    feeds: [{ urls: ["https://rss.orf.at/news.xml"] }],
  },
  {
    id: "standard", name: "Der Standard", scope: "at", home: "https://www.derstandard.at/",
    feeds: [
      { urls: ["https://www.derstandard.at/rss/international"], region: "world" },
      { urls: ["https://www.derstandard.at/rss/inland"], region: "at" },
      { urls: ["https://www.derstandard.at/rss"] },
    ],
  },
  {
    id: "presse", name: "Die Presse", scope: "at", home: "https://www.diepresse.com/",
    feeds: [
      { urls: ["https://www.diepresse.com/rss/ausland", "https://www.diepresse.com/rss/politik/aussenpolitik"], region: "world" },
      { urls: ["https://www.diepresse.com/rss/inland", "https://www.diepresse.com/rss/politik/innenpolitik"], region: "at" },
      { urls: ["https://www.diepresse.com/rss", "https://www.diepresse.com/rss/home"] },
    ],
  },
  {
    id: "profil", name: "Profil", scope: "at", home: "https://www.profil.at/",
    feeds: [{ urls: ["https://www.profil.at/feed", "https://www.profil.at/rss", "https://www.profil.at/xml/rss"] }],
  },
  {
    id: "falter", name: "Falter", scope: "at", home: "https://www.falter.at/",
    feeds: [{ urls: ["https://www.falter.at/rss", "https://www.falter.at/feed", "https://www.falter.at/rss/falter"] }],
  },
  {
    id: "tagesschau", name: "Tagesschau", scope: "world", home: "https://www.tagesschau.de/",
    feeds: [{ urls: ["https://www.tagesschau.de/ausland/index~rss2.xml", "https://www.tagesschau.de/xml/rss2"] }],
    drop: /tagesschau\.de\/(inland|regional|investigativ\/(ndr|wdr|swr|br|mdr|hr|rbb|sr))\b|^inland$/i,
  },
  {
    id: "dw", name: "Deutsche Welle", scope: "world", home: "https://www.dw.com/de/",
    feeds: [{ urls: ["https://rss.dw.com/xml/rss-de-all", "https://rss.dw.com/rdf/rss-de-all", "https://rss.dw.com/xml/rss-de-news"] }],
  },
  {
    id: "srf", name: "SRF News", scope: "world", home: "https://www.srf.ch/news",
    feeds: [{ urls: ["https://www.srf.ch/news/bnf/rss/1922"], region: "world" }, { urls: ["https://www.srf.ch/news/bnf/rss/1646"] }],
    drop: /srf\.ch\/news\/(schweiz|regional)\b|^(schweiz|regional)$/i,
  },
];

const KEEP_DAYS = 14;
const MAX_ITEMS = 6000;
const OUT = process.env.OUT_FILE || "site/news.json";
const PREVIOUS_URL = process.env.PREVIOUS_URL || ""; // zuletzt veröffentlichte news.json
const UA = "Mozilla/5.0 (compatible; PersonalNewsReader/1.0; RSS)";

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  textNodeName: "#text",
  removeNSPrefix: true,
  processEntities: true,
  htmlEntities: true,
});

async function get(url) {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.8" },
    redirect: "follow",
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const text = (x) => {
  if (x == null) return "";
  if (typeof x === "string" || typeof x === "number") return String(x);
  if (Array.isArray(x)) return text(x[0]);
  return text(x["#text"] ?? "");
};
const ENT = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", shy: "",
  bdquo: "„", ldquo: "“", rdquo: "”", sbquo: "‚", lsquo: "‘", rsquo: "’", laquo: "«", raquo: "»",
  ndash: "–", mdash: "—", hellip: "…", euro: "€", sect: "§", deg: "°", middot: "·",
  auml: "ä", ouml: "ö", uuml: "ü", Auml: "Ä", Ouml: "Ö", Uuml: "Ü", szlig: "ß", eacute: "é",
};
const decode = (s) =>
  s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
    if (e[0] === "#") {
      const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENT[e] ?? ENT[e.toLowerCase()] ?? m;
  });
const clean = (s) =>
  decode(String(s).replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
const short = (s, n = 320) => (s.length > n ? s.slice(0, n).replace(/\s+\S*$/, "") + " …" : s);
const fold = (s) => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss");

function linkOf(entry) {
  for (const l of arr(entry.link)) {
    if (typeof l === "string") return l.trim();
    if (l?.["@href"] && (!l["@rel"] || l["@rel"] === "alternate")) return l["@href"];
    if (l?.["#text"]) return l["#text"].trim();
  }
  if (entry["@about"]) return entry["@about"];
  return text(entry.guid);
}

function dateOf(entry) {
  const raw = text(entry.pubDate || entry.date || entry.published || entry.updated || entry.issued);
  const d = raw ? new Date(raw) : null;
  return d && !isNaN(d) ? d.toISOString() : null;
}

// ---- Bereich erkennen --------------------------------------------------------
const WORLD_URL = /\/(international|ausland|welt|weltgeschehen|europa|eu|usa|amerika|nahost|naher-osten|asien|afrika|ukraine|russland|china|aussenpolitik|world)(\/|-|$)/i;
const AT_URL = /\/(inland|oesterreich|österreich|innenpolitik|wien|bundeslaender|bundesländer|chronik|regional)(\/|-|$)/i;
const WORLD_CAT = /\b(ausland|international|internationales|welt|weltpolitik|europa|eu|usa|nahost|asien|afrika|ukraine|russland|china|aussenpolitik)\b/i;
const AT_CAT = /\b(inland|oesterreich|osterreich|innenpolitik|wien|bundeslander|chronik|niederosterreich|oberosterreich|steiermark|karnten|salzburg|tirol|vorarlberg|burgenland)\b/i;

function regionOf(item, source, feedRegion) {
  if (feedRegion) return feedRegion;
  let path = "";
  try { path = decodeURI(new URL(item.link).pathname); } catch {}
  const cat = fold(item.hints || item.category || "");
  if (WORLD_CAT.test(cat)) return "world";
  if (AT_CAT.test(cat)) return "at";
  if (WORLD_URL.test(path)) return "world";
  if (AT_URL.test(path)) return "at";
  return source.scope;
}

function parseFeed(xml, source, feedRegion) {
  const doc = parser.parse(xml);
  const root = doc.rss?.channel ?? doc.RDF ?? doc.feed ?? doc.channel;
  if (!root) throw new Error("kein RSS/Atom");
  const entries = [...arr(root.item), ...arr(root.entry)];
  return entries
    .map((e) => {
      const title = clean(text(e.title));
      const link = linkOf(e);
      const teaser = short(clean(text(e.description || e.summary || e.subtitle || e.content || "")));
      const cats = arr(e.category).map((c) => c?.["@term"] ?? text(c)).concat(arr(e.subject).map(text), arr(e.oewaCategory).map(text));
      const category = clean(cats.find((c) => c && c.length < 40) || "").split("/").pop();
      const item = { source: source.id, title, link, teaser: teaser === title ? "" : teaser, category, date: dateOf(e) };
      const hints = cats.join(" ");
      if (source.drop && (source.drop.test(link) || source.drop.test(fold(category)))) return null;
      item.region = regionOf({ ...item, hints }, source, feedRegion);
      if (feedRegion) item.fixed = true;
      return item;
    })
    .filter((i) => i && i.title && /^https?:\/\//.test(i.link));
}

async function discover(source) {
  const html = await get(source.home);
  const found = [];
  for (const tag of html.match(/<link\b[^>]*>/gi) || []) {
    if (!/rel=["']?alternate/i.test(tag) || !/(rss|atom)\+xml/i.test(tag)) continue;
    const href = tag.match(/href=["']([^"']+)["']/i)?.[1];
    if (href) found.push(new URL(decode(href), source.home).href);
  }
  return found;
}

async function fetchSource(source) {
  const tried = new Set();
  const errors = [];
  const items = [];
  const tryGroup = async (urls, region) => {
    for (const url of urls) {
      if (tried.has(url)) continue;
      tried.add(url);
      try {
        const got = parseFeed(await get(url), source, region);
        if (got.length) {
          items.push(...got);
          console.log(`  ✓ ${url}: ${got.length}`);
          return true;
        }
        errors.push(`${url}: leer`);
      } catch (e) {
        errors.push(`${url}: ${e.message}`);
      }
    }
    return false;
  };
  let ok = false;
  for (const g of source.feeds) if (await tryGroup(g.urls, g.region)) ok = true;
  if (!ok) {
    try {
      ok = await tryGroup(await discover(source));
    } catch (e) {
      errors.push(`${source.home}: ${e.message}`);
    }
  }
  if (!ok) console.log(`  ✗ ${source.name}: ${errors.join(" | ")}`);
  return { items, ok, error: ok ? null : errors.slice(-3).join(" | ") };
}

async function previousItems() {
  if (!PREVIOUS_URL) return [];
  try {
    const data = JSON.parse(await get(PREVIOUS_URL));
    return Array.isArray(data.items) ? data.items : [];
  } catch (e) {
    console.log(`Vorherige Daten nicht geladen (${e.message}) – starte frisch.`);
    return [];
  }
}

// ---- Wichtigste Themen: Geschichten, über die mehrere Medien berichten --------
const STOP = new Set(("aber alle allem als also auch auf aus bei beim bis damit dann darf das dass dem den denen der des dessen die dies diese diesem diesen dieser doch dort durch eine einem einen einer eines etwa fast für gegen geht gibt habe haben hat hatte hier ihre ihren immer jahr jahre jahren jetzt kann kein keine kommt können mehr mehrere mit muss nach neue neuen nicht noch nun oder ohne schon sehr seit sein seine sich sie sind soll sollen sowie über ueber um und uns unter viel viele vom von vor war waren was weil weiter wenn werden wie wieder will wird wurde wurden zum zur zwei drei heute gestern morgen erste ersten neuer neues laut sagt sagte live ticker news video bilder interview kommentar analyse").split(" ").map(fold));
const tokens = (i) =>
  new Set(
    fold(i.title + " " + (i.teaser || "").slice(0, 160))
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !STOP.has(w) && !/^\d+$/.test(w))
      .map((w) => w.slice(0, 7))
  );

function topics(items, now) {
  const recent = items.filter((i) => now - new Date(i.date) < 36 * 36e5);
  const toks = recent.map(tokens);
  const df = new Map();
  for (const t of toks) for (const w of t) df.set(w, (df.get(w) || 0) + 1);
  const idf = (w) => Math.log((recent.length + 1) / (df.get(w) || 1));
  const weight = toks.map((t) => [...t].reduce((s, w) => s + idf(w), 0));
  const parent = recent.map((_, k) => k);
  const find = (k) => (parent[k] === k ? k : (parent[k] = find(parent[k])));
  for (let a = 0; a < recent.length; a++)
    for (let b = a + 1; b < recent.length; b++) {
      if (recent[a].source === recent[b].source) continue;
      let shared = 0, w = 0;
      for (const x of toks[a]) if (toks[b].has(x)) { shared++; w += idf(x); }
      if (shared >= 2 && w / Math.min(weight[a], weight[b]) >= 0.35) parent[find(a)] = find(b);
    }
  const groups = new Map();
  recent.forEach((i, k) => {
    const r = find(k);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(i);
  });
  const out = { at: [], world: [] };
  for (const g of groups.values()) {
    const srcs = new Set(g.map((i) => i.source));
    if (srcs.size < 3) continue;
    const worldCount = g.filter((i) => i.region === "world").length;
    const region = worldCount * 2 >= g.length ? "world" : "at";
    const lead = [...g].sort((a, b) => (b.teaser ? 1 : 0) - (a.teaser ? 1 : 0) || b.date.localeCompare(a.date))[0];
    const also = [...srcs].filter((s) => s !== lead.source).map((s) => g.find((i) => i.source === s)).map(({ source, link }) => ({ source, link }));
    out[region].push({ ...lead, count: srcs.size, latest: g.map((i) => i.date).sort().pop(), also });
  }
  for (const r of Object.keys(out)) out[r] = out[r].sort((a, b) => b.count - a.count || b.latest.localeCompare(a.latest)).slice(0, 8);
  return out;
}

// ---- Ablauf -------------------------------------------------------------------
const now = new Date();
const status = {};
const fresh = [];
for (const s of SOURCES) {
  console.log(s.name);
  const r = await fetchSource(s);
  status[s.id] = { name: s.name, scope: s.scope, ok: r.ok, count: r.items.length, error: r.error };
  for (const i of r.items) fresh.push({ ...i, seen: now.toISOString() });
}

// Mit älteren Beiträgen zusammenführen, damit die Suche auch frühere Tage findet.
// Ein Bereich aus einem Rubrik-Feed (fixed) hat Vorrang vor einem geschätzten.
const byLink = new Map();
for (const i of await previousItems()) byLink.set(i.link, { ...i, region: i.region || "at" });
for (const i of fresh) {
  const old = byLink.get(i.link);
  const keepOld = old?.fixed && !i.fixed;
  byLink.set(i.link, {
    ...i,
    region: keepOld ? old.region : i.region,
    fixed: i.fixed || old?.fixed || undefined,
    seen: old?.seen ?? i.seen,
    date: i.date ?? old?.date ?? null,
  });
}
const cutoff = now - KEEP_DAYS * 864e5;
const items = [...byLink.values()]
  .map((i) => ({ ...i, date: i.date ?? i.seen }))
  .filter((i) => new Date(i.date) >= cutoff && new Date(i.date) <= now.getTime() + 864e5)
  .sort((a, b) => b.date.localeCompare(a.date))
  .slice(0, MAX_ITEMS);

const top = topics(items, now);
await mkdir(OUT.replace(/\/[^/]+$/, ""), { recursive: true });
await writeFile(OUT, JSON.stringify({ updated: now.toISOString(), sources: status, topics: top, items }));
const n = (r) => items.filter((i) => i.region === r).length;
console.log(`\n${items.length} Beiträge gespeichert (${fresh.length} neu): Österreich ${n("at")}, International ${n("world")}.`);
console.log(`Wichtigste Themen: Österreich ${top.at.length}, International ${top.world.length}.`);
if (!fresh.length) process.exitCode = 1;

// Kindle highlights: reads the "My Clippings.txt" a Kindle keeps in its documents folder (the same
// file calibre reads over USB), groups the clippings by book and turns them into "destaque" notes.
// The file's wording follows the Kindle's language, so the parser looks for keywords in several.
import { S, bookById, call } from "./api.js";
import { hash } from "./util.js";

const KIND = [
  [/highlight|destaque|subrayado|surlignement|markierung|evidenziazione/i, "highlight"],
  [/\bnote\b|\bnota\b|notiz/i, "note"],
  [/bookmark|marcador|signet|lesezeichen|segnalibro/i, "bookmark"],
];
const MONTHS = {
  jan: 1, january: 1, janeiro: 1, enero: 1, janvier: 1,
  feb: 2, february: 2, fevereiro: 2, febrero: 2, fevrier: 2, février: 2,
  mar: 3, march: 3, marco: 3, março: 3, marzo: 3, mars: 3,
  apr: 4, april: 4, abril: 4, avril: 4,
  may: 5, maio: 5, mayo: 5, mai: 5,
  jun: 6, june: 6, junho: 6, junio: 6, juin: 6,
  jul: 7, july: 7, julho: 7, julio: 7, juillet: 7,
  aug: 8, august: 8, agosto: 8, aout: 8, août: 8,
  sep: 9, sept: 9, september: 9, setembro: 9, septiembre: 9, septembre: 9,
  oct: 10, october: 10, outubro: 10, octubre: 10, octobre: 10,
  nov: 11, november: 11, novembro: 11, noviembre: 11, novembre: 11,
  dec: 12, december: 12, dezembro: 12, diciembre: 12, decembre: 12, décembre: 12,
};

function parseDate(s) {
  const words = s.toLowerCase().match(/[a-zà-ü]+|\d+/g) || [];
  let day = null, month = null, year = null;
  for (const w of words) {
    if (/^\d{4}$/.test(w)) year = +w;
    else if (/^\d{1,2}$/.test(w) && day == null) day = +w;
    else if (MONTHS[w] && month == null) month = MONTHS[w];
    if (year && month && day) break;
  }
  if (!year || !month || !day) return "";
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// "Title (Last, First; Other Author)" → { title, authors }
function parseHead(line) {
  const m = line.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
  if (!m) return { title: line.trim(), authors: [] };
  const authors = m[2].split(";").map((a) => a.trim()).filter(Boolean)
    .map((a) => (/^[^,]+,\s*[^,]+$/.test(a) ? a.split(",").map((x) => x.trim()).reverse().join(" ") : a));
  return { title: m[1].trim(), authors };
}

export function parseClippings(raw) {
  const out = [];
  for (const block of raw.replace(/^﻿/, "").replace(/\r/g, "").split(/^=+\s*$/m)) {
    const lines = block.split("\n").map((l) => l.replace(/^﻿/, "")).filter((l, i, a) => i > 0 || l.trim());
    const head = lines.findIndex((l) => l.trim());
    if (head < 0 || lines.length < head + 2) continue;
    const meta = lines[head + 1];
    const kind = (KIND.find(([re]) => re.test(meta)) || [])[1];
    if (!kind || kind === "bookmark") continue;
    const text = lines.slice(head + 2).join("\n").trim();
    if (!text) continue;
    const [locPart = ""] = meta.split("|").filter((p) => /loca|posi|loc\.|empl|pos\./i.test(p));
    const loc = (locPart.match(/(\d+)(?:\s*-\s*(\d+))?/) || []);
    const page = (meta.match(/(?:page|página|pagina|seite|pag\.)\s*(\d+)/i) || [])[1];
    const datePart = meta.split("|").pop();
    out.push({
      ...parseHead(lines[head].trim()),
      kind,
      text,
      page: page ? +page : null,
      locStart: loc[1] ? +loc[1] : null,
      locEnd: loc[2] ? +loc[2] : loc[1] ? +loc[1] : null,
      date: parseDate(datePart),
    });
  }
  return out;
}

const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
// The Kindle often adds a subtitle or an edition note: compare titles on their main part
export const titleKey = (t) => fold(t).replace(/\s*[:(\[].*$/, "").replace(/[^a-z0-9]+/g, " ").trim();
const surname = (a) => fold(a).split(/\s+/).pop() || "";

// Clippings → one entry per book, with highlights merged: a highlight later extended leaves the
// shorter one behind in the file (kept out here), and a note sits on the highlight it ends.
export function groupByBook(clips) {
  const books = new Map();
  for (const c of clips) {
    const key = titleKey(c.title);
    if (!books.has(key)) books.set(key, { key, title: c.title, authors: c.authors, highlights: [], notes: [] });
    books.get(key)[c.kind === "note" ? "notes" : "highlights"].push(c);
  }
  for (const b of books.values()) {
    const hs = b.highlights;
    b.highlights = hs.filter((h) => !hs.some((o) => o !== h && o.text.length > h.text.length && o.text.includes(h.text)));
    const seen = new Set();
    b.highlights = b.highlights.filter((h) => (seen.has(h.text) ? false : seen.add(h.text)));
    for (const n of b.notes) {
      const on = b.highlights.find((h) => h.locStart != null && n.locStart != null && n.locStart >= h.locStart && n.locStart <= h.locEnd);
      if (on) on.note = on.note ? `${on.note}\n${n.text}` : n.text;
      else b.highlights.push({ ...n, onlyNote: true });
    }
    b.highlights.sort((x, y) => (x.locStart ?? 1e9) - (y.locStart ?? 1e9));
    const dates = b.highlights.map((h) => h.date).filter(Boolean).sort();
    b.first = dates[0] || ""; b.last = dates.at(-1) || "";
  }
  return [...books.values()];
}

// A Kindle book that is already on the shelf: the same main title, and the same author surname
// when both sides have one.
export function matchBook(kb) {
  const map = (S.config.kindleMap || {})[kb.key];
  if (map === "skip") return "skip";
  if (map && bookById(map)) return map;
  const sur = kb.authors.map(surname);
  const hit = S.books.find((b) => {
    if (titleKey(b.title) !== kb.key && !titleKey(b.title).startsWith(kb.key) && !kb.key.startsWith(titleKey(b.title))) return false;
    const bs = (b.authors || []).map(surname);
    return !sur.length || !bs.length || bs.some((s) => sur.includes(s));
  });
  return hit ? hit.id : null;
}

// One stable id per highlight, so importing the same file again overwrites instead of adding.
const hlId = (bookKey, h) => `kh-${hash(`${bookKey}|${h.locStart}|${h.text}`).toString(36)}${hash(h.text).toString(36)}`;

// Writes the highlights of every book that has a place on the shelf, and remembers each decision.
export async function saveHighlights(books, decisions) {
  const docs = [];
  const now = Date.now();
  for (const kb of books) {
    const bookId = decisions[kb.key];
    if (!bookId || bookId === "skip") continue;
    for (const h of kb.highlights) {
      docs.push({ path: `notes/${hlId(kb.key, h)}`, data: {
        bookId, type: "destaque", source: "kindle", text: h.onlyNote ? "" : h.text, note: h.onlyNote ? h.text : h.note || "",
        page: h.page, locStart: h.locStart, locEnd: h.locEnd, date: h.date, createdAt: now,
      } });
    }
  }
  const map = { ...(S.config.kindleMap || {}), ...decisions };
  docs.push({ path: "config/kindleMap", data: map });
  for (let i = 0; i < docs.length; i += 400) await call("import", { method: "POST", body: JSON.stringify({ docs: docs.slice(i, i + 400) }) });
  return docs.length - 1;
}

export const highlightsOf = (bookId) =>
  S.notes.filter((n) => n.bookId === bookId && n.type === "destaque").sort((x, y) => (x.locStart ?? 1e9) - (y.locStart ?? 1e9));
export const allHighlights = () => S.notes.filter((n) => n.type === "destaque" && bookById(n.bookId));

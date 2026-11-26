// Every highlight brought from the Kindle in one place: one at random to come back to, a search,
// a filter by book or theme, and the highlights grouped by book in the order they appear in it.
import { S, bookById } from "./api.js";
import { esc, fmtDate, leather } from "./util.js";
import { allHighlights } from "./kindle.js";
import { importKindle } from "./kindle-import.js";

let filter = { q: "", book: "", theme: "" };

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export const highlightHTML = (h, { withBook = false } = {}) => {
  const b = bookById(h.bookId);
  return `<li class="hl">
    ${h.text ? `<blockquote>${esc(h.text).replace(/\n/g, "<br>")}</blockquote>` : ""}
    ${h.note ? `<p class="hl-note"><span>Sua nota</span> ${esc(h.note).replace(/\n/g, "<br>")}</p>` : ""}
    <p class="hl-meta">
      ${withBook ? `<a href="#/livro/${encodeURIComponent(b.id)}">${esc(b.title)}</a>` : ""}
      ${h.page ? `<span>p. ${h.page}</span>` : ""}${h.locStart ? `<span>posição ${h.locStart}</span>` : ""}${h.date ? `<span>${fmtDate(h.date)}</span>` : ""}
    </p>
  </li>`;
};

const howTo = `
  <details class="hl-how">
    <summary>Como pegar o arquivo do Kindle</summary>
    <ol>
      <li>Ligue o Kindle no computador pelo cabo USB.</li>
      <li>No Windows, abra o Kindle no Explorador de Arquivos. No Mac, os modelos antigos aparecem no Finder; os de 2024 em diante precisam de um app gratuito, como o OpenMTP.</li>
      <li>Na pasta <b>documents</b>, copie o arquivo <b>My Clippings.txt</b> para o computador.</li>
      <li>Aqui, toque em Importar do Kindle e escolha o arquivo. Importar de novo só acrescenta os destaques novos.</li>
    </ol>
  </details>`;

export function renderHighlights(view) {
  const all = allHighlights();
  const books = [...new Set(all.map((h) => h.bookId))].map(bookById).sort((a, b) => a.title.localeCompare(b.title, "pt"));
  const themes = [...new Set(books.flatMap((b) => b.tags || []).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt"));

  view.innerHTML = `
    <section class="highlights">
      <div class="hl-head">
        <div><h1>Destaques</h1><p class="tally">${all.length ? `${plural(all.length, "destaque", "destaques")} de ${plural(books.length, "livro", "livros")}` : "Os seus grifos do Kindle aparecem aqui."}</p></div>
        <label class="brass file-btn">Importar do Kindle<input type="file" accept=".txt,text/plain" data-act="kindle" hidden></label>
      </div>
      ${howTo}
      ${all.length ? `
        <figure class="hl-random" aria-live="polite"></figure>
        <div class="hl-tools">
          <input class="find" type="search" placeholder="Procurar nos destaques" value="${esc(filter.q)}" aria-label="Procurar nos destaques">
          <select data-f="book" aria-label="Livro"><option value="">Todos os livros</option>${books.map((b) => `<option value="${esc(b.id)}" ${filter.book === b.id ? "selected" : ""}>${esc(b.title)}</option>`).join("")}</select>
          ${themes.length ? `<select data-f="theme" aria-label="Tema"><option value="">Todos os temas</option>${themes.map((t) => `<option ${filter.theme === t ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>` : ""}
        </div>
        <div class="hl-list"></div>` : ""}
    </section>`;

  view.querySelector('[data-act="kindle"]').onchange = (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (f) importKindle(f, () => renderHighlights(view));
  };
  if (!all.length) return;

  const random = () => {
    const h = all[Math.floor(Math.random() * all.length)];
    const b = bookById(h.bookId);
    view.querySelector(".hl-random").innerHTML = `
      <blockquote>${esc(h.text || h.note).replace(/\n/g, "<br>")}</blockquote>
      <figcaption><a href="#/livro/${encodeURIComponent(b.id)}" style="--c:${leather(b)}">${esc(b.title)}</a>${b.authors?.length ? `, ${esc(b.authors[0])}` : ""}</figcaption>
      <button type="button" class="linkish" data-act="another">Outro destaque</button>`;
  };
  random();

  const list = () => {
    const q = fold(filter.q.trim());
    const shown = all.filter((h) => {
      const b = bookById(h.bookId);
      if (filter.book && h.bookId !== filter.book) return false;
      if (filter.theme && !(b.tags || []).includes(filter.theme)) return false;
      return !q || fold(`${h.text} ${h.note} ${b.title}`).includes(q);
    });
    const byBook = new Map();
    for (const h of shown) { if (!byBook.has(h.bookId)) byBook.set(h.bookId, []); byBook.get(h.bookId).push(h); }
    const order = [...byBook.keys()].map(bookById).sort((a, b) => a.title.localeCompare(b.title, "pt"));
    view.querySelector(".hl-list").innerHTML = order.length ? order.map((b) => {
      const hs = byBook.get(b.id).sort((x, y) => (x.locStart ?? 1e9) - (y.locStart ?? 1e9));
      return `<section class="hl-book" style="--c:${leather(b)}">
        <h2><a href="#/livro/${encodeURIComponent(b.id)}">${esc(b.title)}</a> <small>${hs.length}</small></h2>
        <ol class="hls">${hs.map((h) => highlightHTML(h)).join("")}</ol>
      </section>`;
    }).join("") : `<p class="hint">Nenhum destaque para essa busca.</p>`;
  };
  list();

  view.querySelector(".hl-tools").addEventListener("input", (e) => {
    if (e.target.matches(".find")) filter.q = e.target.value;
    if (e.target.dataset.f) filter[e.target.dataset.f] = e.target.value;
    list();
  });
  view.querySelector(".hl-random").addEventListener("click", (e) => { if (e.target.closest('[data-act="another"]')) random(); });
}

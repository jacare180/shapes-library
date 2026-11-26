// Importing a Kindle's "My Clippings.txt": books already on the shelf take their highlights at once;
// every other book comes up as a card to sort, one at a time: read, reading, want to read, or not saved.
import { S, refresh, call } from "./api.js";
import { esc, rid, fmtDate, MODERN, LEATHER, hash, look, inkOn, reducedMotion } from "./util.js";
import { parseClippings, groupByBook, matchBook, saveHighlights } from "./kindle.js";
import { open } from "./forms.js";

const CHOICES = [
  ["skip", "Não salvar"],
  ["quero", "Quero ler"],
  ["lendo", "Lendo agora"],
  ["lido", "Lido"],
];

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const cardColor = (key) => { const p = look() === "moderno" ? MODERN : LEATHER; return p[hash(key) % p.length]; };

export async function importKindle(file, onDone) {
  let books;
  try {
    books = groupByBook(parseClippings(await file.text())).filter((b) => b.highlights.length);
  } catch {
    books = [];
  }
  if (!books.length) {
    open(`<h2>Importar do Kindle</h2><p class="hint">Não encontrei destaques neste arquivo. Confira se é o "My Clippings.txt" da pasta documents do Kindle.</p>`);
    return;
  }
  const decisions = {};
  const queue = [];
  for (const kb of books) {
    const m = matchBook(kb);
    if (m) decisions[kb.key] = m;
    else queue.push(kb);
  }
  const known = books.filter((b) => decisions[b.key] && decisions[b.key] !== "skip");
  const total = books.reduce((n, b) => n + b.highlights.length, 0);
  const m = open(`
    <h2>Importar do Kindle</h2>
    <div class="triage" aria-live="polite">
      <p>Encontrei ${plural(total, "destaque", "destaques")} em ${plural(books.length, "livro", "livros")}.</p>
      <p class="hint">${known.length ? `${plural(known.length, "livro já está", "livros já estão")} na estante e ${known.length === 1 ? "recebe" : "recebem"} os destaques direto.` : ""}
        ${queue.length ? `Agora decida onde ${queue.length === 1 ? "fica o livro novo" : `ficam os ${queue.length} livros novos`}.` : ""}</p>
      <div class="actions"><button type="button" class="brass" data-start>${queue.length ? "Começar" : "Guardar destaques"}</button></div>
    </div>`);
  const box = m.querySelector(".triage");
  const created = [];
  let i = 0;

  const finish = async () => {
    box.innerHTML = `<p class="hint">Guardando…</p>`;
    try {
      await createBooks(created, decisions);
      const n = await saveHighlights(books, decisions);
      await refresh();
      const kept = Object.values(decisions).filter((d) => d !== "skip");
      box.innerHTML = `
        <p>${plural(n, "destaque guardado", "destaques guardados")} em ${plural(new Set(kept).size, "livro", "livros")}.</p>
        ${created.length ? `<p class="hint">${plural(created.length, "livro novo entrou", "livros novos entraram")} na estante.</p>` : ""}
        <div class="actions"><a class="brass" href="#/destaques" data-close>Ver destaques</a></div>`;
      box.querySelector("[data-close]").onclick = () => m.close();
      onDone?.();
    } catch {
      box.innerHTML = `<p class="hint">Não consegui guardar. Confira a conexão e importe de novo: nada é duplicado.</p>`;
    }
  };

  const shelfOptions = () => S.books.slice().sort((a, b) => a.title.localeCompare(b.title, "pt"))
    .map((b) => `<option value="${esc(b.id)}">${esc(b.title)}</option>`).join("");

  const showCard = () => {
    if (i >= queue.length) return finish();
    const kb = queue[i];
    const h = kb.highlights[0];
    box.innerHTML = `
      <p class="t-count">Livro ${i + 1} de ${queue.length}</p>
      <article class="t-card" style="--c:${cardColor(kb.key)};--t:${inkOn(cardColor(kb.key))}" tabindex="-1">
        <div class="t-cover"><span>${esc(kb.title.split(":")[0])}</span></div>
        <div class="t-body">
          <h3>${esc(kb.title)}</h3>
          <p class="by">${esc(kb.authors.join(", ")) || "Autor desconhecido"}</p>
          <p class="t-stats">${plural(kb.highlights.length, "destaque", "destaques")}${kb.first ? `, de ${fmtDate(kb.first)}${kb.last !== kb.first ? ` a ${fmtDate(kb.last)}` : ""}` : ""}</p>
          <blockquote>${esc((h.text || h.note).slice(0, 220))}${(h.text || h.note).length > 220 ? "…" : ""}</blockquote>
        </div>
      </article>
      <div class="t-actions">${CHOICES.map(([k, v]) => `<button type="button" data-to="${k}" class="${k === "skip" ? "" : "brass"}">${v}</button>`).join("")}</div>
      <details class="t-same"><summary>Já está na estante com outro nome?</summary>
        <div class="t-pick"><select aria-label="Livro da estante">${shelfOptions()}</select><button type="button" data-same>Usar este</button></div>
      </details>
      ${i ? `<button type="button" class="linkish" data-back>Voltar ao livro anterior</button>` : ""}`;
    const card = box.querySelector(".t-card");
    card.focus({ preventScroll: true });
    swipe(card, (dir) => decide(dir > 0 ? "lido" : "skip", dir));
  };

  // the card leaves the way it was sent: left when not saved, right for a shelf
  const fly = async (dir) => {
    const card = box.querySelector(".t-card");
    if (!card || reducedMotion()) return;
    await card.animate([{ transform: card.style.transform || "none", opacity: 1 }, { transform: `translateX(${dir * 140}%) rotate(${dir * 14}deg)`, opacity: 0 }],
      { duration: 260, easing: "ease-in", fill: "forwards" }).finished;
  };

  const decide = async (to, dir = to === "skip" ? -1 : 1) => {
    const kb = queue[i];
    if (to === "skip") decisions[kb.key] = "skip";
    else if (to.startsWith("book:")) decisions[kb.key] = to.slice(5);
    else { const id = rid(); created.push({ id, kb, status: to }); decisions[kb.key] = id; }
    await fly(dir);
    i++;
    showCard();
  };

  box.addEventListener("click", (e) => {
    const t = e.target.closest("button");
    if (!t) return;
    if (t.matches("[data-start]")) return queue.length ? showCard() : finish();
    if (t.dataset.to) return decide(t.dataset.to);
    if (t.matches("[data-same]")) return decide(`book:${box.querySelector(".t-pick select").value}`);
    if (t.matches("[data-back]")) {
      i--;
      const kb = queue[i];
      const at = created.findIndex((c) => c.kb === kb);
      if (at >= 0) created.splice(at, 1);
      delete decisions[kb.key];
      showCard();
    }
  });
  box.addEventListener("keydown", (e) => {
    if (!box.querySelector(".t-card") || e.target.matches("select")) return;
    if (e.key === "ArrowLeft") { e.preventDefault(); decide("skip"); }
    if (e.key === "ArrowRight") { e.preventDefault(); decide("lido"); }
  });
}

// Drag a card sideways: past a third of its width it goes (right: read, left: not saved).
function swipe(card, go) {
  card.addEventListener("pointerdown", (e) => {
    if (e.button > 0) return;
    const x0 = e.clientX;
    let dx = 0;
    const move = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      dx = ev.clientX - x0;
      card.style.transform = `translateX(${dx}px) rotate(${dx / 20}deg)`;
      card.dataset.lean = dx > 40 ? "right" : dx < -40 ? "left" : "";
    };
    const up = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      document.removeEventListener("pointercancel", up);
      if (Math.abs(dx) > card.offsetWidth / 3) go(Math.sign(dx));
      else { card.style.transform = ""; card.dataset.lean = ""; }
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
    document.addEventListener("pointercancel", up);
  });
}

// New books from the Kindle, with the reading dates its highlights suggest.
async function createBooks(created, decisions) {
  if (!created.length) return;
  const now = Date.now();
  const docs = [];
  created.forEach(({ id, kb, status }, n) => {
    const [main, ...rest] = kb.title.split(":");
    docs.push({ path: `books/${id}`, data: {
      title: main.trim(), subtitle: rest.join(":").trim(), authors: kb.authors, year: null, pages: null, genre: "", kind: "nao-ficcao",
      tags: [], cover: "", color: "", source: "kindle", createdAt: now + n,
    } });
    docs.push({ path: `reads/${rid()}`, data: {
      bookId: id, status, page: 0, pct: status === "lido" ? 100 : null, ratings: {}, overall: null, review: "", createdAt: now + n,
      start: status === "quero" ? "" : kb.first, end: status === "lido" ? kb.last : "",
    } });
    decisions[kb.key] = id;
  });
  await call("import", { method: "POST", body: JSON.stringify({ docs }) });
}

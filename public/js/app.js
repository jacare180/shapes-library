import { S, getKey, setKey, takeKeyFromUrl, loadCache, refresh, bookById, currentRead, newRead, write, moveNotesToFields } from "./api.js";
import { $, $$, esc, toast, applyLook, look } from "./util.js";
import { renderShelves, fillShelves, showView, wireReorder, isReordering } from "./shelf.js";
import { openBook, closeBook, relayout } from "./book-open.js";
import { fillSpread, clearSpread, redrawIfIdle } from "./book-page.js";
import { newBookDialog, editBookDialog, catalogDialog } from "./forms.js";
import { renderGoals } from "./goals.js";
import { renderSettings } from "./settings.js";
import { renderHighlights } from "./highlights.js";

const view = $("#view");
const layer = $("#book-layer");
let filter = "";
let openId = null;
let busy = false;

// ---------- the door: asks for the library key once per device ----------
function door(msg = "") {
  $(".top").hidden = true;
  view.innerHTML = `
    <section class="door">
      <div class="door-plaque">
        <p class="small">Biblioteca particular</p>
        <h1>ShapeX Library</h1>
        <form>
          <label>Chave <input name="k" type="password" autocomplete="current-password" required autofocus></label>
          <button class="brass" type="submit">Entrar</button>
        </form>
        ${msg ? `<p class="door-msg">${esc(msg)}</p>` : ""}
      </div>
    </section>`;
  $("form", view).onsubmit = (e) => {
    e.preventDefault();
    setKey(e.target.k.value.trim());
    start();
  };
}

async function start() {
  if (!getKey()) return door();
  loadCache();
  try {
    await refresh();
  } catch (e) {
    if (e.status === 401) { setKey(""); return door("Essa chave não abre esta biblioteca."); }
    if (e.status === 503) return door("A biblioteca ainda não tem chave configurada no servidor (KEY_OWNER).");
    if (!S.loaded) return door("Não consegui falar com a biblioteca. Confira a conexão.");
    toast("Sem conexão: mostrando a última cópia salva.", "bad");
  }
  // the look chosen on another device wins over this device's memory
  if (S.config.ui?.look && S.config.ui.look !== look()) applyLook(S.config.ui.look);
  $(".top").hidden = false;
  route();
  // one time: "Por que ler" and "Conexões" notes from the Notion import become fields of the book
  moveNotesToFields().then((n) => { if (n && $(".shelves", view)) fillShelves(view, filter); }).catch(() => {});
}

// ---------- routes: #/  #/livro/<id>  #/destaques  #/metas  #/ajustes ----------
function route() {
  const [, page = "", id] = location.hash.split("/");
  $$("[data-nav]").forEach((a) => a.classList.toggle("on", a.dataset.nav === (page === "livro" || !page ? "estante" : page)));
  if (page === "metas") { shut(); return renderGoals(view); }
  if (page === "destaques") { shut(); return renderHighlights(view); }
  if (page === "ajustes") { shut(); return renderSettings(view); }
  if (!$(".shelves", view)) renderShelves(view, filter);
  else fillShelves(view, filter);
  if (page === "livro" && id) show(decodeURIComponent(id));
  else shut();
}

// What the open book's buttons do.
const handlers = (id) => ({
  onClose: () => { location.hash = "#/"; },
  onIdea: (code) => {
    // close the book onto the shelf of that idea
    filter = `#${code}`;
    showView(view, "ideias", filter);
    location.hash = "#/";
  },
  onEdit: (bid) => editBookDialog(bid, () => { redrawIfIdle(); fillShelves(view, filter); }),
  onCatalog: (bid) => catalogDialog(bid, async (data) => {
    // a % typed before the page count was known becomes a page now
    const r = currentRead(bid);
    if (data.pages && r?.pct && !(r.page > 0)) await write("update", `reads/${r.id}`, { page: Math.round((r.pct * data.pages) / 100) }).catch(() => {});
    redrawIfIdle(); fillShelves(view, filter);
  }),
  onDeleted: () => { toast("Livro retirado da estante."); location.hash = "#/"; },
});

async function show(id) {
  if (openId === id || busy) return;
  const book = bookById(id);
  if (!book) { location.hash = "#/"; return; }
  busy = true;
  openId = id;
  if (!currentRead(id)) await newRead(id).catch(() => {});
  document.body.classList.add("reading");
  await openBook(layer, book, spineOf(id), (spread) => fillSpread(spread, id, handlers(id)));
  busy = false;
  // the address changed while the book was opening (Esc, back button): follow it now
  if (location.hash !== `#/livro/${encodeURIComponent(id)}`) route();
}

async function shut() {
  if (!openId || busy) return;
  busy = true;
  clearSpread();
  const id = openId;
  openId = null;
  if ($(".shelves", view)) fillShelves(view, filter);
  const spine = spineOf(id);
  if (spine) spine.classList.add("out");
  await closeBook(layer, spine);
  document.body.classList.remove("reading");
  busy = false;
  if (location.hash.startsWith("#/livro/")) route(); // another book was asked for while this one closed
}

// A book with two themes stands twice on the theme shelf: it opens from, and goes back to, the copy
// that was clicked (by position, since the shelves redraw in between).
let clicked = { id: null, n: 0 };
const spinesOf = (id) => [...view.querySelectorAll(`.spine[data-id="${CSS.escape(id)}"]`)];
const spineOf = (id) => { const all = spinesOf(id); return all[clicked.id === id ? clicked.n : 0] || all[0]; };

// ---------- events ----------
view.addEventListener("click", (e) => {
  const spine = e.target.closest(".spine[data-id]");
  if (spine && !e.target.closest(".goals") && !isReordering(spine)) { clicked = { id: spine.dataset.id, n: spinesOf(spine.dataset.id).indexOf(spine) }; location.hash = `#/livro/${encodeURIComponent(spine.dataset.id)}`; return; }
  const add = e.target.closest("[data-add]");
  if (add) newBookDialog(add.dataset.add, () => fillShelves(view, filter));
});
view.addEventListener("input", (e) => {
  if (!e.target.matches(".shelf-head .find")) return; // the highlights page has a search box of its own
  filter = e.target.value;
  fillShelves(view, filter);
});
layer.addEventListener("click", (e) => { if (e.target.matches(".dim, .stage")) location.hash = "#/"; });
addEventListener("keydown", (e) => { if (e.key === "Escape" && openId && !$("#modal").open) location.hash = "#/"; });
$("#add-book").onclick = () => newBookDialog("quero", () => { if ($(".shelves", view)) fillShelves(view, filter); });
addEventListener("hashchange", route);
wireReorder(view);

// Coming back to the app (or to the tab) picks up what was changed on the other device.
let last = 0;
async function resync() {
  if (!getKey() || Date.now() - last < 10_000) return;
  last = Date.now();
  try {
    await refresh();
    if (S.config.ui?.look && S.config.ui.look !== look()) applyLook(S.config.ui.look);
    if ($(".shelves", view)) fillShelves(view, filter);
    redrawIfIdle();
  } catch { /* offline: keep the copy on screen */ }
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") resync(); });
addEventListener("focus", resync);

// An open book follows the window: a phone turned or a window resized re-places the spread.
let resizeTimer = 0;
addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (!openId || busy) return;
    const spread = layer.querySelector(".spread");
    if (!relayout(layer) || !spread) return;
    // one page or two: rewrite the pages on a fresh element, so no listener is added twice
    const fresh = spread.cloneNode(false);
    spread.replaceWith(fresh);
    fillSpread(fresh, openId, handlers(openId));
  }, 150);
});

takeKeyFromUrl();
start();

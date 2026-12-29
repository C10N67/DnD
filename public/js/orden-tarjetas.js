/* Reordenar las tarjetas de los jugadores arrastrándolas. Los sitios no se
   mueven: la tarjeta va de uno a otro y las demás se corren para hacerle hueco. */
import { clamp } from "./util.js";

const CONTROLS = "button, input, select, textarea, a, label, summary, [data-act], .detail";
const HOLD = 300;   // con el dedo hay que mantener: el gesto corto es desplazar la página

export function moveTo(ids, from, to) {
  const out = ids.slice();
  out.splice(to, 0, ...out.splice(from, 1));
  return out;
}

function scrollerOf(node) {
  for (let n = node; n && n !== document.body; n = n.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight) return n;
  }
  return document.scrollingElement;
}

/* ctx.drop(ids) recibe el orden nuevo; ctx.done() avisa de que ya se puede
   volver a pintar. Mientras busy() sea cierto, la mesa no se repinta. */
export function sortCards(host, ctx) {
  let drag = null;

  const lift = () => {
    const d = drag, cards = [...host.querySelectorAll(".card.sortable")];
    clearTimeout(d.timer);
    d.at = d.from = cards.indexOf(d.card);
    if (d.from < 0 || cards.length < 2) return stop();
    const base = host.getBoundingClientRect();
    d.cards = cards;
    d.slots = cards.map(c => { const r = c.getBoundingClientRect(); return { x: r.left - base.left, y: r.top - base.top }; });
    d.grab = { x: d.x - base.left - d.slots[d.from].x, y: d.y - base.top - d.slots[d.from].y };
    d.scroller = scrollerOf(host);
    d.lifted = true;
    host.classList.add("sorting");
    d.card.classList.add("lifted");
    getSelection().removeAllRanges();
    d.frame = requestAnimationFrame(follow);
  };

  const shift = (card, a, b) => { card.style.transform = a === b ? "" : `translate(${b.x - a.x}px, ${b.y - a.y}px)`; };

  /* Cada fotograma y no cada movimiento: con el puntero quieto en el borde,
     la página se sigue desplazando */
  function follow() {
    const d = drag;
    if (!d || !d.lifted) return;
    d.frame = requestAnimationFrame(follow);
    const root = d.scroller === document.scrollingElement, view = d.scroller.getBoundingClientRect();
    const top = root ? 0 : view.top, bottom = root ? innerHeight : view.bottom;
    const push = d.y < top + 60 ? -10 : d.y > bottom - 60 ? 10 : 0;
    if (push) d.scroller.scrollTop += push;
    const base = host.getBoundingClientRect(), xs = d.slots.map(s => s.x), ys = d.slots.map(s => s.y);
    const pos = {
      x: clamp(d.x - base.left - d.grab.x, Math.min(...xs) - 30, Math.max(...xs) + 30),
      y: clamp(d.y - base.top - d.grab.y, Math.min(...ys) - 30, Math.max(...ys) + 30)
    };
    shift(d.card, d.slots[d.from], pos);
    const far = d.slots.map(s => Math.hypot(s.x - pos.x, s.y - pos.y)), at = far.indexOf(Math.min(...far));
    if (at === d.at) return;
    d.at = at;
    const seat = moveTo(d.cards.map((_, i) => i), d.from, at);
    d.cards.forEach((c, i) => { if (i !== d.from) shift(c, d.slots[i], d.slots[seat.indexOf(i)]); });
  }

  function stop(keep = false) {
    const d = drag;
    if (!d) return;
    drag = null;
    clearTimeout(d.timer);
    cancelAnimationFrame(d.frame);
    removeEventListener("pointermove", move); removeEventListener("pointerup", up);
    removeEventListener("pointercancel", cancel); removeEventListener("blur", cancel); removeEventListener("keydown", esca, true);
    if (!d.lifted) return;
    const seen = d.card.getBoundingClientRect(), id = d.card.dataset.id;
    host.classList.remove("sorting");
    d.card.classList.remove("lifted");
    for (const c of d.cards) c.style.transform = "";
    if (keep && d.at !== d.from) ctx.drop(moveTo(d.cards.map(c => c.dataset.id), d.from, d.at));
    ctx.done();
    /* Desde donde se soltó hasta su sitio */
    const card = [...host.querySelectorAll(".card.sortable")].find(c => c.dataset.id === id);
    if (!card || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const now = card.getBoundingClientRect();
    card.animate([{ transform: `translate(${seen.left - now.left}px, ${seen.top - now.top}px)` }, { transform: "none" }], { duration: 180, easing: "ease-out" });
  }

  function move(e) {
    if (e.pointerId !== drag.pointer) return;
    const far = Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0);
    drag.x = e.clientX; drag.y = e.clientY;
    if (drag.lifted) return;
    if (drag.touch) { if (far > 10) stop(); } else if (far > 6) lift();
  }
  const up = e => { if (e.pointerId === drag.pointer) stop(true); };
  const cancel = () => stop();
  const esca = e => { if (e.key === "Escape" && drag.lifted) { e.preventDefault(); e.stopPropagation(); stop(); } };

  host.addEventListener("pointerdown", e => {
    const card = e.target.closest(".card.sortable");
    if (!card || drag || e.button || e.target.closest(CONTROLS)) return;
    const touch = e.pointerType === "touch";
    drag = { card, touch, pointer: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY };
    if (touch) drag.timer = setTimeout(lift, HOLD);
    addEventListener("pointermove", move); addEventListener("pointerup", up);
    addEventListener("pointercancel", cancel); addEventListener("blur", cancel); addEventListener("keydown", esca, true);
  });
  /* Ya levantada, el dedo mueve la tarjeta y no la página */
  host.addEventListener("touchmove", e => { if (drag && drag.lifted && e.cancelable) e.preventDefault(); }, { passive: false });
  host.addEventListener("contextmenu", e => { if (drag && drag.touch) e.preventDefault(); });
  host.addEventListener("dragstart", e => { if (e.target.closest(".card.sortable")) e.preventDefault(); });   // el retrato es una imagen
  return { busy: () => !!(drag && drag.lifted) };
}

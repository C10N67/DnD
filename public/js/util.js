/* Piezas pequeñas que usan todas las vistas. */

import { altImage } from "./conjuntos.js";
export const $ = (sel, root = document) => root.querySelector(sel);
import { icon } from "./icons.js";
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const esc = (s = "") => String(s).replace(/[&<>"']/g, m =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[m]));

export const lines = (s = "") => String(s).split("\n").map(x => x.trim()).filter(Boolean);
export const sign = n => (n >= 0 ? "+" : "") + n;
export const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
export const pct = c => clamp(Math.round((c.hp / Math.max(1, c.maxHp)) * 100), 0, 100);

/* «Goblin 10» es G10, no G1: con muchas criaturas iguales, el número es lo
   que las distingue en el mapa. */
export const initials = n => {
  /* Solo las palabras que empiezan por letra o cifra: «Brisa (ejemplo)» es «B» */
  const words = (n || "?").trim().split(/\s+/).filter(w => /^[\p{L}\d]/u.test(w));
  if (!words.length) return "?";
  const last = words[words.length - 1];
  if (words.length > 1 && /^\d+$/.test(last)) return ((words[0][0] || "") + last).toUpperCase();
  return words.slice(0, 2).map(w => w[0] || "").join("").toUpperCase() || "?";
};

export const hpTone = p => (p <= 0 ? "out" : p < 25 ? "bad" : p < 55 ? "warn" : "ok");

/* ---------- Movimiento ----------
   Quien pide menos movimiento en su sistema no lo recibe: ni en CSS ni en lo
   que se anima desde aquí o desde el lienzo del mapa. */
export const reducedMotion = () =>
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/* La barra de vida lleva su identificador para que, al repintarse, se deslice
   desde donde estaba en vez de saltar. */
/* La vida temporal, en una insignia junto a la vida, como la CA temporal */
export const hpExtra = c => c && c.tempHp > 0 ? ` <i class="hp-extra" title="Puntos de golpe temporales">+${c.tempHp}</i>` : "";
export const hpBar = (id, p) =>
  `<div class="bar"><i class="${hpTone(p)}" data-bar="${esc(id)}" data-p="${p}" style="width:${p}%"></i></div>`;

/* Las vistas se repintan enteras a cada cambio, así que una transición de
   CSS no tiene de dónde partir. Se recuerda el último valor de cada barra y se
   anima desde ahí; la tarjeta que la contiene destella en rojo si ha perdido
   vida y en verde si la ha recuperado. Con «silent» solo se apunta el valor:
   al volver a una pestaña, lo que cambió mientras no se miraba ya no es noticia. */
const lastBars = new Map();
export function tweenBars(root, scope = "", silent = false) {
  if (!root) return;
  const still = silent || reducedMotion();
  const moved = [];
  root.querySelectorAll("[data-bar]").forEach(bar => {
    const key = scope + bar.dataset.bar;
    const to = Number(bar.dataset.p);
    const from = lastBars.get(key);
    lastBars.set(key, to);
    if (still || from === undefined || from === to) return;
    bar.style.transition = "none";
    bar.style.width = from + "%";
    moved.push([bar, from, to]);
  });
  if (moved.length) {
    /* Un solo reflujo para todas las barras en vez de uno por ficha */
    void root.offsetWidth;
    for (const [bar, from, to] of moved) {
      bar.style.transition = "";
      bar.style.width = to + "%";
      const card = bar.closest("[data-flash]");
      if (card) card.classList.add(to < from ? "hurt" : "healed");
    }
  }
  /* Los números de vida cuentan hasta el nuevo valor, y la diferencia salta
     por encima: «−7» en rojo, «+5» en verde. */
  root.querySelectorAll("[data-num]").forEach(node => {
    const key = scope + "#" + node.dataset.num;
    const to = Number(node.textContent);
    const from = lastBars.get(key);
    lastBars.set(key, to);
    if (still || from === undefined || from === to || !Number.isFinite(to)) return;
    floatText(node, (to < from ? "−" : "+") + Math.abs(to - from), to < from ? "hurt" : "heal");
    countTo(node, from, to);
  });
}

/* Un número que corre desde donde estaba hasta el nuevo, deprisa al
   principio y frenando al final. Si la vista se repinta a medias, el nodo
   viejo deja de estar en la página y se para solo. */
function countTo(node, from, to, dur = 650) {
  const t0 = performance.now();
  const step = now => {
    if (!node.isConnected) return;
    const k = Math.min(1, (now - t0) / dur);
    node.textContent = String(Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))));
    if (k < 1) requestAnimationFrame(step);
  };
  node.textContent = String(from);
  requestAnimationFrame(step);
}

/* Un texto que sale de un elemento y sube mientras se apaga. Va colgado del
   body, no del elemento: la vista se repinta entera y se lo llevaría. */
export function floatText(node, text, tone = "hurt") {
  if (!node || reducedMotion() || document.hidden) return;
  const r = node.getBoundingClientRect();
  if (!r.width) return;
  const f = document.createElement("b");
  f.className = "vfx-float " + tone;
  f.setAttribute("aria-hidden", "true");
  f.textContent = text;
  f.style.left = (r.left + r.width / 2) + "px";
  f.style.top = (r.top - r.height * 0.25) + "px";   // sale por encima del número, sin taparlo
  overlayHost().appendChild(f);
  setTimeout(() => f.remove(), 1300);
}

export function el(html, doc = typeof document !== "undefined" ? document : null) {
  const t = doc.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

/* Pintar solo si cambia: lo pintado se apunta en el propio nodo, no en un
   atributo (duplicaría el HTML entero en el DOM). La clave dice qué vista es:
   pintar otra cosa encima invalida lo anterior, así que al volver a una vista
   con el mismo HTML de antes se repinta en vez de darla por puesta. Quien
   pinte por su cuenta (un mapa, unos dados) lo olvida con forgetPaintedHTML,
   y lo que se añade al final pasa por appendHTML para que lo apuntado siga
   siendo lo que hay en pantalla. */
const fieldKey = (host) => {
  const doc = (host && host.ownerDocument) || (typeof document !== "undefined" ? document : null);
  const active = doc && doc.activeElement;
  if (!active || typeof active.tagName !== "string") return null;
  const tag = active.tagName.toUpperCase();
  if (tag !== "INPUT" && tag !== "TEXTAREA") return null;
  if (!host.contains || !host.contains(active)) return null;
  const scope = active.closest && active.closest("[data-id]");
  const attr = name => active.getAttribute ? active.getAttribute(name) : null;
  const has = name => active.hasAttribute ? active.hasAttribute(name) : !!(active.dataset && name === "data-amount" && "amount" in active.dataset);
  let start = null, end = null;
  try { start = active.selectionStart; end = active.selectionEnd; } catch {}
  return {
    tag, id: active.id || "", name: attr("name") || "",
    amount: has("data-amount"),
    scopeId: scope ? (scope.dataset && scope.dataset.id ? scope.dataset.id : (scope.getAttribute ? scope.getAttribute("data-id") || "" : "")) : "",
    value: active.value,
    sel: typeof start === "number" && typeof end === "number" ? [start, end] : null
  };
};
const sameField = (host, keep) => {
  if (!host.querySelectorAll) return null;
  for (const f of host.querySelectorAll("input, textarea")) {
    if (String(f.tagName || "").toUpperCase() !== keep.tag) continue;
    if (keep.id) { if (f.id === keep.id) return f; continue; }
    if (keep.name) { if (f.getAttribute && f.getAttribute("name") === keep.name) return f; continue; }
    if (!keep.amount) continue;
    const isAmount = f.hasAttribute ? f.hasAttribute("data-amount") : !!(f.dataset && "amount" in f.dataset);
    if (!isAmount) continue;
    const scope = f.closest && f.closest("[data-id]");
    const sid = scope ? (scope.dataset && scope.dataset.id ? scope.dataset.id : (scope.getAttribute ? scope.getAttribute("data-id") || "" : "")) : "";
    if (sid === keep.scopeId) return f;
  }
  return null;
};
function restoreField(host, keep) {
  const f = sameField(host, keep);
  if (!f) return;
  try { f.value = keep.value; } catch {}
  try { f.focus({ preventScroll: true }); } catch { try { f.focus(); } catch {} }
  if (keep.sel && typeof f.setSelectionRange === "function") {
    try { f.setSelectionRange(keep.sel[0], keep.sel[1]); } catch {}
  }
}
export function paintHTML(host, html, key = "", before = null) {
  if (host._paintedKey === key && host._paintedHTML === html) return false;
  /* Lo que se está escribiendo (vida en una tarjeta, una nota) no se pierde
     aunque un cambio de estado repinte la vista entera. */
  const keep = fieldKey(host);
  if (before) before();
  host.innerHTML = html;
  host._paintedKey = key;
  host._paintedHTML = html;
  if (keep) restoreField(host, keep);
  return true;
}
export function appendHTML(host, html) {
  host.insertAdjacentHTML("beforeend", html);
  host._paintedHTML = (host._paintedHTML || "") + html;
}
export function forgetPaintedHTML(host) {
  if (!host) return;
  host._paintedKey = undefined;
  host._paintedHTML = undefined;
}
export const paintedHTML = host => host._paintedHTML;

/* Delegación de eventos: un solo escuchador por raíz. */
/* Con el mapa a pantalla completa las ventanas cuelgan del tablero, y sus
   clics subirían también a la vista de debajo: una pestaña de la forja
   cambiaba la del DM. Lo que pasa en una ventana se queda en ella. */
const WINDOWS = ".modal-back, .builder-back, .tome-back, .forja, .tour";
export function on(root, event, selector, handler) {
  root.addEventListener(event, e => {
    const target = e.target.closest(selector);
    if (!target || !root.contains(target)) return;
    const win = target.closest(WINDOWS);
    if (win && win !== root && root.contains(win)) return;
    handler(e, target);
  });
}

/* Doble pulsación sobre lo mismo, con ratón o con el dedo. No se usa el
   «dblclick» del navegador: en algunas tabletas no llega, y entre un toque y
   otro la pantalla se ha podido repintar. */
export const DOUBLE_TAP = 350;
export function doubleTap(ms = DOUBLE_TAP) {
  let last = null, at = -Infinity;
  return (id, now = performance.now()) => {
    const twice = id === last && now - at <= ms;
    last = twice ? null : id;
    at = now;
    return twice;
  };
}

/* ---------- Avisos ---------- */
/* Solo se pinta el subárbol a pantalla completa: lo flotante cuelga de él. */
export function overlayHost(doc = typeof document !== "undefined" ? document : null) {
  if (!doc) return null;
  const fs = doc.fullscreenElement || doc.webkitFullscreenElement;
  /* Nunca el documento entero: el traductor observa el body. */
  return fs && fs !== doc.documentElement ? fs : doc.body;
}

export const OVERLAY_SELECTOR = [
  ".modal-back", ".toasts", ".drawer", ".builder-back", ".tour", ".tour-invite",
  ".shelf", ".tome-back", ".forja", ".token-pop", ".vfx-layer", ".vfx-banner",
  ".vfx-float", ".net-lost", ".vfx-hero", ".vfx-ko", ".dice3d", ".dice3d-result", ".fs-notice", ".voice"
].join(", ");
const hasClass = (node, name) => !!(node && node.classList && node.classList.contains
  ? node.classList.contains(name)
  : node && typeof node.className === "string" && node.className.split(/\s+/).includes(name));
const noticeHome = new WeakMap();
export function reparentOverlays(doc = typeof document !== "undefined" ? document : null) {
  if (!doc || !doc.querySelectorAll) return 0;
  const host = overlayHost(doc);
  if (!host) return 0;
  const nodes = [...doc.querySelectorAll(OVERLAY_SELECTOR)];
  let moved = 0;
  for (const node of nodes) {
    if (nodes.some(other => other !== node && other.contains && other.contains(node))) continue;
    if (hasClass(node, "docked")) continue;      // el bestiario acoplado tiene su columna
    /* La estantería se queda en el body, no entra en el tablero. */
    const target = hasClass(node, "shelf") ? doc.body : host;
    if (!target || node === target || node.parentNode === target) continue;
    const focus = doc.activeElement && node.contains && node.contains(doc.activeElement)
      ? doc.activeElement : null;
    if ((hasClass(node, "fs-notice") || hasClass(node, "voice")) && target !== doc.body && !noticeHome.has(node))
      noticeHome.set(node, { parent: node.parentNode, next: node.nextSibling || null });
    const home = (hasClass(node, "fs-notice") || hasClass(node, "voice")) && target === doc.body ? noticeHome.get(node) : null;
    /* Sin casa apuntada ya están en su sitio: al body no van. */
    if ((hasClass(node, "fs-notice") || hasClass(node, "voice")) && target === doc.body && !home) continue;
    if (home && home.parent && home.parent !== node) {
      if (home.next && home.next.parentNode === home.parent) home.parent.insertBefore(node, home.next);
      else home.parent.appendChild(node);
      noticeHome.delete(node);
    } else {
      target.appendChild(node);
    }
    if (focus && focus.focus) focus.focus();
    moved++;
  }
  return moved;
}

/* Antes de vaciar un panel: si no, innerHTML destruye lo mudado dentro. */
export function rescueOverlays(container, doc = typeof document !== "undefined" ? document : null) {
  if (!container || !doc || !container.querySelectorAll) return 0;
  let moved = 0;
  const wanted = OVERLAY_SELECTOR.split(", ").map(x => x.slice(1));
  for (const node of [...container.querySelectorAll(OVERLAY_SELECTOR)]) {
    if (node === container || !wanted.some(c => hasClass(node, c))) continue;
    const home = noticeHome.get(node);
    const dest = home && home.parent && !container.contains(home.parent) ? home.parent : doc.body;
    if (!dest || node.parentNode === dest) continue;
    if (home && dest === home.parent && home.next && home.next.parentNode === dest)
      dest.insertBefore(node, home.next);
    else dest.appendChild(node);
    /* Rescatado aún a pantalla completa, la casa se guarda hasta salir. */
    const stillFs = doc.fullscreenElement || doc.webkitFullscreenElement;
    if (dest !== container && !(stillFs && home && dest === home.parent)) noticeHome.delete(node);
    moved++;
  }
  return moved;
}

const trapStacks = new WeakMap();
export function trapFocus(container, doc = typeof document !== "undefined" ? document : null) {
  if (!container || !doc || !doc.addEventListener) return () => {};
  const focusables = () => [...container.querySelectorAll(
    "button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])")]
    .filter(n => !n.hidden && n.offsetParent !== null || n === doc.activeElement);
  const stack = trapStacks.get(doc) || [];
  trapStacks.set(doc, stack);
  const entry = {};
  const onKey = e => {
    if (e.key !== "Tab") return;
    /* Solo manda la ventana de encima; la de debajo espera. */
    if (stack[stack.length - 1] !== entry) return;
    const list = focusables();
    if (!list.length) { e.preventDefault(); return; }
    const first = list[0], last = list[list.length - 1];
    if (e.shiftKey && (doc.activeElement === first || !container.contains(doc.activeElement))) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && (doc.activeElement === last || !container.contains(doc.activeElement))) {
      e.preventDefault(); first.focus();
    }
  };
  stack.push(entry);
  doc.addEventListener("keydown", onKey, true);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const i = stack.indexOf(entry);
    if (i >= 0) stack.splice(i, 1);
    doc.removeEventListener("keydown", onKey, true);
  };
}

/* Espacio e Intro son del botón solo en ventanas, en el de pantalla
   completa o si el foco se ve (llegó con el teclado, no con un clic). */
export function keepsSpaceEnter(target, doc = typeof document !== "undefined" ? document : null, clicked = null) {
  if (doc && doc.querySelectorAll) {
    const open = [...doc.querySelectorAll(".modal-back, [aria-modal='true'], .forja, .tour, .token-pop")]
      .some(n => !(n.classList && n.classList.contains("closing"))
        && !(n.closest && n.closest(".closing")));
    if (open) return true;
  }
  if (!target || !target.closest) return false;
  if (target.closest(".modal-back, [aria-modal='true'], .board-full, .forja, .tour, .token-pop")) return true;
  const el = target.closest(
    "button, a[href], summary, label, [role='button'], [role='tab'], [contenteditable]:not([contenteditable='false'])");
  /* Tras una tecla, :focus-visible ya no distingue clic de teclado. */
  if (el && clicked && el === clicked) return false;
  try { return !!(el && el.matches && el.matches(":focus-visible")); }
  catch { return false; }
}
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("fullscreenchange", () => reparentOverlays());
  document.addEventListener("webkitfullscreenchange", () => reparentOverlays());
}
let toastHost = null;
/* action: { label, run }, un botón dentro del aviso */
export function toast(message, tone = "", action = null) {
  if (!toastHost) toastHost = el('<div class="toasts" role="status" aria-live="polite"></div>');
  overlayHost().appendChild(toastHost);
  const node = el(`<div class="toast ${tone}">${esc(message)}</div>`);
  toastHost.appendChild(node);
  const leave = () => { node.classList.add("out"); setTimeout(() => node.remove(), 300); };
  if (action) {
    const b = el(`<button type="button" class="btn sm">${esc(action.label)}</button>`);
    b.addEventListener("click", () => { leave(); action.run(); }, { once: true });
    node.appendChild(b);
  }
  /* Una explicación larga necesita más tiempo para leerse; un botón, para llegar a él */
  setTimeout(leave, Math.max(action ? 10000 : 3200, String(message).length * 60));
}

/* ---------- Ventanas ---------- */
const modalStacks = new WeakMap();
const modalStack = doc => {
  let stack = modalStacks.get(doc);
  if (!stack) { stack = []; modalStacks.set(doc, stack); }
  return stack;
};
export function modal({ title, body, actions = [], wide = false, cls = "", onOpen, onClose, doc = typeof document !== "undefined" ? document : null }) {
  const back = el(`
    <div class="modal-back">
      <div class="modal ${wide ? "wide" : ""} ${cls}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <header><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Cerrar">${icon("close")}</button></header>
        <div class="modal-body"></div>
        <footer></footer>
      </div>
    </div>`, doc);
  const bodyHost = back.querySelector(".modal-body");
  if (typeof body === "string") bodyHost.innerHTML = body; else bodyHost.appendChild(body);

  const foot = back.querySelector("footer");
  const stack = modalStack(doc);
  const entry = { back };
  const opener = doc ? doc.activeElement : null;
  /* Se va con un fundido corto; mientras tanto ya no recibe clics. */
  let closed = false, finished = false;
  let releaseTrap = () => {};
  const focusNode = node => {
    if (!node || typeof node.focus !== "function") return;
    try { node.focus({ preventScroll: true }); } catch { try { node.focus(); } catch {} }
  };
  const restoreFocus = () => {
    const active = doc ? doc.activeElement : null;
    if (active && active !== doc.body && !(back.contains && back.contains(active))) return;
    const insideClosing = !!(opener && opener.closest && opener.closest(".closing"));
    if (opener && opener !== doc.body && opener.isConnected !== false && !insideClosing) return focusNode(opener);
    const top = stack[stack.length - 1];
    if (!top || !top.back) return;
    const target = (top.back.querySelector && (top.back.querySelector("input, textarea, select, button") || top.back.querySelector("[data-close]"))) || null;
    focusNode(target);
  };
  const finish = () => {
    if (finished) return;
    finished = true;
    if (typeof back.remove === "function") back.remove();
    else if (back.parentNode && typeof back.parentNode.removeChild === "function") back.parentNode.removeChild(back);
    restoreFocus();
  };
  const close = () => {
    if (closed) return;
    closed = true;
    const i = stack.indexOf(entry);
    if (i >= 0) stack.splice(i, 1);
    releaseTrap();
    if (doc) doc.removeEventListener("keydown", onKey);
    try {
      if (onClose) onClose();
    } finally {
      if (reducedMotion()) finish();
      else {
        back.classList.add("closing");
        setTimeout(finish, 140);
      }
    }
  };
  actions.forEach(a => {
    const b = el(`<button class="btn ${a.tone || ""}">${esc(a.label)}</button>`, doc);
    b.addEventListener("click", () => { if (a.run && a.run(bodyHost) === false) return; close(); });
    foot.appendChild(b);
  });
  back.querySelector("[data-close]").addEventListener("click", close);
  back.addEventListener("mousedown", e => { if (e.target === back) close(); });
  const onKey = e => {
    if (e.key !== "Escape") return;
    if (stack[stack.length - 1] !== entry) return;
    close();
  };
  if (doc) doc.addEventListener("keydown", onKey);

  stack.push(entry);
  overlayHost(doc).appendChild(back);
  releaseTrap = trapFocus(back, doc);
  const first = bodyHost.querySelector("input, textarea, select, button")
    || back.querySelector("footer button, [data-close]");
  if (first) first.focus();
  if (onOpen) onOpen(bodyHost, close);
  return { close, body: bodyHost };
}

export function confirmBox(message, { danger = true, okLabel = "Sí, adelante", doc = typeof document !== "undefined" ? document : null } = {}) {
  return new Promise(resolve => {
    let done = false;
    const finish = value => { if (done) return; done = true; resolve(value); };
    modal({
      title: "Confirmar",
      body: `<p class="prose">${esc(message)}</p>`,
      doc,
      actions: [
        { label: "Cancelar", run: () => finish(false) },
        { label: okLabel, tone: danger ? "danger" : "primary", run: () => finish(true) }
      ],
      onClose: () => finish(false)
    });
  });
}

/* ---------- Imágenes ---------- */
/* Reduce la imagen antes de subirla: un retrato de 4 MB no aporta nada a 96 px. */
export function shrinkImage(file, maxSide) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
      const canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = h;
      canvas.getContext("2d").drawImage(img, 0, 0, w, h);
      canvas.toBlob(blob => blob ? resolve({ blob, w, h, fullW: img.width, fullH: img.height }) : reject(new Error("No se pudo procesar la imagen")),
        "image/webp", 0.86);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("No se pudo leer la imagen")); };
    img.src = url;
  });
}

/* Las imágenes van por ruta relativa: Mesa puede vivir en una subcarpeta
   (GitHub Pages la sirve en /DnD/). En la versión de prueba, la que se acaba
   de subir en esta pestaña se enseña directamente desde memoria. Los retratos
   del bestiario de serie no se suben: vienen con la aplicación
   («bestiario/goblin-head.svg») y se piden tal cual. */
const localImages = new Map();
export const registerLocalImage = (id, url) => localImages.set(id, url);
/* La misma regla que safeRef en schema.js: codificar por segmentos sin tocar
   los %XX que ya vengan, y ningún segmento de puntos, codificado o no. */
const MAX_REF = 1100;
const safeImgRef = v => {
  const s = String(v ?? "");
  if (!s || s.length > MAX_REF || /["<>`\\:\u0000-\u001f\u007f]/.test(s)) return "";
  const out = [];
  for (const seg of s.split("/")) {
    if (!seg || /^(?:\.|%2e){1,2}$/i.test(seg)) return "";
    try {
      out.push(seg.split(/(%[0-9A-Fa-f]{2})/g).map(part =>
        /^%[0-9A-Fa-f]{2}$/.test(part) ? part
          : encodeURIComponent(part).replace(/[!'()*]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase())
      ).join(""));
    } catch { return ""; }
  }
  const ref = out.join("/");
  return ref.length <= MAX_REF ? ref : "";
};
/* Una escena en 3D para un hueco sin imagen (tools/creador). Está quieta; se
   mueve solo mientras se señala con el ratón o el teclado el botón que la lleva,
   o un hueco .scene-live, y nunca dos a la vez: una animación abierta ocupa todos
   sus fotogramas en memoria. Si no carga, el hueco se queda limpio */
const sceneURL = (name, still) => `art/creador/muestras/${name}${still ? "-fija" : ""}.webp`;
const wantsLoop = () => matchMedia("(min-width: 761px) and (min-height: 561px)").matches && !reducedMotion() && !(navigator.connection || {}).saveData;
export const sceneHTML = name => `<img class="scene" data-scene="${name}" src="${sceneURL(name, true)}" alt="">`;
let live = null;   // la que se mueve
export function restScene() {
  if (live) live.src = sceneURL(live.dataset.scene, true);
  live = null;
}
function wakeScene(target) {
  const host = target.closest && target.closest("button, .scene-live"), img = host && host.querySelector(".scene");
  if (img === live) return;
  restScene();
  if (!img || img.hidden || !wantsLoop()) return;
  live = img;
  const loop = new Image();
  loop.onload = () => { if (live === img) img.src = loop.src; };
  loop.src = sceneURL(img.dataset.scene);
}
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("pointerover", e => { if (e.pointerType === "mouse") wakeScene(e.target); });
  document.addEventListener("pointerout", e => { if (!e.relatedTarget) restScene(); });
  document.addEventListener("focusin", e => { if (e.target.matches(":focus-visible")) wakeScene(e.target); });
  document.addEventListener("focusout", restScene);
  document.addEventListener("error", e => { if (e.target.dataset && e.target.dataset.scene) e.target.hidden = true; }, true);
}

export const imgURL = id => {
  if (!id) return "";
  const local = localImages.get(id);
  if (local) return local;
  const ref = safeImgRef(id);
  if (!ref) return "";
  return ref.includes("/") ? altImage(ref) : "img/" + ref;
};

/* ---------- Fechas ---------- */
export const hhmm = ts => new Date(ts).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });

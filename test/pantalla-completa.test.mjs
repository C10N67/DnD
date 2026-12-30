import test from "node:test";
import assert from "node:assert/strict";
import { fullscreenSupported, fullscreenElement, toggleFullscreen, fullscreenButton }
  from "../public/js/fullscreen.js";
import { readFileSync } from "node:fs";
import { on, overlayHost, reparentOverlays, rescueOverlays, trapFocus, OVERLAY_SELECTOR, keepsSpaceEnter, paintHTML, appendHTML, forgetPaintedHTML, modal, confirmBox } from "../public/js/util.js";

function fakeDoc(extra = {}) {
  const listeners = new Map();
  return {
    fullscreenElement: null,
    addEventListener(name, fn) { listeners.set(name, [...(listeners.get(name) || []), fn]); },
    removeEventListener(name, fn) { listeners.set(name, (listeners.get(name) || []).filter(f => f !== fn)); },
    fire(name) { (listeners.get(name) || []).slice().forEach(fn => fn()); },
    listeners,
    createElement() {
      return {
        attrs: {}, isConnected: true, title: "", innerHTML: "", className: "", type: "",
        setAttribute(k, v) { this.attrs[k] = v; },
        addEventListener(name, fn) { this["on" + name] = fn; },
        click() { this.onclick && this.onclick(); }
      };
    },
    ...extra
  };
}
const board = (doc, extra = {}) => ({ ownerDocument: doc, requestFullscreen() {}, ...extra });

test("se puede donde hay método, y no donde no lo hay (Safari de iPhone)", () => {
  const doc = fakeDoc();
  assert.equal(fullscreenSupported(board(doc), doc), true);
  assert.equal(fullscreenSupported({ ownerDocument: doc }, doc), false);
  assert.equal(fullscreenSupported(board(doc, { requestFullscreen: undefined, webkitRequestFullscreen() {} }), doc), true);
  assert.equal(fullscreenSupported(null, doc), false);
  assert.equal(fullscreenSupported(board(doc), null), false);
});

test("si el documento la tiene prohibida, no se puede aunque haya método", () => {
  const doc = fakeDoc({ fullscreenEnabled: false });
  assert.equal(fullscreenSupported(board(doc), doc), false);
  const docWebkit = fakeDoc({ webkitFullscreenEnabled: false });
  assert.equal(fullscreenSupported(board(docWebkit), docWebkit), false);
});

test("entrar pide sobre el tablero y salir sale del documento", async () => {
  const doc = fakeDoc();
  let asked = 0, left = 0;
  const el = board(doc, { requestFullscreen() { asked++; doc.fullscreenElement = el; } });
  doc.exitFullscreen = () => { left++; doc.fullscreenElement = null; };
  assert.equal(await toggleFullscreen(el, doc), true);
  assert.equal(asked, 1);
  assert.equal(fullscreenElement(doc), el);
  assert.equal(await toggleFullscreen(el, doc), true);
  assert.equal(left, 1);
  assert.equal(fullscreenElement(doc), null);
});

test("con los nombres viejos de Safari también entra y sale", async () => {
  const doc = fakeDoc();
  const el = board(doc, {
    requestFullscreen: undefined,
    webkitRequestFullscreen() { doc.webkitFullscreenElement = el; }
  });
  doc.webkitExitFullscreen = () => { doc.webkitFullscreenElement = null; };
  assert.equal(await toggleFullscreen(el, doc), true);
  assert.equal(fullscreenElement(doc), el);
  assert.equal(await toggleFullscreen(el, doc), true);
  assert.equal(fullscreenElement(doc), null);
});

test("si el navegador dice que no, no lanza y devuelve false", async () => {
  const doc = fakeDoc();
  const el = board(doc, { requestFullscreen() { return Promise.reject(new Error("no")); } });
  assert.equal(await toggleFullscreen(el, doc), false);
  const el2 = board(doc, { requestFullscreen() { throw new Error("no"); } });
  assert.equal(await toggleFullscreen(el2, doc), false);
  assert.equal(await toggleFullscreen(null, doc), false);
});

test("sin pantalla completa no hay botón que enseñar", () => {
  const doc = fakeDoc();
  assert.equal(fullscreenButton({ ownerDocument: doc }), null);
});

test("el botón cambia de texto e icono al entrar y al salir, y avisa", async () => {
  const doc = fakeDoc();
  const el = board(doc, { requestFullscreen() { doc.fullscreenElement = el; doc.fire("fullscreenchange"); } });
  doc.exitFullscreen = () => { doc.fullscreenElement = null; doc.fire("fullscreenchange"); };
  const seen = [];
  const btn = fullscreenButton(el, { onChange: on => seen.push(on) });
  assert.equal(btn.title, "Pantalla completa");
  assert.equal(btn.attrs["aria-pressed"], "false");
  btn.click();
  await new Promise(r => setImmediate(r));
  assert.equal(btn.title, "Salir de pantalla completa");
  assert.equal(btn.attrs["aria-label"], "Salir de pantalla completa");
  assert.equal(btn.attrs["aria-pressed"], "true");
  btn.click();
  await new Promise(r => setImmediate(r));
  assert.equal(btn.title, "Pantalla completa");
  assert.deepEqual(seen, [true, false]);
});

test("un botón ya fuera de la página deja de escuchar", () => {
  const doc = fakeDoc();
  const el = board(doc);
  const btn = fullscreenButton(el, {});
  btn.isConnected = false;
  doc.fire("fullscreenchange");
  assert.equal((doc.listeners.get("fullscreenchange") || []).length, 0);
  assert.equal((doc.listeners.get("webkitfullscreenchange") || []).length, 0);
});


test("lo flotante cuelga del tablero a pantalla completa, y del body si no", () => {
  const body = { name: "body" }, boardEl = { name: "board" }, html = { name: "html" };
  assert.equal(overlayHost({ body, documentElement: html, fullscreenElement: null }), body);
  assert.equal(overlayHost({ body, documentElement: html, fullscreenElement: boardEl }), boardEl);
  assert.equal(overlayHost({ body, documentElement: html, webkitFullscreenElement: boardEl }), boardEl);
  assert.equal(overlayHost({ body, documentElement: html, fullscreenElement: html }), body);
  assert.equal(overlayHost(null), null);
});

test("menú de ficha, efectos y dados usan ese anfitrión, no el body a pelo", () => {
  const src = name => readFileSync(new URL("../public/js/" + name, import.meta.url), "utf8");
  assert.match(src("dm.js"), /overlayHost\(\)\.appendChild\(node\)/);
  assert.match(src("efectos.js"), /const parent = overlayHost\(\)/);
  assert.match(src("efectos.js"), /overlayHost\(\)\.appendChild\(node\)/);
  assert.doesNotMatch(src("efectos.js"), /document\.body\.appendChild/);
  assert.match(src("dice3d.js"), /overlayHost\(\)\.append\(canvas, label\)/);
  assert.match(src("dice3d.js"), /parent\.append\(canvas, label\)/);
  assert.doesNotMatch(src("dice3d.js"), /document\.body\.append/);
});

test("al salir de la página, el botón deja de escuchar sin esperar al cambio", () => {
  let notify = null, disconnected = false;
  class FakeMO {
    constructor(fn) { notify = fn; }
    observe() {}
    disconnect() { disconnected = true; }
  }
  const doc = fakeDoc({ body: {}, defaultView: { MutationObserver: FakeMO } });
  const btn = fullscreenButton(board(doc), {});
  btn.isConnected = true;
  notify();
  assert.equal((doc.listeners.get("fullscreenchange") || []).length, 1);
  btn.isConnected = false;
  notify();
  assert.equal((doc.listeners.get("fullscreenchange") || []).length, 0);
  assert.equal((doc.listeners.get("webkitfullscreenchange") || []).length, 0);
  assert.equal(disconnected, true);
});

test("el doble toque no entra y sale: la segunda petición espera fuera", async () => {
  const doc = fakeDoc();
  let asked = 0, release;
  const el = board(doc, {
    requestFullscreen() { asked++; return new Promise(r => { release = r; }); }
  });
  const first = toggleFullscreen(el, doc);
  assert.equal(await toggleFullscreen(el, doc), false);
  assert.equal(asked, 1);
  release();
  assert.equal(await first, true);
  doc.fullscreenElement = el;
  doc.exitFullscreen = () => { doc.fullscreenElement = null; doc.fire("fullscreenchange"); };
  assert.equal(await toggleFullscreen(el, doc), true);
});

test("ningún flotante se cuelga del body a pelo: todo pasa por overlayHost", () => {
  const src = name => readFileSync(new URL("../public/js/" + name, import.meta.url), "utf8");
  /* Solo descargas y audio de voz pueden colgar del body. */
  const allowed = {
    "chars-io.js": 1, "forja.js": 1, "voice.js": 1
  };
  for (const name of ["dm.js", "creador.js", "tour.js", "library.js", "forja.js",
                      "retratos.js", "efectos.js", "dice3d.js", "util.js",
                      "chars-io.js", "gridfit.js", "voice.js"]) {
    const hits = (src(name).match(/document\.body\.append/g) || []).length;
    assert.equal(hits, allowed[name] || 0, name + " cuelga " + hits + " cosas del body");
  }
  for (const name of ["creador.js", "tour.js", "library.js", "forja.js", "retratos.js"])
    assert.match(src(name), /overlayHost\(\)\.appendChild/, name + " usa overlayHost");
});

test("al entrar y salir, lo ya abierto se muda con el tablero", () => {
  const mk = name => ({
    name, parentNode: null,
    contains: n => n === name + "-focus",
    appendChild(n) { n.parentNode = this; }
  });
  const body = mk("body"), boardEl = mk("board"), html = mk("html");
  const modal = mk("modal"), dice = mk("dice");
  modal.parentNode = body; dice.parentNode = body;
  let focused = 0;
  const focusEl = { focus() { focused++; } };
  modal.contains = n => n === focusEl;
  const doc = {
    body, documentElement: html, fullscreenElement: boardEl, activeElement: focusEl,
    querySelectorAll: sel => sel === OVERLAY_SELECTOR ? [modal, dice] : []
  };
  assert.equal(reparentOverlays(doc), 2);
  assert.equal(modal.parentNode, boardEl);
  assert.equal(dice.parentNode, boardEl);
  assert.equal(focused, 1);
  doc.fullscreenElement = null;
  assert.equal(reparentOverlays(doc), 2);
  assert.equal(modal.parentNode, body);
  assert.equal(reparentOverlays(doc), 0);
  assert.equal(reparentOverlays(null), 0);
});

test("Espacio e Intro pasan turno salvo ventana, pantalla completa o foco visible", () => {
  const nodo = ({ dentro = [], focoVisible = false } = {}) => {
    const n = {
      closest: sel => dentro.some(d => sel.includes(d)) ? n : null,
      matches: sel => sel === ":focus-visible" && focoVisible
    };
    return n;
  };
  assert.equal(keepsSpaceEnter(nodo({ dentro: ["button"] })), false,
    "botón recién clicado: Espacio pasa turno, no repite el daño");
  assert.equal(keepsSpaceEnter(nodo({ dentro: ["button"], focoVisible: true })), true,
    "botón alcanzado con el teclado: Espacio lo activa");
  assert.equal(keepsSpaceEnter(nodo({ dentro: [".modal-back", "button"] })), true);
  assert.equal(keepsSpaceEnter(nodo({ dentro: ["[aria-modal='true']", "button"] })), true);
  assert.equal(keepsSpaceEnter(nodo({ dentro: [".board-full", "button"] })), true,
    "el botón de pantalla completa se activa con el teclado");
  for (const dentro of [[".forja", "button"], [".tour", "button"], [".token-pop", "button"]])
    assert.equal(keepsSpaceEnter(nodo({ dentro })), true, dentro[0]);
  const conModal = { querySelectorAll: () => [{}] };
  assert.equal(keepsSpaceEnter(nodo(), conModal), true, "con una ventana abierta no se pasa turno");
  assert.equal(keepsSpaceEnter(nodo(), { querySelectorAll: () => [] }), false);
  const cerrando = { querySelectorAll: () => [{ classList: { contains: c => c === "closing" } }] };
  assert.equal(keepsSpaceEnter(nodo(), cerrando), false, "una ventana cerrándose ya no bloquea");
  const clicado = nodo({ dentro: ["button"], focoVisible: true });
  assert.equal(keepsSpaceEnter(clicado, null, clicado), false,
    "segundo Espacio tras clicar: pasa turno aunque el foco ya se vea");
  assert.equal(keepsSpaceEnter(clicado, null, nodo({ dentro: ["button"] })), true);
  assert.equal(keepsSpaceEnter(nodo()), false);
  assert.equal(keepsSpaceEnter(null), false);
  assert.equal(keepsSpaceEnter({}), false);
  const dm = readFileSync(new URL("../public/js/dm.js", import.meta.url), "utf8");
  assert.match(dm, /!keepsSpaceEnter\(e\.target, document, clicked\)/);
  assert.match(dm, /session\(\)\.combat\.on\) \{ e\.preventDefault\(\); if \(!e\.repeat\) step\(1\); \}/,
    "sin combate la tecla no se traga y mantenerla no pasa turnos en cadena");
  const sw = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
  assert.doesNotMatch(sw, /"mesa-2\.26\.[0-2]"/, "la caché sube tras el 2.26.2 de la sincronización");
});

test("cerrar una ventana con el ratón devuelve el foco sin bloquear Espacio; con Tab sí lo conserva", () => {
  const dmSrc = readFileSync(new URL("../public/js/dm.js", import.meta.url), "utf8");
  const start = dmSrc.indexOf("function bindKeys() {");
  const end = dmSrc.indexOf("\n}\n", start);
  assert.ok(start >= 0 && end > start, "dm.js define bindKeys");
  const source = dmSrc.slice(start, end + 2);
  const makeButton = (doc, name) => ({
    name, focusVisible: true,
    focus() { doc.activeElement = this; doc.fire("focusin", { target: this }); },
    closest(sel) { return sel.includes("button") ? this : null; },
    matches(sel) { return sel === ":focus-visible" && this.focusVisible; }
  });
  const setup = () => {
    const listeners = new Map();
    const doc = {
      activeElement: null, modals: [],
      addEventListener(type, fn) { listeners.set(type, [...(listeners.get(type) || []), fn]); },
      fire(type, ev) { for (const fn of [...(listeners.get(type) || [])]) fn(ev); },
      querySelectorAll(sel) { return sel.includes(".modal-back") ? doc.modals : []; }
    };
    let steps = 0;
    const bindKeys = new Function(
      "document", "keepsSpaceEnter", "doc", "session", "step", "mapView",
      "toggleCombat", "toggleDrawer", "newCharacter", "op", "toast",
      source + "\nreturn bindKeys;"
    )(doc, keepsSpaceEnter, () => ({}), () => ({ combat: { on: true } }),
      () => { steps++; }, null, () => {}, () => {}, () => {}, () => {}, () => {});
    bindKeys();
    const key = (target, k) => {
      const ev = { key: k, target, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false,
        prevented: false, preventDefault() { this.prevented = true; } };
      doc.fire("keydown", ev);
      return ev;
    };
    return { doc, key, steps: () => steps };
  };

  /* Ratón: abre Descansar, cierra con la X y el foco vuelve al botón */
  const mouse = setup();
  const opener = makeButton(mouse.doc, "Descansar");
  const close = makeButton(mouse.doc, "Cerrar");
  mouse.doc.activeElement = opener;
  mouse.doc.fire("pointerdown", { target: opener });
  opener.focus();
  mouse.doc.modals = [{ classList: { contains: () => false } }];
  close.focus();
  mouse.doc.fire("pointerdown", { target: close });
  close.focus();
  mouse.doc.modals = [];
  opener.focus();
  const space = mouse.key(opener, " ");
  assert.equal(mouse.steps(), 1, "el foco devuelto tras cerrar con el ratón no se come el Espacio");
  assert.equal(space.prevented, true);

  /* Teclado: tras Tab, el botón enfocado sí conserva Espacio e Intro */
  const keyboard = setup();
  const before = makeButton(keyboard.doc, "Antes");
  const focused = makeButton(keyboard.doc, "Después");
  keyboard.doc.fire("pointerdown", { target: before });
  before.focus();
  keyboard.key(before, "Tab");
  focused.focus();
  const tabSpace = keyboard.key(focused, " ");
  assert.equal(keyboard.steps(), 0, "un botón alcanzado con Tab conserva el Espacio");
  assert.equal(tabSpace.prevented, false);
});

test("los avisos se mudan al tablero y vuelven a su sitio; la estantería no entra", () => {
  const mk = (name, cls = "") => ({
    name, className: cls, parentNode: null, nextSibling: null, children: [],
    classList: { contains: c => cls.split(" ").includes(c) },
    contains(n) { return this.children.includes(n); },
    appendChild(n) { n.parentNode = this; this.children.push(n); },
    insertBefore(n, ref) { n.parentNode = this; this.children.splice(this.children.indexOf(ref), 0, n); }
  });
  const body = mk("body"), boardEl = mk("board"), html = mk("html"), shell = mk("shell");
  const notice = mk("notice", "fs-notice"), sibling = mk("sibling"), shelf = mk("shelf", "shelf");
  shell.children = [notice, sibling]; notice.parentNode = shell; notice.nextSibling = sibling;
  shelf.parentNode = boardEl; boardEl.children = [shelf];
  const doc = {
    body, documentElement: html, fullscreenElement: boardEl, activeElement: null,
    querySelectorAll: sel => sel === OVERLAY_SELECTOR ? [notice, shelf] : []
  };
  reparentOverlays(doc);
  assert.equal(notice.parentNode, boardEl);
  assert.equal(shelf.parentNode, body);
  doc.fullscreenElement = null;
  reparentOverlays(doc);
  assert.equal(notice.parentNode, shell);
  assert.equal(shell.children[0], notice);
  const src = name => readFileSync(new URL("../public/js/" + name, import.meta.url), "utf8");
  assert.match(src("player.js"), /fs-notices fs-notice/);
  assert.match(src("player.js"), /handout-btn hidden fs-notice/);
});

test("un flotante dentro de otro no se aplana al mudarse", () => {
  const mk = name => ({
    name, className: "", parentNode: null, children: [],
    classList: { contains: () => false },
    contains(n) { return this.children.includes(n); },
    appendChild(n) { n.parentNode = this; this.children.push(n); }
  });
  const body = mk("body"), boardEl = mk("board"), html = mk("html");
  const outer = mk("outer"), inner = mk("inner");
  outer.children = [inner]; inner.parentNode = outer; outer.parentNode = body;
  const doc = {
    body, documentElement: html, fullscreenElement: boardEl, activeElement: null,
    querySelectorAll: () => [outer, inner]
  };
  assert.equal(reparentOverlays(doc), 1);
  assert.equal(outer.parentNode, boardEl);
  assert.equal(inner.parentNode, outer);
});

test("el botón no echa a otro elemento de pantalla completa", async () => {
  const doc = fakeDoc();
  const other = { name: "other" };
  doc.fullscreenElement = other;
  let left = 0;
  doc.exitFullscreen = () => { left++; };
  assert.equal(await toggleFullscreen(board(doc), doc), false);
  assert.equal(left, 0);
  assert.equal(doc.fullscreenElement, other);
});

test("reconstruir el panel no destruye los avisos mudados dentro", () => {
  const mk = (name, cls = "") => ({
    name, className: cls, parentNode: null, children: [], nextSibling: null,
    classList: { contains: c => cls.split(" ").includes(c) },
    contains(n) { return n === this || this.children.some(c => c === n || c.contains(n)); },
    appendChild(n) { n.parentNode = this; this.children.push(n); },
    insertBefore(n, ref) { n.parentNode = this; this.children.splice(this.children.indexOf(ref), 0, n); },
    querySelectorAll() { return this.children.flatMap(c => [c, ...c.querySelectorAll()]); }
  });
  const body = mk("body"), shell = mk("shell"), pane = mk("pane"), boardEl = mk("board");
  const notice = mk("notice", "fs-notice"), voice = mk("voice", "voice"), modal = mk("modal", "modal-back");
  shell.appendChild(notice); shell.appendChild(voice); body.appendChild(shell); body.appendChild(pane);
  pane.appendChild(boardEl);
  const doc = { body, documentElement: mk("html"), fullscreenElement: boardEl, activeElement: null,
    querySelectorAll: () => [notice, voice, modal] };
  modal.parentNode = boardEl; boardEl.children.push(modal);
  reparentOverlays(doc);
  assert.equal(notice.parentNode, boardEl);
  assert.equal(voice.parentNode, boardEl);
  assert.equal(rescueOverlays(pane, doc), 3);
  assert.equal(notice.parentNode, shell);
  assert.equal(voice.parentNode, shell);
  assert.equal(modal.parentNode, body);
  pane.children = [];
  assert.equal(notice.parentNode, shell);
});

test("voz, viñeta, vertical y zonas seguras en el CSS", () => {
  const css = readFileSync(new URL("../public/css/mesa.css", import.meta.url), "utf8");
  assert.match(css, /\.board > \.voice/);
  assert.match(css, /@media \(orientation: portrait\)/);
  assert.match(css, /body\.vfx-low \.board:fullscreen::after/);
  assert.match(css, /body\.vfx-out \.board:fullscreen::after/);
  assert.match(css, /env\(safe-area-inset-bottom/);
  const src = name => readFileSync(new URL("../public/js/" + name, import.meta.url), "utf8");
  assert.match(src("fullscreen.js"), /toast\(/);
  assert.match(src("creador.js"), /trapFocus\(back\)/);
  assert.match(src("player.js"), /rescueOverlays\(pane\)/);
});

test("ningún panel se reemplaza sin rescatar antes lo mudado dentro", () => {
  const src = name => readFileSync(new URL("../public/js/" + name, import.meta.url), "utf8");
  for (const name of ["player.js", "dm.js"]) {
    const code = src(name);
    for (const m of code.matchAll(/pane\.innerHTML\s*=/g)) {
      const before = code.slice(Math.max(0, m.index - 300), m.index);
      assert.match(before, /rescueOverlays\(pane\)/, name + " reemplaza el panel sin rescatar");
    }
  }
});

function shellScene() {
  const mk = (name, cls = "") => ({
    name, className: cls, parentNode: null, children: [],
    classList: { contains: c => cls.split(" ").filter(Boolean).includes(c) },
    get nextSibling() {
      if (!this.parentNode) return null;
      const sib = this.parentNode.children;
      return sib[sib.indexOf(this) + 1] || null;
    },
    contains(n) { return n === this || this.children.some(c => c.contains(n)); },
    appendChild(n) {
      if (n.parentNode) n.parentNode.children = n.parentNode.children.filter(c => c !== n);
      n.parentNode = this; this.children.push(n);
    },
    insertBefore(n, ref) {
      if (n.parentNode) n.parentNode.children = n.parentNode.children.filter(c => c !== n);
      n.parentNode = this;
      const i = ref ? this.children.indexOf(ref) : -1;
      if (i < 0) this.children.push(n); else this.children.splice(i, 0, n);
    },
    querySelectorAll() { return this.children.flatMap(c => [c, ...c.querySelectorAll()]); }
  });
  const body = mk("body"), shell = mk("shell"), header = mk("header");
  const pane = mk("pane"), boardEl = mk("board", "board");
  const offline = mk("offline", "banner fs-notice"), handout = mk("handoutBtn", "fs-notice");
  const voice = mk("voice", "voice"), notices = mk("fs-notices", "fs-notices fs-notice");
  const nodes = [offline, handout, voice, notices];
  shell.appendChild(offline); shell.appendChild(header);
  shell.appendChild(notices); shell.appendChild(pane);
  header.appendChild(handout); header.appendChild(voice);
  pane.appendChild(boardEl); body.appendChild(shell);
  const doc = { body, documentElement: mk("html"), fullscreenElement: null,
    activeElement: null, querySelectorAll: () => nodes };
  const homes = () => nodes.map(n => n.parentNode.name);
  return { body, shell, header, pane, boardEl, nodes, doc, homes };
}

test("salir primero y rescatar después tampoco manda los avisos al body", () => {
  const { pane, boardEl, doc, homes } = shellScene();
  doc.fullscreenElement = boardEl;
  reparentOverlays(doc);
  doc.fullscreenElement = null;
  reparentOverlays(doc);
  assert.deepEqual(homes(), ["shell", "header", "header", "shell"]);
  rescueOverlays(pane, doc);
  reparentOverlays(doc);
  assert.deepEqual(homes(), ["shell", "header", "header", "shell"]);
});

test("ninguna lista de selectores mezcla :fullscreen con :-webkit-full-screen", () => {
  const css = readFileSync(new URL("../public/css/mesa.css", import.meta.url), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of css.matchAll(/([^{}]+)\{/g)) {
    const prelude = m[1];
    assert.ok(!(prelude.includes(":fullscreen") && prelude.includes(":-webkit-full-screen")),
      "lista mezclada: " + prelude.trim().replace(/\s+/g, " "));
  }
  assert.match(css, /\.board:fullscreen \{/);
  assert.match(css, /\.board:-webkit-full-screen \{/);
  assert.match(css, /body\.vfx-out \.board:-webkit-full-screen::after \{/);
});

test("con dos ventanas, el Tab lo manda solo la de encima", () => {
  const mkBtn = name => ({ name, hidden: false, offsetParent: {}, focus() { doc.activeElement = this; } });
  const b1 = mkBtn("b1"), b2 = mkBtn("b2");
  const close = mkBtn("close"), cancel = mkBtn("cancel"), ok = mkBtn("ok");
  const builder = { querySelectorAll: () => [b1, b2], contains: n => [b1, b2].includes(n) };
  const confirm = { querySelectorAll: () => [close, cancel, ok], contains: n => [close, cancel, ok].includes(n) };
  const listeners = [];
  var doc = { activeElement: close,
    addEventListener: (n, fn) => listeners.push(fn),
    removeEventListener: (n, fn) => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); } };
  const releaseBuilder = trapFocus(builder, doc);
  const releaseConfirm = trapFocus(confirm, doc);
  const tab = shift => {
    let prevented = false;
    listeners.slice().forEach(fn => fn({ key: "Tab", shiftKey: shift, preventDefault: () => { prevented = true; } }));
    return prevented;
  };
  assert.equal(tab(false), false);
  assert.equal(doc.activeElement, close);
  doc.activeElement = ok;
  assert.equal(tab(false), true);
  assert.equal(doc.activeElement, close);
  assert.equal(tab(true), true);
  assert.equal(doc.activeElement, ok);
  releaseConfirm();
  doc.activeElement = b2;
  assert.equal(tab(false), true);
  assert.equal(doc.activeElement, b1);
  releaseBuilder();
  assert.equal(listeners.length, 0);
});

test("pintar otra cosa encima invalida lo pintado antes en el mismo panel", () => {
  const host = { innerHTML: "", dataset: {}, insertAdjacentHTML(pos, html) { this.innerHTML += html; } };
  let rescues = 0;
  const before = () => rescues++;
  /* Elegir personaje, coger uno y que el DM lo libere: el selector vuelve
     aunque su HTML sea el mismo de antes de la ficha */
  assert.equal(paintHTML(host, "<picker>", "picker", before), true);
  assert.equal(paintHTML(host, "<picker>", "picker", before), false);
  assert.equal(paintHTML(host, "<sheet>", "sheet", before), true);
  assert.equal(paintHTML(host, "<picker>", "picker", before), true);
  assert.equal(host.innerHTML, "<picker>");
  assert.equal(rescues, 3, "solo se rescata cuando se va a reemplazar");
  assert.deepEqual(host.dataset, {}, "el HTML no se duplica en un atributo");

  /* Bestiario: lo añadido al bajar cuenta como pintado, así que al cambiar
     el filtro la primera tanda se repinta en vez de quedarse las de antes */
  const cards = (from, n) => Array.from({ length: n }, (_, i) => `<card ${from + i}>`).join("");
  assert.equal(paintHTML(host, cards(0, 40)), true);
  appendHTML(host, cards(40, 40));
  appendHTML(host, cards(80, 40));
  assert.equal(paintHTML(host, cards(0, 40)), true, "tras añadir, la primera tanda ya no es lo pintado");
  assert.equal(host.innerHTML, cards(0, 40));

  /* Quien pinta por su cuenta (mapa, dados) lo olvida y lo siguiente repinta */
  host.innerHTML = "<mapa>";
  forgetPaintedHTML(host);
  assert.equal(paintHTML(host, cards(0, 40)), true);

  /* La ficha del bestiario se rellena al abrirla, fuera de lo pintado: al
     cerrarla y editar solo rasgos o acciones, la tarjeta sale idéntica y
     sin olvidar lo pintado quedaría la ficha vieja dentro */
  host.innerHTML = cards(0, 40) + "<ficha vieja>";
  forgetPaintedHTML(host);
  assert.equal(paintHTML(host, cards(0, 40)), true, "tras abrir y cerrar una ficha, la misma tarjeta se repinta");
  assert.equal(host.innerHTML, cards(0, 40));

  /* Una fila ya fuera del bestiario no tiene lista que olvidar: no rompe */
  assert.doesNotThrow(() => forgetPaintedHTML(null));
});

test("un clic dentro de una ventana no llega a la vista de debajo, y sí a la propia ventana", () => {
  /* A pantalla completa la forja cuelga del tablero, que está dentro de la vista */
  const node = (parent, matches) => ({
    parent, matches, fns: [],
    closest(sel) { let n = this; while (n && !n.matches.some(m => sel.split(", ").includes(m))) n = n.parent; return n; },
    contains(n) { while (n && n !== this) n = n.parent; return !!n; },
    addEventListener(type, fn) { this.fns.push(fn); },
    click() { for (let n = this; n; n = n.parent) n.fns.forEach(fn => fn({ target: this })); }
  });
  const view = node(null, []), forge = node(view, [".forja"]), own = node(view, ["[data-tab]"]), inner = node(forge, ["[data-tab]"]);
  const heard = [];
  on(view, "click", "[data-tab]", () => heard.push("vista"));
  on(forge, "click", "[data-tab]", () => heard.push("forja"));
  inner.click();
  assert.deepEqual(heard, ["forja"]);
  own.click();
  assert.deepEqual(heard, ["forja", "vista"]);
});

function modalScene() {
  const listeners = new Map();
  const makeNode = (tag, cls = "", doc = null) => {
    const classes = new Set(String(cls).split(/\s+/).filter(Boolean));
    const node = {
      tagName: String(tag).toUpperCase(), parentNode: null, children: [], hidden: false, offsetParent: {},
      attrs: {}, isConnected: true, listeners: new Map(),
      classList: {
        add: (...xs) => xs.forEach(x => classes.add(x)),
        remove: (...xs) => xs.forEach(x => classes.delete(x)),
        contains: x => classes.has(x)
      },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
      addEventListener(type, fn) {
        const list = this.listeners.get(type) || [];
        list.push(fn); this.listeners.set(type, list);
      },
      removeEventListener(type, fn) {
        this.listeners.set(type, (this.listeners.get(type) || []).filter(f => f !== fn));
      },
      dispatch(type, ev = {}) {
        for (const fn of [...(this.listeners.get(type) || [])]) fn({ type, target: this, ...ev });
      },
      click() { this.dispatch("click", { target: this }); },
      focus() { if (doc) doc.activeElement = this; },
      appendChild(child) {
        if (child.parentNode) child.parentNode.children = child.parentNode.children.filter(c => c !== child);
        child.parentNode = this; this.children.push(child); return child;
      },
      contains(n) { return n === this || this.children.some(c => c.contains(n)); },
      remove() {
        if (this.parentNode) {
          this.parentNode.children = this.parentNode.children.filter(c => c !== this);
          this.parentNode = null;
        }
        const off = x => { x.isConnected = false; x.children.forEach(off); };
        const active = doc && doc.activeElement;
        const wasInside = active && this.contains(active);
        off(this);
        if (wasInside) doc.activeElement = doc.body;
      },
      querySelector() { return null; },
      querySelectorAll() { return []; }
    };
    return node;
  };
  const doc = {
    activeElement: null,
    body: null,
    fullscreenElement: null,
    addEventListener(name, fn) {
      const list = listeners.get(name) || [];
      list.push(fn); listeners.set(name, list);
    },
    removeEventListener(name, fn) {
      listeners.set(name, (listeners.get(name) || []).filter(f => f !== fn));
    },
    fireKey(key) {
      for (const fn of [...(listeners.get("keydown") || [])])
        fn({ key, preventDefault() {}, stopPropagation() {} });
    },
    createElement(tag) {
      if (tag !== "template") return makeNode(tag, "", doc);
      return {
        _node: null,
        set innerHTML(html) {
          const text = String(html);
          if (!text.includes("modal-back")) { this._node = makeNode("button", "btn", doc); return; }
          const back = makeNode("div", "modal-back", doc);
          const box = makeNode("div", "modal", doc), header = makeNode("header", "", doc);
          const closeBtn = makeNode("button", "icon-btn", doc);
          closeBtn.setAttribute("data-close", "");
          const bodyHost = makeNode("div", "modal-body", doc), footer = makeNode("footer", "", doc);
          header.appendChild(closeBtn); box.appendChild(header); box.appendChild(bodyHost); box.appendChild(footer);
          back.appendChild(box);
          back.querySelector = sel => sel === ".modal-body" ? bodyHost
            : sel === "footer" ? footer
            : sel === "[data-close]" ? closeBtn
            : sel === "footer button, [data-close]" ? (footer.children[0] || closeBtn) : null;
          back.querySelectorAll = () => [closeBtn, ...footer.children];
          this._node = back;
        },
        get content() {
          const node = this._node;
          return { get firstElementChild() { return node; } };
        }
      };
    }
  };
  doc.body = makeNode("body", "", doc);
  const opener = makeNode("button", "", doc);
  doc.body.appendChild(opener);
  doc.activeElement = opener;
  return { doc, opener, makeNode };
}

const withReducedMotion = async (on, fn) => {
  const prev = globalThis.matchMedia;
  globalThis.matchMedia = () => ({ matches: on });
  try { return await fn(); } finally {
    if (prev === undefined) delete globalThis.matchMedia; else globalThis.matchMedia = prev;
  }
};

test("con ventanas apiladas, Escape solo cierra la de encima y el foco vuelve a quien la abrió", async () => {
  await withReducedMotion(true, async () => {
    const { doc, opener } = modalScene();
    const modals = () => doc.body.children.filter(c => c.classList?.contains("modal-back"));
    const parent = modal({ title: "Padre", body: "<p>uno</p>", doc });
    assert.equal(modals().length, 1);
    const parentBack = modals()[0], parentClose = parentBack.querySelector("[data-close]");
    assert.equal(doc.activeElement, parentClose);

    const first = confirmBox("¿Seguimos?", { doc });
    assert.equal(modals().length, 2);
    doc.fireKey("Escape");
    assert.equal(await first, false, "Escape cierra la confirmación de encima");
    assert.equal(modals().length, 1, "la ventana de debajo sigue abierta");
    assert.equal(doc.activeElement, parentClose, "el foco vuelve a la ventana que la abrió");

    const second = confirmBox("¿Seguimos?", { doc });
    modals()[1].querySelector("[data-close]").click();
    assert.equal(await second, false, "la X también resuelve en vez de colgarse");
    assert.equal(modals().length, 1);
    assert.equal(doc.activeElement, parentClose);

    const third = confirmBox("¿Seguimos?", { doc });
    const confirmBack = modals()[1];
    confirmBack.dispatch("mousedown", { target: confirmBack });
    assert.equal(await third, false, "el fondo también resuelve");
    assert.equal(modals().length, 1);

    doc.fireKey("Escape");
    assert.equal(modals().length, 0, "otro Escape cierra la ventana de debajo");
    assert.equal(doc.activeElement, opener, "al cerrar la última, el foco vuelve al botón que la abrió");
    parent.close();
  });
});

test("el foco vuelve al abridor tras el fundido y no se fuerza si ya se ha ido", async () => {
  await withReducedMotion(false, async () => {
    const { doc, opener } = modalScene();
    const win = modal({ title: "Con fundido", body: "<p>hola</p>", doc });
    const back = doc.body.children.at(-1);
    win.close();
    assert.ok(back.classList.contains("closing"));
    assert.ok(doc.body.children.includes(back), "sigue en el DOM mientras se funde");
    await new Promise(r => setTimeout(r, 180));
    assert.ok(!doc.body.children.includes(back));
    assert.equal(doc.activeElement, opener);

    const gone = modal({ title: "Abridor ido", body: "<p>hola</p>", doc });
    opener.isConnected = false;
    gone.close();
    assert.notEqual(doc.activeElement, opener, "no se enfoca un elemento desconectado");
  });
});

test("paintHTML conserva el campo enfocado, su valor y el cursor al repintar", () => {
  const doc = { activeElement: null };
  const makeField = ({ amount = false, scope = null, value = "", sel = [0, 0], id = "", name = "" }) => ({
    tagName: "INPUT", id, value, selectionStart: sel[0], selectionEnd: sel[1],
    dataset: amount ? { amount: "" } : {},
    getAttribute: k => k === "name" ? name || null : null,
    hasAttribute: k => k === "data-amount" && amount,
    closest: sel => sel === "[data-id]" ? scope : null,
    setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; },
    focus() { doc.activeElement = this; },
    isConnected: true
  });
  const hostWith = (initial, next) => {
    let children = [initial];
    return {
      ownerDocument: doc,
      html: "",
      get innerHTML() { return this.html; },
      set innerHTML(v) { this.html = v; children = next; },
      contains: n => children.includes(n),
      querySelectorAll: () => children
    };
  };
  const scope = { dataset: { id: "c1" }, getAttribute: () => "c1" };
  const oldScoped = makeField({ amount: true, scope, value: "12", sel: [1, 2] });
  const newScoped = makeField({ amount: true, scope, value: "", sel: [0, 0] });
  doc.activeElement = oldScoped;
  const scoped = hostWith(oldScoped, [newScoped]);
  assert.equal(paintHTML(scoped, "<card>", "dm"), true);
  assert.equal(newScoped.value, "12", "el daño escrito en la tarjeta no se pierde");
  assert.equal(doc.activeElement, newScoped, "el foco sigue en el campo");
  assert.deepEqual([newScoped.selectionStart, newScoped.selectionEnd], [1, 2], "el cursor se queda donde estaba");

  const oldSheet = makeField({ amount: true, value: "5", sel: [1, 1] });
  const newSheet = makeField({ amount: true, value: "", sel: [0, 0] });
  doc.activeElement = oldSheet;
  const sheet = hostWith(oldSheet, [newSheet]);
  assert.equal(paintHTML(sheet, "<sheet>", "player"), true);
  assert.equal(newSheet.value, "5");
  assert.equal(doc.activeElement, newSheet);
  assert.deepEqual([newSheet.selectionStart, newSheet.selectionEnd], [1, 1]);

  const oldLoose = makeField({ value: "uno", sel: [0, 0] });
  const newLoose = makeField({ value: "otro", sel: [0, 0] });
  doc.activeElement = oldLoose;
  const loose = hostWith(oldLoose, [newLoose]);
  assert.equal(paintHTML(loose, "<card>", "dm"), true);
  assert.equal(newLoose.value, "otro", "sin clave estable no se rellena un campo por su posición");
});

test("paintHTML no se rompe con un campo numérico que no deja leer el cursor", () => {
  const doc = { activeElement: null };
  const invalidState = () => {
    const e = new Error("InvalidStateError");
    e.name = "InvalidStateError";
    throw e;
  };
  const makeNumber = value => ({
    tagName: "INPUT", type: "number", id: "hp", value,
    get selectionStart() { return invalidState(); },
    get selectionEnd() { return invalidState(); },
    setSelectionRange() { invalidState(); },
    dataset: {}, getAttribute: () => null, hasAttribute: () => false,
    closest: () => null,
    focus() { doc.activeElement = this; },
    isConnected: true
  });
  const oldField = makeNumber("");
  const newField = makeNumber("7");
  doc.activeElement = oldField;
  const host = {
    ownerDocument: doc, html: "",
    get innerHTML() { return this.html; },
    set innerHTML(v) { this.html = v; },
    contains: n => n === oldField,
    querySelectorAll: () => [newField]
  };
  assert.equal(paintHTML(host, "<sheet>", "number"), true);
  assert.equal(newField.value, "", "no inventa un cursor que el campo no tiene");
  assert.equal(doc.activeElement, newField);
});

test("si onClose lanza un error, la ventana se quita igualmente", async () => {
  await withReducedMotion(true, async () => {
    const { doc } = modalScene();
    const modals = () => doc.body.children.filter(c => c.classList?.contains("modal-back"));
    const win = modal({ title: "Falla al cerrar", body: "<p>x</p>", doc, onClose: () => { throw new Error("fallo al cerrar"); } });
    assert.equal(modals().length, 1);
    assert.throws(() => win.close(), /fallo al cerrar/);
    assert.equal(modals().length, 0, "el fondo no se queda pegado en el DOM");
  });
});

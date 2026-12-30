/* El tablero. Un solo lienzo pinta el plano, la cuadrícula, los muros, la luz,
   la niebla, las plantillas y las fichas; asi el mapa va suave aunque se
   arrastre a 60 fotogramas.

   Se usa igual en las tres vistas: el DM lo ve entero y puede editarlo, la
   party solo recibe lo que su personaje alcanza a ver. */

import { cellKey, edgeKey, clamp, footprint, conditionName } from "./schema.js";
import { visibleCells, reachableCells, shapeCells, shapeOutline, gridDistance, occupied, fits, nextRoomId } from "./los.js";
import { initials, imgURL, pct, hpTone, doubleTap } from "./util.js";
import { drawFx, drawCellMist, splitFx, STILL_FX } from "./mapfx.js";
import { getAtmos } from "./atmos.js";
import { getMotion } from "./mapmotion.js";
import { isPlain, atmosParams } from "./atmos-core.js";
import { drawGlyph } from "./icons.js";
import { translateLine } from "./i18n.js";
import { auraBack, auraFront } from "./auras.js";
import { gridPath, pathEdges, segDist, simplify, FreeStroke } from "./trazos.js";
import { startFx, impactOf, lungeOf, drawCombat, waitsForDice, whenDown } from "./combatefx.js";

const COLORS = {
  void: "#0a0c0e",
  grid: "rgba(242,243,244,.09)",
  wall: "#e4e1da",
  door: "#e69a28",
  doorOpen: "rgba(230,154,40,.45)",
  window: "#8fcbe8",
  fog: "#07080a",
  known: "rgba(5,6,10,.24)",     // lo ya explorado: se distingue, pero muy poco
  dark: "rgba(4,5,9,.55)",
  sight: "rgba(200,155,74,.10)",
  lit: "rgba(255,214,140,.10)",
  pick: "rgba(200,155,74,.55)",
  reach: "rgba(120,170,255,.16)",
  reachEdge: "rgba(140,185,255,.5)",
  measure: "#7fd0ff",
  select: "#f2f3f4",
  target: "#d24040"
};

const images = new Map(), failed = new Map();
function image(id) {
  if (!id) return null;
  const url = imgURL(id);                  // la misma cara puede tener otra imagen en otra campaña
  if (images.has(url)) return images.get(url);
  const img = new Image();
  img.src = url;
  images.set(url, img);
  img.onload = () => { failed.delete(url); document.dispatchEvent(new CustomEvent("mesa:image")); };
  /* Un fallo suelto no deja el plano en negro: se pide otra vez, cada vez más espaciado */
  img.onerror = () => {
    const n = failed.get(url) || 0;
    failed.set(url, n + 1);
    setTimeout(() => { if (images.get(url) === img) { images.delete(url); document.dispatchEvent(new CustomEvent("mesa:image")); } }, Math.min(60000, 1500 * 2 ** n));
  };
  return img;
}

/* Un plano pedido sin red se quedaría en negro para siempre */
if (typeof document !== "undefined") document.addEventListener("mesa:online", () => {
  for (const [url, img] of images) if (!img.naturalWidth) images.delete(url);
  document.dispatchEvent(new CustomEvent("mesa:image"));
});

/* ---------- Ir fluido en una tableta ----------
   Un iPad tiene pantalla de portátil y mucho menos con qué pintarla. Aquí van
   los recortes: menos píxeles si el lienzo es enorme, retratos ya recortados
   y casillas seguidas pintadas de una vez. */
const isTouch = () => { try { return window.matchMedia("(pointer: coarse)").matches; } catch { return false; } };
const MAX_PIXELS = { touch: 4e6, desk: 9e6 };

/* El retrato, ya recortado en círculo y a su tamaño: recortar y encoger una
   foto por ficha y por fotograma era de lo más caro en Safari */
const faces = new Map();
function face(id, img, px) {
  let size = 32;
  while (size < px && size < 512) size *= size % 3 ? 1.5 : 4 / 3;   // 32, 48, 64, 96, 128…
  const key = imgURL(id) + "|" + size;
  let cv = faces.get(key);
  if (cv) return cv;
  cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const c = cv.getContext("2d");
  c.beginPath(); c.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2); c.clip();
  c.imageSmoothingQuality = "high";
  /* Recortada como «cubrir»: una foto que no es cuadrada no se deforma */
  const k = Math.max(size / img.naturalWidth, size / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k;
  c.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
  if (faces.size > 120) faces.delete(faces.keys().next().value);
  faces.set(key, cv);
  return cv;
}

/* De una lista de casillas «x,y» a tiras horizontales [x, y, ancho]: un
   rectángulo por tira en vez de uno por casilla */
export function cellRuns(keys) {
  const rows = new Map();
  for (const k of keys) {
    const c = k.indexOf(","), x = +k.slice(0, c), y = +k.slice(c + 1);
    (rows.get(y) || rows.set(y, []).get(y)).push(x);
  }
  const out = [];
  for (const [y, xs] of rows) {
    xs.sort((a, b) => a - b);
    let from = xs[0], last = xs[0];
    for (let i = 1; i <= xs.length; i++) {
      if (xs[i] === last || xs[i] === last + 1) { last = xs[i]; continue; }
      out.push([from, y, last - from + 1]);
      from = last = xs[i];
    }
  }
  return out;
}
/* Manchas suaves reutilizadas (antorchas y destellos de golpe/cura): evita
   crear degradados radiales por ficha en cada fotograma. */
const glowSprites = new Map();
function glowSprite(rgb, inner = 0) {
  const key = rgb + "|" + inner;
  let cv = glowSprites.get(key);
  if (cv) return cv;
  cv = document.createElement("canvas");
  cv.width = cv.height = 64;
  const c = cv.getContext("2d"), g = c.createRadialGradient(32, 32, inner * 32, 32, 32, 32);
  g.addColorStop(0, `rgba(${rgb},1)`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  glowSprites.set(key, cv);
  return cv;
}
const gridSig = ig => ig ? `${ig.x},${ig.y},${ig.w},${ig.h}` : "";
const sameJsonList = (a, b) => a === b || (Array.isArray(a) && Array.isArray(b)
  && a.length === b.length && (!a.length || JSON.stringify(a) === JSON.stringify(b)));
const sameList = (a, b) => a === b || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]));
const memoOne = fn => { let args = null, out; return (...now) => { if (!args || now.length !== args.length || now.some((v, i) => v !== args[i])) { out = fn(...now); args = now; } return out; }; };

/* Los dos extremos de un borde o diagonal de casilla, por su clave */
function edgeEnds(key) {
  const [a, b, dir] = key.split(","), x = +a, y = +b;
  return dir === "v" ? [[x, y], [x, y + 1]] : dir === "h" ? [[x, y], [x + 1, y]] : dir === "d" ? [[x, y], [x + 1, y + 1]] : [[x + 1, y], [x, y + 1]];
}

/* Las estructuras del plano que no cambian de un fotograma a otro se quedan
   ya interpretadas: recorrerlas enteras en cada paso del arrastre costaba. */
const edgesCache = new WeakMap();
function parsedEdges(edges) {
  if (!edges) return [];
  let out = edgesCache.get(edges);
  if (out) return out;
  out = [];
  for (const [key, type] of Object.entries(edges)) {
    const parts = key.split(",");
    if (parts.length < 3) continue;
    out.push({ cx: +parts[0], cy: +parts[1], dir: parts[2], type });
  }
  edgesCache.set(edges, out);
  return out;
}
const visCache = new WeakMap();
function visLists(vis) {
  if (!vis) return { show: [], hide: [] };
  let out = visCache.get(vis);
  if (out) return out;
  const show = [], hide = [];
  for (const [k, v] of Object.entries(vis)) {
    if (v === "show") show.push(k);
    else if (v === "hide") hide.push(k);
  }
  out = { show, hide };
  visCache.set(vis, out);
  return out;
}
const roomsCache = new WeakMap();
function roomLists(rooms) {
  if (!rooms) return [];
  let out = roomsCache.get(rooms);
  if (out) return out;
  const byRoom = new Map();
  for (const [k, v] of Object.entries(rooms)) (byRoom.get(v) || byRoom.set(v, []).get(v)).push(k);
  out = [...byRoom].map(([id, keys]) => ({ id, tone: ROOM_TONES[(Number(id) || 1) % ROOM_TONES.length], keys }));
  roomsCache.set(rooms, out);
  return out;
}
const cellsDataCache = new WeakMap();
function cellData(keys) {
  if (!keys || !keys.length) return { keys: keys || [], cells: [], set: null };
  let out = cellsDataCache.get(keys);
  if (out) return out;
  const cells = keys.map(k => {
    const cut = k.indexOf(",");
    return [+k.slice(0, cut), +k.slice(cut + 1), k];
  });
  out = { keys, cells, set: new Set(keys) };
  cellsDataCache.set(keys, out);
  return out;
}
const tokenCache = new WeakMap();
function hashText(text) {
  let a = 0x811c9dc5, b = 5381;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    a = Math.imul(a ^ ch, 0x01000193);
    b = (Math.imul(b, 33) ^ ch) | 0;
  }
  return (a >>> 0).toString(36) + "." + (b >>> 0).toString(36) + "." + text.length.toString(36);
}
function tokenOf(v, fresh = false) {
  if (v === null) return "null";
  if (typeof v !== "object") return typeof v + ":" + String(v);
  let t = fresh ? undefined : tokenCache.get(v);
  if (t !== undefined) return t;
  try { t = hashText(JSON.stringify(v)); } catch { t = "x"; }
  if (!fresh) tokenCache.set(v, t);
  return t;
}
const CHAR_SIG_KEYS = ["id", "kind", "name", "color", "avatarId", "hp", "maxHp", "hpPct", "tempHp", "tempAc",
  "size", "sizeType", "mapId", "mx", "my", "vision", "light", "hidden", "memory", "conditions",
  "concentration", "exhaustion", "speed", "used", "reach"];

export function zoomCrop(cols, rows, cropW, aspect) {
  let cropH = cropW / aspect;
  if (cropH > rows) { cropH = rows; cropW = cropH * aspect; }
  if (cropW > cols) { cropW = cols; cropH = cropW / aspect; }
  return { cropW, cropH };
}

/* Zoom 1 es el mapa entero encajado; el recorte puede salirse del mapa */
export function manualCrop(cols, rows, W, H, zoom) {
  const fit = Math.min(W / cols, H / rows);
  const cell = fit * zoom;
  return { cropW: W / cell, cropH: H / cell, cell };
}

const finitePoint = p => !!p && Number.isFinite(p.x) && Number.isFinite(p.y);

/* El centro no sale del mapa: arrastrando nunca se pierde de vista. */
/* El centro de la party en un plano: el del recuadro que cubre a todos los
   personajes que están en él. Sin ninguno, el centro del plano. */
export function partyFocus(chars, map) {
  const pcs = (chars || []).filter(c => c.kind === "pc" && c.mapId === map.id && c.mx !== null && c.mx !== undefined);
  if (!pcs.length) return { x: map.cols / 2, y: map.rows / 2 };
  const xs = pcs.map(c => c.mx), ys = pcs.map(c => c.my);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2 + 0.5, y: (Math.min(...ys) + Math.max(...ys)) / 2 + 0.5 };
}

export function clampCenter(center, cols, rows, W, H, zoom) {
  if (!finitePoint(center)) return { x: cols / 2, y: rows / 2 };
  if (!(W > 0) || !(H > 0) || !Number.isFinite(zoom) || zoom <= 0) {
    return { x: clamp(center.x, 0, cols), y: clamp(center.y, 0, rows) };
  }
  const { cropW, cropH } = manualCrop(cols, rows, W, H, zoom);
  /* Si el recorte pasa del mapa, el margen se estrecha poco a poco hasta
     centrarlo, sin saltos al cruzar el umbral. */
  const mx = Math.round(cols / 2 * clamp((cropW / cols - 0.7) / 0.3, 0, 1) * 1e9) / 1e9;
  const my = Math.round(rows / 2 * clamp((cropH / rows - 0.7) / 0.3, 0, 1) * 1e9) / 1e9;
  return { x: clamp(center.x, mx, cols - mx), y: clamp(center.y, my, rows - my) };
}

export function anchoredCenter(anchor, px, py, W, H, cols, rows, zoom) {
  if (!(W > 0) || !(H > 0) || !Number.isFinite(zoom) || zoom <= 0
    || !anchor || !Number.isFinite(anchor.fx) || !Number.isFinite(anchor.fy)
    || !Number.isFinite(px) || !Number.isFinite(py)) {
    return clampCenter(anchor && { x: anchor.fx, y: anchor.fy }, cols, rows, W, H, zoom);
  }
  const { cell } = manualCrop(cols, rows, W, H, zoom);
  return clampCenter({
    x: anchor.fx - (px - W / 2) / cell,
    y: anchor.fy - (py - H / 2) / cell
  }, cols, rows, W, H, zoom);
}

export function zoomForCrop(cols, cropW) {
  return Number.isFinite(cols) && Number.isFinite(cropW) && cols > 0 && cropW > 0 ? cols / cropW : 1;
}

export function pinchDistance(a, b) {
  return Math.max(24, Math.hypot(a.x - b.x, a.y - b.y));
}

/* deltaMode: 0 píxeles, 1 líneas, 2 páginas */
export function wheelZoomFactor(deltaY, deltaMode = 0, pageHeight = 400) {
  if (!Number.isFinite(deltaY)) return 1;
  const page = Number.isFinite(pageHeight) && pageHeight > 0 ? pageHeight : 400;
  const px = deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? page : 1);
  return Math.exp(-clamp(px, -250, 250) * 0.0015);
}

export class MapView {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.mode = opts.mode || "party";        // "dm" | "party"
    this.opts = opts;
    this.tappedTwice = doubleTap();
    this.zoom = 1;
    this.manualZoom = false;
    this._zoomFloor = 1;
    this._zoomCap = 10;
    this._cameraZoom = null;
    this.center = null;
    this.tool = "token";
    this.pending = null;                      // plantilla a punto de colocarse
    this.localShapes = [];                    // áreas que solo ve quien las coloca
    this.hover = null;
    this.drag = null;
    this.band = null;                         // selección con recuadro
    this.measure = null;
    this.selection = new Set();
    this.target = null;                       // ficha apuntada
    this.data = { map: null, chars: [], session: null, you: null };
    this._geom = null;
    this._anim = null;
    this._glide = new Map();                  // id -> trayecto de la ficha que se desliza
    this._held = new Map();                   // id -> dónde se soltó, hasta que el servidor confirme
    this._marks = new Map();                  // id -> destello de golpe o de cura
    this._fxRev = 0;                          // cambia con cada golpe, cifra o turno
    this._hp = new Map();                     // id -> última vida vista, para saber si ha bajado
    this._abs = new Map();                    // id -> vida más temporal, para la cifra del golpe
    this._frame = 0;
    this._pulse = null;                       // aro que se abre al empezar un turno
    this._runs = [];                          // golpes y conjuros en marcha (combatefx.js)
    this._told = null;                        // entradas del registro ya vistas
    this._floats = [];                        // «−7» y «+5» que suben desde la ficha
    this._born = new Map();                   // id -> cuándo apareció, para que entre creciendo
    this._lastNow = undefined;
    this._seenMemo = { map: null, chars: null, reveal: null, seen: null };
    this._cam = null;                         // cámara que sigue a alguien, suavizada
    this.lite = isTouch();                    // tableta o móvil: sin sombras y con menos píxeles
    this._dprCap = 2;                         // nitidez máxima; baja sola si el aparato no llega
    this._lag = 1;
    this._runsOf = new Map();                 // tiras de casillas ya calculadas, por lista
    this._textW = new Map();                  // anchos de nombres ya medidos
    if (typeof document !== "undefined" && document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => this._textW.clear());
    }
    this._known = memoOne(list => new Set(list || []));
    this._reduce = false;
    this._fxOff = this._readFxOff();
    this._sig = null;
    this._sigSet = false;

    const redraw = () => this.draw();
    this._ro = new ResizeObserver(redraw);
    this._ro.observe(canvas.parentElement || canvas);
    this._globalListeners = [];
    const listen = (target, name, fn, opts) => {
      target.addEventListener(name, fn, opts);
      this._globalListeners.push([target, name, fn, opts]);
    };
    this._listen = listen;
    listen(document, "mesa:image", redraw);
    /* Una pestaña en segundo plano no recibe fotogramas: al volver, se pinta
       el estado final en vez de seguir una animación congelada. */
    listen(document, "visibilitychange", redraw);
    /* El sistema puede pedir menos movimiento en cualquier momento */
    if (typeof matchMedia === "function") {
      try {
        const mq = matchMedia("(prefers-reduced-motion: reduce)");
        this._reduce = !!mq.matches;
        const onChange = e => { this._reduce = !!e.matches; this.redraw(); };
        if (mq.addEventListener) listen(mq, "change", onChange);
        else if (mq.addListener) {
          mq.addListener(onChange);
          this._globalListeners.push([{ removeEventListener: (_, fn) => mq.removeListener(fn) }, "change", onChange]);
        }
      } catch {}
    }
    /* El interruptor de efectos del mapa se cambia en los ajustes (o en otra pestaña) */
    if (typeof window !== "undefined" && window.addEventListener) {
      listen(window, "storage", e => {
        if (e.key !== "mesa.mapfx") return;
        this._fxOff = this._readFxOff();
        this.redraw();
      });
    }
    this._base = null;                        // plano y cuadrícula ya pintados
    this.bind();
  }

  destroy() {
    this._ro.disconnect();
    if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(this._anim);
    this._dead = true;
    for (const [target, name, fn, opts] of this._globalListeners || [])
      if (target.removeEventListener) target.removeEventListener(name, fn, opts);
    this._globalListeners = [];
    clearTimeout(this._fxTimer);
    clearTimeout(this._settle);
  }

  /* Pedir que se repinte en el próximo fotograma. El dedo y el ratón mandan
     varios avisos por fotograma: pintar en cada uno era la mitad del tirón.
     Quien pregunte antes por la geometría la recibe ya al día. */
  redraw() {
    this._fxOff = this._readFxOff();
    this._stale = true;
    if (typeof requestAnimationFrame !== "function" || (typeof document !== "undefined" && document.hidden)) return this.draw();
    this.tick();
  }

  _readFxOff() {
    try { return localStorage.getItem("mesa.mapfx") === "off"; } catch { return false; }
  }

  /* ¿Se anima el plano? Si el mapa lo pide, el DM no lo ha parado, este
     aparato no lo ha apagado y el sistema no pide menos movimiento. */
  fxOn(map) {
    if (!map || map.animate === false || this.still()) return false;
    /* Con la forja abierta encima, el tablero no se mueve */
    if (typeof document !== "undefined" && document.documentElement && document.documentElement.classList.contains("forja-open")) return false;
    return !this._fxOff;
  }

  set(data) {
    const before = this.data.map;
    this.data = { ...this.data, ...data };
    const map = this.data.map;
    const freshMap = map === before;
    /* Lo que se ve llega entero en cada aviso: si dice lo mismo, vale la lista
       de antes y con ella todo lo que ya estaba pintado */
    if (map && before && map !== before && map.id === before.id) {
      for (const k of ["visible", "fringe", "explored"]) if (sameList(map[k], before[k])) map[k] = before[k];
      for (const k of ["hints", "shapes", "drawings", "portals", "pins", "sounds"]) if (sameJsonList(map[k], before[k])) map[k] = before[k];
    }
    if (map && before && map.id !== before.id) {
      this.center = null;
      this._cameraZoom = null;
      this._zoomFloor = this.zoom < 1 ? Math.min(this._zoomFloor || 1, this.zoom) : 1;
      this._zoomCap = Math.max(10, this.zoom * 1.5);
      this.pinch = null;
      this.pan = null;
      this.tap = null;
    } else if (map && this.center) {
      const box = this.canvas.getBoundingClientRect();
      this.center = finitePoint(this.center)
        ? clampCenter(this.center, map.cols, map.rows, box.width, box.height, this.zoom)
        : null;
    }
    this._fxOff = this._readFxOff();
    this.noticeChanges();
    const sig = this._renderSignature(freshMap);
    if (this._sigSet && sig === this._sig) return;
    this._sig = sig;
    this._sigSet = true;
    this.draw();
  }

  /* Firma de todo lo que se pinta: si un aviso no cambia nada de esto (por
     ejemplo, un mensaje en la charla), no hace falta repintar el tablero. */
  _renderSignature(freshMap = false) {
    const { map, chars, session, you } = this.data;
    const sig = [];
    const json = v => { try { return JSON.stringify(v); } catch { return ""; } };
    if (!map) sig.push("nomap");
    else {
      for (const k of Object.keys(map).sort()) {
        const v = map[k];
        sig.push(k + "=" + (v !== null && typeof v === "object" ? tokenOf(v, freshMap) : v === undefined ? "~" : String(v)));
      }
    }
    for (const c of chars || []) {
      sig.push(CHAR_SIG_KEYS.map(k => {
        const v = c[k];
        return v === undefined ? "" : v !== null && typeof v === "object" ? json(v) : String(v);
      }).join("\u0001"));
    }
    const s = session || {};
    const combat = s.combat ? [s.combat.on ? 1 : 0, s.combat.index, s.combat.order] : null;
    sig.push(you === undefined ? "" : String(you));
    sig.push(String(this.mode), String(!!this.partyPreview), String(!!this.followMe), String(this.zoom), String(this.manualZoom), json(this.center), String(this.tool === "sound"));
    sig.push(json(combat), json(s.aims), json(s.ping), String(s.focusId || ""), s.revealAll ? "1" : "0",
      s.showMoveRange === false ? "0" : "1");
    sig.push(String(this.target || ""), this.selection ? [...this.selection].join(",") : "", this.hover || "",
      json(this.localShapes || null), json(this.pending || null), json(this.stroke || null), this.wallStroke ? "w" : "",
      this.edgeStroke ? "e" : "", json(this.band || null), json(this.measure || null), json(this.drag || null), this.playing ? "1" : "0");
    sig.push(`rev=${this._fxRev || 0};runs=${(this._runs || []).length};marks=${this._marks ? this._marks.size : 0};floats=${this._floats ? this._floats.length : 0};pulse=${this._pulse ? this._pulse.id + "@" + this._pulse.t0 : ""}`);
    sig.push(`reduce=${this._reduce ? "1" : "0"};fxOff=${this._fxOff ? "1" : "0"}`);
    return sig.join("|");
  }

  _bumpFx() { this._fxRev = (this._fxRev || 0) + 1; }

  /* Lo que acaba de cambiar y merece un gesto en el tablero: un golpe, una
     cura, un turno nuevo. Nada se anima en bucle. */
  /* Sin animaciones: si el sistema pide menos movimiento o si la pestaña no
     se está viendo (el navegador no da fotogramas y la ficha se quedaría a
     medio camino). */
  still() { return !!this._reduce || (typeof document !== "undefined" && document.hidden); }

  noticeChanges() {
    const { chars, session } = this.data;
    const t = performance.now();
    this.noticeCombat(t);
    /* El golpe se nota cuando llega, no cuando sale */
    const blow = id => (this._runs || []).filter(r => r.at === t && r.to.some(x => x.id === id)).pop() || null;
    for (const c of chars || []) {
      const hp = ((c.hpPct !== undefined ? c.hpPct : c.hp) || 0) + (c.tempHp || 0) / 1000;
      const before = this._hp.get(c.id);
      this._hp.set(c.id, hp);
      const abs = (c.hp || 0) + (c.tempHp || 0), was = this._abs.get(c.id);
      this._abs.set(c.id, abs);
      if (before === undefined || hp === before) continue;
      /* Cae: el golpe que le deja a cero se nota más que los demás */
      const fell = was !== undefined && was > 0 && c.hp <= 0;
      const run = blow(c.id), off = run ? impactOf(run, c.id) : 0, at = run ? run.t0 + off : t, full = c.hpPct !== undefined ? 100 : Math.max(1, c.maxHp || 1);
      this._marks.set(c.id, { kind: fell ? "down" : hp < before ? "hurt" : "heal", t0: at, off, run, was: Math.max(0, Math.min(100, before / full * 100)) });
      this._bumpFx();
      /* La cifra solo si quien mira sabe la vida de verdad: el DM, o la party
         con sus personajes. De un monstruo, la party no sabe cuánto le quitan. */
      const exact = c.hpPct === undefined && (this.mode === "dm" || c.kind === "pc");
      const delta = was === undefined ? 0 : abs - was;
      if (exact && delta) {
        this._floats = this._floats.filter(f => f.id !== c.id || f.word || t - f.t0 > 250);
        this._floats.push({ id: c.id, text: (delta < 0 ? "−" : "+") + Math.abs(delta), hurt: delta < 0, t0: at, off, run });
        this._bumpFx();
      }
    }
    const combat = session && session.combat;
    const nowId = combat && combat.on && combat.order.length ? combat.order[combat.index] : null;
    if (this._lastNow !== undefined && nowId && nowId !== this._lastNow) { this._pulse = { id: nowId, t0: t }; this._bumpFx(); }
    this._lastNow = nowId;
  }

  /* Lo que el registro trae de nuevo: cada ataque se pone en marcha una vez.
     Lo que ya estaba al entrar, o lo que llega con la pestaña escondida, no. */
  noticeCombat(t) {
    const log = this.data.log;
    if (!log || log === this._lastLog) return;
    this._lastLog = log;
    const fresh = this._told ? log.filter(e => e && e.fx && !this._told.has(e.id)) : [];
    this._told = new Set(log.filter(e => e && e.fx).map(e => e.id));
    const map = this.data.map;
    if (!map || this.still()) { if (this._runs.length) { this._runs = []; this._bumpFx(); } return; }
    const spot = id => { const c = (this.data.chars || []).find(x => x.id === id); if (!c || c.mapId !== map.id || c.mx === null || c.mx === undefined) return null; const n = footprint(c) / 2; return { x: c.mx + n, y: c.my + n }; };
    for (const e of fresh.slice(-6)) {
      const run = startFx(e.fx, spot, t);
      if (!run.to.some(x => spot(x.id))) continue;
      run.at = t;
      const shakes = [];
      this._runs.push(run);
      this._bumpFx();
      if (waitsForDice(e)) {
        run.t0 = Infinity;
        whenDown(e.id, () => {
          const now = performance.now();
          run.t0 = now;
          for (const x of [...this._marks.values(), ...this._floats]) if (x.run === run) x.t0 = now + x.off;
          this._bumpFx();
          shakes.forEach(([d, k]) => this.shake(d, k));
          this.draw();
        });
      }
      const word = (x, text, kind) => { this._floats.push({ id: x.id, text: translateLine(text), word: kind, t0: run.t0 + x.at, off: x.at, run }); this._bumpFx(); };
      for (const x of run.to) {
        if (run.k !== "melee" && run.k !== "shot") break;
        if (x.crit) { word(x, "¡Crítico!", "crit"); shakes.push([x.at, 1]); }
        else if (x.hit === false) word(x, "Falla", "miss");
      }
      if (run.k === "area") shakes.push([run.fly, .6]);
      if (run.t0 === t) shakes.forEach(([d, k]) => this.shake(d, k));
    }
  }
  /* El tablero tiembla un instante con los golpes gordos */
  shake(delay, force) {
    const p = Math.max(2, Math.min(7, (this._geom ? this._geom.cell : 40) * .09)) * force;
    if (this.canvas.animate) this.canvas.animate([0, -1, .8, -.55, .35, 0].map((k, i) => ({ transform: `translate(${k * p}px, ${(i % 2 ? k : -k) * p * .6}px)` })), { duration: 260, delay, easing: "linear" });
  }
  combatFx(ctx, g, drawn, t, X, Y) {
    if (!this._runs.length) return;
    const had = this._runs.length;
    this._runs = this.still() ? [] : this._runs.filter(r => drawCombat(ctx, r, drawn, g.cell, t, (x, y) => [X(x), Y(y)]));
    if (this._runs.length !== had) this._bumpFx();
    if (this._runs.some(r => r.t0 !== Infinity)) this._moving = true;
  }

  /* Las fichas se deslizan de casilla a casilla en vez de saltar. Si una
     aparece de la nada, viene de muy lejos o no estaba dibujada en el
     fotograma anterior, se coloca sin más: así una criatura que sale de la
     niebla no enseña por dónde ha venido. */
  glide(c, x, y, t) {
    const DUR = 280;
    let s = this._glide.get(c.id);
    const fresh = !s || s.mapId !== c.mapId || s.frame !== this._frame - 1;
    if (fresh || this.still()) {
      /* Recién llegada (o recién salida de la niebla): entra creciendo */
      if (fresh && !this.still()) this._born.set(c.id, t);
      s = { fx: x, fy: y, tx: x, ty: y, t0: t, mapId: c.mapId, frame: this._frame };
      this._glide.set(c.id, s);
      return { x, y };
    }
    if (s.tx !== x || s.ty !== y) {
      const cur = this.glideAt(s, t, DUR);
      const far = Math.hypot(x - cur.x, y - cur.y) > 8;
      Object.assign(s, far ? { fx: x, fy: y } : { fx: cur.x, fy: cur.y }, { tx: x, ty: y, t0: t });
    }
    s.frame = this._frame;
    const pos = this.glideAt(s, t, DUR);
    if (t - s.t0 < DUR) this._moving = true;
    return pos;
  }

  glideAt(s, t, dur) {
    const k = Math.min(1, (t - s.t0) / dur);
    const e = 1 - Math.pow(1 - k, 3);
    return { x: s.fx + (s.tx - s.fx) * e, y: s.fy + (s.ty - s.fy) * e };
  }

  /* Visión del DM: es cara (rayos contra muros) y antes se recalculaba a cada
     movimiento del ratón. Solo cambia cuando cambian las fichas o el mapa. */
  dmSight(map, chars, reveal) {
    const m = this._seenMemo;
    if (m.map !== map || m.chars !== chars || m.reveal !== reveal) {
      /* Cada aviso trae fichas y mapa nuevos, pero casi nunca cambia lo que
         decide la vista: dónde están los personajes, su luz y los muros */
      const key = [map.id, map.cols, map.rows, map.dark, map.radius, map.diagonals,
        ...(chars || []).filter(c => c.kind === "pc" && c.mapId === map.id).map(c => [c.id, c.mx, c.my, c.hp > 0, c.size, c.sizeType, c.vision, c.light].join())].join("|");
      const parts = [map.edges, map.walls, map.cells, map.vis];
      const same = m.parts && !reveal && m.seen && m.key === key && parts.every((v, i) => v === m.parts[i]);
      this._seenMemo = { map, chars, reveal, key, parts, seen: reveal ? null : same ? m.seen : visibleCells({ chars }, map) };
    }
    return this._seenMemo.seen;
  }

  /* ---------- Geometría ---------- */
  geometry() {
    const { map } = this.data;
    const box = this.canvas.getBoundingClientRect();
    const want = Math.min(2, window.devicePixelRatio || 1), area = box.width * box.height;
    const dpr = area > 0 ? Math.min(want, Math.max(Math.min(1, want), Math.min(this._dprCap || 2, Math.sqrt((this.lite ? MAX_PIXELS.touch : MAX_PIXELS.desk) / area)))) : want;
    if (this.canvas.width !== Math.round(box.width * dpr) || this.canvas.height !== Math.round(box.height * dpr)) {
      this.canvas.width = Math.round(box.width * dpr);
      this.canvas.height = Math.round(box.height * dpr);
    }
    if (!map) return null;

    const W = box.width, H = box.height;
    if (!(W > 0) || !(H > 0)) return null;
    const free = this.mode === "dm" || map.playerZoom !== false;
    const aspect = W / H;
    let cropW, focus, fill = false, room = null, manual = false;
    if (this.manualZoom && free) {
      manual = true;
      cropW = manualCrop(map.cols, map.rows, W, H, this.zoom).cropW;
      focus = this.center || { x: map.cols / 2, y: map.rows / 2 };
    } else if (this.mode === "dm") {
      cropW = map.cols;
      focus = { x: map.cols / 2, y: map.rows / 2 };
    } else if (this.followMe && this.data.you && this.data.chars.some(c => c.id === this.data.you && c.mapId === map.id && c.mx !== null)) {
      /* El jugador ha pedido que la cámara siga a su personaje */
      const me = this.data.chars.find(c => c.id === this.data.you);
      cropW = Math.min(map.cols, map.followSpan || 18) / (map.partyZoom || 1);
      focus = this.smoothCam({ x: me.mx + 0.5, y: me.my + 0.5 });
      fill = true;
    } else if (map.roomFrame) {
      /* La party está en una sala: se ve entera, con una casilla de aire */
      room = map.roomFrame;
      cropW = Math.max(room.w + 2, (room.h + 2) * aspect);
      focus = { x: room.x + room.w / 2, y: room.y + room.h / 2 };
    } else if (map.camera === "follow") {
      cropW = Math.min(map.cols, map.followSpan) / (map.partyZoom || 1);
      const f = this.data.chars.find(c => c.id === (this.data.session && this.data.session.focusId) && c.mapId === map.id);
      /* Sin nadie a quien seguir (la partida acaba de empezar y nadie se ha
         movido), la party: antes iba al centro del plano y podía dejarla
         fuera del encuadre, también en la tele */
      focus = this.smoothCam(f && f.mx !== null ? { x: f.mx + 0.5, y: f.my + 0.5 } : partyFocus(this.data.chars, map));
      fill = true;
    } else {
      cropW = map.cols / (map.partyZoom || 1);
      focus = { x: map.cols / 2, y: map.rows / 2 };
    }

    /* Con la cámara siguiendo a alguien o con zoom, el recorte toma la forma
       del hueco disponible y se aprovecha entero: si el personaje llega al
       borde del plano, lo que se mueve es él dentro del encuadre, en vez de
       quedarse el mapa a un lado con una franja negra al otro. */
    let cropH;
    if (manual) {
      cropH = cropW / aspect;
    } else if (room) {
      /* La sala entera manda: si para que quepa a lo alto hay que ver más
         ancho que el mapa, se ve, aunque a los lados quede algo de negro */
      cropH = cropW / aspect;
    } else if (fill) {
      ({ cropW, cropH } = zoomCrop(map.cols, map.rows, cropW, aspect));
    } else {
      cropH = cropW * (map.rows / map.cols);
    }

    let cx, cy;
    if (manual) {
      ({ x: cx, y: cy } = clampCenter(focus, map.cols, map.rows, W, H, this.zoom));
    } else {
      cx = clamp(focus.x, cropW / 2, Math.max(cropW / 2, map.cols - cropW / 2));
      cy = clamp(focus.y, cropH / 2, Math.max(cropH / 2, map.rows - cropH / 2));
    }
    if (room) {
      /* Si el encuadre cabe en el mapa, se arrima al borde sin dejar la sala
         fuera; si es más grande que el mapa, la sala va en el centro */
      cx = cropW >= map.cols ? focus.x : clamp(cx, room.x + room.w + 1 - cropW / 2, room.x - 1 + cropW / 2);
      cy = cropH >= map.rows ? focus.y : clamp(cy, room.y + room.h + 1 - cropH / 2, room.y - 1 + cropH / 2);
    }
    if (this.mode !== "dm") ({ cx, cy, cropW, cropH } = this.smoothCrop(map, { cx, cy, cropW, cropH }));
    const cell = Math.min(W / cropW, H / cropH);
    const geom = { W, H, dpr, cell, originX: W / 2 - cx * cell, originY: H / 2 - cy * cell, cols: map.cols, rows: map.rows, cx, cy, cropW, cropH, mapId: map.id };
    this._lastGeom = geom;
    this._lastGeomKey = this.cameraKey();
    return geom;
  }

  /* Al entrar o salir de una sala encuadrada, la cámara se desliza hasta el
     nuevo encuadre en vez de saltar. Solo se anima el cambio de encuadre: el
     seguimiento normal ya va suavizado por su cuenta. */
  smoothCrop(map, to) {
    const key = map.roomFrame ? `${map.id}:${map.roomFrame.x},${map.roomFrame.y},${map.roomFrame.w},${map.roomFrame.h}` : map.id;
    const t = performance.now(), DUR = 650;
    if (this.manualZoom) {
      this._crop = { key, mapId: map.id, from: to, t0: t - DUR, last: to };
      return to;
    }
    const g = this._crop;
    if (!g || g.mapId !== map.id || this.still()) {
      this._crop = { key, mapId: map.id, from: to, t0: t - DUR, last: to };
      return to;
    }
    if (g.key !== key) Object.assign(g, { key, from: g.last, t0: t });
    const k = Math.min(1, (t - g.t0) / DUR), e = 1 - Math.pow(1 - k, 3);
    const out = k >= 1 ? to : {
      cx: g.from.cx + (to.cx - g.from.cx) * e, cy: g.from.cy + (to.cy - g.from.cy) * e,
      cropW: g.from.cropW + (to.cropW - g.from.cropW) * e, cropH: g.from.cropH + (to.cropH - g.from.cropH) * e
    };
    if (k < 1) this._moving = true;
    g.last = out;
    return out;
  }

  /* La cámara que sigue a un personaje lo acompaña en vez de dar saltos */
  smoothCam(to) {
    const t = performance.now(), DUR = 420;
    const c = this._cam;
    if (!c || this.still() || Math.hypot(to.x - c.tx, to.y - c.ty) > 30) {
      this._cam = { fx: to.x, fy: to.y, tx: to.x, ty: to.y, t0: t };
      return to;
    }
    if (c.tx !== to.x || c.ty !== to.y) {
      const cur = this.glideAt(c, t, DUR);
      Object.assign(c, { fx: cur.x, fy: cur.y, tx: to.x, ty: to.y, t0: t });
    }
    if (t - c.t0 < DUR) this._moving = true;
    return this.glideAt(c, t, DUR);
  }

  toCell(clientX, clientY) {
    const g = this.freshGeom();
    if (!g || !(g.cell > 0) || !Number.isFinite(g.cell)) return null;
    const box = this.canvas.getBoundingClientRect();
    const fx = (clientX - box.left - g.originX) / g.cell;
    const fy = (clientY - box.top - g.originY) / g.cell;
    return { fx, fy, x: Math.floor(fx), y: Math.floor(fy) };
  }

  /* El borde (o la diagonal) más cercano al puntero. Con «diagonals»:
     "existing" solo cuentan las diagonales que ya hay (para borrar), "any"
     también las que no hay (la puerta se puede poner en diagonal sin muro
     debajo). Las diagonales nuevas tienen que estar algo más cerca que un
     borde para ganar: así pulsar junto a un borde sigue siendo el borde. */
  edgeAt(fx, fy, diagonals = false) {
    const x = Math.floor(fx), y = Math.floor(fy);
    const dx = fx - x, dy = fy - y;
    const options = [
      { d: dx, key: edgeKey(x, y, "v") },
      { d: 1 - dx, key: edgeKey(x + 1, y, "v") },
      { d: dy, key: edgeKey(x, y, "h") },
      { d: 1 - dy, key: edgeKey(x, y + 1, "h") }
    ];
    if (diagonals) {
      const edges = (this.data.map && this.data.map.edges) || {};
      for (const [dir, dist] of [["d", Math.abs(dx - dy) / Math.SQRT2], ["a", Math.abs(dx + dy - 1) / Math.SQRT2]]) {
        const key = edgeKey(x, y, dir);
        if (edges[key]) options.push({ d: dist, key });
        else if (diagonals === "any") options.push({ d: dist + 0.12, key });
      }
    }
    return options.sort((a, b) => a.d - b.d)[0].key;
  }

  /* ¿El puntero está hacia el centro de la casilla, lejos de sus bordes? */
  nearCenter(fx, fy) {
    const dx = fx - Math.floor(fx), dy = fy - Math.floor(fy);
    return Math.min(dx, 1 - dx, dy, 1 - dy) > 0.24;
  }

  /* Muro en diagonal: la que pase más cerca del puntero (\ o /) */
  diagonalAt(fx, fy) {
    const x = Math.floor(fx), y = Math.floor(fy);
    const dx = fx - x, dy = fy - y;
    return Math.abs(dx - dy) <= Math.abs(dx + dy - 1) ? "d" : "a";
  }

  /* Dónde se ve una ficha, en coordenadas de pantalla: para anclarle un menú */
  tokenBox(id) {
    const g = this._geom, c = this.data.chars.find(x => x.id === id);
    if (!g || !c || c.mx === null) return null;
    const n = footprint(c), box = this.canvas.getBoundingClientRect();
    return { x: box.left + g.originX + (c.mx + n / 2) * g.cell, y: box.top + g.originY + (c.my + n / 2) * g.cell, r: n * g.cell / 2, board: box };
  }

  /* Una ficha grande responde en todas las casillas que ocupa. */
  tokenAt(x, y) {
    const map = this.data.map;
    return this.data.chars.find(c => {
      if (c.mapId !== map.id || c.mx === null) return false;
      const n = footprint(c);
      return x >= c.mx && x < c.mx + n && y >= c.my && y < c.my + n;
    });
  }

  pressToken(id, e) {
    const twice = this.tappedTwice(id);
    if (this.opts.onToken) this.opts.onToken(id, e, twice);
  }

  canDrag(c) { return this.mode === "dm" || c.id === this.data.you; }

  /* ---------- Interacción ---------- */
  bind() {
    const cv = this.canvas;
    /* El polígono de una plantilla se cierra con Intro y se deja con Esc, que
       también suelta un muro a medio trazar */
    this._listen(document, "keydown", e => {
      if (cv.isConnected && e.key === "Escape" && (this.edgeStroke || this.wallStroke)) { this.cancelGesture(); return this.draw(); }
      if (!cv.isConnected || !this.pending || this.pending.kind !== "poly") return;
      if (e.key === "Enter") { e.preventDefault(); this.finishPoly(); }
      if (e.key === "Escape") { this.pending = null; this.draw(); }
    });
    cv.style.touchAction = "none";
    this.touches = new Map();
    this.pinch = null;
    this._pinchIds = new Set();
    /* Sin foco el pointerup puede no llegar y quedarían dedos fantasma */
    if (typeof window !== "undefined" && window.addEventListener) {
      this._listen(window, "blur", () => this.resetPointers());
    }
    this._listen(document, "visibilitychange", () => {
      if (document.hidden) this.resetPointers();
    });

    this._listen(cv, "pointerdown", e => {
      if (e.pointerType !== "touch" && this.touches.size >= 2) return;
      if (!this.data.map) return;
      const p = this.toCell(e.clientX, e.clientY);
      if (!p) return;
      const map = this.data.map;
      const inside = p.x >= 0 && p.y >= 0 && p.x < map.cols && p.y < map.rows;

      if (e.pointerType === "touch") {
        this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.touches.size >= 2) {
          for (const id of this.touches.keys()) this._pinchIds.add(id);
          this.cancelGesture();
          if (this.touches.size === 2) this.startPinch();
          else this.pinch = null;
          return this.draw();
        }
      }

      /* Señalar un punto: lo ve toda la mesa */
      if (inside && e.altKey && this.opts.onPing) { this.opts.onPing(p.x, p.y); return; }

      if (e.button === 2 || e.button === 1 || (e.shiftKey && this.tool === "pan")) {
        this.startPan(e);
        return;
      }
      if (!inside) return;

      /* Plantilla pendiente de colocar */
      if (this.pending && this.pending.kind === "poly") {
        const pt = [this.snap(p.fx), this.snap(p.fy)];
        const pd = this.pending;
        if (!pd.started) { this.pending = { ...pd, started: true, x: pt[0], y: pt[1], points: [[0, 0]] }; return this.draw(); }
        const rel = [pt[0] - pd.x, pt[1] - pd.y];
        const closing = pd.points.length > 2 && Math.hypot(rel[0], rel[1]) < 0.4;
        if (closing || e.detail >= 2) return this.finishPoly();
        const last = pd.points[pd.points.length - 1];
        if (last[0] !== rel[0] || last[1] !== rel[1]) pd.points = [...pd.points, rel];
        return this.draw();
      }
      if (this.pending) {
        this.pending = { ...this.pending, x: this.snap(p.fx), y: this.snap(p.fy) };
        this.placing = true;
        cv.setPointerCapture(e.pointerId);
        return this.draw();
      }

      if (this.tool === "measure") {
        this.measure = { from: { x: p.x, y: p.y }, to: { x: p.x, y: p.y } };
        cv.setPointerCapture(e.pointerId);
        return this.draw();
      }

      if (this.mode === "dm" && (this.tool === "cell" || this.tool === "layer")) {
        this.painting = this.tool;
        this.lastPaint = null;
        /* Sala: se sigue pintando la sala en curso (la empieza el botón
           «Sala»); si el trazo empieza dentro de otra, se pasa a esa */
        if (this.tool === "layer" && this.layer === "rooms" && this.layerValue) {
          const here = Number((map.rooms || {})[cellKey(p.x, p.y)]);
          if (here) this.roomId = here;
          else if (!this.roomId) this.roomId = nextRoomId(map);
          this.opts.onRoom && this.opts.onRoom(this.roomId);
        }
        this.paintAt(p);
        cv.setPointerCapture(e.pointerId);
        return;
      }
      /* Muro libre: se traza como un dibujo y, si se deja quieto el puntero,
         toma la forma que se estaba dibujando. Con Mayúsculas, en línea recta
         desde donde se empezó. */
      if (this.mode === "dm" && this.tool === "freewall") {
        this.wallStroke = new FreeStroke([p.fx, p.fy], [e.clientX, e.clientY], { straight: e.shiftKey, onShape: () => this.draw() });
        cv.setPointerCapture(e.pointerId);
        return this.draw();
      }
      /* Sobre un muro libre, la goma, la puerta y la ventana actúan sobre él */
      const opening = this.tool === "door" || this.tool === "window";
      if (this.mode === "dm" && (this.tool === "erase" || opening) && this.freeWallAt(p.fx, p.fy)) {
        if (opening) return this.opts.onWallDoor && this.opts.onWallDoor(p.fx, p.fy);
        this.painting = "eraseFree";
        this.opts.onWallCut && this.opts.onWallCut(p.fx, p.fy);
        cv.setPointerCapture(e.pointerId);
        return;
      }
      if (this.mode === "dm" && this.tool === "erase") {
        this.painting = this.tool;
        this.opts.onEdge && this.opts.onEdge([this.edgeAt(p.fx, p.fy, "existing")], this.tool);
        cv.setPointerCapture(e.pointerId);
        return;
      }
      /* Jugando, la puerta solo se abre o se cierra: no se traza nada */
      if (this.mode === "dm" && this.tool === "door" && this.playing) return this.opts.onEdge && this.opts.onEdge([this.edgeAt(p.fx, p.fy, "any")], this.tool);
      /* Muro, puerta y ventana se deciden con el trazo entero y se ponen al
         soltar; mientras, se ve por dónde van */
      if (this.mode === "dm" && (this.tool === "wall" || opening)) {
        this.edgeStroke = { tool: this.tool, points: [[p.fx, p.fy]] };
        cv.setPointerCapture(e.pointerId);
        return this.draw();
      }
      /* Dibujo a mano alzada: lo pueden usar el DM y los jugadores */
      if (this.tool === "draw") {
        this.stroke = { points: [[p.fx, p.fy]] };
        cv.setPointerCapture(e.pointerId);
        return this.draw();
      }
      if (this.tool === "drawErase") {
        const hit = this.drawingAt(p.fx, p.fy);
        if (hit && this.opts.onDrawingErase) this.opts.onDrawingErase(hit.id);
        return;
      }
      if (this.mode === "dm" && this.tool === "pin") return this.opts.onPin && this.opts.onPin(p.x, p.y);
      if (this.mode === "dm" && this.tool === "sound") return this.opts.onSound && this.opts.onSound(p.x, p.y);
      if (this.mode === "dm" && this.tool === "portal") return this.opts.onPortal && this.opts.onPortal(p.x, p.y);

      const token = this.tokenAt(p.x, p.y);
      if (token && this.canDrag(token)) {
        if (e.shiftKey && this.mode === "dm") {
          this.selection.has(token.id) ? this.selection.delete(token.id) : this.selection.add(token.id);
          return this.draw();
        }
        const group = this.selection.has(token.id)
          ? [...this.selection].map(id => this.data.chars.find(c => c.id === id)).filter(c => c && this.canDrag(c))
          : [token];
        this.drag = {
          id: token.id, from: { x: token.mx, y: token.my }, at: { x: p.x, y: p.y }, moved: false, ok: true,
          group: group.map(c => ({ id: c.id, dx: c.mx - token.mx, dy: c.my - token.my })),
          range: this.rangeFor(token)
        };
        cv.setPointerCapture(e.pointerId);
        return this.draw();
      }

      /* En el DM responde al momento. En lo demás se espera a soltar: el dedo
         puede haber empezado encima de una ficha para arrastrar el mapa */
      if (token && !this.canDrag(token) && this.mode === "dm") {
        this.pressToken(token.id, e);
        return;
      }

      /* Sitio vacío. Con ratón, el DM traza un recuadro para elegir fichas.
         En todo lo demás se espera a ver qué hace el dedo: si se queda quieto
         es un toque (mover, colocar, señalar) y si se mueve, arrastra el mapa.
         Sin esto, en el móvil no había forma de recorrer un plano con zoom. */
      const touch = e.pointerType === "touch";
      if (this.mode === "dm" && !touch) {
        const prev = [...this.selection];
        if (!e.shiftKey) this.selection.clear();
        this.band = { from: { x: p.fx, y: p.fy }, to: { x: p.fx, y: p.fy }, prev };
        cv.setPointerCapture(e.pointerId);
        return this.draw();
      }
      this.tap = {
        x: e.clientX, y: e.clientY, cell: { x: p.x, y: p.y }, moved: false,
        token: token ? token.id : "", from: this.currentCenter()
      };
      cv.setPointerCapture(e.pointerId);
    });

    this._listen(cv, "pointermove", e => {
      if (e.pointerType !== "touch" && this.touches.size >= 2) return;
      if (e.pointerType === "touch") {
        if (!this.touches.has(e.pointerId)) return;
        this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.touches.size === 2) return this.movePinch();
        if (this.touches.size > 2) return;
        if (this._pinchIds.has(e.pointerId)) return;
      }
      const p = this.toCell(e.clientX, e.clientY);
      if (!p) return;
      if (this.pan) {
        if (this.beginManualPan(this.pan.from)) {
          this.center = this.pannedCenter(this.pan.from, e.clientX - this.pan.x, e.clientY - this.pan.y);
        }
        return this.redraw();
      }
      if (this.placing) {
        const dx = p.fx - this.pending.x, dy = p.fy - this.pending.y;
        if (Math.hypot(dx, dy) > 0.3 && !["circle", "square", "ring"].includes(this.pending.kind)) {
          this.pending.angle = Math.atan2(dy, dx);
        }
        return this.redraw();
      }
      if (this.measure) {
        if (this.measure.done) return;   // ya se soltó: la medida se queda quieta
        this.measure.to = { x: p.x, y: p.y };
        return this.redraw();
      }
      if (this.painting === "eraseFree" || (this.painting === "erase" && this.freeWallAt(p.fx, p.fy))) {
        if (this.freeWallAt(p.fx, p.fy) && this.opts.onWallCut) this.opts.onWallCut(p.fx, p.fy);
        if (this.painting === "eraseFree") this.opts.onEdge && this.opts.onEdge([this.edgeAt(p.fx, p.fy, true)], "erase");
        return;
      }
      if (this.wallStroke) {
        this.wallStroke.move([p.fx, p.fy], [e.clientX, e.clientY], e.shiftKey);
        return this.redraw();
      }
      if (this.edgeStroke) {
        this.edgeStroke.points.push([p.fx, p.fy]);
        return this.redraw();
      }
      if (this.painting === "cell" || this.painting === "layer") {
        this.paintAt(p);
        return;
      }
      if (this.painting) {
        this.opts.onEdge && this.opts.onEdge([this.edgeAt(p.fx, p.fy, "existing")], this.painting);
        return;
      }
      if (this.stroke) {
        const last = this.stroke.points[this.stroke.points.length - 1];
        if (Math.hypot(p.fx - last[0], p.fy - last[1]) > 0.06) {
          this.stroke.points.push([p.fx, p.fy]);
          this.redraw();
        }
        return;
      }
      if (this.tap) {
        const dx = e.clientX - this.tap.x, dy = e.clientY - this.tap.y;
        if (!this.tap.moved && Math.hypot(dx, dy) < 9) return;   // margen para que un toque siga siendo un toque
        this.tap.moved = true;
        if (this.beginManualPan(this.tap.from)) this.center = this.pannedCenter(this.tap.from, dx, dy);
        return this.redraw();
      }
      if (this.band) { this.band.to = { x: p.fx, y: p.fy }; return this.redraw(); }
      if (this.drag) {
        if (this.drag.at.x !== p.x || this.drag.at.y !== p.y) {
          this.drag.at = { x: p.x, y: p.y };
          this.drag.moved = true;
          const who = this.data.chars.find(c => c.id === this.drag.id);
          this.drag.ok = !(who && this.drag.group.length === 1
            && fits(this.data.map, this.data.chars, who, p.x, p.y));
          this.redraw();
        }
        return;
      }
      /* El polígono: el lado que falta sigue al puntero */
      if (this.pending && this.pending.kind === "poly") {
        if (this.pending.started) this.pending.hover = [this.snap(p.fx) - this.pending.x, this.snap(p.fy) - this.pending.y];
        return this.redraw();
      }
      /* La plantilla va pegada al cursor hasta que se suelta con un clic */
      if (this.pending) {
        this.pending.x = this.snap(p.fx);
        this.pending.y = this.snap(p.fy);
        return this.redraw();
      }
      const key = p.x + "," + p.y;
      if (this.hover !== key) { this.hover = key; this.redraw(); }
    });

    const release = e => {
      if (e.pointerType !== "touch" && this.touches.size >= 2) return;
      const wasTouch = this.touches.delete(e.pointerId);
      const wasPinch = this._pinchIds.delete(e.pointerId);
      if (wasTouch && this.touches.size === 2) {
        for (const id of this.touches.keys()) this._pinchIds.add(id);
        this.cancelGesture();
        this.startPinch();
        return;
      }
      if (this.touches.size < 2) this.pinch = null;
      if (wasPinch) {
        if (!this.touches.size) this._pinchIds.clear();
        return this.draw();
      }
      if (this.pan) { this.pan = null; return; }
      if (this.placing) {
        this.placing = false;
        const shape = { ...this.pending };
        this.pending = null;
        /* Las áreas «privadas» se quedan en este navegador y no se mandan a
           nadie: sirven para mirar a ojo si el conjuro coge a los tres
           goblins antes de gastar el espacio. */
        if (shape.local) {
          this.localShapes = [...this.localShapes.slice(-5), shape];
          this.opts.onLocalShape && this.opts.onLocalShape(shape);
        } else this.opts.onShape && this.opts.onShape(shape);
        return this.draw();
      }
      if (this.measure) {
        this.measure.done = true;
        if (this.opts.onMeasureEnd) this.opts.onMeasureEnd(this.measure);
        setTimeout(() => { if (this.measure && this.measure.done) { this.measure = null; this.draw(); } }, 1600);
        return;
      }
      if (this.painting) { this.painting = null; this.lastPaint = null; return; }
      if (this.edgeStroke) {
        const { tool } = this.edgeStroke, keys = this.strokeEdges();
        this.edgeStroke = null;
        if (keys.length && this.opts.onEdge) this.opts.onEdge(keys, tool);
        return this.draw();
      }
      if (this.wallStroke) {
        const pts = this.wallStroke.end();
        this.wallStroke = null;
        if (pts && this.opts.onWall) this.opts.onWall(pts);
        return this.draw();
      }
      if (this.stroke) {
        const pts = simplify(this.stroke.points, 0.04);
        this.stroke = null;
        if (pts.length > 1 && this.opts.onDrawing) this.opts.onDrawing(pts);
        else if (pts.length === 1 && this.opts.onDrawing) this.opts.onDrawing([pts[0], [pts[0][0] + 0.01, pts[0][1] + 0.01]]);
        return this.draw();
      }
      if (this.tap) {
        const t = this.tap;
        this.tap = null;
        if (!t.moved) {
          if (this.pinging && this.opts.onPing) this.opts.onPing(t.cell.x, t.cell.y);
          else if (t.token) this.pressToken(t.token, e);
          else if (this.mode === "dm") this.opts.onCell && this.opts.onCell(t.cell.x, t.cell.y, e);
          else if (this.data.you && this.opts.onMove) {
            const me = this.data.chars.find(c => c.id === this.data.you);
            if (me && me.mx !== null) this.opts.onMove(this.data.you, t.cell.x, t.cell.y);
          }
        }
        return this.draw();
      }
      if (this.band) {
        const b = this.band;
        this.band = null;
        const x0 = Math.min(b.from.x, b.to.x), x1 = Math.max(b.from.x, b.to.x);
        const y0 = Math.min(b.from.y, b.to.y), y1 = Math.max(b.from.y, b.to.y);
        if (Math.abs(x1 - x0) < 0.4 && Math.abs(y1 - y0) < 0.4) {
          const p = this.toCell(e.clientX, e.clientY);
          if (p) this.opts.onCell && this.opts.onCell(p.x, p.y, e);
        } else if (this.data.map) {
          for (const c of this.data.chars) {
            if (c.mapId !== this.data.map.id || c.mx === null) continue;
            if (c.mx + 0.5 >= x0 && c.mx + 0.5 <= x1 && c.my + 0.5 >= y0 && c.my + 0.5 <= y1) this.selection.add(c.id);
          }
          this.opts.onSelect && this.opts.onSelect([...this.selection]);
        }
        return this.draw();
      }
      if (this.drag) {
        const { id, at, moved, group, from } = this.drag;
        this.drag = null;
        if (moved && this.opts.onMove) {
          const dx = at.x - from.x, dy = at.y - from.y;
          const until = performance.now() + 1500;
          for (const gi of group) this._held.set(gi.id, { x: from.x + gi.dx + dx, y: from.y + gi.dy + dy, until });
          setTimeout(() => this.draw(), 1550);
          if (group.length > 1) this.opts.onMoveMany(group.map(g => ({ id: g.id, x: from.x + g.dx + dx, y: from.y + g.dy + dy })));
          else this.opts.onMove(id, at.x, at.y);
        } else if (!moved) this.pressToken(id, e);
        this.draw();
      }
    };
    this._listen(cv, "pointerup", release);
    this._listen(cv, "pointercancel", e => {
      if (e.pointerType !== "touch" && this.touches.size >= 2) return;
      const wasTouch = this.touches.delete(e.pointerId);
      const wasPinch = this._pinchIds.delete(e.pointerId);
      this.cancelGesture();
      if (wasTouch && this.touches.size === 2) {
        for (const id of this.touches.keys()) this._pinchIds.add(id);
        this.startPinch();
      } else if (this.touches.size < 2) this.pinch = null;
      if (wasPinch && !this.touches.size) this._pinchIds.clear();
      this.draw();
    });
    this._listen(cv, "contextmenu", e => e.preventDefault());
    this._listen(cv, "pointerleave", () => { if (this.hover === null) return; this.hover = null; this.redraw(); });

    this._listen(cv, "wheel", e => {
      if (this.touches.size >= 2) { e.preventDefault(); return; }
      if (this.mode !== "dm" && !(this.data.map && this.data.map.playerZoom !== false)) return;
      if (!e.ctrlKey && !e.metaKey && this.mode !== "dm") return;
      const box = cv.getBoundingClientRect();
      const factor = wheelZoomFactor(e.deltaY, e.deltaMode, box.height);
      if (factor === 1) return;
      e.preventDefault();
      const anchor = this.toCell(e.clientX, e.clientY);
      if (anchor) { anchor.px = e.clientX - box.left; anchor.py = e.clientY - box.top; }
      this.zoomBy(factor, anchor);
    }, { passive: false });
  }

  snap(v) { return Math.round(v * 2) / 2; }

  /* Pinta la casilla bajo el puntero una sola vez por pasada */
  paintAt(p) {
    const map = this.data.map;
    if (!map || p.x < 0 || p.y < 0 || p.x >= map.cols || p.y >= map.rows) return;
    const key = p.x + "," + p.y;
    if (this.lastPaint === key) return;
    this.lastPaint = key;
    if (this.painting === "cell") this.opts.onPaintCell && this.opts.onPaintCell(p.x, p.y, this.brush);
    else if (this.painting === "layer") this.opts.onPaintLayer && this.opts.onPaintLayer(p.x, p.y, this.layer, this.layer === "rooms" && this.layerValue ? this.roomId : this.layerValue);
  }

  /* Los bordes que va a poner el trazo en curso. Sin arrastrar, el que se ha
     pulsado; en el centro de una casilla, su diagonal. Con el mapa lejos se
     pide más recorrido: ahí un temblor ya son varias casillas. */
  strokeEdges() {
    const { tool, points } = this.edgeStroke, map = this.data.map, [fx, fy] = points[0];
    const cell = (this._geom && this._geom.cell) || 40;
    const path = gridPath(points, { click: Math.max(0.4, 9 / cell), turn: Math.max(1, 26 / cell) });
    if (path) return pathEdges(path, map.cols, map.rows);
    if (tool === "wall" && this.nearCenter(fx, fy)) return [edgeKey(Math.floor(fx), Math.floor(fy), this.diagonalAt(fx, fy))];
    return [this.edgeAt(fx, fy, tool === "wall" ? false : "any")];
  }

  /* El muro libre más cercano al puntero, a menos de un tercio de casilla */
  freeWallAt(fx, fy) {
    let best = null, bestD = 0.3;
    for (const w of (this.data.map && this.data.map.walls) || []) {
      for (let i = 1; i < w.points.length; i++) {
        const dist = segDist(fx, fy, w.points[i - 1], w.points[i]);
        if (dist < bestD) { bestD = dist; best = w; }
      }
    }
    return best;
  }

  /* El trazo más cercano al puntero, si está a menos de un tercio de casilla */
  drawingAt(fx, fy) {
    let best = null, bestD = 0.35;
    for (const d of (this.data.map && this.data.map.drawings) || []) {
      for (let i = 1; i < d.points.length; i++) {
        const dist = segDist(fx, fy, d.points[i - 1], d.points[i]);
        if (dist < bestD) { bestD = dist; best = d; }
      }
    }
    return best;
  }

  freshGeom() {
    const map = this.data.map;
    if (!map) return null;
    const box = this.canvas.getBoundingClientRect();
    const g = this._geom;
    if (!this._stale && g && g.mapId === map.id && g.W === box.width && g.H === box.height) return g;
    if (box.width > 0 && box.height > 0) {
      const fresh = this.geometry();
      if (fresh) { this._geom = fresh; this._stale = false; }
      return fresh;
    }
    const last = this._lastGeom;
    if (!last || last.mapId !== map.id) return null;
    return this.manualZoom || this._lastGeomKey === this.cameraKey() ? last : null;
  }

  cameraKey() {
    const map = this.data.map;
    if (!map) return "";
    const room = map.roomFrame;
    const focusId = this.followMe ? this.data.you
      : this.data.session && this.data.session.focusId;
    const focus = (this.data.chars || []).find(c => c.id === focusId);
    return [map.id, map.cols, map.rows, map.camera, map.followSpan, map.partyZoom, map.playerZoom,
      room ? `${room.x},${room.y},${room.w},${room.h}` : "",
      this.followMe ? this.data.you : "",
      focusId || "",
      focus ? `${focus.mapId},${focus.mx},${focus.my}` : ""].join("|");
  }

  currentCenter() {
    const map = this.data.map;
    if (!map) return { x: 0, y: 0 };
    const g = this.freshGeom();
    if (g && Number.isFinite(g.cx) && Number.isFinite(g.cy)) return { x: g.cx, y: g.cy };
    return clampCenter(this.center, map.cols, map.rows, 0, 0, 1);
  }

  effectiveZoom() {
    const map = this.data.map;
    if (!map || this.mode === "dm") return this.zoom;
    if (this.manualZoom && map.playerZoom !== false) return this.zoom;
    const g = this.freshGeom();
    if (g && g.cell > 0) {
      const fit = Math.min(g.W / map.cols, g.H / map.rows);
      const z = g.cell / fit;
      this._cameraZoom = { key: this.cameraKey(), zoom: z };
      return z;
    }
    const cached = this._cameraZoom;
    return cached && cached.key === this.cameraKey() ? cached.zoom : null;
  }

  zoomBy(factor, anchor) {
    if (!Number.isFinite(factor) || factor <= 0 || factor === 1) return;
    const from = this.effectiveZoom();
    if (!(from > 0)) return;
    this.setZoom(from * factor, anchor);
  }

  beginManualPan(from) {
    if (this.opts && this.opts.screen) return false;
    if (this.manualZoom) return true;
    const map = this.data.map;
    if (!map || (this.mode !== "dm" && map.playerZoom === false)) return false;
    const eff = this.effectiveZoom();
    if (!(eff > 0)) return false;
    if (this.mode !== "dm") {
      this._zoomFloor = Math.min(1, eff);
      this._zoomCap = Math.max(10, eff * 1.5);
    }
    this.zoom = eff;
    this.manualZoom = true;
    if (finitePoint(from)) this.center = { ...from };
    return true;
  }

  pannedCenter(from, dx, dy) {
    const map = this.data.map, g = this.freshGeom();
    if (!map || !g || !(g.cell > 0)) return this.center;
    const z = this.effectiveZoom();
    return clampCenter(
      { x: from.x - dx / g.cell, y: from.y - dy / g.cell },
      map.cols, map.rows, g.W, g.H, z > 0 ? z : this.zoom);
  }

  cancelGesture() {
    if (this.band && this.band.prev) this.selection = new Set(this.band.prev);
    this.pan = this.painting = this.drag = this.band = this.measure = null;
    if (this.wallStroke) this.wallStroke.cancel();
    this.tap = this.stroke = this.wallStroke = this.edgeStroke = null;
    this.placing = false;
    this.lastPaint = null;
  }

  resetPointers() {
    if (this.touches) this.touches.clear();
    if (this._pinchIds) this._pinchIds.clear();
    this.pinch = null;
    this.hover = null;
    this.cancelGesture();
    this.draw();
  }

  startPan(e) {
    this.pan = { x: e.clientX, y: e.clientY, from: this.currentCenter() };
    this.canvas.setPointerCapture(e.pointerId);
  }

  startPinch() {
    const [a, b] = [...this.touches.values()];
    const map = this.data.map;
    this.tap = null;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    this.pinch = {
      dist: pinchDistance(a, b),
      zoom: this.effectiveZoom(),
      anchor: this.toCell(mid.x, mid.y) || { fx: map.cols / 2, fy: map.rows / 2 }
    };
  }

  /* Dos dedos: separar y juntar acerca y aleja, y moverlos a la vez desplaza. */
  movePinch() {
    if (!this.pinch || !(this.pinch.zoom > 0)) return;
    const [a, b] = [...this.touches.values()];
    if (!a || !b) return;
    const box = this.canvas.getBoundingClientRect();
    const anchor = {
      ...this.pinch.anchor,
      px: (a.x + b.x) / 2 - box.left,
      py: (a.y + b.y) / 2 - box.top
    };
    this.setZoom(this.pinch.zoom * (pinchDistance(a, b) / this.pinch.dist), anchor);
  }

  fitZoom() {
    this._cam = null;
    this.manualZoom = false;
    this.zoom = 1;
    this.center = null;
    this._zoomFloor = 1;
    this._zoomCap = 10;
    this.draw();
    this.opts.onZoom && this.opts.onZoom(this.zoom);
  }

  setZoom(value, anchor) {
    if (this.opts && this.opts.screen) return;
    const map = this.data.map;
    const free = this.mode === "dm" || (map && map.playerZoom !== false);
    if (!free || !Number.isFinite(value)) return;
    const fromCamera = this.mode !== "dm" && !this.manualZoom;
    const eff = fromCamera ? this.effectiveZoom() : null;
    const floor = this.mode === "dm" ? 1
      : fromCamera ? (eff > 0 ? Math.min(1, eff) : 1)
      : Math.min(1, this._zoomFloor || 1);
    const cap = this.mode === "dm" ? 10
      : fromCamera ? (eff > 0 ? Math.max(10, eff * 1.5) : 10)
      : Math.max(10, this._zoomCap || 10);
    const z = clamp(value, floor, cap);
    if (fromCamera && eff > 0 && Math.abs(z - eff) < 1e-9 && Math.abs(value - eff) >= 1e-9) return;
    if (fromCamera) {
      this._zoomFloor = floor;
      this._zoomCap = cap;
    }
    const seen = this.currentCenter();
    this.zoom = z;
    this.manualZoom = true;
    if (map) {
      const box = this.canvas.getBoundingClientRect();
      if (!(box.width > 0) || !(box.height > 0)) {
        const keep = finitePoint(this.center) ? this.center
          : anchor && Number.isFinite(anchor.fx) && Number.isFinite(anchor.fy) ? { x: anchor.fx, y: anchor.fy }
          : seen;
        this.center = clampCenter(keep, map.cols, map.rows, box.width, box.height, z);
      } else if (anchor && Number.isFinite(anchor.px) && Number.isFinite(anchor.py)
        && Number.isFinite(anchor.fx) && Number.isFinite(anchor.fy)) {
        this.center = anchoredCenter(anchor, anchor.px, anchor.py, box.width, box.height, map.cols, map.rows, z);
      } else {
        this.center = clampCenter(seen, map.cols, map.rows, box.width, box.height, z);
      }
    }
    this.redraw();
    this.opts.onZoom && this.opts.onZoom(this.zoom);
  }

  /* Hasta dónde llega una ficha con lo que le queda de velocidad */
  rangeFor(c) {
    const map = this.data.map;
    const session = this.data.session;
    if (!map || !session || session.showMoveRange === false) return null;
    const speed = Math.max(0, (c.speed || 30) - (c.used && c.used.move || 0));
    if (!speed) return null;
    const busy = new Set();
    for (const other of this.data.chars) {
      if (other.id === c.id || other.mapId !== map.id || other.mx === null) continue;
      for (const [x, y] of occupied(other)) busy.add(cellKey(x, y));
    }
    return reachableCells(map, { x: c.mx, y: c.my }, speed, { blocked: (x, y) => busy.has(cellKey(x, y)) });
  }

  /* ---------- Dibujado ---------- */
  draw() {
    if (this._dead) return;
    this._frame++;
    const began = performance.now();
    this.pace(began);
    this._drawnAt = began;
    this._stale = false;
    this._moving = false;
    this._aura = false;
    this._ambient = false;
    const g = this._geom = this.geometry();
    const ctx = this.ctx;
    const { map, chars, session } = this.data;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (!g || !map) { ctx.clearRect(0, 0, this.canvas.width, this.canvas.height); return; }
    const X = c => g.originX + c * g.cell;
    const Y = c => g.originY + c * g.cell;
    const dm = this.mode === "dm";
    /* El DM viendo el mapa como la party (lo usa el tutorial): lo que no ven,
       a oscuras, y sin lo que solo ve el DM */
    const preview = dm && !!this.partyPreview;
    const asParty = !dm || preview;

    /* Plano y cuadrícula: lo más caro de pintar (una imagen grande escalada)
       y lo que menos cambia. Se pinta una vez en un lienzo aparte y se copia
       mientras no cambien el encuadre ni el plano: al arrastrar fichas o al
       pasar el ratón ya no se reescala el mapa entero a cada fotograma. */
    if (!this.canvas.width || !this.canvas.height) return;   // pestaña oculta: no hay nada que pintar
    /* Mientras se arrastra o se acerca el mapa cambia todo el encuadre en cada
       fotograma: se copia de un plano ya encogido, y en cuanto se para se
       repinta con toda su nitidez. */
    const cam = [this.canvas.width, this.canvas.height, g.cell, g.originX, g.originY].join("|");
    if (this._camKey && this._camKey !== cam && this._camMap === map.id) this._fastUntil = began + 130;
    this._camKey = cam; this._camMap = map.id;
    const fast = began < (this._fastUntil || 0);
    if (fast) this.quickBase(ctx, g, map);
    else ctx.drawImage(this.baseLayer(g, map), 0, 0);
    ctx.setTransform(g.dpr, 0, 0, g.dpr, 0, 0);

    /* Lo que se mueve en el plano (agua, marea, fuego, niebla): encima del
       plano y debajo de la niebla de guerra, así lo no visto no se mueve */
    const fxOn = this.fxOn(map), now = performance.now() / 1000;
    /* Las auras de los estados siguen el mismo interruptor que el plano */
    this._fxNow = fxOn;
    let animating = false;
    const { fx, motion } = splitFx(map.fx), hasFx = fx.length > 0, plain = isPlain(map.atmos);
    const movingFx = hasFx && fx.some(f => !STILL_FX.has(f.k));
    if (motion && fxOn && !fast && this.paintMotion(ctx, g, map, motion, now)) animating = true;
    const A = hasFx || !plain ? getAtmos("map") : null;
    if (A) {
      /* El ambiente con la tarjeta gráfica: agua, luz, lluvia, niebla... */
      A.setScene(fx, map.cols, map.rows);
      A.setAtmos(map.atmos);
      A.lite = this.lite; A.rush = fast;
      const lights = this.tokenLights(chars, map, !dm ? this.visSet(map) : null);
      /* Solo se repinta sin parar si algo se mueve: agua, fuego, una antorcha
         o un tiempo que cae o avanza. Una noche despejada sin luces, no. */
      const weather = map.atmos && map.atmos.weather;
      const live = fxOn && (movingFx || lights.length > 0 || (weather && weather !== "clear" && weather !== "cloudy"));
      if (!live && this._frozen === undefined) this._frozen = now;
      if (live) this._frozen = undefined;
      A.render(ctx, { x: X(0), y: Y(0), cell: g.cell, cols: map.cols, rows: map.rows, vw: g.W, vh: g.H, dpr: g.dpr, minLight: dm && !preview ? 0.45 : 0 },
        live ? now : this._frozen, lights);
      animating = animating || live || A.moving;
    } else {
      if (fxOn && hasFx) {
        ctx.save();
        ctx.beginPath(); ctx.rect(X(0), Y(0), map.cols * g.cell, map.rows * g.cell); ctx.clip();
        ctx.translate(X(0), Y(0)); ctx.scale(g.cell, g.cell);
        drawFx(ctx, fx, now, g.cell);
        ctx.restore();
        if (movingFx) animating = true;
      }
      /* Sin WebGL, la hora al menos tiñe el plano */
      if (!plain) {
        const P = atmosParams(map.atmos);
        ctx.save();
        ctx.globalCompositeOperation = "multiply";
        ctx.fillStyle = `rgb(${P.amb.map(v => Math.round(Math.min(1, v) * 255)).join(",")})`;
        ctx.fillRect(X(0), Y(0), map.cols * g.cell, map.rows * g.cell);
        ctx.restore();
      }
    }

    /* Qué se ve */
    let seen = null;
    const known = this._known ? this._known(map.explored) : new Set(map.explored || []);
    if (dm) {
      seen = this.dmSight(map, chars, !!(session && session.revealAll));
    } else {
      seen = this.visSet(map);
    }

    /* La niebla pintada por el DM se mece (solo se ve: estorbar, ya estorbaba) */
    if (fxOn && map.cells) {
      const mist = this.mistCells(map, seen, known, asParty);
      if (mist.length) {
        ctx.save();
        ctx.beginPath(); ctx.rect(X(0), Y(0), map.cols * g.cell, map.rows * g.cell); ctx.clip();
        ctx.translate(X(0), Y(0)); ctx.scale(g.cell, g.cell);
        drawCellMist(ctx, mist, now);
        ctx.restore();
        animating = true;
      }
    }

    /* Todo lo quieto que va entre el plano y las fichas (vista, terreno,
       muros, áreas, chinchetas) se pinta una vez en su propia capa y se copia
       mientras no cambie. Con lluvia o en combate se repinta treinta veces por
       segundo, y aquí estaba casi todo el gasto. */
    const still = { map, seen, known, dm, preview, asParty, fxOn };
    if (fast) this.decor(ctx, g, still, X, Y);
    else {
      const parts = [map.edges, map.walls, map.cells, map.rough, map.vis, map.rooms, map.shapes, map.portals, map.pins, map.sounds, map.drawings, map.hints, map.fringe, seen, known];
      const key = [cam, map.id, dm, preview, fxOn, this.tool === "sound"].join("|"), L = this._decor;
      let cv = L && L.cv;
      if (!L || L.key !== key || parts.some((v, i) => v !== L.parts[i])) {
        cv = cv || document.createElement("canvas");
        if (cv.width !== this.canvas.width || cv.height !== this.canvas.height) { cv.width = this.canvas.width; cv.height = this.canvas.height; }
        const o = cv.getContext("2d");
        o.setTransform(1, 0, 0, 1, 0, 0);
        o.clearRect(0, 0, cv.width, cv.height);
        o.setTransform(g.dpr, 0, 0, g.dpr, 0, 0);
        this.decor(o, g, still, X, Y);
        this._decor = { cv, key, parts };
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(cv, 0, 0);
      ctx.setTransform(g.dpr, 0, 0, g.dpr, 0, 0);
    }
    /* Alcance de movimiento mientras se arrastra */
    if (this.drag && this.drag.range) {
      ctx.fillStyle = COLORS.reach;
      for (const k of this.drag.range.keys()) {
        const [x, y] = k.split(",").map(Number);
        ctx.fillRect(X(x) + 1, Y(y) + 1, g.cell - 2, g.cell - 2);
      }
    }
    for (const s of this.localShapes) this.shape(ctx, g, s, X, Y);
    if (this.pending) this.shape(ctx, g, this.pending, X, Y, true);
    if (this.wallStroke || this.edgeStroke) {
      const lines = this.wallStroke ? [this.wallStroke.path] : this.strokeEdges().map(edgeEnds);
      ctx.save();
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.lineWidth = Math.max(2, g.cell * 0.12);
      ctx.strokeStyle = this.wallStroke ? (this.wallStroke.shape ? COLORS.measure : COLORS.wall) : COLORS[this.edgeStroke.tool];
      ctx.globalAlpha = this.wallStroke && this.wallStroke.shape ? 1 : 0.75;
      ctx.beginPath();
      for (const pts of lines) pts.forEach(([px, py], i) => (i ? ctx.lineTo(X(px), Y(py)) : ctx.moveTo(X(px), Y(py))));
      ctx.stroke();
      ctx.restore();
    }
    if (this.stroke) this.stroke2d(ctx, g, this.stroke.points, this.drawColor || "#e0bd76", this.drawWidth || 0.08, X, Y, false);

    /* Fichas */
    const dragging = this.drag;
    const order = session && session.combat && session.combat.on ? session.combat.order : [];
    const nowId = order.length ? order[session.combat.index] : null;
    const t = performance.now();
    const drawn = new Map();   // dónde ha quedado cada ficha, para las flechas de «apunta a»
    const aimed = new Set(((this.data.session && this.data.session.aims) || []).map(a => a.to));
    for (const c of chars) {
      if (c.mapId !== map.id || c.mx === null) continue;
      let x = c.mx, y = c.my;
      let direct = false;
      if (dragging) {
        const inGroup = dragging.group.find(gi => gi.id === c.id);
        if (inGroup) {
          x = dragging.from.x + inGroup.dx + (dragging.at.x - dragging.from.x);
          y = dragging.from.y + inGroup.dy + (dragging.at.y - dragging.from.y);
          direct = true;
        }
      }
      /* Recién soltada: se queda donde la dejó el dedo hasta que el servidor
         confirme. Si lo rechaza, vuelve deslizándose a su sitio. */
      const held = this._held.get(c.id);
      if (!direct && held) {
        if (held.x === c.mx && held.y === c.my) this._held.delete(c.id);
        else if (t < held.until) { x = held.x; y = held.y; direct = true; }
        else this._held.delete(c.id);
      }
      /* Lo recordado se pinta aunque ahora mismo no se vea: para eso se recuerda. */
      if (preview && c.hidden) continue;
      if (asParty && !c.memory && seen) {
        const n = footprint(c);
        let visible = false;
        for (let dy = 0; dy < n && !visible; dy++) for (let dx = 0; dx < n; dx++)
          if (seen.has(cellKey(x + dx, y + dy))) { visible = true; break; }
        if (!visible) continue;
      }
      let pos;
      if (direct) {
        this._glide.set(c.id, { fx: x, fy: y, tx: x, ty: y, t0: t, mapId: c.mapId, frame: this._frame });
        pos = { x, y };
      } else pos = this.glide(c, x, y, t);
      /* Quien pega cuerpo a cuerpo se echa encima de su objetivo y vuelve */
      for (const run of this._runs) {
        if (run.from !== c.id) continue;
        const l = lungeOf(run, t), o = l && chars.find(q => q.id === l.id);
        if (!o || o.mx === null || o.mx === undefined) continue;
        const half = (footprint(o) - footprint(c)) / 2, dx = o.mx + half - pos.x, dy = o.my + half - pos.y, d = Math.hypot(dx, dy) || 1, far = Math.min(.55, d * .45) * l.k;
        pos = { x: pos.x + dx / d * far, y: pos.y + dy / d * far };
      }
      const span = g.cell * footprint(c);
      const px0 = X(pos.x), py0 = Y(pos.y), pad = Math.max(span * 1.6, c.light && map.dark ? c.light * g.cell : 0);
      const inView = px0 + span + pad >= 0 && py0 + span + pad >= 0 && px0 - pad <= g.W && py0 - pad <= g.H;
      if (!c.memory) {
        drawn.set(c.id, { cx: px0 + span / 2, cy: py0 + span / 2, r: span * 0.4, color: c.color });
      }
      if (!inView) continue;
      const born = this._born.get(c.id);
      const grow = born === undefined ? 1 : Math.min(1, (t - born) / 380);
      if (grow < 1) {
        /* Crece desde el centro de su casilla con un pequeño rebote */
        const ox = px0 + span / 2, oy = py0 + span / 2;
        const k = grow - 1, s = 1 + 2.2 * k * k * k + 1.2 * k * k;
        ctx.save();
        ctx.globalAlpha = Math.min(1, grow * 1.6);
        ctx.translate(ox, oy); ctx.scale(Math.max(0.01, s), Math.max(0.01, s)); ctx.translate(-ox, -oy);
        this._moving = true;
      } else if (born !== undefined) this._born.delete(c.id);
      this.token(ctx, g, c, pos.x, pos.y, X, Y, {
        now: c.id === nowId, selected: this.selection.has(c.id), target: this.target === c.id && !aimed.has(c.id), memory: !!c.memory,
        mark: this._marks.get(c.id), pulse: this._pulse && this._pulse.id === c.id ? this._pulse : null, t
      });
      if (grow < 1) ctx.restore();
    }
    this.aims(ctx, g, drawn, t);
    this.combatFx(ctx, g, drawn, t, X, Y);
    this.floats(ctx, g, drawn, t);

    /* Recuadro de selección */
    if (this.band) {
      const b = this.band;
      ctx.strokeStyle = COLORS.select;
      ctx.fillStyle = "rgba(200,155,74,.10)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      const x = X(Math.min(b.from.x, b.to.x)), y = Y(Math.min(b.from.y, b.to.y));
      const w = Math.abs(b.to.x - b.from.x) * g.cell, h = Math.abs(b.to.y - b.from.y) * g.cell;
      ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h);
      ctx.setLineDash([]);
    }

    /* Si la ficha no cabe ahí, se avisa antes de soltarla */
    if (dragging && dragging.moved && dragging.ok === false) {
      const who = chars.find(c => c.id === dragging.id);
      const n = who ? footprint(who) : 1;
      ctx.save();
      ctx.strokeStyle = "#b8383b";
      ctx.fillStyle = "rgba(184,56,59,.22)";
      ctx.lineWidth = Math.max(2, g.cell * 0.08);
      ctx.fillRect(X(dragging.at.x), Y(dragging.at.y), g.cell * n, g.cell * n);
      ctx.strokeRect(X(dragging.at.x), Y(dragging.at.y), g.cell * n, g.cell * n);
      ctx.restore();
    }

    /* Regla */
    if (this.measure) this.ruler(ctx, g, this.measure.from, this.measure.to, X, Y);
    if (dragging && dragging.moved) {
      this.ruler(ctx, g, dragging.from, dragging.at, X, Y, dragging.range);
    }

    /* Casilla bajo el ratón */
    if (this.hover && !dragging) {
      const [hx, hy] = this.hover.split(",").map(Number);
      if (hx >= 0 && hy >= 0 && hx < map.cols && hy < map.rows) {
        ctx.strokeStyle = COLORS.pick;
        ctx.lineWidth = 2;
        ctx.strokeRect(X(hx) + 1, Y(hy) + 1, g.cell - 2, g.cell - 2);
      }
    }

    /* Señal */
    const ping = session && session.ping;
    if (ping && ping.mapId === map.id && Date.now() - ping.ts < 4000) {
      const t = (Date.now() - ping.ts) / 4000;
      const cx = X(ping.x) + g.cell / 2, cy = Y(ping.y) + g.cell / 2;
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = ping.color || "#ffd27f";
      ctx.lineWidth = 3;
      for (const phase of [0, 0.33, 0.66]) {
        const f = ((t * 2 + phase) % 1);
        ctx.beginPath();
        ctx.arc(cx, cy, g.cell * (0.3 + f * 1.4), 0, Math.PI * 2);
        ctx.globalAlpha = (1 - t) * (1 - f) * 0.9;
        ctx.stroke();
      }
      ctx.restore();
      this._moving = true;
    }
    clearTimeout(this._settle);
    if (fast) this._settle = setTimeout(() => this.tick(), 150);
    if (this._moving) { this._want = 17; this.tick(); }
    /* El plano animado y las auras de los estados no necesitan los 60
       fotogramas: unos 24 bastan y dejan respirar al aparato. Un solo
       temporizador para los dos, y si ya hay otra animación, van con ella. */
    clearTimeout(this._fxTimer);
    if (this._moving) return;
    /* Solo la flecha de apuntado y el aro del turno: a 30 fotogramas justos,
       contados con el refresco de la pantalla (uno de cada dos a 60 Hz) */
    if (this._ambient && !animating && !this._aura) { this._want = 34; return this.ambientTick(); }
    if (animating || this._aura || this._ambient) {
      const every = this._ambient || (animating && map.atmos && /rain|storm|snow|blizzard/.test(map.atmos.weather)) ? 33 : 42;
      this._want = every + 12;                // el temporizador más lo que falte para el siguiente fotograma
      this._fxTimer = setTimeout(() => this.tick(), Math.max(4, every - (performance.now() - began)));
    }
  }

  /* Lo quieto que va encima del plano, en el orden de siempre */
  decor(ctx, g, { map, seen, known, dm, preview, asParty, fxOn }, X, Y) {
    if (seen && preview) {
      for (let y = 0; y < map.rows; y++) for (let x = 0; x < map.cols; x++) {
        const k = cellKey(x, y);
        if (seen.has(k)) continue;
        ctx.fillStyle = known.has(k) ? "rgba(4,5,9,.55)" : "rgba(4,5,9,.94)";
        ctx.fillRect(X(x), Y(y), g.cell + 0.5, g.cell + 0.5);
      }
    } else if (seen) {
      if (dm) {
        ctx.fillStyle = COLORS.sight;
        for (const [x, y, n] of this.runs(seen)) ctx.fillRect(X(x), Y(y), g.cell * n + 0.5, g.cell + 0.5);
      } else {
        this.fogLayer(ctx, g, map, seen, known, X, Y);
      }
    }

    /* Terreno pintado: niebla, oscuridad y luces fijas */
    const onScreen = (x, y, pad = 1) => X(x + pad) >= 0 && Y(y + pad) >= 0 && X(x - pad + 1) <= g.W && Y(y - pad + 1) <= g.H;
    const shown = (x, y) => onScreen(x, y) && !(asParty && seen && !seen.has(cellKey(x, y)) && !known.has(cellKey(x, y)));
    const land = this.cellsOf(map.cells || {});
    ctx.fillStyle = fxOn ? "rgba(168,178,196,.2)" : "rgba(168,178,196,.30)";
    for (const [x, y] of land.fog) if (shown(x, y)) ctx.fillRect(X(x), Y(y), g.cell + 0.5, g.cell + 0.5);
    ctx.fillStyle = dm ? "rgba(4,5,9,.62)" : "rgba(4,5,9,.9)";
    for (const [x, y] of land.dark) if (shown(x, y)) ctx.fillRect(X(x), Y(y), g.cell + 0.5, g.cell + 0.5);
    if (land.lit.length) {
      const litImg = glowSprite("255,206,130", 0);
      ctx.save();
      ctx.globalAlpha = 0.35;
      const rad = g.cell * 1.1;
      for (const [x, y] of land.lit) {
        if (!onScreen(x, y, 2) || (asParty && seen && !seen.has(cellKey(x, y)) && !known.has(cellKey(x, y)))) continue;
        const cx = X(x) + g.cell / 2, cy = Y(y) + g.cell / 2;
        ctx.drawImage(litImg, cx - rad, cy - rad, rad * 2, rad * 2);
      }
      ctx.restore();
    }

    /* Terreno difícil: rayado en diagonal, que se lee sin tapar el plano */
    const rough = Object.keys(map.rough || {});
    if (rough.length && g.cell > 5) {
      this.roughMarks(ctx, g, rough, X, Y, dm ? null : seen, known);
    }

    /* Lo que solo ve el DM: salas que se revelan al entrar, y lo que ha
       decidido enseñar u ocultar a mano */
    if (dm && !preview) this.dmLayers(ctx, g, map, X, Y);

    /* Plantillas de área */
    for (const s of map.shapes || []) {
      if (!dm && !s.party) continue;
      this.shape(ctx, g, s, X, Y);
    }

    /* Muros y puertas */
    const thick = Math.max(2, g.cell * 0.12), solid = [], glass = [];
    for (const { cx, cy, dir, type } of parsedEdges(map.edges)) {
      if (X(cx + 1) < -g.cell || Y(cy + 1) < -g.cell || X(cx) > g.W + g.cell || Y(cy) > g.H + g.cell) continue;   // fuera de la pantalla
      if (asParty && seen && !seen.has(cellKey(cx, cy)) && !known.has(cellKey(cx, cy))
        && !seen.has(cellKey(cx - (dir === "v" ? 1 : 0), cy - (dir === "h" ? 1 : 0)))) continue;
      let x1, y1, x2, y2;
      if (dir === "v") { x1 = X(cx); y1 = Y(cy); x2 = X(cx); y2 = Y(cy + 1); }
      else if (dir === "d") { x1 = X(cx); y1 = Y(cy); x2 = X(cx + 1); y2 = Y(cy + 1); }
      else if (dir === "a") { x1 = X(cx + 1); y1 = Y(cy); x2 = X(cx); y2 = Y(cy + 1); }
      else { x1 = X(cx); y1 = Y(cy); x2 = X(cx + 1); y2 = Y(cy); }
      if (type === "door" || type === "doorOpen") {
        /* Puerta: un bloque sobre el borde, macizo si está cerrada y hueco si
           está abierta. Igual en recto que en diagonal. */
        const len = Math.hypot(x2 - x1, y2 - y1), w = Math.max(4, g.cell * 0.2);
        ctx.save();
        ctx.translate((x1 + x2) / 2, (y1 + y2) / 2);
        ctx.rotate(Math.atan2(y2 - y1, x2 - x1));
        ctx.lineWidth = Math.max(1.5, g.cell * 0.05);
        ctx.strokeStyle = COLORS.door;
        ctx.fillStyle = type === "door" ? COLORS.door : "rgba(20,16,10,.55)";
        ctx.beginPath();
        ctx.roundRect(-len * 0.42, -w / 2, len * 0.84, w, w * 0.25);
        ctx.fill(); ctx.stroke();
        if (type === "door") {   // la junta de las hojas, para que se lea como puerta
          ctx.strokeStyle = "rgba(30,20,10,.7)";
          ctx.beginPath(); ctx.moveTo(0, -w / 2 + 1); ctx.lineTo(0, w / 2 - 1); ctx.stroke();
        }
        ctx.restore();
        continue;
      }
      (type === "window" ? glass : solid).push(x1, y1, x2, y2);
    }
    /* Los muros rectos, todos de un trazo */
    ctx.lineWidth = thick;
    ctx.lineCap = "round";
    for (const [list, tone, dash] of [[solid, COLORS.wall, []], [glass, COLORS.window, []]]) {
      if (!list.length) continue;
      ctx.strokeStyle = tone;
      ctx.setLineDash(dash);
      ctx.beginPath();
      for (let i = 0; i < list.length; i += 4) { ctx.moveTo(list[i], list[i + 1]); ctx.lineTo(list[i + 2], list[i + 3]); }
      ctx.stroke();
    }
    ctx.setLineDash([]);

    /* Muros libres, con los mismos colores que los de la cuadrícula (a los
       jugadores solo les llegan los que ya conocen) */
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = thick;
    for (const w of map.walls || []) {
      const type = w.type || "wall";
      ctx.strokeStyle = type === "door" ? COLORS.door : type === "doorOpen" ? COLORS.doorOpen : type === "window" ? COLORS.window : COLORS.wall;
      ctx.setLineDash(type === "doorOpen" ? [thick, thick * 1.6] : []);
      ctx.beginPath();
      w.points.forEach(([px, py], i) => (i ? ctx.lineTo(X(px), Y(py)) : ctx.moveTo(X(px), Y(py))));
      ctx.stroke();
    }
    ctx.setLineDash([]);

    /* Accesos a otros mapas */
    for (const p of map.portals || []) {
      if (asParty && seen && !seen.has(cellKey(p.x, p.y)) && !known.has(cellKey(p.x, p.y))) continue;
      const cx = X(p.x) + g.cell / 2, cy = Y(p.y) + g.cell / 2;
      ctx.save();
      /* El DM ve adónde lleva un pasadizo dentro del mismo mapa */
      if (dm && (!p.toMap || p.toMap === map.id) && p.toX !== null && p.toY !== null) {
        const ax = X(p.toX) + g.cell / 2, ay = Y(p.toY) + g.cell / 2;
        ctx.strokeStyle = "rgba(136,120,216,.7)";
        ctx.lineWidth = Math.max(1.2, g.cell * 0.04);
        ctx.setLineDash([g.cell * 0.15, g.cell * 0.12]);
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(ax, ay); ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath(); ctx.arc(ax, ay, g.cell * 0.28, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.strokeStyle = "#8878d8";
      ctx.fillStyle = "rgba(136,120,216,.22)";
      ctx.lineWidth = Math.max(1.5, g.cell * 0.06);
      ctx.beginPath();
      ctx.roundRect(X(p.x) + 2, Y(p.y) + 2, g.cell - 4, g.cell - 4, g.cell * 0.2);
      ctx.fill(); ctx.stroke();
      if (g.cell > 16) drawGlyph(ctx, "stairs", cx, cy, g.cell * 0.62, "#cfc7ee");
      ctx.restore();
    }

    /* Chinchetas: una placa con su marca. Las que solo ve el DM van en morado
       y con el borde a rayas, pero igual de sólidas: antes se quedaban en un
       emoji translúcido que casi no se veía sobre un plano oscuro. */
    for (const pin of map.pins || []) {
      if (asParty && !pin.party) continue;
      if (!onScreen(pin.x, pin.y)) continue;
      this.pinBadge(ctx, g, pin, X, Y);
    }
    if (dm && !preview) for (const s of map.sounds || []) this.soundBadge(ctx, g, s, X, Y, this.tool === "sound");

    /* Dibujos a mano alzada, y el que se está haciendo ahora */
    for (const d of map.drawings || []) this.stroke2d(ctx, g, d.points, d.color, d.width, X, Y, dm && !d.party);
  }

  /* Tiras de casillas, calculadas una vez por lista */
  runs(set) {
    if (!this._runsOf.has(set)) { if (this._runsOf.size > 6) this._runsOf.clear(); this._runsOf.set(set, cellRuns(set)); }
    return this._runsOf.get(set);
  }
  cellsOf(cells) {
    if (this._cellsOf && this._cellsOf.cells === cells) return this._cellsOf;
    const out = this._cellsOf = { cells, fog: [], dark: [], lit: [] };
    for (const [k, kind] of Object.entries(cells)) if (out[kind]) out[kind].push(k.split(",").map(Number));
    return out;
  }
  /* La niebla pintada por el DM que se ve desde esta vista, sin recalcularla
     en cada fotograma mientras no cambien las casillas ni lo que se ve */
  mistCells(map, seen, known, asParty) {
    const m = this._mist;
    if (m && m.cells === map.cells && m.seen === seen && m.known === known && m.asParty === asParty) return m.list;
    const list = this.cellsOf(map.cells).fog.filter(([x, y]) => !(asParty && seen && !seen.has(cellKey(x, y)) && !known.has(cellKey(x, y))));
    this._mist = { cells: map.cells, seen, known, asParty, list };
    return list;
  }

  /* ¿Llega el aparato? Se compara lo que tarda cada fotograma con lo que
     debería. Si va retrasado un rato, primero se afloja el ambiente (agua,
     lluvia, niebla: es suave y no se nota) y después la nitidez del lienzo. */
  pace(now) {
    const want = this._want, dt = now - (this._drawnAt || 0);
    this._want = 0;
    if (!want || dt > 600) return;
    this._lag = this._lag * 0.9 + Math.min(4, dt / want) * 0.1;
    if (this._lag < 1.7 || now - (this._cutAt || 0) < 900) return;
    this._cutAt = now;
    this._lag = 1.2;
    const map = this.data.map, { fx, motion } = splitFx(map && map.fx), A = map && (fx.length || !isPlain(map.atmos)) ? getAtmos("map") : null, M = motion ? getMotion("map") : null;
    if ((M && M.ease()) || (A && A.ease())) return;
    if (Math.min(this._dprCap, window.devicePixelRatio || 1) > 1.25) this._dprCap = Math.max(1.25, Math.min(this._dprCap, window.devicePixelRatio || 1) * 0.82);
    else if (M) M.ease(true);
  }

  /* El agua, el follaje y la lava de la foto, en movimiento (mapmotion.js) */
  paintMotion(ctx, g, map, motion, now) {
    const M = getMotion("map"), img = image(map.imageId);
    if (!M || !img || !img.complete || !img.naturalWidth || !M.loadMask(motion.m, () => this.redraw())) return false;
    const ig = map.imgGrid, W = img.naturalWidth, H = img.naturalHeight;
    M.setImage(map.imageId, img, W, H);
    if (!M.live) return false;
    M.render(ctx, { x: g.originX, y: g.originY, cell: g.cell, cols: map.cols, rows: map.rows, vw: g.W, vh: g.H, dpr: g.dpr, maxPixels: this.lite ? 0.8e6 : 2.4e6,
      ...(ig ? { off: [ig.x / W, ig.y / H], scale: [ig.w / W, ig.h / H] } : {}), wind: map.atmos ? map.atmos.wind : 30 }, now);
    return true;
  }

  /* El plano entero, encogido a un tamaño cómodo: de aquí se copia mientras el
     encuadre se mueve */
  smallPlan(map, img) {
    const ig = map.imgGrid;
    const key = `${map.imageId}|${map.cols}|${map.rows}|${gridSig(ig)}`;
    if (this._plan && this._plan.key === key) return this._plan;
    const k = Math.min(2048 / Math.max(map.cols, map.rows), Math.sqrt(3e6 / (map.cols * map.rows)), Math.max(8, (ig ? ig.w : img.naturalWidth / map.cols)));
    const cv = (this._plan && this._plan.cv) || document.createElement("canvas");
    cv.width = Math.max(1, Math.round(map.cols * k)); cv.height = Math.max(1, Math.round(map.rows * k));
    const c = cv.getContext("2d");
    c.fillStyle = "#12151d";
    c.fillRect(0, 0, cv.width, cv.height);
    c.imageSmoothingQuality = "high";
    const kx = cv.width / map.cols, ky = cv.height / map.rows;
    if (ig) c.drawImage(img, -ig.x * kx / ig.w, -ig.y * ky / ig.h, img.naturalWidth * kx / ig.w, img.naturalHeight * ky / ig.h);
    else c.drawImage(img, 0, 0, cv.width, cv.height);
    return (this._plan = { key, cv, k });
  }
  quickBase(ctx, g, map) {
    const img = image(map.imageId), ready = !!(img && img.complete && img.naturalWidth);
    ctx.setTransform(g.dpr, 0, 0, g.dpr, 0, 0);
    ctx.fillStyle = COLORS.void;
    ctx.fillRect(0, 0, g.W, g.H);
    /* Solo el trozo que se ve, en casillas */
    const x0 = Math.max(0, -g.originX / g.cell), y0 = Math.max(0, -g.originY / g.cell);
    const x1 = Math.min(map.cols, (g.W - g.originX) / g.cell), y1 = Math.min(map.rows, (g.H - g.originY) / g.cell);
    if (x1 <= x0 || y1 <= y0) return;
    const px = g.originX + x0 * g.cell, py = g.originY + y0 * g.cell, w = (x1 - x0) * g.cell, h = (y1 - y0) * g.cell;
    if (ready) {
      const plan = this.smallPlan(map, img), kx = plan.cv.width / map.cols, ky = plan.cv.height / map.rows;
      ctx.imageSmoothingQuality = "low";
      ctx.drawImage(plan.cv, x0 * kx, y0 * ky, (x1 - x0) * kx, (y1 - y0) * ky, px, py, w, h);
    } else {
      ctx.fillStyle = "#12151d";
      ctx.fillRect(px, py, w, h);
    }
    if (map.grid && g.cell > 6) {
      ctx.lineWidth = 1;
      ctx.strokeStyle = COLORS.grid;
      ctx.beginPath();
      for (let x = Math.ceil(x0); x <= x1; x++) { const at = g.originX + x * g.cell; ctx.moveTo(at, py); ctx.lineTo(at, py + h); }
      for (let y = Math.ceil(y0); y <= y1; y++) { const at = g.originY + y * g.cell; ctx.moveTo(px, at); ctx.lineTo(px + w, at); }
      ctx.stroke();
    }
  }

  baseLayer(g, map) {
    const img = image(map.imageId);
    const ready = !!(img && img.complete && img.naturalWidth);
    if (ready) this.smallPlan(map, img);      // preparado de antemano: el primer arrastre ya va suave
    const key = `${this.canvas.width}|${this.canvas.height}|${g.dpr}|${g.cell}|${g.originX}|${g.originY}|${map.imageId}|${ready}|${map.grid}|${map.cols}|${map.rows}|${gridSig(map.imgGrid)}`;
    if (this._base && this._base.key === key) return this._base.canvas;
    const off = (this._base && this._base.canvas) || document.createElement("canvas");
    if (off.width !== this.canvas.width || off.height !== this.canvas.height) { off.width = this.canvas.width; off.height = this.canvas.height; }
    const ctx = off.getContext("2d");
    ctx.setTransform(g.dpr, 0, 0, g.dpr, 0, 0);
    ctx.fillStyle = COLORS.void;
    ctx.fillRect(0, 0, g.W, g.H);
    const X = c => g.originX + c * g.cell;
    const Y = c => g.originY + c * g.cell;
    const ig = map.imgGrid;
    if (ready && ig) {
      /* La cuadrícula del plano ya está medida: la imagen se escala para que
         sus casillas midan lo mismo que las nuestras y se recorta al tablero.
         Lo que el tablero tenga fuera de la imagen queda de fondo. */
      const sx = g.cell / ig.w, sy = g.cell / ig.h;
      ctx.fillStyle = "#12151d";
      ctx.fillRect(X(0), Y(0), map.cols * g.cell, map.rows * g.cell);
      ctx.save();
      ctx.beginPath();
      ctx.rect(X(0), Y(0), map.cols * g.cell, map.rows * g.cell);
      ctx.clip();
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, X(0) - ig.x * sx, Y(0) - ig.y * sy, img.naturalWidth * sx, img.naturalHeight * sy);
      ctx.restore();
    } else if (ready) {
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, X(0), Y(0), map.cols * g.cell, map.rows * g.cell);
    } else {
      ctx.fillStyle = "#12151d";
      ctx.fillRect(X(0), Y(0), map.cols * g.cell, map.rows * g.cell);
    }
    if (map.grid && g.cell > 6) {
      ctx.lineWidth = 1;
      ctx.strokeStyle = COLORS.grid;
      ctx.beginPath();
      for (let x = 0; x <= map.cols; x++) { ctx.moveTo(X(x), Y(0)); ctx.lineTo(X(x), Y(map.rows)); }
      for (let y = 0; y <= map.rows; y++) { ctx.moveTo(X(0), Y(y)); ctx.lineTo(X(map.cols), Y(y)); }
      ctx.stroke();
    }
    this._base = { key, canvas: off };
    return off;
  }

  /* Rayas de terreno difícil, recortadas a cada casilla */
  roughMarks(ctx, g, keys, X, Y, seen, known) {
    ctx.save();
    ctx.strokeStyle = "rgba(214,170,96,.42)";
    ctx.lineWidth = Math.max(1, g.cell * 0.04);
    for (const k of keys) {
      if (seen && !seen.has(k) && !known.has(k)) continue;
      const cut = k.indexOf(","), x = +k.slice(0, cut), y = +k.slice(cut + 1);
      const px = X(x), py = Y(y), c = g.cell;
      if (px + c < 0 || py + c < 0 || px > g.W || py > g.H) continue;
      ctx.save();
      ctx.beginPath(); ctx.rect(px, py, c, c); ctx.clip();
      ctx.beginPath();
      for (let i = -1; i <= 2; i++) { ctx.moveTo(px + c * (i * 0.34), py + c); ctx.lineTo(px + c * (i * 0.34 + 1), py); }
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  /* Niebla de guerra con bordes suaves. Se arma una máscara de una celda por
     píxel (vista: nada; explorado: un velo leve; penumbra: bruma; el resto:
     negro), se difumina a poca resolución y se estira sobre el tablero. Así el
     borde de la vista sale redondeado y con degradado en vez de a escalones,
     y no cuesta nada por fotograma: solo se rehace cuando cambia lo que se ve. */
  fogLayer(ctx, g, map, seen, known, X, Y) {
    const key = [map.id, map.cols, map.rows, map.visible, map.explored, map.fringe].map(v => Array.isArray(v) ? v.length + ":" + v[0] + ":" + v[v.length - 1] : v).join("|");
    let fog = this._fog;
    if (!fog || fog.key !== key || fog.visible !== map.visible || fog.explored !== map.explored || fog.fringe !== map.fringe) {
      /* La niebla se pinta pegada a lo que se ve. Antes la máscara era de un
         píxel por casilla y se ampliaba suavizada: el degradado se comía
         media casilla de lo que no se ve y, junto a un muro, dejaba asomar el
         otro lado. Ahora cada casilla lleva RES píxeles y el borde se funde
         solo hacia dentro de la casilla vista (EDGE de su ancho): lo que no
         se ve queda entero a oscuras, sin llegar a ser un corte seco. */
      const W = map.cols + 2, H = map.rows + 2, RES = 6, EDGE = 0.3;
      /* Se recorre solo lo que se ve o se recuerda, de menos a más claro, en
         vez de preguntar por cada casilla del mapa. */
      const alpha = new Float32Array(W * H).fill(1);
      const mark = (keys, v) => {
        for (const k of keys) {
          const c = k.indexOf(","), x = +k.slice(0, c), y = +k.slice(c + 1);
          if (x >= -1 && y >= -1 && x <= map.cols && y <= map.rows) alpha[(y + 1) * W + (x + 1)] = v;
        }
      };
      mark(map.fringe || [], 0.6);
      mark(known, 0.24);
      mark(seen, 0);
      const mask = (fog && fog.mask) || document.createElement("canvas");
      const mctx = mask.getContext("2d");
      let img = fog && fog.img;
      if (!img || img.width !== W * RES || img.height !== H * RES) {
        mask.width = W * RES; mask.height = H * RES;
        img = mctx.createImageData(W * RES, H * RES);
      }
      fogMask(alpha, W, H, RES, EDGE, img.data);
      mctx.putImageData(img, 0, 0);
      const soft = mask;
      fog = this._fog = { key, visible: map.visible, explored: map.explored, fringe: map.fringe, mask, soft, img };
    }
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "medium";
    /* Por fuera del tablero no hace falta difuminar: se recorta al borde */
    ctx.beginPath();
    ctx.rect(X(0), Y(0), map.cols * g.cell, map.rows * g.cell);
    ctx.clip();
    ctx.drawImage(fog.soft, X(-1), Y(-1), (map.cols + 2) * g.cell, (map.rows + 2) * g.cell);
    ctx.restore();

    /* Algo se mueve en la penumbra: una sombra con un interrogante, sin
       nombre ni color. Del servidor solo llega dónde y cuánto ocupa. */
    for (const h of map.hints || []) {
      const n = h.n || 1;
      const cx = X(h.x) + (g.cell * n) / 2, cy = Y(h.y) + (g.cell * n) / 2, r = g.cell * n * 0.46;
      ctx.save();
      const grad = ctx.createRadialGradient(cx, cy, r * 0.15, cx, cy, r);
      grad.addColorStop(0, "rgba(14,12,18,.85)");
      grad.addColorStop(0.7, "rgba(14,12,18,.5)");
      grad.addColorStop(1, "rgba(14,12,18,0)");
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      if (g.cell > 12) {
        ctx.fillStyle = "rgba(226,214,190,.6)";
        ctx.font = `600 ${Math.round(g.cell * 0.46 * Math.min(n, 2))}px Roboto, system-ui, sans-serif`;
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText("?", cx, cy + 1);
      }
      ctx.restore();
    }
  }

  dmLayers(ctx, g, map, X, Y) {
    const tint = (keys, fill, stroke, dash) => {
      if (!keys.length) return;
      const { cells, set } = cellData(keys);
      ctx.save();
      ctx.fillStyle = fill;
      for (const [x, y] of cells) {
        ctx.fillRect(X(x), Y(y), g.cell + 0.5, g.cell + 0.5);
      }
      /* borde exterior de la mancha, para ver la forma de la zona */
      ctx.strokeStyle = stroke;
      ctx.lineWidth = Math.max(1.5, g.cell * 0.05);
      if (dash) ctx.setLineDash([g.cell * 0.18, g.cell * 0.12]);
      ctx.beginPath();
      for (const [x, y] of cells) {
        if (!set.has(cellKey(x - 1, y))) { ctx.moveTo(X(x), Y(y)); ctx.lineTo(X(x), Y(y + 1)); }
        if (!set.has(cellKey(x + 1, y))) { ctx.moveTo(X(x + 1), Y(y)); ctx.lineTo(X(x + 1), Y(y + 1)); }
        if (!set.has(cellKey(x, y - 1))) { ctx.moveTo(X(x), Y(y)); ctx.lineTo(X(x + 1), Y(y)); }
        if (!set.has(cellKey(x, y + 1))) { ctx.moveTo(X(x), Y(y + 1)); ctx.lineTo(X(x + 1), Y(y + 1)); }
      }
      ctx.stroke();
      ctx.restore();
    };
    /* Cada sala con su color, para distinguir dos pegadas */
    for (const { tone, keys } of roomLists(map.rooms)) {
      const [r, gg, b] = tone;
      tint(keys, `rgba(${r},${gg},${b},.12)`, `rgba(${r},${gg},${b},.8)`, true);
    }
    const vis = visLists(map.vis);
    tint(vis.show, "rgba(79,157,93,.16)", "rgba(110,190,125,.8)", false);
    tint(vis.hide, "rgba(60,40,90,.45)", "rgba(136,120,216,.85)", true);
  }

  /* Un trazo a mano alzada; los del DM que la party no ve, a rayas */
  stroke2d(ctx, g, points, color, width, X, Y, privateOne) {
    if (!points || points.length < 2) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.5, width * g.cell);
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    if (privateOne) { ctx.globalAlpha = 0.75; ctx.setLineDash([g.cell * 0.2, g.cell * 0.15]); }
    ctx.beginPath();
    ctx.moveTo(X(points[0][0]), Y(points[0][1]));
    for (let i = 1; i < points.length; i++) ctx.lineTo(X(points[i][0]), Y(points[i][1]));
    ctx.stroke();
    ctx.restore();
  }

  /* El daño y la cura, en cifras que suben desde la ficha y se apagan. Si la
     ficha no está a la vista, su cifra tampoco. */
  floats(ctx, g, drawn, t) {
    if (!this._floats.length) return;
    if (this.still()) { this._floats = []; this._bumpFx(); return; }
    const DUR = 1200;
    const before = this._floats.length;
    this._floats = this._floats.filter(f => t - f.t0 < DUR);
    if (this._floats.length !== before) this._bumpFx();
    const size = Math.round(Math.max(14, Math.min(42, g.cell * 0.5)));
    ctx.save();
    ctx.font = `800 ${size}px Roboto, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    for (const f of this._floats) {
      const at = drawn.get(f.id);
      if (!at) continue;
      const k = (t - f.t0) / DUR;
      if (k < 0) continue;
      /* Salta un poco más grande, se asienta y sube frenando */
      const pop = k < 0.15 ? 0.6 + (k / 0.15) * 0.6 : 1.2 - Math.min(0.2, (k - 0.15) * 0.8);
      const y = at.cy - at.r - size * (f.word === "crit" ? 1.35 : 0.4) - (1 - Math.pow(1 - k, 2)) * g.cell * 0.9;
      ctx.globalAlpha = k > 0.65 ? 1 - (k - 0.65) / 0.35 : 1;
      ctx.save();
      ctx.translate(at.cx, y);
      ctx.scale(f.word ? pop * .72 : pop, f.word ? pop * .72 : pop);
      ctx.lineWidth = Math.max(3, size * 0.18);
      ctx.strokeStyle = "rgba(8,9,12,.9)";
      ctx.strokeText(f.text, 0, 0);
      ctx.fillStyle = f.word === "crit" ? "#ffd27f" : f.word ? "#cfd5da" : f.hurt ? "#ff6b6b" : "#8fe39a";
      ctx.shadowColor = f.word === "crit" ? "rgba(255,190,80,.9)" : f.word ? "rgba(0,0,0,.6)" : f.hurt ? "rgba(255,60,60,.8)" : "rgba(120,230,140,.8)";
      ctx.shadowBlur = this.lite ? 0 : size * 0.5;
      ctx.fillText(f.text, 0, 0);
      ctx.restore();
    }
    ctx.restore();
    if (this._floats.some(f => f.t0 !== Infinity)) this._moving = true;
  }

  /* Las fichas que llevan luz (una antorcha) alumbran a su alrededor; solo
     las que se ven */
  visSet(map) {
    if (!map.visible) return null;
    if (this._vis && this._vis.list === map.visible) return this._vis.set;
    this._vis = { list: map.visible, set: new Set(map.visible) };
    return this._vis.set;
  }
  tokenLights(chars, map, seen) {
    const out = [];
    for (const c of chars || []) {
      if (!c.light || c.mapId !== map.id || c.mx === null || c.mx === undefined || (c.hp !== undefined && c.hp <= 0 && c.kind !== "pc")) continue;
      const cells = occupied(c), n = Math.sqrt(cells.length) || 1;
      if (seen && !cells.some(([x, y]) => seen.has(cellKey(x, y)))) continue;
      out.push({ x: c.mx + n / 2, y: c.my + n / 2, r: Math.min(30, c.light * 1.1), kind: 1, m: false, c: [1, 0.72, 0.42], s: 0 });
      if (out.length >= 12) break;
    }
    return out;
  }

  tick() {
    if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(this._anim);
    this._anim = requestAnimationFrame(() => this.draw());
  }

  ambientTick() {
    if (typeof requestAnimationFrame !== "function") return;
    if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(this._anim);
    const due = (this._drawnAt || 0) + 31;
    const step = () => {
      if (this._dead) return;
      if (performance.now() >= due) this.draw();
      else this._anim = requestAnimationFrame(step);
    };
    this._anim = requestAnimationFrame(step);
  }

  /* Quién apunta a quién: una flecha a rayas que avanza, del color del que
     apunta, y una mira roja alrededor del objetivo. Sin atacante (el DM
     marca un objetivo fuera de combate), solo la mira. */
  aims(ctx, g, drawn, t) {
    const list = ((this.data.session && this.data.session.aims) || []);
    if (!list.length) return;
    const wins = new Set(list.filter(a => a.src === "win").map(a => a.from));
    const marked = new Set();
    const moving = !this.still();
    for (const a of list) {
      if (a.src === "pick" && wins.has(a.from)) continue;     // la ventana abierta manda
      const to = drawn.get(a.to);
      if (!to) continue;
      const from = a.from && drawn.get(a.from);
      ctx.save();
      if (from && a.from !== a.to) {
        const dx = to.cx - from.cx, dy = to.cy - from.cy, d = Math.hypot(dx, dy);
        const ux = dx / d, uy = dy / d;
        const sx = from.cx + ux * (from.r + 3), sy = from.cy + uy * (from.r + 3);
        const ex = to.cx - ux * (to.r + Math.max(7, g.cell * 0.2)), ey = to.cy - uy * (to.r + Math.max(7, g.cell * 0.2));
        if (Math.hypot(ex - sx, ey - sy) > 4) {
          /* Un poco curvada, para que dos que se apuntan no se pisen */
          const bend = Math.min(d * 0.12, g.cell * 0.6);
          const mx = (sx + ex) / 2 - uy * bend, my = (sy + ey) / 2 + ux * bend;
          const w = Math.max(2, g.cell * 0.07);
          ctx.lineCap = "round";
          ctx.strokeStyle = "rgba(7,8,12,.7)"; ctx.lineWidth = w + 3;
          ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(mx, my, ex, ey); ctx.stroke();
          ctx.strokeStyle = from.color || "#e8c37a"; ctx.lineWidth = w;
          ctx.setLineDash([w * 3, w * 2.2]);
          ctx.lineDashOffset = moving ? -(t / 40) % (w * 5.2) : 0;
          ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(mx, my, ex, ey); ctx.stroke();
          ctx.setLineDash([]);
          /* Punta de flecha, en la dirección con la que llega la curva */
          const ang = Math.atan2(ey - my, ex - mx), hl = Math.max(8, g.cell * 0.22);
          ctx.fillStyle = from.color || "#e8c37a";
          ctx.strokeStyle = "rgba(7,8,12,.7)"; ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(ex + Math.cos(ang) * hl * 0.5, ey + Math.sin(ang) * hl * 0.5);
          ctx.lineTo(ex + Math.cos(ang + 2.5) * hl, ey + Math.sin(ang + 2.5) * hl);
          ctx.lineTo(ex + Math.cos(ang - 2.5) * hl, ey + Math.sin(ang - 2.5) * hl);
          ctx.closePath(); ctx.fill(); ctx.stroke();
        }
      }
      if (!marked.has(a.to)) {
        marked.add(a.to);
        /* La mira: un aro con cuatro marcas que gira despacio */
        const R = to.r + Math.max(6, g.cell * 0.16), spin = moving ? t / 1600 : 0;
        ctx.strokeStyle = COLORS.target; ctx.lineWidth = Math.max(2, g.cell * 0.06);
        ctx.setLineDash([R * 0.9, R * 0.68]); ctx.lineDashOffset = -spin * R * 2;
        ctx.beginPath(); ctx.arc(to.cx, to.cy, R, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        for (let k = 0; k < 4; k++) {
          const q = spin + k * Math.PI / 2;
          ctx.beginPath();
          ctx.moveTo(to.cx + Math.cos(q) * (R - g.cell * 0.08), to.cy + Math.sin(q) * (R - g.cell * 0.08));
          ctx.lineTo(to.cx + Math.cos(q) * (R + g.cell * 0.12), to.cy + Math.sin(q) * (R + g.cell * 0.12));
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    /* Las rayas avanzan unos 25 px por segundo: a 30 fotogramas el paso es de
       menos de un píxel y se ve igual que a 60, sin repintar el mapa entero
       sesenta veces por segundo durante todo el combate */
    if (moving) this._ambient = true;
  }

  acMark(ctx, g, extra, cx, cy, r) {
    const up = extra > 0, tone = up ? "#8fd694" : "#e07a6a";
    ctx.save();
    /* El aro: seis placas, como las de una armadura */
    const R = r + Math.max(6, g.cell * 0.2), w = Math.max(2, g.cell * 0.05);
    ctx.strokeStyle = tone; ctx.lineWidth = w; ctx.lineCap = "round";
    for (let i = 0; i < 6; i++) {
      const a0 = -Math.PI / 2 + i * Math.PI / 3 + 0.16, a1 = a0 + Math.PI / 3 - 0.32;
      ctx.beginPath(); ctx.arc(cx, cy, R, a0, a1); ctx.stroke();
    }
    /* El escudo con el número, abajo a la derecha */
    const s = Math.max(9, Math.min(g.cell * 0.2, r * 0.62));
    const bx = cx + r * 0.78, by = cy + r * 0.62;
    ctx.beginPath();
    ctx.moveTo(bx, by - s);
    ctx.quadraticCurveTo(bx + s * 0.95, by - s * 0.92, bx + s * 0.95, by - s * 0.55);
    ctx.quadraticCurveTo(bx + s * 0.9, by + s * 0.55, bx, by + s);
    ctx.quadraticCurveTo(bx - s * 0.9, by + s * 0.55, bx - s * 0.95, by - s * 0.55);
    ctx.quadraticCurveTo(bx - s * 0.95, by - s * 0.92, bx, by - s);
    ctx.closePath();
    ctx.fillStyle = up ? "#1f3a2a" : "#3a1f1f"; ctx.fill();
    ctx.lineWidth = Math.max(1.2, s * 0.12); ctx.strokeStyle = tone; ctx.stroke();
    ctx.fillStyle = up ? "#c9f2cd" : "#f4c4bb";
    ctx.font = `800 ${Math.round(s * 0.95)}px Roboto, system-ui, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(`${up ? "+" : "−"}${Math.abs(extra)}`, bx, by + s * 0.02);
    ctx.restore();
  }

  conditionBadges(ctx, g, conds, cx, cy, r) {
    const shown = conds.length > 3 ? conds.slice(0, 3) : conds;
    const extra = conds.length - shown.length;
    const total = shown.length + (extra ? 1 : 0);
    const br = Math.max(6, Math.min(g.cell * 0.17, r * 0.5));
    const spread = Math.min(Math.PI * 0.72, 0.5 + total * 0.26);
    const start = -Math.PI / 2 - spread / 2;
    const ring = r + br * 0.85;

    for (let i = 0; i < total; i++) {
      const a = total === 1 ? -Math.PI / 2 : start + (spread * i) / (total - 1);
      const bx = cx + Math.cos(a) * ring, by = cy + Math.sin(a) * ring;
      ctx.save();
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(10,12,17,.92)";
      ctx.fill();
      ctx.lineWidth = Math.max(1, br * 0.18);
      ctx.strokeStyle = "#b8383b";
      ctx.stroke();
      if (i < shown.length) {
        const mark = COND_MARKS[shown[i]] || COND_MARKS.otro;
        ctx.strokeStyle = "#f0d9c8";
        ctx.fillStyle = "#f0d9c8";
        ctx.lineWidth = Math.max(1.1, br * 0.2);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        mark(ctx, bx, by, br * 0.62);
      } else {
        ctx.fillStyle = "#f0d9c8";
        ctx.font = `700 ${Math.round(br * 1.05)}px Roboto, system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("+" + extra, bx, by + 0.5);
      }
      ctx.restore();
    }
  }

  /* Una fuente de sonido, solo en la vista del DM: el altavoz, y su alcance
     cuando se oye desde un punto (más marcado con la herramienta de sonido) */
  soundBadge(ctx, g, s, X, Y, active) {
    const cx = X(s.x) + g.cell / 2, cy = Y(s.y) + g.cell / 2;
    const r = Math.max(7, g.cell * 0.3);
    const tone = s.on ? "#7fd0ff" : "#6b7680";
    ctx.save();
    if (s.mode === "point") {
      ctx.beginPath();
      ctx.arc(cx, cy, (s.radius + 0.5) * g.cell, 0, Math.PI * 2);
      ctx.setLineDash([g.cell * 0.18, g.cell * 0.14]);
      ctx.strokeStyle = active ? "rgba(127,208,255,.75)" : "rgba(127,208,255,.28)";
      ctx.lineWidth = Math.max(1, g.cell * 0.03);
      ctx.stroke();
      if (active) { ctx.fillStyle = "rgba(127,208,255,.06)"; ctx.fill(); }
      ctx.setLineDash([]);
    }
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(9,11,16,.9)";
    ctx.fill();
    ctx.strokeStyle = tone;
    ctx.lineWidth = Math.max(2, g.cell * 0.07);
    if (!s.on) ctx.setLineDash([r * 0.55, r * 0.45]);
    ctx.stroke();
    ctx.setLineDash([]);
    drawGlyph(ctx, s.mode === "map" ? "music" : s.mode === "room" ? "room" : "volume", cx, cy, r * 1.25, tone);
    ctx.restore();
  }

  pinBadge(ctx, g, pin, X, Y) {
    const cx = X(pin.x) + g.cell / 2, cy = Y(pin.y) + g.cell / 2;
    const r = Math.max(7, g.cell * 0.3);
    const tone = pin.party ? "#d99a2b" : "#8878d8";
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(9,11,16,.9)";
    ctx.fill();
    ctx.strokeStyle = tone;
    ctx.lineWidth = Math.max(2, g.cell * 0.07);
    if (!pin.party) ctx.setLineDash([r * 0.55, r * 0.45]);
    ctx.stroke();
    ctx.setLineDash([]);
    PIN_MARKS[pin.kind] ? PIN_MARKS[pin.kind](ctx, cx, cy, r, tone) : PIN_MARKS.nota(ctx, cx, cy, r, tone);
    ctx.restore();
  }

  /* A quién pillaría esta área, para poder decidir antes de gastar el conjuro */
  covered(shape) {
    const map = this.data.map;
    if (!map) return [];
    const cells = shapeCells(map, shape);
    return this.data.chars.filter(c =>
      c.mapId === map.id && c.mx !== null && occupied(c).some(([x, y]) => cells.has(cellKey(x, y))));
  }

  shape(ctx, g, s, X, Y, ghost = false) {
    const step = this.data.map.feet || 5;
    const ox = X(s.x), oy = Y(s.y);
    ctx.save();
    ctx.globalAlpha = ghost ? 0.55 : 0.85;
    ctx.fillStyle = s.color + "33";
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 2;
    if (s.local) ctx.setLineDash([7, 5]);
    ctx.beginPath();
    /* El mismo contorno que decide a quién coge (shapeOutline) */
    let pts = shapeOutline(s, step);
    if (s.kind === "poly" && s.hover && ghost) pts = [...pts, s.hover];
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(ox + x * g.cell, oy + y * g.cell) : ctx.moveTo(ox + x * g.cell, oy + y * g.cell)));
    if (s.kind !== "poly" || pts.length > 2) ctx.closePath();
    if (s.kind === "ring" && s.inner > 0) {
      const ri = Math.min(s.inner, s.size - 1) / step * g.cell;
      ctx.moveTo(ox + ri, oy);
      ctx.arc(ox, oy, ri, 0, Math.PI * 2, true);
    }
    ctx.fill("evenodd");
    ctx.stroke();
    ctx.setLineDash([]);
    if (s.kind === "poly" && ghost) for (const [x, y] of s.points || []) { ctx.beginPath(); ctx.arc(ox + x * g.cell, oy + y * g.cell, 4, 0, Math.PI * 2); ctx.fillStyle = s.color; ctx.fill(); }
    if (s.label && g.cell > 14) {
      ctx.fillStyle = "#f2f3f4";
      ctx.font = `600 ${Math.max(10, Math.round(g.cell * 0.24))}px Roboto, system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(s.label, ox, oy - 4);
    }
    ctx.restore();
  }

  /* Cerrar el polígono de una plantilla libre y dejarlo puesto */
  finishPoly() {
    const pd = this.pending;
    if (!pd || pd.kind !== "poly") return;
    this.pending = null;
    if (pd.points && pd.points.length >= 3) {
      const shape = { ...pd };
      delete shape.started; delete shape.hover;
      if (shape.local) { this.localShapes = [...this.localShapes.slice(-5), shape]; this.opts.onLocalShape && this.opts.onLocalShape(shape); }
      else this.opts.onShape && this.opts.onShape(shape);
    }
    this.draw();
  }

  ruler(ctx, g, from, to, X, Y, range) {
    const map = this.data.map;
    const cells = gridDistance(from.x, from.y, to.x, to.y, map.diagonals);
    const feet = range && range.has(cellKey(to.x, to.y))
      ? range.get(cellKey(to.x, to.y)) * (map.feet || 5)
      : cells * (map.feet || 5);
    const ax = X(from.x) + g.cell / 2, ay = Y(from.y) + g.cell / 2;
    const bx = X(to.x) + g.cell / 2, by = Y(to.y) + g.cell / 2;
    ctx.save();
    ctx.strokeStyle = COLORS.measure;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(bx, by, 4, 0, Math.PI * 2); ctx.fillStyle = COLORS.measure; ctx.fill();

    const text = `${feet} pies · ${cells} ${cells === 1 ? "casilla" : "casillas"}`;
    ctx.font = `600 13px Roboto, system-ui, sans-serif`;
    const w = ctx.measureText(text).width + 12;
    const lx = clamp((ax + bx) / 2 - w / 2, 2, g.W - w - 2);
    const ly = clamp((ay + by) / 2 - 26, 2, g.H - 26);
    ctx.fillStyle = "rgba(7,8,12,.85)";
    ctx.strokeStyle = "rgba(127,208,255,.5)";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(lx, ly, w, 22, 6); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#cfe9ff";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(text, lx + w / 2, ly + 12);
    ctx.restore();
  }

  token(ctx, g, c, x, y, X, Y, { now, selected, target, memory, mark, pulse, t = 0 } = {}) {
    const n = footprint(c);
    const span = g.cell * n;
    const tiny = /Diminuto|Tiny/i.test(String(c.size || c.sizeType || ""));
    const r = span * (tiny ? 0.26 : 0.4);
    let cx = X(x) + span / 2;
    const cy = Y(y) + span / 2;
    const early = !!mark && t < mark.t0 && !this.still();    // el golpe aún va por el aire
    const down = c.hp <= 0 && !(early && mark.kind === "down");
    if (early && mark.t0 !== Infinity) this._moving = true;

    /* Golpe o cura: un halo rojo o verde que se apaga en medio segundo. El
       golpe además sacude la ficha; la cura suelta unas motas que suben; y
       el golpe que la tumba abre una onda roja con ascuas. */
    if (mark && !early && !this.still()) {
      const life = mark.kind === "down" ? 1100 : mark.kind === "heal" ? 900 : 650;
      const k = (t - mark.t0) / life;
      if (k >= 1) { if (this._marks.delete(c.id)) this._bumpFx(); }
      else {
        const hurt = mark.kind !== "heal";
        if (hurt && k < 0.45) cx += Math.sin(k * 70) * (1 - k / 0.45) * Math.max(2, g.cell * 0.07);
        ctx.save();
        const tone = hurt ? "184,56,59" : "79,157,93";
        const mr = r * (1.5 + k * 0.6);
        ctx.globalAlpha = 0.55 * (1 - k);
        ctx.drawImage(glowSprite(tone, 0.35), cx - mr, cy - mr, mr * 2, mr * 2);
        ctx.globalAlpha = 1;
        if (mark.kind === "heal") {
          for (let i = 0; i < 8; i++) {
            const q = (k * 1.3 - i * 0.07);
            if (q <= 0 || q >= 1) continue;
            const mx = cx + Math.cos(i * 2.4) * r * (0.5 + (i % 3) * 0.22) + Math.sin(q * 9 + i) * r * 0.08;
            const my = cy + r * 0.6 - q * r * 2.1;
            const rad = Math.max(1.5, g.cell * 0.035) * (1 - q * 0.5);
            ctx.fillStyle = `rgba(169,240,178,${0.95 * (1 - q)})`;
            if (!this.lite) { ctx.shadowColor = "rgba(120,230,140,.9)"; ctx.shadowBlur = rad * 4; }
            ctx.beginPath(); ctx.arc(mx, my, rad, 0, Math.PI * 2); ctx.fill();
          }
        }
        if (mark.kind === "down") {
          ctx.strokeStyle = `rgba(230,70,70,${0.9 * (1 - k)})`;
          ctx.lineWidth = Math.max(2, g.cell * 0.08) * (1 - k);
          ctx.beginPath(); ctx.arc(cx, cy, r * (1 + k * 2.2), 0, Math.PI * 2); ctx.stroke();
          for (let i = 0; i < 10; i++) {
            const a = i * 0.628 + 0.3, d = r * (0.9 + k * (1.4 + (i % 3) * 0.4));
            ctx.fillStyle = `rgba(255,${120 + (i % 3) * 40},80,${0.9 * (1 - k)})`;
            ctx.beginPath(); ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d + k * k * r, Math.max(1.5, g.cell * 0.03), 0, Math.PI * 2); ctx.fill();
          }
        }
        ctx.restore();
        this._moving = true;
      }
    }

    /* Empieza su turno: un aro dorado se abre una vez desde la ficha */
    if (pulse && !this.still()) {
      const k = (t - pulse.t0) / 900;
      if (k >= 1) { if (this._pulse) { this._pulse = null; this._bumpFx(); } }
      else {
        ctx.save();
        ctx.strokeStyle = `rgba(217,154,43,${0.8 * (1 - k)})`;
        ctx.lineWidth = Math.max(2, g.cell * 0.07) * (1 - k * 0.5);
        ctx.beginPath(); ctx.arc(cx, cy, r + Math.max(4, g.cell * 0.14) + k * g.cell * 0.9, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
        this._moving = true;
      }
    }

    /* Estados: el halo de cada uno va debajo de la ficha (fuego, veneno…) */
    const conds = c.conditions || [];
    const auras = conds.length && g.cell > 18 && !memory && !down;
    if (auras) auraBack(ctx, conds, cx, cy, r, this._fxNow ? t : 0);

    /* Luz que lleva encima */
    if (c.light && this.data.map.dark) {
      const rad = c.light * g.cell;
      ctx.save();
      ctx.globalAlpha = 0.16;
      ctx.drawImage(glowSprite("255,206,130", 0.2), cx - rad, cy - rad, rad * 2, rad * 2);
      ctx.restore();
    }

    if (now) {
      /* En la tele, el aro de quien tiene el turno respira y lleva un arco de
         luz que lo recorre: se encuentra la ficha de un vistazo desde el sofá */
      const live = this.opts.ambient && !this.still();
      const breath = live ? 0.5 + 0.5 * Math.sin(t / 420) : 0;
      const R = r + Math.max(4, g.cell * 0.14);
      ctx.save();
      /* El resplandor son dos aros anchos y transparentes: la sombra de verdad
         se difumina entera en cada fotograma y en Safari cuesta muchísimo */
      const w = Math.max(2, g.cell * 0.08);
      ctx.strokeStyle = "#e69a28";
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2);
      for (const [more, a] of [[13 + breath * 9, .13], [6 + breath * 4, .24]]) { ctx.globalAlpha = a; ctx.lineWidth = w + more; ctx.stroke(); }
      ctx.globalAlpha = 1; ctx.lineWidth = w; ctx.stroke();
      if (live) {
        const a = t / 700;
        ctx.strokeStyle = "rgba(255,236,190,.95)";
        ctx.lineWidth = Math.max(2, g.cell * 0.05);
        ctx.lineCap = "round";
        if (!this.lite) { ctx.shadowColor = "#ffd27f"; ctx.shadowBlur = 16; }
        ctx.beginPath(); ctx.arc(cx, cy, R, a, a + 0.9); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, R, a + Math.PI, a + Math.PI + 0.9); ctx.stroke();
        this._ambient = true;
      }
      ctx.restore();
    }

    ctx.save();
    if (memory) ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = c.color || "#c89b4a";
    ctx.globalAlpha *= down ? 0.35 : 1;
    ctx.fill();

    const img = image(c.avatarId);
    const ready = img && img.complete && img.naturalWidth;
    if (ready) {
      ctx.imageSmoothingQuality = this.lite ? "medium" : "high";
      ctx.drawImage(face(c.avatarId, img, r * 2 * g.dpr), cx - r, cy - r, r * 2, r * 2);
    } else if (span > 18) {
      ctx.fillStyle = "rgba(10,10,12,.82)";
      ctx.font = `600 ${Math.round(r * 0.9)}px Roboto, system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(initials(c.name), cx, cy + 1);
    }
    ctx.restore();
    /* Un monstruo con foto lleva un aro del color de su tipo: se sigue viendo
       de un vistazo si es un muerto viviente o un infernal */
    if (ready && c.kind === "monster" && !String(c.avatarId).startsWith("bestiario/")) {
      ctx.save();
      if (memory) ctx.globalAlpha = 0.45;
      ctx.globalAlpha *= down ? 0.35 : 1;
      ctx.strokeStyle = c.color || "#c89b4a";
      ctx.lineWidth = Math.max(1.5, r * 0.12);
      ctx.beginPath(); ctx.arc(cx, cy, r - ctx.lineWidth / 2, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }

    if (memory) {
      ctx.save();
      ctx.strokeStyle = "rgba(236,228,212,.55)";
      ctx.setLineDash([Math.max(3, g.cell * 0.1), Math.max(3, g.cell * 0.1)]);
      ctx.lineWidth = Math.max(1.5, g.cell * 0.05);
      ctx.beginPath(); ctx.arc(cx, cy, r + Math.max(3, g.cell * 0.1), 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = 0.45;
    }

    /* Aro de vida. En la vista del DM se ve siempre; en la de la party solo
       la de los personajes, y la de los enemigos únicamente si el DM ha
       decidido enseñarla (en cuyo caso el servidor manda el porcentaje). */
    const showRing = this.mode === "dm" || c.kind === "pc" || c.hpPct !== undefined;
    if (showRing && !down) {
      let p = c.hpPct !== undefined ? c.hpPct : pct(c);
      if (early) p = mark.was;
      else if (mark && mark.was !== undefined && !this.still()) {
        /* Lo perdido se queda en claro un momento y se recoge */
        const q = Math.max(0, Math.min(1, ((t - mark.t0) / 650 - .3) / .7)), gone = p + (mark.was - p) * (1 - q * q * (3 - 2 * q));
        const lo = Math.min(p, gone), hi = Math.max(p, gone);
        if (hi - lo > .4) {
          if (mark.kind === "heal") p = gone;
          else { ctx.beginPath(); ctx.arc(cx, cy, r + Math.max(2, g.cell * 0.055), -Math.PI / 2 + Math.PI * 2 * lo / 100, -Math.PI / 2 + Math.PI * 2 * hi / 100); ctx.lineWidth = Math.max(2, g.cell * 0.09); ctx.strokeStyle = "#ffe9e0"; ctx.stroke(); }
        }
      }
      ctx.beginPath();
      ctx.arc(cx, cy, r + Math.max(2, g.cell * 0.055), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (p / 100));
      ctx.lineWidth = Math.max(2, g.cell * 0.09);
      ctx.strokeStyle = { ok: "#48a84d", warn: "#e69a28", bad: "#d24040", out: "#555" }[hpTone(p)];
      ctx.stroke();
      /* La vida temporal, un arco azul por fuera, en proporción a la máxima */
      if (c.tempHp > 0 && c.maxHp > 0) {
        const t = Math.min(1, c.tempHp / c.maxHp);
        ctx.beginPath();
        ctx.arc(cx, cy, r + Math.max(4, g.cell * 0.13), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * t);
        ctx.lineWidth = Math.max(1.5, g.cell * 0.05);
        ctx.strokeStyle = "#6fb6ff";
        ctx.stroke();
      }
    }
    /* CA temporal (Escudo, cobertura…): un aro de placas verdes por fuera y
       un escudo con el extra; si la CA baja, en rojo */
    if (c.tempAc && !down && g.cell > 14) this.acMark(ctx, g, c.tempAc, cx, cy, r);
    if (down) {
      ctx.strokeStyle = "#b8383b";
      ctx.lineWidth = Math.max(2, g.cell * 0.07);
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.6, cy - r * 0.6); ctx.lineTo(cx + r * 0.6, cy + r * 0.6);
      ctx.moveTo(cx + r * 0.6, cy - r * 0.6); ctx.lineTo(cx - r * 0.6, cy + r * 0.6);
      ctx.stroke();
    }
    if (c.hidden) {
      ctx.strokeStyle = "rgba(236,228,212,.8)";
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, r + 4, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
    if (selected) {
      ctx.strokeStyle = COLORS.select;
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 3]);
      ctx.strokeRect(X(x) + 1, Y(y) + 1, span - 2, span - 2);
      ctx.setLineDash([]);
    }
    if (target) {
      ctx.strokeStyle = COLORS.target;
      ctx.lineWidth = Math.max(2, g.cell * 0.07);
      ctx.beginPath(); ctx.arc(cx, cy, r + Math.max(5, g.cell * 0.18), 0, Math.PI * 2); ctx.stroke();
    }

    /* Estados: una chapita con su marca por cada uno, en arco sobre la ficha.
       Caben tres; a partir de ahí la última dice cuántos faltan, porque con
       cinco marcas diminutas no se distingue ninguna. Los puntos rojos de
       antes obligaban a abrir la ficha para saber qué le pasaba a quién. */
    /* …y sus partículas por encima (llamas, calaveras, corazones). Se
       mueven a un ritmo tranquilo, no a 60 fotogramas: ver draw() */
    if (auras && this._fxNow && auraFront(ctx, conds, cx, cy, r, t)) this._aura = true;
    if (conds.length && g.cell > 18) this.conditionBadges(ctx, g, conds, cx, cy, r);

    /* Nombre */
    if (g.cell > 26) {
      /* Las criaturas del bestiario, en el idioma de cada uno («Shrieker 2»);
         los nombres de los personajes no se tocan */
      const name = c.kind === "monster" ? translateLine(c.name) : c.name;
      const label = name.length > 14 ? name.slice(0, 13) + "…" : name;
      const px = Math.max(9, Math.round(g.cell * 0.2));
      ctx.font = `600 ${px}px Roboto, system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      const tk = px + "|" + label;
      let tw = this._textW.get(tk);
      if (tw === undefined) {
        tw = ctx.measureText(label).width;
        if (this._textW.size > 240) this._textW.clear();
        this._textW.set(tk, tw);
      }
      const w = tw + 8;
      ctx.fillStyle = "rgba(7,8,12,.72)";
      ctx.fillRect(cx - w / 2, cy + r + 2, w, g.cell * 0.24);
      ctx.fillStyle = "#f2f3f4";
      ctx.fillText(label, cx, cy + r + 4);
    }
    if (memory) ctx.restore();
  }
}

/* Una marca por estado, dibujada a trazo dentro de su chapita. Se reconocen
   de un vistazo desde el otro lado de la mesa, que es de lo que se trata. */
const slash = (ctx, x, y, s) => { ctx.beginPath(); ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y + s); ctx.stroke(); };
const COND_MARKS = {
  /* ojo tachado */
  cegado: (ctx, x, y, s) => {
    ctx.beginPath();
    ctx.moveTo(x - s, y); ctx.quadraticCurveTo(x, y - s * 0.95, x + s, y);
    ctx.quadraticCurveTo(x, y + s * 0.95, x - s, y);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, s * 0.3, 0, Math.PI * 2); ctx.fill();
    slash(ctx, x, y, s * 0.95);
  },
  /* red */
  apresado: (ctx, x, y, s) => {
    ctx.beginPath();
    for (let i = -1; i <= 1; i++) {
      ctx.moveTo(x - s, y + i * s * 0.7); ctx.lineTo(x + s, y + i * s * 0.7 + s * 0.7);
      ctx.moveTo(x - s, y + i * s * 0.7 + s * 0.7); ctx.lineTo(x + s, y + i * s * 0.7);
    }
    ctx.stroke();
  },
  /* mano que sujeta */
  agarrado: (ctx, x, y, s) => {
    ctx.beginPath(); ctx.arc(x, y, s * 0.75, Math.PI * 0.25, Math.PI * 1.05); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, s * 0.75, Math.PI * 1.25, Math.PI * 2.05); ctx.stroke();
  },
  /* boca abierta de susto */
  asustado: (ctx, x, y, s) => {
    ctx.beginPath();
    ctx.moveTo(x - s, y + s * 0.7); ctx.lineTo(x - s * 0.35, y - s * 0.6);
    ctx.lineTo(x + s * 0.35, y + s * 0.6); ctx.lineTo(x + s, y - s * 0.7);
    ctx.stroke();
  },
  /* estrellitas */
  aturdido: (ctx, x, y, s) => {
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI / 3;
      ctx.moveTo(x - Math.cos(a) * s, y - Math.sin(a) * s);
      ctx.lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s);
    }
    ctx.stroke();
  },
  /* figura tumbada */
  derribado: (ctx, x, y, s) => {
    ctx.beginPath(); ctx.arc(x - s * 0.55, y + s * 0.1, s * 0.32, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x - s * 0.15, y + s * 0.1); ctx.lineTo(x + s, y + s * 0.1); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - s, y + s * 0.75); ctx.lineTo(x + s, y + s * 0.75); ctx.stroke();
  },
  /* corazón */
  encantado: (ctx, x, y, s) => {
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.8);
    ctx.bezierCurveTo(x - s * 1.4, y - s * 0.2, x - s * 0.4, y - s * 1.1, x, y - s * 0.3);
    ctx.bezierCurveTo(x + s * 0.4, y - s * 1.1, x + s * 1.4, y - s * 0.2, x, y + s * 0.8);
    ctx.fill();
  },
  /* llama */
  en_llamas: (ctx, x, y, s) => {
    ctx.beginPath();
    ctx.moveTo(x, y - s);
    ctx.bezierCurveTo(x + s * 0.35, y - s * 0.45, x + s * 0.95, y - s * 0.1, x + s * 0.6, y + s * 0.65);
    ctx.quadraticCurveTo(x, y + s * 1.05, x - s * 0.6, y + s * 0.65);
    ctx.bezierCurveTo(x - s * 0.9, y + s * 0.1, x - s * 0.45, y - s * 0.2, x - s * 0.2, y - s * 0.45);
    ctx.quadraticCurveTo(x - s * 0.05, y - s * 0.1, x, y - s);
    ctx.fill();
  },
  /* onda tachada */
  ensordecido: (ctx, x, y, s) => {
    ctx.beginPath(); ctx.arc(x - s * 0.3, y, s * 0.5, -Math.PI / 2.4, Math.PI / 2.4); ctx.stroke();
    ctx.beginPath(); ctx.arc(x - s * 0.3, y, s * 0.95, -Math.PI / 2.4, Math.PI / 2.4); ctx.stroke();
    slash(ctx, x, y, s * 0.9);
  },
  /* gota */
  envenenado: (ctx, x, y, s) => {
    ctx.beginPath();
    ctx.moveTo(x, y - s);
    ctx.bezierCurveTo(x + s, y, x + s * 0.75, y + s, x, y + s);
    ctx.bezierCurveTo(x - s * 0.75, y + s, x - s, y, x, y - s);
    ctx.fill();
  },
  /* prohibido */
  incapacitado: (ctx, x, y, s) => {
    ctx.beginPath(); ctx.arc(x, y, s * 0.9, 0, Math.PI * 2); ctx.stroke();
    slash(ctx, x, y, s * 0.62);
  },
  /* contorno a rayas */
  invisible: (ctx, x, y, s) => {
    ctx.save(); ctx.setLineDash([s * 0.45, s * 0.4]);
    ctx.beginPath(); ctx.arc(x, y, s * 0.85, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  },
  /* rayo */
  paralizado: (ctx, x, y, s) => {
    ctx.beginPath();
    ctx.moveTo(x + s * 0.45, y - s); ctx.lineTo(x - s * 0.45, y + s * 0.1);
    ctx.lineTo(x + s * 0.2, y + s * 0.1); ctx.lineTo(x - s * 0.4, y + s);
    ctx.stroke();
  },
  /* piedra */
  petrificado: (ctx, x, y, s) => {
    ctx.beginPath();
    ctx.moveTo(x - s, y + s * 0.7); ctx.lineTo(x - s * 0.45, y - s * 0.75);
    ctx.lineTo(x + s * 0.5, y - s * 0.5); ctx.lineTo(x + s, y + s * 0.7);
    ctx.closePath(); ctx.stroke();
  },
  /* zeta de dormido */
  inconsciente: (ctx, x, y, s) => {
    ctx.beginPath();
    ctx.moveTo(x - s * 0.8, y - s * 0.7); ctx.lineTo(x + s * 0.8, y - s * 0.7);
    ctx.lineTo(x - s * 0.8, y + s * 0.7); ctx.lineTo(x + s * 0.8, y + s * 0.7);
    ctx.stroke();
  },
  /* flecha hacia abajo */
  agotamiento: (ctx, x, y, s) => {
    ctx.beginPath();
    ctx.moveTo(x, y - s); ctx.lineTo(x, y + s * 0.9);
    ctx.moveTo(x - s * 0.6, y + s * 0.25); ctx.lineTo(x, y + s * 0.9); ctx.lineTo(x + s * 0.6, y + s * 0.25);
    ctx.stroke();
  },
  /* círculos concéntricos */
  concentrado: (ctx, x, y, s) => {
    ctx.beginPath(); ctx.arc(x, y, s * 0.9, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, s * 0.32, 0, Math.PI * 2); ctx.fill();
  },
  /* cualquier otro que se añada a mano */
  otro: (ctx, x, y, s) => {
    ctx.beginPath(); ctx.arc(x, y, s * 0.45, 0, Math.PI * 2); ctx.fill();
  }
};

/* Las marcas de las chinchetas, dibujadas a trazo */
const PIN_MARKS = {
  nota: (ctx, cx, cy, r, tone) => {
    ctx.strokeStyle = tone; ctx.lineWidth = Math.max(1.4, r * 0.16); ctx.lineCap = "round";
    ctx.beginPath();
    for (let i = -1; i <= 1; i++) { ctx.moveTo(cx - r * 0.42, cy + i * r * 0.34); ctx.lineTo(cx + r * (i === 1 ? 0.1 : 0.42), cy + i * r * 0.34); }
    ctx.stroke();
  },
  peligro: (ctx, cx, cy, r, tone) => {
    ctx.strokeStyle = tone; ctx.lineWidth = Math.max(1.8, r * 0.2); ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(cx, cy - r * 0.45); ctx.lineTo(cx, cy + r * 0.12); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy + r * 0.42, Math.max(1.2, r * 0.11), 0, Math.PI * 2); ctx.fillStyle = tone; ctx.fill();
  },
  tesoro: (ctx, cx, cy, r, tone) => {
    ctx.strokeStyle = tone; ctx.lineWidth = Math.max(1.4, r * 0.16); ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.5); ctx.lineTo(cx + r * 0.5, cy); ctx.lineTo(cx, cy + r * 0.5); ctx.lineTo(cx - r * 0.5, cy);
    ctx.closePath(); ctx.stroke();
  },
  pregunta: (ctx, cx, cy, r, tone) => {
    ctx.strokeStyle = tone; ctx.lineWidth = Math.max(1.5, r * 0.17); ctx.lineCap = "round";
    ctx.beginPath(); ctx.arc(cx, cy - r * 0.16, r * 0.28, Math.PI * 0.9, Math.PI * 2.35); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, cy + r * 0.06); ctx.lineTo(cx, cy + r * 0.2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy + r * 0.46, Math.max(1.1, r * 0.1), 0, Math.PI * 2); ctx.fillStyle = tone; ctx.fill();
  }
};

const ROOM_TONES = [[127, 208, 255], [217, 154, 43], [229, 107, 111], [143, 214, 148], [200, 160, 240], [240, 200, 120]];

/* ---------- Máscara de la niebla ----------
   De una opacidad por casilla (W×H, con el marco de fuera) a píxeles RGBA,
   RES por casilla. Solo se calcula píxel a píxel en las casillas que tienen
   un vecino más oscuro: ahí el borde se funde hacia dentro en EDGE de la
   casilla. Lo totalmente oscuro ya viene del relleno inicial y el resto de
   casillas de un solo tono se pintan por filas enteras. Las rampas de cada
   dirección se calculan una vez por (RES, EDGE). */
const LITTLE_ENDIAN = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
const fogPixel = a => {
  const A = Math.round(a * 255);
  return (LITTLE_ENDIAN ? (A << 24) | (10 << 16) | (6 << 8) | 5 : (5 << 24) | (6 << 16) | (10 << 8) | A) >>> 0;
};
const FOG_DIRS = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
const fogRamps = new Map();
function fogRamp(RES, EDGE) {
  const key = RES + ":" + EDGE;
  let ramps = fogRamps.get(key);
  if (ramps) return ramps;
  const ease = t => t >= 1 ? 0 : (1 - t) * (1 - t);
  const w = FOG_DIRS.map(([oi, oj]) => {
    const r = new Float32Array(RES * RES);
    for (let py = 0; py < RES; py++) {
      for (let px = 0; px < RES; px++) {
        const u = (px + 0.5) / RES, v = (py + 0.5) / RES;
        const du = oi < 0 ? u : oi > 0 ? 1 - u : 0, dv = oj < 0 ? v : oj > 0 ? 1 - v : 0;
        r[py * RES + px] = ease((oi && oj ? Math.hypot(du, dv) : oi ? du : dv) / EDGE);
      }
    }
    return r;
  });
  /* Solo los píxeles a los que llega cada borde (con EDGE 0,3 son pocos) */
  const nz = w.map(r => Uint16Array.from([...r.keys()].filter(p => r[p] > 0)));
  ramps = { w, nz };
  fogRamps.set(key, ramps);
  return ramps;
}
export function fogMask(alpha, W, H, RES = 6, EDGE = 0.3, out = null) {
  const PW = W * RES, len = PW * H * RES;
  const data = out && out.length === len * 4 ? out : new Uint8ClampedArray(len * 4);
  const px = new Uint32Array(data.buffer, data.byteOffset, len);
  px.fill(fogPixel(1));
  const ramps = fogRamp(RES, EDGE);
  const nDir = new Uint8Array(8), nVal = new Float32Array(8), cell = new Float32Array(RES * RES);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const a = alpha[j * W + i];
      if (a >= 1) continue;
      let cnt = 0;
      for (let d = 0; d < 8; d++) {
        const ni = i + FOG_DIRS[d][0], nj = j + FOG_DIRS[d][1];
        const n = (ni < 0 || nj < 0 || ni >= W || nj >= H) ? 1 : alpha[nj * W + ni];
        if (n > a) { nDir[cnt] = d; nVal[cnt] = n; cnt++; }
      }
      const base = j * RES * PW + i * RES;
      if (!cnt) {
        const v = fogPixel(a);
        for (let py = 0; py < RES; py++) px.fill(v, base + py * PW, base + py * PW + RES);
        continue;
      }
      /* La casilla de su tono y luego solo los píxeles de la franja del borde */
      const v = fogPixel(a);
      for (let py = 0; py < RES; py++) px.fill(v, base + py * PW, base + py * PW + RES);
      cell.fill(a);
      for (let k = 0; k < cnt; k++) {
        const r = ramps.w[nDir[k]], idx = ramps.nz[nDir[k]], n = nVal[k];
        for (let q = 0; q < idx.length; q++) {
          const p = idx[q], f = a + (n - a) * r[p];
          if (f > cell[p]) cell[p] = f;
        }
      }
      for (let k = 0; k < cnt; k++) {
        const idx = ramps.nz[nDir[k]];
        for (let q = 0; q < idx.length; q++) {
          const p = idx[q];
          px[base + ((p / RES) | 0) * PW + (p % RES)] = fogPixel(cell[p]);
        }
      }
    }
  }
  return data;
}

export const EDGE_CYCLE = { none: "wall", wall: "door", door: "doorOpen", doorOpen: "door" };
export { cellKey, edgeKey };

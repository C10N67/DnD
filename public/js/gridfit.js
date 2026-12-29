/* Preparar un plano que llega como imagen: primero su cuadrícula y después
   sus muros. Mesa propone las dos cosas y el DM solo confirma o corrige.

   Las cuentas van aparte (plan-worker.js); aquí están los dos diálogos. Al
   guardar la cuadrícula, el mapa recuerda dónde cae en la imagen (imgGrid) y
   el tablero la dibuja a esa escala. */

import { modal, toast, imgURL, el } from "./util.js";
import { patchMap } from "./net.js";
import { MAX_COLS, MAX_ROWS } from "./schema.js";
import { fitCount } from "./gridfind.js";
import { traceWalls } from "./wallfind.js";
import { nearestOn, doorAt, lengthOf } from "./freewalls.js";

const mod = (a, b) => ((a % b) + b) % b;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

async function loadImage(imageId) {
  const img = new Image();
  img.src = imgURL(imageId);
  await img.decode();
  return img;
}

/* El plano y quien lo mira. Si el navegador no deja abrir un trabajador, las
   cuentas se hacen aquí mismo: la página se para un momento, pero salen. */
function reader(img) {
  const W = img.naturalWidth, H = img.naturalHeight, c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#fff";            // lo transparente, como papel
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(img, 0, 0);
  const plan = { data: ctx.getImageData(0, 0, W, H).data, W, H }, waiting = new Map();
  let worker = null, sent = false, next = 0;
  const here = async msg => (await import("./plan-worker.js")).answer({ ...msg, plan });
  try {
    worker = new Worker(new URL("./plan-worker.js", import.meta.url), { type: "module" });
    worker.onmessage = ({ data: { id, out, error } }) => { const w = waiting.get(id); waiting.delete(id); if (w) error ? w.no(new Error(error)) : w.yes(out); };
    worker.onerror = () => { worker = null; for (const w of waiting.values()) here(w.msg).then(w.yes, w.no); waiting.clear(); };
  } catch { worker = null; }
  return {
    ask(msg) {
      if (!worker) return here(msg);
      return new Promise((yes, no) => {
        const id = ++next;
        waiting.set(id, { yes, no, msg });
        worker.postMessage({ id, ...msg, ...(sent ? {} : { plan }) });
        sent = true;
      });
    },
    stop() { if (worker) worker.terminate(); worker = null; waiting.clear(); }
  };
}

/* La vista previa: la imagen entera (o de cerca), con lo que queda fuera del
   tablero en sombra. Devuelve el contexto ya en píxeles de la imagen. */
function paintBase(canvas, view, img, g, close) {
  const W = img.naturalWidth, H = img.naturalHeight, fit = Math.min(1, view.clientWidth / W, Math.max(260, innerHeight * 0.56) / H);
  const scale = close ? Math.max(fit * 2, 34 / g.w) : fit, k = Math.min(scale * Math.min(2, devicePixelRatio || 1), Math.sqrt(1.6e7 / (W * H)));
  canvas.width = Math.round(W * k);
  canvas.height = Math.round(H * k);
  canvas.style.width = Math.round(W * scale) + "px";
  canvas.style.height = Math.round(H * scale) + "px";
  const ctx = canvas.getContext("2d");
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.drawImage(img, 0, 0, W, H);
  ctx.fillStyle = "rgba(0,0,0,.55)";
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.rect(g.x, g.y, g.cols * g.w, g.rows * g.h);
  ctx.fill("evenodd");
  return { ctx, k };
}

/* Volver a dibujar al cambiar el tamaño de la ventana, hasta que se cierre */
function onResizeWhileOpen(body, fn) {
  addEventListener("resize", fn, { passive: true });
  new MutationObserver((_, obs) => {
    if (!body.isConnected) { removeEventListener("resize", fn); obs.disconnect(); }
  }).observe(document.body, { childList: true });
}

const pointOn = (canvas, img, e) => {
  const r = canvas.getBoundingClientRect();
  return [(e.clientX - r.left) * img.naturalWidth / r.width, (e.clientY - r.top) * img.naturalHeight / r.height];
};
const statusOf = body => (tone, text) => { const s = body.querySelector(".gridfit-status"); s.className = "gridfit-status " + tone; s.textContent = text; };

/* ---------- Cuadrícula ---------- */

/* map: el mapa (id, imageId, cols, rows, imgGrid, edges).
   walls: al guardar, pasar a proponer muros y puertas. */
export function openGridFit(map, { walls = false, file = null } = {}) {
  if (!map.imageId) return toast("Este mapa no tiene imagen de fondo", "bad");
  const num = (label, name, attrs) => `<label class="field"><span>${label}</span><input name="${name}" type="number" ${attrs}></label>`;
  const body = el(`<div class="gridfit">
    <p class="gridfit-status">Midiendo el plano…</p>
    <div class="gridfit-view"><canvas></canvas></div>
    <div class="gridfit-size">
      <button type="button" class="icon-btn" data-step="-1" aria-label="Casillas más grandes">−</button>
      <output aria-live="polite"></output>
      <button type="button" class="icon-btn" data-step="1" aria-label="Casillas más pequeñas">+</button>
      <span class="gridfit-options"></span>
      <button type="button" class="btn sm" data-act="mark" aria-pressed="false">Marcar una casilla</button>
      <button type="button" class="btn sm" data-act="close" aria-pressed="false">Ver de cerca</button>
    </div>
    <p class="hint">El círculo es una ficha de una persona: ocupa una casilla. Arrastra el plano para mover la cuadrícula.</p>
    <details>
      <summary>Ajuste fino</summary>
      <div class="gridfit-fields">
        ${num("Casilla, ancho (px)", "w", 'step="0.01" min="4"')}${num("Casilla, alto (px)", "h", 'step="0.01" min="4"')}
        ${num("Primera línea X (px)", "x", 'step="0.1"')}${num("Primera línea Y (px)", "y", 'step="0.1"')}
        ${num("Columnas", "cols", `min="5" max="${MAX_COLS}"`)}${num("Filas", "rows", `min="5" max="${MAX_ROWS}"`)}
      </div>
    </details>
  </div>`);
  const canvas = body.querySelector("canvas"), view = body.querySelector(".gridfit-view"), say = statusOf(body);
  const input = n => body.querySelector(`[name="${n}"]`), button = a => body.querySelector(`[data-act="${a}"]`), pressed = a => button(a).getAttribute("aria-pressed") === "true";
  let img = null, read = null, W = 0, H = 0, options = [], at = null, box = null;
  let g = null;             // { x, y, w, h, cols, rows }

  function draw() {
    if (!img || !g) return;
    const { ctx, k } = paintBase(canvas, view, img, g, pressed("close")), right = g.x + g.cols * g.w, bottom = g.y + g.rows * g.h;
    const lines = () => {
      ctx.beginPath();
      for (let i = 0; i <= g.cols; i++) { const x = g.x + i * g.w; ctx.moveTo(x, g.y); ctx.lineTo(x, bottom); }
      for (let j = 0; j <= g.rows; j++) { const y = g.y + j * g.h; ctx.moveTo(g.x, y); ctx.lineTo(right, y); }
      ctx.stroke();
    };
    /* Clara sobre oscura: se ve en cualquier plano */
    ctx.strokeStyle = "rgba(0,0,0,.45)"; ctx.lineWidth = 3 / k; lines();
    ctx.strokeStyle = "rgba(255,61,200,.95)"; ctx.lineWidth = 1.2 / k; lines();
    const [px, py] = at || [W / 2, H / 2], cx = g.x + (Math.floor((px - g.x) / g.w) + 0.5) * g.w, cy = g.y + (Math.floor((py - g.y) / g.h) + 0.5) * g.h;
    ctx.beginPath();
    ctx.ellipse(cx, cy, g.w * 0.42, g.h * 0.42, 0, 0, 7);
    ctx.fillStyle = "rgba(255,61,200,.45)"; ctx.fill();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 2 / k; ctx.stroke();
    if (box) { ctx.strokeStyle = "#3fd2ff"; ctx.lineWidth = 2.5 / k; ctx.strokeRect(box.x, box.y, box.size, box.size); }
  }
  function show() {
    body.querySelector("output").textContent = `${g.cols} × ${g.rows} casillas`;
    for (const n of ["w", "h", "x", "y"]) input(n).value = Math.round(g[n] * 100) / 100;
    input("cols").value = g.cols; input("rows").value = g.rows;
    body.querySelectorAll("[data-option]").forEach(b => b.classList.toggle("primary", options[b.dataset.option].cols === g.cols && options[b.dataset.option].rows === g.rows));
    draw();
  }
  /* Tras tocar tamaño o posición se vuelve a contar lo que cabe */
  function refit() {
    const fx = fitCount(W, g.w, mod(g.x, g.w)), fy = fitCount(H, g.h, mod(g.y, g.h));
    g = { ...g, x: fx.origin, y: fy.origin, cols: fx.count, rows: fy.count };
    show();
  }
  /* Una columna más o menos. Si el tablero ocupaba la imagen justa, la sigue ocupando. */
  function step(d) {
    const cols = clamp(g.cols + d, 5, MAX_COLS), whole = Math.abs(g.x) < g.w * 0.05 && Math.abs(g.cols * g.w - W) < g.w * 0.05;
    if (cols === g.cols) return;
    if (whole) {
      const w = W / cols, rows = Math.max(1, Math.round(H / w)), h = Math.abs(H / rows / w - 1) < 0.03 ? H / rows : w;
      g = { x: 0, y: 0, w, h, cols, rows };
      return h === w && Math.abs(rows * h - H) > 1 ? refit() : show();
    }
    const f = g.cols / cols, mx = W / 2, my = H / 2;
    g = { ...g, x: mx - (mx - g.x) * f, y: my - (my - g.y) * f, w: g.w * f, h: g.h * f };
    refit();
  }

  function propose() {
    say("", "Midiendo el plano…");
    read.ask({ ask: "grid", file }).then(found => {
      options = found.options;
      g = { ...options[0] };
      const host = body.querySelector(".gridfit-options");
      host.replaceChildren(...options.map((o, i) => el(`<button type="button" class="btn sm" data-option="${i}">${o.cols} × ${o.rows}</button>`)));
      host.hidden = options.length < 2;
      show();
      if (found.sure === "name") say("good", `El nombre del archivo dice ${options[0].cols} × ${options[0].rows}, y así cuadra.`);
      else if (found.sure === "lines") say("good", "He encontrado la cuadrícula del plano. Si las líneas caen sobre las suyas, está lista.");
      else if (found.sure === "walls") say("good", "El plano no trae cuadrícula clara; esta es la que mejor encaja con sus muros.");
      else say("warn", "Este plano da pocas pistas de su escala. Compara la ficha con una puerta o un pasillo y ajusta con − y +.");
    }).catch(err => {
      if (!g) { g = { x: 0, y: 0, w: W / map.cols, h: H / map.rows, cols: map.cols, rows: map.rows }; show(); }
      say("bad", "No he podido medir el plano: " + err.message);
    });
  }

  body.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b || !g) return;
    if (b.dataset.step) step(+b.dataset.step);
    else if (b.dataset.option) { g = { ...options[b.dataset.option] }; show(); }
    else if (b.dataset.act) {
      b.setAttribute("aria-pressed", String(!pressed(b.dataset.act)));
      b.classList.toggle("primary", pressed(b.dataset.act));
      if (b.dataset.act === "mark") { view.classList.toggle("marking", pressed("mark")); if (pressed("mark")) say("", "Dibuja un recuadro sobre una casilla del plano, o sobre el hueco de una puerta."); }
      draw();
    }
  });
  body.addEventListener("change", e => {
    const n = e.target.name, v = +e.target.value;
    if (!g || !n) return;
    if (n === "cols" || n === "rows") { g[n] = clamp(Math.trunc(v) || g[n], 5, n === "cols" ? MAX_COLS : MAX_ROWS); return show(); }
    if ((n === "w" || n === "h") && !(v >= 4)) return show();
    const square = Math.abs(g.w - g.h) / g.w < 0.01;
    g[n] = v || 0;
    if (square && n === "w") g.h = v;
    if (square && n === "h") g.w = v;
    refit();
  });

  let drag = null;
  canvas.addEventListener("pointerdown", e => {
    if (!g) return;
    const [x, y] = pointOn(canvas, img, e);
    drag = pressed("mark") ? { mark: true, x, y } : { x, y, gx: g.x, gy: g.y };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", e => {
    if (!img || !g) return;
    const [x, y] = pointOn(canvas, img, e);
    if (!drag) { if (e.pointerType === "mouse") at = [x, y]; }
    else if (drag.mark) { const size = Math.max(Math.abs(x - drag.x), Math.abs(y - drag.y)); box = { x: x < drag.x ? drag.x - size : drag.x, y: y < drag.y ? drag.y - size : drag.y, size }; }
    else { g.x = drag.gx + x - drag.x; g.y = drag.gy + y - drag.y; }
    draw();
  });
  const drop = () => {
    const was = drag, b = box;
    drag = box = null;
    if (!was) return;
    if (!was.mark) return refit();
    if (!b || b.size < 5) return draw();
    button("mark").click();
    read.ask({ ask: "box", box: b }).then(found => { g = found; show(); say("good", "Cuadrícula puesta a partir de la casilla marcada."); }).catch(err => say("bad", err.message));
  };
  canvas.addEventListener("pointerup", drop);
  canvas.addEventListener("pointercancel", drop);

  modal({
    title: "Cuadrícula del plano", body, wide: true, onClose: () => read && read.stop(),
    actions: [
      { label: "Cancelar" },
      { label: walls ? "Usar y buscar los muros" : "Usar esta cuadrícula", tone: "primary", run: () => {
        if (!g) return false;
        const fields = { imgGrid: { x: g.x, y: g.y, w: g.w, h: g.h }, cols: clamp(g.cols, 5, MAX_COLS), rows: clamp(g.rows, 5, MAX_ROWS) };
        patchMap(map.id, fields);
        if (g.cols > MAX_COLS || g.rows > MAX_ROWS) toast(`Mesa admite hasta ${MAX_COLS} × ${MAX_ROWS} casillas: el tablero se queda en ${fields.cols} × ${fields.rows}`, "bad");
        else toast(`Cuadrícula encajada: ${fields.cols} × ${fields.rows}`, "good");
        if (walls) openWallFit({ ...map, ...fields });
      } }
    ]
  });
  onResizeWhileOpen(body, draw);

  loadImage(map.imageId).then(loaded => {
    if (!body.isConnected) return;
    img = loaded; W = img.naturalWidth; H = img.naturalHeight;
    read = reader(img);
    /* La que ya estaba se enseña mientras se mide: puede ser la buena */
    if (map.imgGrid) { g = { ...map.imgGrid, cols: map.cols, rows: map.rows }; show(); }
    propose();
  }).catch(() => say("bad", "No se pudo cargar la imagen del plano."));
}

/* ---------- Muros y puertas ---------- */

const COLOR = { wall: "#ff3b3b", door: "#3fd2ff", window: "#6be675" };

/* map: el mapa con su cuadrícula ya encajada (imgGrid, cols, rows, edges) */
export function openWallFit(map) {
  if (!map.imageId) return toast("Este mapa no tiene imagen de fondo", "bad");
  if (!map.imgGrid) return toast("Primero encaja la cuadrícula con el plano", "bad");
  const g = { ...map.imgGrid, cols: map.cols, rows: map.rows };
  const existing = Object.keys(map.edges || {}).length + (map.walls || []).length;
  const body = el(`<div class="gridfit">
    <p class="gridfit-status">Buscando muros, puertas y ventanas…</p>
    <div class="gridfit-view walls"><canvas></canvas></div>
    <div class="gridfit-size">
      <span class="gridfit-legend"><i class="wall"></i>Muro <i class="door"></i>Puerta <i class="window"></i>Ventana</span>
      <label class="gridfit-range"><small>Menos</small><input name="sens" type="range" min="0" max="1" step="0.05" value="0.6" aria-label="Cuántos muros proponer"><small>Más</small></label>
      <button type="button" class="btn sm" data-act="close" aria-pressed="false">Ver de cerca</button>
    </div>
    <p class="hint">Pulsa un muro para volverlo puerta y otra vez para quitarlo. Pulsa un borde vacío para poner un muro.</p>
    ${existing ? `<label class="check"><input type="checkbox" name="keep"> Conservar también los ${existing} muros y puertas que ya tiene el mapa</label>` : ""}
  </div>`);
  const canvas = body.querySelector("canvas"), view = body.querySelector(".gridfit-view"), near = body.querySelector('[data-act="close"]'), sens = body.querySelector('[name="sens"]'), say = statusOf(body);
  let img = null, read = null, field = null, found = null;
  const mine = [];          // lo que el DM ha corregido, en orden: manda sobre la propuesta

  const under = (x, y) => found.walls.map(w => ({ w, d: nearestOn(w.points, x, y).d })).reduce((a, b) => (b.d < a.d ? b : a), { d: 0.3 });
  function trace() {
    found = traceWalls(field, { sensitivity: +sens.value });
    for (const fix of mine) {
      if (fix.key) { if (fix.type) found.edges[fix.key] = fix.type; else delete found.edges[fix.key]; }
      else if (fix.type) found.walls = doorAt(found.walls, fix.x, fix.y) || found.walls;
      else { const w = under(fix.x, fix.y).w; found.walls = found.walls.filter(o => o !== w); }
    }
    const edges = Object.values(found.edges), of = t => found.walls.filter(w => w.type === t), n = t => edges.filter(v => v === t).length + of(t).length;
    const long = Math.round(edges.filter(v => v === "wall").length + of("wall").reduce((s, w) => s + lengthOf(w.points), 0));
    if (!edges.length && !found.walls.length) say("warn", "No veo muros en este plano. Si es un exterior, está bien así; si no, prueba con «Más».");
    else say("good", `Propuesta: ${long} casillas de muro, puertas: ${n("door")}, ventanas: ${n("window")}. Corrige aquí lo que haga falta.`);
    draw();
  }
  function draw() {
    if (!img) return;
    const { ctx, k } = paintBase(canvas, view, img, g, near.getAttribute("aria-pressed") === "true");
    if (!found) return;
    const X = c => g.x + c * g.w, Y = r => g.y + r * g.h, path = pts => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y)))); ctx.stroke(); };
    ctx.lineCap = ctx.lineJoin = "round";
    const all = [...Object.entries(found.edges).map(([key, type]) => { const [x, y, d] = key.split(","); return { type, points: [[+x, +y], d === "v" ? [+x, +y + 1] : [+x + 1, +y]] }; }), ...found.walls];
    for (const shade of [true, false]) for (const w of all) {
      ctx.strokeStyle = shade ? "rgba(0,0,0,.55)" : COLOR[w.type];
      ctx.lineWidth = Math.max(2.5 / k, g.w * (w.type === "wall" ? 0.11 : 0.2)) + (shade ? 2.5 / k : 0);
      path(w.points);
    }
  }
  /* Muro, puerta, nada: lo que haya bajo el dedo */
  function press(e) {
    if (!found) return;
    const [px, py] = pointOn(canvas, img, e), x = (px - g.x) / g.w, y = (py - g.y) / g.h;
    const free = under(x, y);
    const h = [Math.floor(x), Math.round(y), "h"], v = [Math.round(x), Math.floor(y), "v"], edge = Math.abs(y - h[1]) < Math.abs(x - v[0]) ? h : v, d = edge === h ? Math.abs(y - h[1]) : Math.abs(x - v[0]);
    if (free.w && (free.d < d || !found.edges[edge.join(",")])) mine.push({ x, y, type: free.w.type === "wall" ? "door" : null });
    else if (d < 0.35 && x >= 0 && y >= 0 && x <= g.cols && y <= g.rows) {
      const key = edge.join(","), now = found.edges[key];
      mine.push({ key, type: !now ? "wall" : now === "wall" ? "door" : null });
    } else return;
    trace();
  }
  canvas.addEventListener("click", press);
  sens.addEventListener("input", () => { if (field) trace(); });
  near.addEventListener("click", () => { const on = near.getAttribute("aria-pressed") !== "true"; near.setAttribute("aria-pressed", String(on)); near.classList.toggle("primary", on); draw(); });

  modal({
    title: "Muros y puertas del plano", body, wide: true, onClose: () => read && read.stop(),
    actions: [
      { label: "Ahora no" },
      { label: "Poner muros y puertas", tone: "primary", run: host => {
        if (!found) return false;
        const keep = existing && host.querySelector('[name="keep"]').checked, walls = found.walls.map(({ type, points }) => ({ type, points }));
        patchMap(map.id, { edges: keep ? { ...found.edges, ...map.edges } : found.edges, walls: keep ? [...(map.walls || []), ...walls] : walls });
        toast("Muros y puertas puestos", "good");
      } }
    ]
  });
  onResizeWhileOpen(body, draw);

  loadImage(map.imageId).then(async loaded => {
    if (!body.isConnected) return;
    img = loaded;
    draw();
    read = reader(img);
    field = await read.ask({ ask: "walls", grid: g });
    trace();
  }).catch(err => say("bad", img ? "No se pudo analizar la imagen: " + err.message : "No se pudo cargar la imagen del plano."));
}

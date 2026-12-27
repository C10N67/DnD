/* Efectos: los momentos que la mesa celebra.

   Un crítico, una pifia, el «¡A las armas!» al empezar el combate, la ronda
   nueva, el golpe que te quita vida en el móvil. Todo se dispara una vez,
   cuando pasa, y se borra solo: nada queda girando ni pidiendo fotogramas.

   Son piezas sueltas por encima de la vista (posición fija, sin clics), así
   que no les afecta que la vista se repinte entera a cada cambio. Con
   «reducir movimiento» o con la pestaña escondida, no se hace nada: lo
   importante ya lo dicen el texto y los colores de siempre. */

import { reducedMotion, esc, floatText, overlayHost, imgURL, initials } from "./util.js";

export { floatText };
import { store, onState } from "./net.js";
import { waitsForDice, whenDown } from "./combatefx.js";

const quiet = () => reducedMotion() || (typeof document !== "undefined" && document.hidden);

/* Una capa por encima de todo donde se cuelgan los efectos */
let host = null;
function layer() {
  if (!host || !host.isConnected) {
    host = document.createElement("div");
    host.className = "vfx-layer";
    host.setAttribute("aria-hidden", "true");
  }
  const parent = overlayHost();
  if (host.parentNode !== parent) parent.appendChild(host);
  return host;
}
const drop = (node, ms) => setTimeout(() => node.remove(), ms);

/* ---------- Turno de palabra ----------
   Los momentos grandes (rótulo, derribo, el retrato que sale al centro) no
   se pisan: cada uno espera a que acabe el anterior. «play» devuelve cuánto
   dura de verdad (0 si al final no había nada que enseñar). Si se acumulan
   muchos, los más viejos se saltan: llegar tarde a un derribo no aporta. */
let line = Promise.resolve(), waiting = 0;
function moment(play) {
  if (quiet() || waiting >= 4) return;
  waiting++;
  line = line.then(() => new Promise(done => {
    waiting--;
    let ms = 0;
    try { ms = quiet() ? 0 : play() || 0; } catch { ms = 0; }
    setTimeout(done, ms);
  }));
}

/* La cara de alguien para los momentos grandes: su retrato o sus iniciales */
const faceHTML = c => c.avatarId
  ? `<img src="${imgURL(c.avatarId)}" alt="">`
  : `<span class="vfx-initials">${esc(initials(c.name))}</span>`;

/* ---------- Chispas ----------
   Un lienzo por encima de todo donde vuelan de verdad: salen disparadas, el
   aire las frena, la gravedad las dobla y dejan un trazo. Solo pide
   fotogramas mientras queda alguna encendida. */
let sky = null, pen = null, sparks = [], beat = 0, scale = 1;
function canvas() {
  if (!sky) { sky = document.createElement("canvas"); sky.className = "vfx-sky"; pen = sky.getContext("2d"); }
  const box = layer();
  if (sky.parentNode !== box) box.appendChild(sky);
  scale = Math.min(1.5, window.devicePixelRatio || 1);
  const w = Math.round(innerWidth * scale), hh = Math.round(innerHeight * scale);
  if (sky.width !== w || sky.height !== hh) { sky.width = w; sky.height = hh; }
}
export function burst(x, y, { colors = ["#ffe3a3", "#e0bd76", "#c89b4a"], count = 26, power = 1, size = 6, life = 1100, dir = null, spread = 1.2 } = {}) {
  if (quiet()) return;
  canvas();
  for (let i = 0; i < count; i++) {
    const a = dir === null ? (i / count) * Math.PI * 2 + Math.random() * .5 : dir + (Math.random() - .5) * spread;
    const v = (220 + Math.random() * 520) * power;
    sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120 * power, c: colors[i % colors.length], s: size * (.3 + Math.random() * .5), t: 0, life: life * (.45 + Math.random() * .55) / 1000 });
  }
  if (sparks.length > 420) sparks = sparks.slice(-420);
  if (!beat) { let last = performance.now(); const step = now => { const dt = Math.min(.04, (now - last) / 1000); last = now; beat = fly(dt) ? requestAnimationFrame(step) : 0; }; beat = requestAnimationFrame(step); }
}
function fly(dt) {
  pen.setTransform(scale, 0, 0, scale, 0, 0);
  pen.clearRect(0, 0, innerWidth, innerHeight);
  pen.globalCompositeOperation = "lighter"; pen.lineCap = "round";
  const drag = Math.pow(.06, dt);
  sparks = sparks.filter(q => (q.t += dt) < q.life);
  for (const q of sparks) {
    q.vx *= drag; q.vy = q.vy * drag + 620 * dt; q.x += q.vx * dt; q.y += q.vy * dt;
    const k = 1 - q.t / q.life, tx = q.x - q.vx * .035, ty = q.y - q.vy * .035;
    pen.strokeStyle = q.c;
    pen.globalAlpha = k * .28; pen.lineWidth = q.s * 3.4 * k; pen.beginPath(); pen.moveTo(tx, ty); pen.lineTo(q.x, q.y); pen.stroke();
    pen.globalAlpha = Math.min(1, k * 1.6); pen.lineWidth = Math.max(.6, q.s * k); pen.beginPath(); pen.moveTo(tx, ty); pen.lineTo(q.x + .1, q.y); pen.stroke();
  }
  if (!sparks.length) sky.remove();
  return sparks.length > 0;
}

/* Desde el centro de un elemento */
export function burstFrom(node, opts) {
  if (!node || quiet()) return;
  const r = node.getBoundingClientRect();
  if (!r.width) return;
  burst(r.left + r.width / 2, r.top + r.height / 2, opts);
}

/* ---------- Bordes de la pantalla ----------
   Un resplandor que entra por los bordes y se va: rojo con un golpe, verde
   con una cura, dorado cuando te toca. */
export function edgeFlash(tone = "gold") {
  if (quiet()) return;
  const node = document.createElement("div");
  node.className = "vfx-edge " + tone;
  layer().appendChild(node);
  drop(node, 1300);
}

/* ---------- Rótulos ----------
   Los tres momentos del combate, cada uno con su gesto: dos espadas que se
   cruzan al empezar, un medallón que se graba con la ronda nueva y un escudo
   que se posa al terminar. «compact» es para la vista del DM, que tiene
   trabajo: arriba y más pequeño. */
const SWORD = `<svg viewBox="0 0 60 300" aria-hidden="true"><defs><linearGradient id="vfxBlade" x1="0" x2="1"><stop offset="0" stop-color="#8d98a3"/><stop offset=".48" stop-color="#f4f8fb"/><stop offset=".52" stop-color="#aab5bf"/><stop offset="1" stop-color="#5f6a74"/></linearGradient></defs>
  <path d="M30 2 40 26 37 206H23L20 26Z" fill="url(#vfxBlade)"/><path d="M30 20V196" stroke="#6c7781" stroke-width="2"/><path d="M4 204q26-9 52 0l-3 13q-23-6-46 0Z" fill="#d9a94f" stroke="#7d5a22"/><path d="M25 216h10v56H25Z" fill="#4a2b1a"/><path d="M25 226h10M25 238h10M25 250h10M25 262h10" stroke="#8a5a34" stroke-width="3"/><circle cx="30" cy="282" r="11" fill="#e6c27a" stroke="#7d5a22" stroke-width="2"/></svg>`;
const MEDAL = `<svg viewBox="0 0 200 200" aria-hidden="true"><circle class="vfx-draw" cx="100" cy="100" r="92" pathLength="1"/><circle class="vfx-draw b" cx="100" cy="100" r="80" pathLength="1"/><g class="vfx-ticks">${Array.from({ length: 24 }, (_, i) => `<path d="M100 ${i % 6 ? 13 : 5}V20" transform="rotate(${i * 15} 100 100)"/>`).join("")}</g></svg>`;
const SHIELD = `<svg viewBox="0 0 100 120" aria-hidden="true"><path class="vfx-draw" pathLength="1" d="M50 4 94 18V58Q94 98 50 116 6 98 6 58V18Z"/><path class="vfx-draw b" pathLength="1" d="M30 60 45 76 72 42"/></svg>`;
let lastBanner = null;
export function banner(opts = {}) { moment(() => showBanner(opts)); }
function showBanner({ kicker = "", title = "", sub = "", tone = "gold", compact = false, kind = tone === "blood" ? "start" : /^\d+$/.test(title) ? "round" : "end" } = {}) {
  if (lastBanner) lastBanner.remove();
  const node = document.createElement("div");
  node.className = `vfx-banner ${tone} k-${kind}${compact ? " compact" : ""}`;
  node.innerHTML = `<div class="vfx-band"></div><div class="vfx-banner-in">
      ${kind === "start" ? `<i class="vfx-sword l">${SWORD}</i><i class="vfx-sword r">${SWORD}</i>` : ""}
      ${kind === "round" ? `<i class="vfx-medal">${MEDAL}</i>` : kind === "end" ? `<i class="vfx-shield">${SHIELD}</i>` : ""}
      ${kicker ? `<small>${esc(kicker)}</small>` : ""}<b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ""}
    </div>`;
  /* Fuera de la capa: el diccionario de idiomas traduce lo que entra en el body */
  overlayHost().appendChild(node);
  lastBanner = node;
  const r = node.querySelector(".vfx-banner-in").getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  if (kind === "start") setTimeout(() => {
    burst(x, r.top + r.height * .24, { count: compact ? 24 : 70, power: compact ? .7 : 1.7, size: compact ? 4 : 6, life: 1200, colors: ["#ffffff", "#ffe3a3", "#ff9a4a"] });
    if (!compact) { edgeFlash("blood"); jolt(); }
  }, 300);
  else if (kind === "round") setTimeout(() => burst(x, y, { count: compact ? 12 : 26, power: compact ? .5 : 1, size: 4 }), 180);
  drop(node, compact ? 1900 : 2500);
  return compact ? 1400 : 2100;
}
/* La vista entera acusa el golpe */
function jolt() {
  const app = document.getElementById("app");
  if (app && app.animate && !document.fullscreenElement) app.animate([0, -7, 5, -3, 2, 0].map((k, i) => ({ transform: `translate(${k}px, ${i % 2 ? 4 : -2}px)` })), { duration: 280, easing: "linear" });
}

/* ---------- Le toca ----------
   El retrato de quien empieza su turno sale de su carta en el lateral, se
   planta en grande en el centro con su nombre y vuelve a su sitio, junto al
   resto de su bando. «find» busca la cara en el lateral en el momento de
   salir (la vista se repinta mientras espera su vez). */
export function heroFlight({ who, find }) {
  moment(() => {
    const from = find();
    const r = from && from.getBoundingClientRect();
    if (!r || !r.width) return 0;
    const foe = who.kind === "monster";
    const node = document.createElement("div");
    node.className = "vfx-hero" + (foe ? " foe" : "");
    node.innerHTML = `<div class="vfx-hero-face" style="--tone:${esc(who.color || "#c89b4a")}">${faceHTML(who)}</div>
      <div class="vfx-hero-txt"><small>Le toca a</small><b>${esc(who.name)}</b></div>`;
    overlayHost().appendChild(node);
    document.body.classList.add("vfx-flying");
    const face = node.querySelector(".vfx-hero-face");
    const f = face.getBoundingClientRect();
    const away = `translate(${r.left + r.width / 2 - (f.left + f.width / 2)}px, ${r.top + r.height / 2 - (f.top + f.height / 2)}px) scale(${r.width / f.width})`;
    const DUR = 2400;
    face.animate([
      { transform: away, borderRadius: "14%", offset: 0 },
      { transform: "none", offset: 0.24, easing: "ease-in-out" },
      { transform: "scale(1.04)", offset: 0.5, easing: "ease-in-out" },
      { transform: "none", offset: 0.72, easing: "cubic-bezier(.55, 0, .3, 1)" },
      { transform: away, offset: 1 }
    ], { duration: DUR, easing: "cubic-bezier(.22, 1, .36, 1)", fill: "both" });
    setTimeout(() => { node.remove(); document.body.classList.remove("vfx-flying"); }, DUR + 30);
    return DUR;
  });
}

/* ---------- Derribo ----------
   Quien tiene el turno deja a alguien del otro bando a cero: un tajo cruza el
   retrato del caído y lo parte en dos. Dorado si es la party quien derriba;
   rojo si cae uno de los suyos. */
export function knockout({ attacker, victim, compact = false }) {
  moment(() => {
    const heroWins = attacker.kind === "pc";
    const node = document.createElement("div");
    const face = `<div class="vfx-ko-face" style="--tone:${esc(victim.color || "#888")}">${faceHTML(victim)}</div>`;
    node.className = `vfx-ko ${heroWins ? "gold" : "blood"}${compact ? " compact" : ""}`;
    node.innerHTML = `<div class="vfx-band"></div><div class="vfx-ko-in">
        <div class="vfx-ko-split"><div class="h1">${face}</div><div class="h2">${face}</div><i class="vfx-ko-slash"></i></div>
        <div class="vfx-ko-mid"><small>¡Derribo!</small><b class="whom">${esc(victim.name)}</b>
          <p><span class="vfx-ko-by" style="--tone:${esc(attacker.color || "#c89b4a")}">${faceHTML(attacker)}</span><span>Cae ante</span> <b>${esc(attacker.name)}</b></p></div>
      </div>`;
    overlayHost().appendChild(node);
    const DUR = compact ? 2200 : 3000;
    setTimeout(() => {
      const v = node.querySelector(".vfx-ko-split"), o = { colors: heroWins ? ["#fff6dc", "#ffd27f", "#ff9a5c"] : ["#ffd0d0", "#ff5c5c", "#a01c1c"], size: compact ? 4 : 6, spread: .7 };
      burstFrom(v, { ...o, count: compact ? 14 : 34, power: compact ? .8 : 1.7, dir: -.75 });
      burstFrom(v, { ...o, count: compact ? 10 : 22, power: compact ? .6 : 1.2, dir: 2.4 });
      if (!compact) { edgeFlash(heroWins ? "gold" : "blood"); jolt(); }
    }, 470);
    drop(node, DUR + 100);
    return DUR - 300;
  });
}

/* ---------- Tu turno ----------
   En el móvil de quien le toca: su retrato dentro de un aro que se cierra.
   No tapa los botones ni hay que esperar a que se vaya. */
export function yourTurn(who) {
  if (quiet()) return false;
  const node = document.createElement("div");
  node.className = "vfx-turn";
  node.innerHTML = `<div class="vfx-turn-face" style="--tone:${esc(who.color || "#c89b4a")}">${faceHTML(who)}<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="vfx-draw" cx="50" cy="50" r="47" pathLength="1"/></svg></div><b>Te toca</b>`;
  overlayHost().appendChild(node);
  edgeFlash("gold");
  setTimeout(() => burstFrom(node.querySelector(".vfx-turn-face"), { count: 34, power: 1, size: 5 }), 240);
  drop(node, 1700);
  return true;
}

/* ---------- Subir de nivel ----------
   «ids»: a quién se mira (sin nada, a toda la party). */
export function watchLevels({ only = null, compact = false } = {}) {
  let was = null;
  const check = () => {
    const d = store.doc;
    if (!d) return;
    const now = new Map(d.chars.filter(c => c.kind === "pc").map(c => [c.id, c.level || 1]));
    const own = only ? only() : null;
    if (was) for (const [id, lv] of now) {
      if (!was.has(id) || was.get(id) >= lv || (only && id !== own)) continue;
      const who = d.chars.find(c => c.id === id);
      if (compact) banner({ kicker: who.name, title: `Nivel ${lv}`, kind: "end", compact });
      else moment(() => showLevel(who, lv));
    }
    was = now;
  };
  onState(check);
  check();
}
function showLevel(who, lv) {
  const node = document.createElement("div");
  node.className = "vfx-level";
  node.innerHTML = `<i class="vfx-rays"></i><i class="vfx-pillar"></i><div class="vfx-level-in">
      <div class="vfx-level-face" style="--tone:${esc(who.color || "#c89b4a")}">${faceHTML(who)}</div>
      <small>${esc(who.name)}</small><b>Nivel ${lv}</b></div>`;
  overlayHost().appendChild(node);
  const x = innerWidth / 2;
  for (let i = 0; i < 4; i++) setTimeout(() => burst(x + (Math.random() - .5) * 160, innerHeight * .62, { count: 22, power: 1.35, dir: -Math.PI / 2, spread: 1.3, life: 1500, colors: ["#fffbe6", "#ffe08a", "#f0b03c"] }), 150 + i * 260);
  drop(node, 3000);
  return 2700;
}

/* Mira quién cae en combate: si alguien pasa de en pie a cero durante el
   turno de otro del bando contrario, ese otro lo ha derribado. Si el golpe y
   el cambio de turno llegan juntos, cuenta el turno que acababa. */
export function watchKnockouts({ compact = false } = {}) {
  let alive = null, lastNow = null;
  const check = () => {
    const d = store.doc;
    if (!d) return;
    const c = d.session.combat || {};
    const nowId = c.on && c.order && c.order.length ? c.order[c.index] : null;
    const next = new Map(d.chars.map(x => [x.id, x.hp > 0]));
    if (alive && c.on) {
      const by = lastNow && lastNow !== nowId ? lastNow : nowId;
      const attacker = by && d.chars.find(x => x.id === by);
      for (const v of d.chars) {
        if (alive.get(v.id) !== true || v.hp > 0) continue;
        if (attacker && attacker.id !== v.id && attacker.kind !== v.kind) {
          const blow = (d.log || []).filter(e => e && e.fx && Array.isArray(e.fx.to) && e.fx.to.some(x => x && x.id === v.id)).pop(), show = () => knockout({ attacker, victim: v, compact });
          if (blow && waitsForDice(blow)) whenDown(blow.id, () => setTimeout(show, 700)); else setTimeout(show, blow ? 450 : 0);
        }
      }
    }
    alive = next;
    lastNow = nowId;
  };
  onState(check);
  check();
}

/* ---------- Combate ----------
   Mira el estado y canta lo que cambia: empieza, ronda nueva, se acaba.
   Lo que ya estaba al entrar no se canta. */
export function watchCombat({ compact = false } = {}) {
  let was = null;
  const check = () => {
    const d = store.doc;
    if (!d) return;
    const c = d.session.combat || {};
    const now = { on: !!c.on, round: c.round || 1 };
    if (was) {
      if (now.on && !was.on) {
        banner({ kicker: "Empieza el combate", title: "¡A las armas!", sub: "Ronda 1", tone: "blood", compact });
      } else if (!now.on && was.on) {
        banner({ title: "Fin del combate", tone: "gold", compact });
      } else if (now.on && now.round > was.round) {
        banner({ kicker: "Ronda", title: String(now.round), tone: "gold", compact });
      }
    }
    was = now;
  };
  onState(check);
  check();
}

/* ---------- Ambiente ----------
   Unas pavesas que suben despacio por detrás de todo, en la entrada y en la
   tele. Solo transform y opacidad: las mueve la tarjeta gráfica. */
export function embers(parent, count = 18) {
  if (!parent || reducedMotion()) return null;
  const box = document.createElement("div");
  box.className = "vfx-embers";
  box.setAttribute("aria-hidden", "true");
  let html = "";
  for (let i = 0; i < count; i++) {
    const left = (i * 97 + 13) % 100;
    html += `<i style="left:${left}%;--d:${(9 + (i * 7) % 11)}s;--w:-${(i * 1.7) % 14}s;--x:${((i % 5) - 2) * 18}px;--s:${2 + (i % 3)}px"></i>`;
  }
  box.innerHTML = html;
  parent.prepend(box);
  return box;
}

/* ---------- Cambio de vista ----------
   De la entrada a la partida, un fundido cruzado en vez de un salto, donde
   el navegador sabe hacerlo (View Transitions). «run» tiene que ser
   síncrono: lo que haya que esperar, se espera antes. */
export function transition(run) {
  if (quiet() || document.hidden || typeof document.startViewTransition !== "function") { run(); return Promise.resolve(); }
  return document.startViewTransition(run).updateCallbackDone.catch(() => {});
}

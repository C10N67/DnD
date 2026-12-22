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
   Un puñado de chispas que salen de un punto y caen con algo de gravedad.
   Cada una lleva su rumbo en variables de CSS: la animación la hace el
   navegador, sin JavaScript a cada fotograma. */
export function burst(x, y, { colors = ["#ffe3a3", "#e0bd76", "#c89b4a"], count = 26, power = 1, size = 6, life = 1100 } = {}) {
  if (quiet()) return;
  const box = document.createElement("div");
  box.className = "vfx-burst";
  box.style.left = x + "px";
  box.style.top = y + "px";
  let html = "";
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.5;
    const d = (60 + Math.random() * 110) * power;
    const s = size * (0.5 + Math.random() * 0.9);
    html += `<i style="--dx:${(Math.cos(a) * d).toFixed(1)}px;--dy:${(Math.sin(a) * d * 0.8 - 30 * power).toFixed(1)}px;` +
      `--fall:${(40 + Math.random() * 60) * power}px;--s:${s.toFixed(1)}px;--c:${colors[i % colors.length]};` +
      `--d:${Math.round(life * (0.65 + Math.random() * 0.35))}ms;--w:${Math.round(Math.random() * 90)}ms"></i>`;
  }
  box.innerHTML = html;
  layer().appendChild(box);
  drop(box, life + 200);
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

/* ---------- Rótulo de cine ----------
   Cruza la pantalla con letras grandes: empieza el combate, ronda nueva,
   fin del combate. «compact» es para la vista del DM, que tiene trabajo:
   arriba y más pequeño. */
let lastBanner = null;
export function banner(opts = {}) { moment(() => showBanner(opts)); }
function showBanner({ kicker = "", title = "", sub = "", tone = "gold", compact = false } = {}) {
  if (lastBanner) lastBanner.remove();
  const node = document.createElement("div");
  node.className = `vfx-banner ${tone}${compact ? " compact" : ""}`;
  node.innerHTML = `<div class="vfx-banner-band">
      <i class="vfx-rule"></i>
      ${kicker ? `<small>${esc(kicker)}</small>` : ""}
      <b>${esc(title)}</b>
      ${sub ? `<span>${esc(sub)}</span>` : ""}
      <i class="vfx-rule"></i>
    </div>`;
  /* Fuera de la capa: el diccionario de idiomas traduce lo que entra en el body */
  overlayHost().appendChild(node);
  lastBanner = node;
  drop(node, compact ? 2000 : 2600);
  return compact ? 1500 : 2200;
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
   Quien tiene el turno deja a alguien del otro bando a cero: las dos caras
   frente a frente, un tajo sobre la del caído y el nombre de los dos. Dorado
   si es la party quien derriba; rojo si cae uno de los suyos. */
export function knockout({ attacker, victim, compact = false }) {
  moment(() => {
    const heroWins = attacker.kind === "pc";
    const node = document.createElement("div");
    node.className = `vfx-ko ${heroWins ? "gold" : "blood"}${compact ? " compact" : ""}`;
    node.innerHTML = `<div class="vfx-ko-band">
        <div class="vfx-ko-face a" style="--tone:${esc(attacker.color || "#c89b4a")}">${faceHTML(attacker)}</div>
        <div class="vfx-ko-mid">
          <small>¡Derribo!</small>
          <b>${esc(attacker.name)}</b>
          <span>derriba a</span>
          <b class="whom">${esc(victim.name)}</b>
        </div>
        <div class="vfx-ko-face v" style="--tone:${esc(victim.color || "#888")}">${faceHTML(victim)}<i class="vfx-ko-slash"></i></div>
      </div>`;
    overlayHost().appendChild(node);
    const DUR = compact ? 2200 : 3000;
    setTimeout(() => {
      const v = node.querySelector(".vfx-ko-face.v");
      burstFrom(v, { colors: heroWins ? ["#ffe3a3", "#e0bd76", "#ff8a5c"] : ["#ff8a8a", "#d24040", "#7a1c1c"], count: compact ? 16 : 30, power: compact ? 0.7 : 1.2 });
      if (!compact) edgeFlash(heroWins ? "gold" : "blood");
    }, 620);
    drop(node, DUR + 100);
    return DUR - 300;
  });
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
        if (attacker && attacker.id !== v.id && attacker.kind !== v.kind) knockout({ attacker, victim: v, compact });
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
  if (quiet() || typeof document.startViewTransition !== "function") { run(); return Promise.resolve(); }
  return document.startViewTransition(run).updateCallbackDone.catch(() => {});
}

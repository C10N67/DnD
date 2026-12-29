/* La pantalla que ve la party: la tele de la mesa o el proyector.
   Solo enseña lo que el DM quiere enseñar, y no tiene ningún control con el
   que alguien pueda descuadrarla al pasar por delante. */

import { ambientToggle } from "./ambient.js";
import { $, esc, pct, hpTone, initials, imgURL, hpBar, tweenBars, reducedMotion, hpExtra, paintHTML, forgetPaintedHTML, paintedHTML } from "./util.js";
import { store, onState, onStatus, leave, lobby } from "./net.js";
import { qrSVG } from "./qr.js";
import { startDice3D } from "./dice3d.js";
import { conditionName, acOf, acParts } from "./schema.js";
import { MapView } from "./map.js";
import { icon } from "./icons.js";
import { langPicker } from "./i18n.js";
import { tourButton } from "./tour.js";
import { styleOf, styleLabel, fxHTML, sigilHTML, ensureStyles } from "./estilos.js";
import { watchCombat, watchKnockouts, watchLevels, heroFlight, embers } from "./efectos.js";

let mapView = null;
let lastRollId = null;

const doc = () => store.doc;

/* preview: la miniatura de la pestaña Party del DM. Sin dados, avisos ni sonido,
   que el DM ya los tiene en su propia pantalla. */
export function mountScreen(root, { preview = false } = {}) {
  ensureStyles();
  document.body.classList.add("screen");
  document.body.classList.toggle("preview", preview);
  /* Una sola rejilla para toda la tele. Fuera de combate: el mapa y la party
     debajo. En combate: la party pegada a la izquierda, los enemigos pegados a
     la derecha y el mapa en medio, con todo el alto que sobra. Quien tiene el
     turno va arriba, en una franja, en vez de comerse el centro de la pantalla. */
  root.innerHTML = `
    <div class="stage" id="stage">
      <div class="screen-tools">
        <span class="dot" id="sdot" title="Conexión"></span>
        <span id="stitle"></span>
        <span class="spacer"></span>
        <span id="slang"></span>
        <span id="ambientSlot"></span>
        <span id="stour"></span>
        <button class="icon-btn" id="sfull" title="Pantalla completa">${icon("screen")}</button>
        <button class="icon-btn" id="sout" title="Salir de la pantalla">${icon("exit")}</button>
      </div>
      <div class="turnbar hidden" id="turnbar"></div>
      <div class="last-roll" id="roll"></div>
      <div class="init-strip" id="initStrip"></div>
      <aside class="side heroes"><h3 id="sideHeroesTitle">La party</h3><div class="side-list" id="roster"></div></aside>
      <div class="board-wrap"><div class="board"><canvas id="scanvas"></canvas></div></div>
      <aside class="side foes"><h3>Enemigos</h3><div class="side-list" id="foes"></div></aside>
      <div class="handout hidden" id="handout"><img alt=""><span></span></div>
      <div class="handout join-qr hidden" id="joinQR"></div>
    </div>`;

  if (mapView) mapView.destroy();
  mapView = new MapView($("#scanvas", root), { mode: "party", ambient: true, screen: true });
  embers($("#stage", root), 14);
  onState(render);
  if (preview) return render();
  startDice3D({ role: "screen" });
  onStatus(ok => $("#sdot", root).classList.toggle("off", !ok));
  $("#slang", root).appendChild(langPicker());
  $("#stour", root).replaceWith(tourButton("screen"));
  /* En la aplicación, la tele es una ventana aparte: salir es cerrarla */
  $("#sout", root).addEventListener("click", async () => { const app = window.mesaEscritorio; if (!(app && app.tele && await app.tele("salir").catch(() => false))) leave(); });
  $("#sfull", root).addEventListener("click", fullscreen);
  $("#ambientSlot", root).replaceWith(ambientToggle("screen"));
  render();
  watchCombat();
  watchKnockouts();
  watchLevels();

  document.addEventListener("dblclick", e => { if (!e.target.closest("button")) fullscreen(); });
  addEventListener("resize", () => {
    if (!doc()) return;
    const { session, chars } = doc(), combat = session.combat;
    if (!combat.on) return;
    const order = combat.order.map(id => chars.find(c => c.id === id)).filter(Boolean);
    const now = order[combat.index];
    const queue = order.slice(combat.index).concat(order.slice(0, combat.index));
    const upFirst = list => [...list.filter(c => c.hp > 0), ...list.filter(c => c.hp <= 0)];
    const foes = upFirst(queue.filter(c => c.kind === "monster"));
    fitRails(true, { foes, now, fighting: new Set(order.map(c => c.id)) });
  });
}

function fullscreen() {
  if (window.mesaEscritorio) return void window.mesaEscritorio.hacer("pantalla");
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
}

/* El QR para entrar. La dirección la sabe el servidor, y puede cambiar mientras
   está puesto (otra wifi, se abre internet): se vuelve a preguntar. */
let qrTimer = null, qrKind = "";
function paintQR(kind) {
  kind = kind || "";
  if (kind === qrKind) return;
  qrKind = kind;
  clearInterval(qrTimer);
  $("#joinQR").classList.toggle("hidden", !kind);
  if (!kind) return;
  const ask = async () => {
    const info = await lobby().catch(() => null), box = $("#joinQR");
    if (!box) return clearInterval(qrTimer);
    if (!info || qrKind !== kind) return;
    const local = /^(localhost|127\.|\[::1\])/.test(location.hostname);
    const web = kind === "internet" && info.publicUrl;
    const base = web || (info.addresses || [])[0] || (local ? "" : location.origin);
    if (box.dataset.base === base && box.innerHTML) return;
    box.dataset.base = base;
    box.innerHTML = base
      ? `<h2>Únete a la partida</h2>${qrSVG(base + "/?role=player&qr=1")}<code data-keep>${esc(base)}</code><span>${web ? "Apunta con la cámara del móvil" : "Conéctate a esta misma wifi y apunta con la cámara del móvil"}</span>`
      : `<h2>Únete a la partida</h2><span>Este ordenador no está conectado a ninguna red</span>`;
  };
  ask();
  qrTimer = setInterval(ask, 5000);
}

let lastTurnId;           // sin definir hasta el primer pintado
let lastRound = null;

function render() {
  if (!doc()) return;
  const t = $("#stitle");
  if (t) t.textContent = doc().session.title || "";
  const { session, chars, maps } = doc();
  const combat = session.combat;
  const order = combat.on ? combat.order.map(id => chars.find(c => c.id === id)).filter(Boolean) : [];
  const now = order[combat.index];
  const next = order.length ? order[(combat.index + 1) % order.length] : null;

  const map = maps[0];
  /* Quién sale en los laterales.
     En combate, solo los que pelean, en el orden en que les toca: arriba el
     que tiene el turno y debajo los que vienen después. Los caídos se quedan,
     en gris, al final de su bando.
     Fuera de combate, solo la party que está desplegada en el mapa: quien no
     ha venido a la sesión no ocupa sitio en la tele. */
  const queue = order.slice(combat.index).concat(order.slice(0, combat.index));
  const upFirst = list => [...list.filter(c => c.hp > 0), ...list.filter(c => c.hp <= 0)];
  const deployed = c => c.mx !== null && c.mapId && (!map || c.mapId === map.id);
  const heroes = combat.on ? upFirst(queue.filter(c => c.kind === "pc")) : chars.filter(c => c.kind === "pc" && deployed(c));
  const foes = combat.on ? upFirst(queue.filter(c => c.kind === "monster")) : [];
  const fighting = new Set(order.map(c => c.id));
  const stage = $("#stage");
  /* Al empezar o acabar el combate, o al pasar el turno, las cartas cambian
     de sitio: se apunta dónde estaban para que viajen hasta el nuevo en vez
     de aparecer de golpe. */
  const turnKey = now ? now.id + ":" + combat.round : null;
  const switching = stage.classList.contains("fighting") !== combat.on;
  const before = switching || turnKey !== lastTurnId ? cardRects(stage) : null;
  stage.classList.toggle("fighting", combat.on);
  stage.classList.toggle("no-foes", combat.on && !foes.length);

  /* Quien tiene el turno: una franja arriba, no una carta en mitad de la
     pantalla. Solo entra con animación cuando cambia de verdad el turno. */
  const bar = $("#turnbar");
  bar.classList.toggle("hidden", !combat.on || !now);
  const newTurn = combat.on && now && turnKey !== lastTurnId;
  let barChanged = false;
  if (combat.on && now) {
    const barHtml = turnBand(now, next, session, combat);
    barChanged = paintHTML(bar, barHtml);
    if (newTurn) {
      bar.classList.remove("enter");
      void bar.offsetWidth;
      bar.classList.add("enter");
    }
  } else forgetPaintedHTML(bar);
  /* Y su retrato sale al centro y vuelve a su carta. Se pide después de que
     los demás vigilantes canten lo suyo (ronda nueva, derribo), para salir
     detrás de ellos y no encima. La primera vez que se pinta no: no es noticia. */
  if (newTurn && lastTurnId !== undefined) {
    const who = now;
    setTimeout(() => heroFlight({ who, find: () => document.querySelector(`.who-card.is-turn[data-id="${CSS.escape(who.id)}"] .avatar`)
      || document.querySelector(".side .who-card.is-turn .avatar") }), 0);
  }
  lastTurnId = turnKey;
  if (combat.on && combat.round !== lastRound && lastRound !== null) {
    bar.classList.remove("new-round");
    void bar.offsetWidth;
    bar.classList.add("new-round");
  }
  lastRound = combat.on ? combat.round : null;

  /* Última tirada, para que se vea desde lejos. Salta solo cuando es nueva. */
  const rolls = (doc().log || []).filter(e => e && e.kind === "roll");
  const last = rolls[rolls.length - 1];
  const rollBox = $("#roll");
  rollBox.classList.toggle("hidden", !last);
  /* Solo se reescribe si cambia: si no, cada repintado repetiría el salto */
  const html = last
    ? `<small>${esc(last.actor)} · ${esc(last.label || last.formula)}</small>
       <b class="${last.crit ? "crit" : last.fumble ? "fumble" : ""}">${esc(last.total)}</b>`
    : "";
  paintHTML(rollBox, html);
  if (last && last.id !== lastRollId) {
    if (lastRollId !== null) {
      rollBox.classList.remove("pop");
      void rollBox.offsetWidth;
      rollBox.classList.add("pop");
    }
    lastRollId = last.id;
  }

  const wrap = $(".board-wrap");
  if (map) {
    mapView.set({ map, chars, session, log: doc().log, you: null });
    /* Con el plano entero a la vista, el hueco toma la forma del mapa: así no
       quedan franjas negras ni arriba ni a los lados. Siguiendo a alguien, el
       hueco manda y el encuadre se adapta. */
    const board = $(".board");
    const framed = map.camera === "follow" || !!map.roomFrame;    // el encuadre manda sobre la forma del mapa
    board.style.aspectRatio = framed ? "" : `${map.cols} / ${map.rows}`;
    board.classList.toggle("free", framed);
  }
  wrap.classList.toggle("hidden", !map);

  /* Toda la iniciativa a la vista, que es lo que la mesa mira desde lejos */
  const strip = $("#initStrip");
  strip.classList.toggle("hidden", !combat.on || !order.length);
  const stripHtml = order.map((x, i) => `
    <span class="turn ${i === combat.index ? "now" : ""} ${x.hp <= 0 ? "down" : ""} ${x.kind === "pc" ? "pc" : "foe"}">
      <i style="background:${esc(x.color)}"></i>${esc(x.name)}
      ${x.kind === "pc" || !x.wound ? "" : `<small>${esc(x.wound)}</small>`}
    </span>`).join("");
  if (paintHTML(strip, stripHtml)) {
    const nowNode = strip.querySelector(".turn.now");
    if (nowNode && strip.scrollWidth > strip.clientWidth) {
      strip.scrollTo({ left: nowNode.offsetLeft - strip.clientWidth / 2 + nowNode.offsetWidth / 2, behavior: "smooth" });
    }
  }

  paintQR(session.joinQR);

  /* Lo que el DM enseña a la mesa */
  const hand = $("#handout");
  const hid = session.handoutId;
  hand.classList.toggle("hidden", !hid);
  if (hid && hand.querySelector("img").dataset.id !== hid) {
    hand.querySelector("img").dataset.id = hid;
    hand.querySelector("img").src = imgURL(hid);
  }
  if (hid) hand.querySelector("span").textContent = session.handoutText || "";

  const rosterEl = $("#roster"), foesEl = $("#foes");
  const rosterHtml = heroes.length
    ? heroes.map(c => whoCard(c, session, {
        inTurn: now && now.id === c.id, fighting: !combat.on || fighting.has(c.id)
      })).join("")
    : `<p class="state side-empty">${combat.on ? "Nadie de la party en el combate" : "Nadie desplegado en el mapa"}</p>`;
  const foesHtml = foes.length
    ? foes.map(c => whoCard(c, session, {
        inTurn: now && now.id === c.id, fighting: fighting.has(c.id)
      })).join("")
    : `<p class="state side-empty">Ninguno a la vista</p>`;

  const rosterChanged = paintHTML(rosterEl, rosterHtml);
  const foesChanged = paintHTML(foesEl, foesHtml);
  if (foesChanged) foesEl._grouped = false;

  if (rosterChanged || foesChanged || barChanged) tweenBars(stage, "screen:");
  if (rosterChanged || foesChanged || switching) fitRails(combat.on, { foes, now, fighting });
  if (before) flip(stage, before);
}

/* Con la mazmorra llena de fichas, la columna no puede pedir que alguien la
   desplace desde el sofá: las cartas se compactan hasta que caben. Si aun
   así no caben, la columna se desliza sola hasta quien tiene el turno. */
function fitRails(fighting, { foes, now, fighting: inFight }) {
  for (const list of [$("#roster"), $("#foes")]) {
    /* Agrupados se mide sobre las tarjetas enteras: si la ventana ha crecido
       desde que se agruparon, vuelven a salir una a una */
    if (list._grouped && paintedHTML(list) !== undefined) list.innerHTML = paintedHTML(list);
    list._grouped = false;
    list.classList.remove("dense", "tiny", "grouped");
    if (!fighting) continue;
    if (list.scrollHeight > list.clientHeight + 1) list.classList.add("dense");
    if (list.scrollHeight > list.clientHeight + 1) list.classList.add("tiny");
    /* Una horda no cabe carta a carta: se agrupa por tipo («Goblin ×12»),
       con un punto por cada uno según cómo está. */
    if (list.id === "foes" && list.scrollHeight > list.clientHeight + 1) {
      list.classList.remove("dense", "tiny");
      list.classList.add("grouped");
      list.innerHTML = groupFoes(foes, now, inFight);
      list._grouped = true;
    }
    const turn = list.querySelector(".is-turn");
    if (turn && list.scrollHeight > list.clientHeight + 1) {
      list.scrollTo({ top: turn.offsetTop - list.clientHeight / 2 + turn.offsetHeight / 2, behavior: "smooth" });
    }
  }
}

function groupFoes(foes, now, fighting) {
  const groups = new Map();
  for (const c of foes) {
    const key = c.name.replace(/\s*\d+$/, "") || c.name;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  }
  return [...groups].map(([name, list]) => {
    const up = list.filter(c => c.hp > 0).length;
    const first = list[0];
    const turn = now && list.some(c => c.id === now.id);
    const active = list.some(c => fighting.has(c.id));
    return `<div class="who-card group ${turn ? "is-turn" : ""} ${active ? "" : "aside"} ${up ? "" : "down"}" style="--tone:${esc(first.color)}">
      <div class="who-top">
        ${first.avatarId ? `<img class="avatar" src="${imgURL(first.avatarId)}" alt="">`
          : `<div class="avatar" style="--tone:${esc(first.color)}">${initials(name)}</div>`}
        <div class="who-id">
          <b>${esc(name)} <span class="count">×${list.length}</span></b>
          <span class="state">${turn ? esc(now.name) + " · " : ""}${up} en pie</span>
        </div>
      </div>
      <div class="dots">${list.map(c => {
        const p = c.hpPct !== undefined ? c.hpPct : (c.hp > 0 ? 100 : 0);
        return `<i class="${c.hp <= 0 ? "out" : hpTone(p)} ${now && now.id === c.id ? "now" : ""}" title="${esc(c.name)}"></i>`;
      }).join("")}</div>
    </div>`;
  }).join("");
}

function cardRects(root) {
  const out = new Map();
  root.querySelectorAll(".who-card[data-id]").forEach(n => out.set(n.dataset.id, n.getBoundingClientRect()));
  return out;
}

function flip(root, before) {
  if (reducedMotion() || document.hidden) return;
  root.querySelectorAll(".who-card[data-id]").forEach(n => {
    const a = before.get(n.dataset.id);
    if (!a) return;
    const b = n.getBoundingClientRect();
    if (!b.width) return;
    const dx = a.left - b.left, dy = a.top - b.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    n.animate([
      { transform: `translate(${dx}px, ${dy}px) scale(${a.width / b.width})`, transformOrigin: "top left" },
      { transform: "none", transformOrigin: "top left" }
    ], { duration: 520, easing: "cubic-bezier(.22, 1, .36, 1)" });
  });
}

/* Una carta de personaje o de criatura. En combate se queda en lo justo
   (cara, nombre, vida, estados): lo que manda es el mapa. */
function whoCard(c, session, { inTurn = false, fighting = true } = {}) {
  const monster = c.kind === "monster";
  const p = c.hpPct !== undefined ? c.hpPct : monster ? null : pct(c);
  const exact = monster ? false : session.showPartyHP;
  const sub = monster ? (c.memory ? "donde le visteis" : c.sizeType || "criatura") : [c.className, c.race].filter(Boolean).join(" · ");
  const st = styleOf(c);
  const portrait = c.avatarId ? `<img class="avatar" src="${imgURL(c.avatarId)}" alt="" style="--tone:${esc(c.color)}">`
    : `<div class="avatar" style="--tone:${esc(c.color)}">${initials(c.name)}</div>`;
  return `<div class="who-card ${c.hp <= 0 ? "down" : ""} ${inTurn ? "is-turn" : ""} ${fighting ? "" : "aside"} ${c.memory ? "memory" : ""} ${st ? st.classes + " st-surface" : ""}"
      style="--tone:${esc(c.color)}" data-flash data-id="${esc(c.id)}">
    ${fxHTML(st)}
    <div class="who-top">
      ${st ? `<span class="st-av">${portrait}${sigilHTML(st)}</span>` : portrait}
      <div class="who-id">
        ${inTurn ? `<span class="turn-tag">Le toca</span>` : c.hp <= 0 && fighting ? `<span class="turn-tag fallen">Caído</span>` : ""}
        <b>${esc(c.name)}</b>
        <span class="state">${esc(sub)}</span>
      </div>
      ${monster ? "" : `<span class="ac${c.tempAc ? " ac-temp" : ""}" title="${acParts(c).title}">${acOf(c)}${c.tempAc ? `<i class="ac-extra">${c.tempAc > 0 ? "+" : "−"}${Math.abs(c.tempAc)}</i>` : ""}</span>`}
    </div>
    ${p !== null ? hpBar(c.id, p) : ""}
    ${exact || (monster && c.wound) || c.conditions.length ? `<div class="state row-line">
      ${exact ? `<span><span class="tnum">${c.hp}/${c.maxHp}</span>${hpExtra(c)} PV</span>` : ""}
      ${monster && c.wound ? `<span>${esc(c.wound)}</span>` : ""}
      ${c.conditions.length ? `<span class="conds">${c.conditions.map(x => `<i>${esc(conditionName(x))}</i>`).join("")}</span>` : ""}
    </div>` : ""}
  </div>`;
}

/* La franja del turno: quién actúa, con lo poco que hace falta saber */
function turnBand(c, next, session, combat) {
  const monster = c.kind === "monster";
  const used = c.used || {};
  const left = Math.max(0, (c.speed || 30) - (used.move || 0));
  const p = c.hpPct !== undefined ? c.hpPct : monster ? null : pct(c);
  return `<div class="tb-who" style="--tone:${esc(c.color)}">
      ${c.avatarId ? `<img class="avatar" src="${imgURL(c.avatarId)}" alt="" style="--tone:${esc(c.color)}">`
        : `<div class="avatar" style="--tone:${esc(c.color)}">${initials(c.name)}</div>`}
      <div class="tb-name">
        <small>${"Ronda " + combat.round + " · le toca a"}</small>
        <b>${esc(c.name)}</b>
        ${p !== null ? hpBar("turn:" + c.id, p) : ""}
      </div>
    </div>
    <div class="tb-stats">
      ${monster ? "" : `<span><i>${acOf(c)}</i>CA</span>`}
      <span><i>${left}</i>pies</span>
      ${monster ? "" : `<span><i>${session.showPartyHP ? c.hp : Math.round(p) + "%"}</i>vida</span>`}
    </div>
    <div class="tb-uses">
      <span class="${used.action ? "spent" : ""}">Acción</span>
      <span class="${used.bonus ? "spent" : ""}">Adicional</span>
      <span class="${used.reaction ? "spent" : ""}">Reacción</span>
    </div>
    ${c.conditions.length || c.concentration ? `<div class="tb-conds">
      ${c.conditions.map(x => `<i>${esc(conditionName(x))}</i>`).join("")}
      ${c.concentration ? `<span class="state">Concentrado en ${esc(c.concentration)}</span>` : ""}
    </div>` : ""}
    <span class="spacer"></span>
    ${next && next.id !== c.id ? `<div class="tb-next"><small>después</small><b>${esc(next.name)}</b></div>` : ""}`;
}

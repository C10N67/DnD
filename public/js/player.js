/* Vista del jugador. Manda su ficha y poco más: lo que el DM no enseña, no
   llega ni siquiera al navegador. */

import { exportChars, importChars } from "./chars-io.js";
import { afterMove } from "./portals.js";
import { voiceWidget } from "./voice.js";
import { $, el, on, esc, lines, sign, pct, hpTone, hpBar, tweenBars, initials, imgURL, sceneHTML, toast, modal, clamp, hpExtra, rescueOverlays, paintHTML, forgetPaintedHTML } from "./util.js";
import { ABILITIES, SKILLS, skillMod, modOf, acOf, acParts, initBonus } from "./schema.js";
import { store, onState, onStatus, onPresence, op, patchChar, leave, aimAt } from "./net.js";
import { feetApart } from "./los.js";
import { condPill } from "./chips.js";
import { dicePanel, renderLog, throwDice, tellTable, wantsPlayerDice3D } from "./dice-panel.js";
import { openAttacks, areaAttacks, slotsLeft, shapeLabel } from "./attacks.js";
import { openCharEditor, openConditions, openTempAC, acShield } from "./char-editor.js";
import { openBuilder } from "./creador.js";
import { MapView } from "./map.js";
import { fullscreenButton } from "./fullscreen.js";
import { openSpellbook } from "./spellbook.js";
import { mountLibrary } from "./library.js";
import { sheetTabsHTML, handleSheetAct } from "./sheet.js";
import { ambientToggle } from "./ambient.js";
import { langPicker } from "./i18n.js";
import { icon, withIcon } from "./icons.js";
import { tourButton, inviteTour } from "./tour.js";
import { styleOf, styleLabel, fxHTML, sigilHTML, ensureStyles } from "./estilos.js";
import { currentLang } from "./i18n.js";
import { watchCombat, watchKnockouts, watchLevels, yourTurn, edgeFlash } from "./efectos.js";
import { startDice3D } from "./dice3d.js";

let tab = "ficha";
let lastArea = null;      // la última área de conjuro colocada en el mapa
let afterArea = null;     // qué hacer cuando se coloque

/* Lo que necesita la ventana de conjuros desde la vista del jugador */
/* ---------- Apuntar ----------
   En tu turno (o sin combate) tocas a alguien en el mapa y ese es tu objetivo:
   se ve la flecha en todas las pantallas y sale elegido al atacar. Al pasar
   el turno se suelta. */
let aimId = "", aimWhen = "";
const turnKey = () => { const c = doc().session.combat; return c.on && c.order.length ? c.order[c.index] + ":" + c.round : ""; };
const canAim = () => { const c = doc().session.combat; return !c.on || !c.order.length || c.order[c.index] === (me() || {}).id; };
function myAim() {
  if (aimId && aimWhen !== turnKey()) aimId = "";
  const t = aimId && doc().chars.find(x => x.id === aimId);
  if (aimId && (!t || t.hp <= 0 || t.mx === null)) setAim("");
  return aimId;
}
function setAim(id) {
  const mine = me();
  aimId = id; aimWhen = turnKey();
  if (mine) aimAt(mine.id, id, { src: "pick" });
  if (mapView) { mapView.target = id || null; mapView.draw(); }
}
const feetTo = t => feetApart(doc().maps, me(), t);
function attackWith(c) {
  const near = t => { const n = feetTo(t); return n === null ? 1e6 : n; };
  const rivals = doc().chars.filter(x => x.id !== c.id && x.hp > 0)
    .sort((a, b) => (a.kind === c.kind) - (b.kind === c.kind) || near(a) - near(b));
  return openAttacks(c, { targets: rivals, preselect: myAim() || null, spellCtx: spellCtx() });
}
/* La barra del objetivo, dentro del tablero para que siga ahí a pantalla completa */
function paintAim(pane, mine) {
  const bar = pane.querySelector("#aimBar");
  if (!bar) return;
  const id = myAim(), t = id && doc().chars.find(x => x.id === id);
  if (mapView) mapView.target = id || null;
  const fight = doc().session.combat.on && canAim() && mine.hp > 0 && mine.mx !== null;
  const sig = t ? [t.id, t.name, feetTo(t)].join("|") : fight ? "hint" : "";
  if (bar.dataset.sig === sig) return;
  bar.dataset.sig = sig;
  bar.classList.toggle("hidden", !sig);
  bar.classList.toggle("on", !!t);
  const feet = t ? feetTo(t) : null;
  bar.innerHTML = t
    ? `<span class="aim-who">${icon("target", 16)}<b>${esc(t.name)}</b>${feet !== null ? `<small class="tnum">a ${feet} pies</small>` : ""}</span>
       <button type="button" class="btn sm primary" data-aim="attack">${withIcon("sword", "Atacar", 15)}</button>
       <button type="button" class="icon-btn" data-aim="drop" title="Dejar de apuntar" aria-label="Dejar de apuntar">${icon("close", 16)}</button>`
    : `<span class="aim-who">${icon("target", 16)}<span>Toca a un enemigo para apuntarle</span></span>`;
}

function spellCtx() {
  return {
    getChar: id => doc().chars.find(x => x.id === id),
    targets: () => doc().chars.filter(x => x.hp > 0 || x.kind === "pc"),
    preselect: sp => {
      if (sp.shape && lastArea && mapView) return mapView.covered(lastArea).map(x => x.id);
      return sp.mode === "heal" && me() ? [me().id] : myAim() && sp.mode !== "temp" ? [myAim()] : [];
    },
    previewArea: (sp, reopen) => {
      const c = me();
      tab = "mapa";
      document.querySelectorAll("[data-ptab]").forEach(x => x.setAttribute("aria-selected", String(x.dataset.ptab === "mapa")));
      render();
      if (!mapView) return toast("El DM no está enseñando ningún mapa", "bad");
      mapView.tool = "shape";
      mapView.pinging = false;
      mapView.pending = { kind: sp.shape, size: sp.size, width: sp.width, angle: 0, x: 0, y: 0,
        color: (c && c.color) || "#8878d8", label: sp.name, local: true };
      afterArea = reopen;
      toast("Coloca el área: pulsa para dejarla y arrastra para girarla");
    }
  };
}
let lastTab = null;
let mapView = null;
let lastTurnId = null;
let seenHandout = "";
let seenLog = 0;

const doc = () => store.doc;
const me = () => doc().chars.find(c => c.id === store.session.charId) || null;

export function mountPlayer(root) {
  startDice3D({ role: "player", enabled: wantsPlayerDice3D });
  ensureStyles();
  root.innerHTML = `
    <div class="shell">
      <header class="topbar player-top">
        <div class="brand"><h1>Mesa</h1></div>
        <span class="spacer"></span>
        <div class="who"><span class="dot" id="dot"></span><span class="pill" id="whoami"></span></div>
        <button class="btn sm handout-btn hidden fs-notice" id="handoutBtn" title="Volver a ver la imagen que enseña el DM">${withIcon("image", "Imagen del DM", 15)}</button>
        <span id="voiceSlot"></span>
        <span id="ambientSlot"></span>
        <span id="plang"></span>
        <span id="tourSlot"></span>
        <button class="icon-btn" id="leaveBtn" title="Salir de la partida" aria-label="Salir de la partida">${icon("exit")}</button>
      </header>
      <div class="fs-notices fs-notice">
        <div class="turn-flash hidden" id="turnFlash"></div>
        <div class="asks" id="asks"></div>
      </div>
      <div class="player-shell" id="pane"></div>
      <nav class="tabbar" role="tablist">
        <button role="tab" data-ptab="ficha" aria-selected="true"><b>${icon("shield", 20)}</b>Mi ficha</button>
        <button role="tab" data-ptab="party" aria-selected="false"><b>${icon("users", 20)}</b>Party</button>
        <button role="tab" data-ptab="mapa" aria-selected="false"><b>${icon("map", 20)}</b>Mapa</button>
        <button role="tab" data-ptab="dados" aria-selected="false"><b>${icon("dice", 20)}</b>Dados y charla<i class="badge hidden" id="unread"></i></button>
        <button role="tab" data-ptab="biblioteca" aria-selected="false"><b>${icon("book", 20)}</b>Biblioteca</button>
      </nav>
    </div>`;

  on(root, "click", "[data-ptab]", (e, b) => {
    tab = b.dataset.ptab;
    root.querySelectorAll("[data-ptab]").forEach(x => x.setAttribute("aria-selected", String(x === b)));
    render();
  });
  $("#plang", root).appendChild(langPicker());
  $("#voiceSlot", root).replaceWith(voiceWidget());
  $("#leaveBtn", root).addEventListener("click", () => leave());
  $("#handoutBtn", root).addEventListener("click", openHandout);
  const help = tourButton("player");
  $("#tourSlot", root).replaceWith(help);
  setTimeout(() => inviteTour("player", help), 1500);
  $("#ambientSlot", root).replaceWith(ambientToggle("player"));
  onStatus(ok => {
    const dot = $("#dot", root);
    if (dot) dot.classList.toggle("off", !ok);
  });
  onState(render);
  onPresence(() => { if (doc() && !me()) render(); });
  const refit = () => requestAnimationFrame(fitMapPane);
  window.addEventListener("resize", refit);
  if (window.visualViewport) window.visualViewport.addEventListener("resize", refit);
  bindMapPane($("#pane", root));
  bindActions(root);
  root.classList.add("vfx-arrive");
  setTimeout(() => root.classList.remove("vfx-arrive"), 1400);
  render();
  fitMapPane();
  watchCombat();
  watchKnockouts();
  watchLevels({ only: () => store.session.charId || null });
}

let hadChar = null;
function render() {
  if (!doc()) return;
  /* Si te quedas sin personaje (el DM lo libera, o lo recuperas desde otro
     aparato), se dice en vez de cambiar la pantalla sin explicación. */
  const nowChar = store.session.charId && doc().chars.find(c => c.id === store.session.charId);
  if (hadChar && !nowChar) toast(`Ya no llevas a ${hadChar}. Elige personaje para seguir.`, "bad");
  hadChar = nowChar ? nowChar.name : null;
  const who = $("#whoami"); if (who) who.textContent = store.session.name;
  const pane = $("#pane");
  const mine = me();
  noticeHurt(mine);
  const turnChanged = noticeTurn(mine);
  noticeChat();
  noticeHandout();
  const asksChanged = renderAsks(mine);

  const switched = tab !== lastTab;
  if (switched) {                 // cada pestaña construye lo suyo desde cero
    lastTab = tab;
    pane.classList.remove("view-in"); void pane.offsetWidth; pane.classList.add("view-in");
    rescueOverlays(pane);
    pane.innerHTML = "";
    pane.style.height = "";
    delete pane.dataset.map;
    delete pane.dataset.dice;
    forgetPaintedHTML(pane);
    if (mapView) mapView.destroy();
    mapView = null;
  }

  pane.classList.toggle("pane-map", tab === "mapa" && !!mine);
  pane.classList.toggle("pane-dice", tab === "dados" && !!mine);
  if (tab === "biblioteca") {          // también sin personaje: sirve para hacérselo
    if (switched) mountLibrary(pane);
    return;
  }
  if (!mine) return renderPicker(pane);
  let changed = false;
  if (tab === "ficha") changed = renderSheet(pane, mine);
  else if (tab === "party") changed = renderParty(pane);
  else if (tab === "mapa") renderMap(pane, mine);
  else renderDice(pane);
  if (switched || turnChanged || asksChanged) fitMapPane();
  if (changed) tweenBars(pane, "player:" + tab + ":", switched);
}

/* Cuando llega tu turno se nota: aviso arriba y un toque en el móvil. */
function noticeTurn(mine) {
  const flash = $("#turnFlash");
  if (!flash) return false;
  const combat = doc().session.combat;
  const nowId = combat.on && combat.order.length ? combat.order[combat.index] : null;
  const now = nowId ? doc().chars.find(c => c.id === nowId) : null;
  const mineTurn = mine && nowId === mine.id;

  const wasHidden = flash.classList.contains("hidden");
  flash.classList.toggle("hidden", !combat.on);
  flash.classList.toggle("yours", !!mineTurn);
  let changed = wasHidden !== flash.classList.contains("hidden");
  if (combat.on) {
    const next = combat.order.length ? doc().chars.find(c => c.id === combat.order[(combat.index + 1) % combat.order.length]) : null;
    const html = mineTurn
      ? `<b>Es tu turno</b><small>ronda ${combat.round}${mine.used && mine.used.move ? ` · llevas ${mine.used.move} pies` : ""}</small>`
      : `<b>Turno de ${esc(now ? now.name : "—")}</b><small>ronda ${combat.round}${next ? " · después " + esc(next.name) : ""}</small>`;
    changed = paintHTML(flash, html) || changed;
  } else forgetPaintedHTML(flash);
  if (mineTurn && nowId !== lastTurnId) {
    if (navigator.vibrate) navigator.vibrate([90, 60, 90]);
    if (!yourTurn(mine)) toast("Te toca", "good");
  }
  lastTurnId = nowId;
  return changed;
}

/* Tu vida, en los bordes de la pantalla: un destello rojo con cada golpe y
   verde con cada cura; por debajo de un cuarto, un pulso rojo que no se va
   hasta que te curen, y gris si caes. Se ve aunque estés en otra pestaña. */
let lastHp = null;
function noticeHurt(mine) {
  const hp = mine ? mine.hp + (mine.tempHp || 0) : null;
  if (mine && lastHp !== null && lastHp.id === mine.id && hp !== lastHp.hp) {
    edgeFlash(hp < lastHp.hp ? "blood" : "heal");
    if (hp < lastHp.hp && navigator.vibrate) navigator.vibrate(60);
  }
  lastHp = mine ? { id: mine.id, hp } : null;
  const p = mine ? pct(mine) : 100;
  document.body.classList.toggle("vfx-low", !!mine && mine.hp > 0 && p < 25);
  document.body.classList.toggle("vfx-out", !!mine && mine.hp <= 0);
}

/* Un puntito en la pestaña cuando hay mensajes o tiradas sin leer */
function noticeChat() {
  const badge = $("#unread");
  if (!badge) return;
  const n = doc().log.length;
  if (tab === "dados") { seenLog = n; badge.classList.add("hidden"); return; }
  badge.classList.toggle("hidden", n <= seenLog);
}

/* La imagen que el DM enseña a la mesa. Sale sola la primera vez; se puede
   cerrar para mirar el mapa y volver a abrir con el botón de arriba mientras
   el DM la siga enseñando. Cuando deja de enseñarla, desaparece todo. */
let handoutWin = null;
function noticeHandout() {
  const id = doc().session.handoutId;
  const btn = $("#handoutBtn");
  if (btn) btn.classList.toggle("hidden", !id);
  if (!id) {
    seenHandout = "";
    if (handoutWin) { handoutWin.close(); handoutWin = null; }
    return;
  }
  if (id === seenHandout) return;
  seenHandout = id;
  openHandout();
}
function openHandout() {
  const id = doc().session.handoutId;
  if (!id) return;
  if (handoutWin) handoutWin.close();
  handoutWin = modal({
    title: doc().session.handoutText || "El DM te enseña algo",
    body: `<img src="${imgURL(id)}" alt="" style="width:100%;border-radius:10px">
      <p class="prose small" style="margin-top:8px"><span>Puedes cerrarla para mirar el mapa: mientras el DM la enseñe, el botón «Imagen del DM» de arriba la vuelve a abrir.</span></p>`,
    wide: true,
    actions: [{ label: "Cerrar" }],
    onClose: () => { handoutWin = null; }
  });
}

/* Tiradas que el DM ha pedido */
function renderAsks(mine) {
  const host = $("#asks");
  if (!host) return false;
  const list = (doc().session.requests || []).filter(r => mine && r.ids.includes(mine.id));
  const html = list.map(r => `<button class="ask" data-ask="${r.id}" data-formula="${esc(r.formula)}" data-label="${esc(r.label)}" data-dc="${r.dc}">
      El DM te pide: <b>${esc(r.label)}</b>${r.dc ? ` · CD ${r.dc}` : ""} <span>tirar</span></button>`).join("");
  return paintHTML(host, html);
}

/* ---------- Sin personaje todavía ---------- */
/* Elegir personaje desde dentro: los que lleva alguien conectado salen
   ocupados y no se pueden coger. */
function renderPicker(pane) {
  if (mapView) { mapView.destroy(); mapView = null; }
  delete pane.dataset.map;
  delete pane.dataset.dice;
  const pcs = doc().chars.filter(c => c.kind === "pc");
  const heldBy = id => (store.presence.find(p => p.charId === id && p.role === "player" && p.id !== store.session.id) || {}).name;
  const html = `
    <div class="empty picker">
      ${sceneHTML("retrato")}
      <h3>Elige tu personaje</h3>
      <p>Quédate con uno de los que hay en la mesa o hazte el tuyo.</p>
      <div class="pick-list">
        ${pcs.map(c => { const who = heldBy(c.id); return `<button class="pick ${who ? "taken" : ""}" data-claim="${c.id}" ${who ? "disabled" : ""}>
          ${c.avatarId ? `<img class="avatar sm" src="${imgURL(c.avatarId)}" alt="">` : `<span class="avatar sm" style="--tone:${esc(c.color)}">${initials(c.name)}</span>`}
          <span class="pick-text"><b>${esc(c.name)}</b><small>${esc([c.className, "nivel " + c.level].filter(Boolean).join(" · "))}</small></span>
          ${who ? `<span class="pick-tag">${icon("user", 12)}${esc(who)}</span>` : ""}
        </button>`; }).join("")}
      </div>
      <button class="btn primary" data-new>${withIcon("userPlus", "Crear mi personaje")}</button>
      <button class="btn" data-import-me>${withIcon("upload", "Traer mi ficha de otra partida")}</button>
    </div>`;
  paintHTML(pane, html, "picker", () => rescueOverlays(pane));
}

/* ---------- Ficha ---------- */
/* La pestaña de abajo de la ficha (acciones, conjuros, equipo, rasgos, notas) */
let sheetTab = "acciones";

function renderSheet(pane, c, opts = {}) {
  const tabNow = opts.tab || sheetTab;
  const p = pct(c);
  const portrait = c.avatarId
    ? `<img class="avatar" src="${imgURL(c.avatarId)}" alt="" style="--tone:${esc(c.color)}">`
    : `<div class="avatar" style="--tone:${esc(c.color)}">${initials(c.name)}</div>`;
  /* El estilo de su clase, especie y subclase: la cabecera y la página entera */
  const st = styleOf(c);
  const avatar = st ? `<span class="st-av">${portrait}${sigilHTML(st, styleLabel(st, currentLang()))}</span>` : portrait;
  const nextCls = pane.className.replace(/\s*\bst[\w-]*\b/g, "").trim() + (st ? " st-page " + st.classes : "");
  const abbr = k => ABILITIES.find(a => a[0] === k)[1];
  /* Una fila que se toca para tirar: el punto dice si tiene competencia */
  const rollRow = (name, mod, prof, extra = "", kind = "check") => `<button class="roll-row" data-act="rollMod" data-mod="${mod}" data-kind="${kind}" data-label="${esc(name)}">
      <i class="prof ${prof ? "on" : ""}"></i>${extra}<span class="roll-name">${esc(name)}</span><b class="roll-mod tnum">${sign(mod)}</b></button>`;

  const html = `
    <div class="sheet-head ${st ? "st-surface" : ""}" style="--tone:${esc(c.color)}">
      ${fxHTML(st)}
      ${avatar}
      <div class="sheet-id">
        <h2>${esc(c.name)}</h2>
        <small>${esc([c.className, c.subclass, c.race, "nivel " + c.level].filter(Boolean).join(" · "))}</small>
        ${st ? `<small class="st-label">${icon("sparkle", 12)}<span>${esc(styleLabel(st, currentLang()))}</span></small>` : ""}
      </div>
      <button class="btn sm" data-act="edit" title="Editar ficha">${withIcon("pencil", "Editar", 16)}</button>
      <button class="icon-btn" data-act="exportMe" title="Guardar mi ficha en un archivo, para otra campaña" aria-label="Exportar mi ficha">${icon("download", 16)}</button>
    </div>

    <div class="sheet" style="--tone:${esc(c.color)}">
      <div class="quick-stats">
        <div class="qs"><span class="qs-l">Competencia</span><b class="tnum">${sign(c.proficiency)}</b></div>
        <button class="qs" data-act="initiative" title="Tirar iniciativa"><span class="qs-l">Iniciativa</span><b class="tnum">${c.initiative}</b></button>
        ${acShield(c, { cls: "qs ac-shield", act: "tempAc" })}
        <div class="qs"><span class="qs-l">Velocidad</span><b class="tnum">${c.speed}</b><small>pies</small></div>
      </div>

      <section class="sheet-box hp-box" data-flash>
        <div class="hp-main">
          <div class="hp-deal">
            <button class="hp-btn heal" data-act="heal">Curar</button>
            <input class="tnum" data-amount type="number" min="0" placeholder="0" inputmode="numeric" aria-label="Cantidad">
            <button class="hp-btn hurt" data-act="damage">Daño</button>
          </div>
          <div class="hp-cols">
            <div class="hp-col"><span>Actuales</span><b class="tnum" data-num="${esc(c.id)}">${c.hp}</b></div>
            <i class="hp-sep">/</i>
            <div class="hp-col"><span>Máximos</span><b class="tnum">${c.maxHp}</b></div>
            <div class="hp-col temp"><span>Temp.</span><b class="tnum">${c.tempHp || "—"}</b></div>
          </div>
        </div>
        ${hpBar(c.id, p)}
        <div class="pad">
          <button class="hurt" data-act="hp" data-n="-1">−1</button>
          <button class="hurt" data-act="hp" data-n="-5">−5</button>
          <button class="heal" data-act="hp" data-n="1">+1</button>
          <button class="heal" data-act="hp" data-n="5">+5</button>
        </div>
        <h3 class="box-label">Puntos de golpe</h3>
      </section>

      ${c.hp <= 0 ? `<section class="sheet-box deaths-box">
        <div class="deaths">
          <span class="set ok">Éxitos ${[0, 1, 2].map(i => `<button data-act="death" data-kind="ok" data-n="${i + 1}" class="${c.deathOk > i ? "on" : ""}"></button>`).join("")}</span>
          <span class="set bad">Fallos ${[0, 1, 2].map(i => `<button data-act="death" data-kind="fail" data-n="${i + 1}" class="${c.deathFail > i ? "on" : ""}"></button>`).join("")}</span>
        </div>
        <button class="btn danger" data-act="deathRoll">${withIcon("skull", "Salvación de muerte")}</button>
        <h3 class="box-label">Salvaciones de muerte</h3>
      </section>` : ""}

      <section class="sheet-box cond-box">
        <div class="meta">
          ${c.conditions.map(id => condPill(c, id)).join("")}
          ${c.exhaustion ? `<span class="pill cond">Agotamiento ${c.exhaustion}</span>` : ""}
          ${c.concentration ? `<span class="pill conc">Concentrado en ${esc(c.concentration)}</span>` : ""}
          ${c.inspiration ? `<span class="pill tag">${icon("star", 12)}Inspiración</span>` : ""}
          ${!c.conditions.length && !c.exhaustion && !c.concentration && !c.inspiration ? '<span class="cond-none">Sin estados</span>' : ""}
        </div>
        <button class="btn sm" data-act="conditions">${withIcon("sparkle", "Estados", 16)}</button>
        <h3 class="box-label">Estados</h3>
      </section>

      <div class="abilities">
        ${ABILITIES.map(([k, l]) => `<button class="abil" data-act="ability" data-k="${k}">
          <span>${l}</span><b class="tnum">${sign(modOf(c[k]))}</b><small class="tnum">${c[k]}</small></button>`).join("")}
      </div>

      <div class="action-grid">
        <button class="btn primary" data-act="attack">${withIcon("sword", "Atacar")}</button>
        <button class="btn" data-act="spells">${withIcon("wand", c.spellbook.length ? `Conjuros (${c.spellbook.length})` : "Conjuros")}</button>
        ${c.hitDice ? `<button class="btn" data-act="hitDie">${withIcon("heartPlus", `Dado de golpe (${Math.max(0, c.level - c.hitDiceUsed)})`)}</button>` : ""}
        ${c.concentration ? `<button class="btn" data-act="conc">${withIcon("sparkle", "Salvación de concentración")}</button>` : ""}
      </div>

      ${c.slots.some(n => n) || c.resources.length ? `<section class="sheet-box">
        ${c.slots.some(n => n) ? `<div class="slots">
          ${c.slots.map((n, i) => n ? `<span class="slot" data-act="slot" data-level="${i}">${i + 1}º
            ${Array.from({ length: n }, (_, j) => `<i class="${j < c.slotsUsed[i] ? "used" : ""}"></i>`).join("")}</span>` : "").join("")}
        </div>` : ""}
        ${c.resources.length ? `<div class="slots">
          ${c.resources.map((r, i) => `<span class="slot" data-act="res" data-res="${i}">${esc(r.name)}
            <b class="tnum">${r.max - r.uses}/${r.max}</b></span>`).join("")}</div>` : ""}
        <h3 class="box-label">Recursos</h3>
      </section>` : ""}

      <div class="sheet-cols">
        <section class="sheet-box roll-box">
          ${ABILITIES.map(([k, l]) => rollRow(l, modOf(c[k]) + (c.saves.includes(k) ? c.proficiency : 0), c.saves.includes(k), "", "save")).join("")}
          <h3 class="box-label">Salvaciones</h3>
        </section>
        <section class="sheet-box roll-box skills">
          ${SKILLS.map(([id, name, ab]) => rollRow(name, skillMod(c, id), c.skills.includes(id),
            `<small class="roll-ab">${abbr(ab)}${(c.expertise || []).includes(id) ? ` <span title="Pericia: doble competencia">×2</span>` : ""}</small>`)).join("")}
          <h3 class="box-label">Habilidades</h3>
        </section>
      </div>

      <section class="sheet-box notes-box">
        ${sheetTabsHTML(c, tabNow)}
      </section>
    </div>`;
  const painted = paintHTML(pane, html, (opts.readOnly ? "sheet-ro|" : "sheet|") + nextCls, () => rescueOverlays(pane));
  if (!painted) return false;
  pane.className = nextCls;
  if (opts.readOnly) readOnlySheet(pane, c);
  return true;
}

/* La ficha de un compañero: se ve entera, pero no se toca. Quedan las
   pestañas para mirar sus ataques, conjuros, equipo, rasgos y notas. */
function readOnlySheet(pane, c) {
  pane.querySelectorAll(".hp-deal, .pad, .action-grid, [data-act=edit], .cond-box .btn, .sheet-more, .buffs [data-act]").forEach(n => n.remove());
  pane.querySelectorAll('[data-act]:not([data-act="sheetTab"])').forEach(n => {
    n.removeAttribute("data-act");
    if (n.tagName === "BUTTON") { n.disabled = true; n.classList.add("ro"); }
  });
  const head = pane.querySelector(".sheet-head");
  if (head) head.insertAdjacentHTML("beforeend", `<span class="pill ro-pill">${icon("eye", 13)} Solo lectura</span>`);
}

function openMateSheet(id) {
  const c = doc().chars.find(x => x.id === id && x.kind === "pc");
  if (!c) return;
  let tab = "acciones";
  const body = document.createElement("div");
  body.className = "mate-sheet";
  const paint = () => renderSheet(body, doc().chars.find(x => x.id === id) || c, { readOnly: true, tab });
  paint();
  body.addEventListener("click", e => {
    const b = e.target.closest('[data-act="sheetTab"]');
    if (b) { tab = b.dataset.tabId; paint(); }
  });
  modal({ title: "Ficha de " + c.name, body, wide: true, actions: [{ label: "Cerrar", tone: "primary" }] });
}

/* ---------- La party ---------- */
function renderParty(pane) {
  const mates = doc().chars.filter(c => c.kind === "pc");
  const foes = doc().chars.filter(c => c.kind === "monster");
  const combat = doc().session.combat;
  const order = combat.on ? combat.order.map(id => doc().chars.find(c => c.id === id)).filter(Boolean) : [];

  const html = `
    <div class="party-strip">
      ${mates.map(c => {
        const p = pct(c);
        return `<button type="button" class="mate mate-open" data-mate="${esc(c.id)}" data-flash style="--tone:${esc(c.color)}" title="${c.id === (me() || {}).id ? "Tu ficha" : "Ver la ficha de " + esc(c.name)}">
          ${c.avatarId ? `<img class="avatar" src="${imgURL(c.avatarId)}" alt="" style="--tone:${esc(c.color)}">`
            : `<div class="avatar" style="--tone:${esc(c.color)}">${initials(c.name)}</div>`}
          <div class="info">
            <b>${esc(c.name)}</b>
            <small style="color:var(--dim)"> ${esc(c.className)}${c.claimedBy ? " · " + esc(c.claimedBy) : ""}</small>
            ${hpBar(c.id, p)}
          </div>
          <div style="text-align:right">
            <b class="tnum">${c.hp}</b><small style="color:var(--dim)">/${c.maxHp}</small>${hpExtra(c)}<br>
            <small style="color:var(--dim)" title="${esc(acParts(c).title)}">CA ${acOf(c)}${c.tempAc ? ` <i class="ac-extra">${c.tempAc > 0 ? "+" : "−"}${Math.abs(c.tempAc)}</i>` : ""}</small>
          </div>
        </button>`;
      }).join("")}
    </div>
    ${foes.length ? `<div class="section-title"><h2>A la vista</h2><span class="line"></span></div>
      <div class="party-strip">
        ${foes.filter(f => !f.memory).map(foeRow).join("") || '<p class="prose" style="font-size:13px">Ahora mismo no veis a ninguno.</p>'}
      </div>` : ""}
    ${foes.some(f => f.memory) ? `<div class="section-title"><h2>Vistos antes</h2><span class="line"></span></div>
      <div class="party-strip faded">
        ${foes.filter(f => f.memory).map(foeRow).join("")}
      </div>` : ""}`;
  return paintHTML(pane, html, "party", () => rescueOverlays(pane));
}

const foeRow = f => `<div class="mate" style="--tone:${esc(f.color)}">
  ${f.avatarId ? `<img class="avatar" src="${imgURL(f.avatarId)}" alt="" style="--tone:${esc(f.color)}">`
    : `<div class="avatar" style="--tone:${esc(f.color)}">${initials(f.name)}</div>`}
  <div class="info"><b>${esc(f.name)}</b><br>
    <small style="color:var(--dim)">${f.memory ? "donde le visteis" : esc(f.wound || "a la vista")}${
      f.damageTaken ? ` · le habéis hecho ${f.damageTaken} de daño` : ""}</small></div>
</div>`;

/* Elegir uno de tus conjuros de área y verlo sobre el mapa.

   El dibujo se queda en tu pantalla: ni el DM ni los demás lo ven, y no gasta
   nada. Es para mirar a ojo si el cono coge a los tres goblins antes de
   decidirte, sin tener que pedirle al DM que lo mida por ti. */
function pickArea(pane) {
  const c = me();
  const list = c ? areaAttacks(c) : [];
  if (!list.length) {
    return toast("Ninguno de tus ataques tiene área. Ponle una forma en tu ficha.", "bad");
  }
  const body = el(`<div class="atk-list">
    ${list.map((a, i) => {
      const left = slotsLeft(c, a);
      return `<button class="atk" data-area="${i}">
        <b>${esc(a.name)}</b>
        <small>${esc(shapeLabel(a))}${a.damage && a.damage !== "0" ? " · " + esc(a.damage) : ""}${a.type ? " " + esc(a.type) : ""}</small>
        ${left !== null ? `<span class="slots-left">${left} de nivel ${a.level}</span>` : ""}
      </button>`;
    }).join("")}
    <p class="prose" style="font-size:12px">Solo lo verás tú. Colócalo donde quieras y decide; para lanzarlo de verdad, usa «Atacar» en tu ficha.</p>
  </div>`);
  const win = modal({ title: "Ver un área sobre el mapa", body, actions: [{ label: "Cerrar" }] });
  on(body, "click", "[data-area]", (e, b) => {
    const a = list[+b.dataset.area];
    mapView.tool = "shape";
    mapView.pinging = false;
    mapView.pending = {
      kind: a.shape, size: a.size, width: a.width, angle: 0, x: 0, y: 0,
      color: c.color || "#8878d8", label: a.name, local: true
    };
    $("#areaClear", pane).classList.remove("hidden");
    win.close();
    toast("Mueve el área y pulsa para dejarla fija");
  });
}

/* ---------- Mapa ---------- */
function renderMap(pane, mine) {
  const map = doc().maps[0];
  if (!map) {
    paintHTML(pane, `<div class="empty scene-live">${sceneHTML("mapa")}<h3>El DM no está enseñando ningún mapa</h3><p>Cuando lo haga, aparecerá aquí.</p></div>`,
      "sin-mapa", () => rescueOverlays(pane));
    if (mapView) mapView.destroy();
    delete pane.dataset.map;
    mapView = null;
    return;
  }
  if (!pane.dataset.map || !mapView) {
    rescueOverlays(pane);
    forgetPaintedHTML(pane);
    /* Las herramientas, arriba (solo iconos en el móvil); la vista, en
       botones que flotan sobre el plano, dentro del tablero: así siguen a
       mano también a pantalla completa */
    pane.innerHTML = `
      <div class="pmap">
      <div class="map-bar sm pmap-bar">
        <div class="tool-set" id="ptools">
          <button data-ptool="token" aria-pressed="true" title="Mover a tu personaje" aria-label="Mover">${icon("move", 16)}<span class="lbl">Mover</span></button>
          <button data-ptool="measure" aria-pressed="false" title="Medir distancias" aria-label="Medir">${icon("ruler", 16)}<span class="lbl">Medir</span></button>
          <button data-ptool="ping" aria-pressed="false" title="Señalar un punto a toda la mesa" aria-label="Señalar">${icon("ping", 16)}<span class="lbl">Señalar</span></button>
          <button data-ptool="draw" aria-pressed="false" title="Dibujar sobre el plano: lo ve toda la mesa" aria-label="Dibujar">${icon("scribble", 16)}<span class="lbl">Dibujar</span></button>
          <button data-ptool="drawErase" aria-pressed="false" title="Borrar uno de tus trazos" aria-label="Borrar un trazo">${icon("eraser", 16)}</button>
        </div>
        <button class="btn sm" id="areaBtn" title="Colocar el área de un conjuro para ver a quién coge" aria-label="Mis áreas">${icon("circle", 15)}<span class="lbl">Mis áreas</span></button>
        <button class="btn sm hidden" id="areaClear" title="Quitar las áreas que has colocado" aria-label="Quitar áreas">${icon("close", 15)}<span class="lbl">Quitar áreas</span></button>
      </div>
      <div class="board">
        <canvas id="pcanvas"></canvas>
        <div class="map-float" role="group" aria-label="Vista del mapa">
          <button class="mf" data-pmap="in" aria-label="Acercar" title="Acercar">${icon("plus", 20)}</button>
          <button class="mf" data-pmap="out" aria-label="Alejar" title="Alejar">${icon("minus", 20)}</button>
          <button class="mf" data-pmap="fit" aria-label="Ver el mapa entero" title="Ver el mapa entero">${icon("fit", 20)}</button>
          <button class="mf follow-me" data-pmap="followMe" aria-pressed="false" aria-label="Mi personaje"
            title="Encendido, la cámara se queda en tu personaje. Apagado, sigue la acción, como en la tele.">${icon("user", 20)}</button>
        </div>
        <div class="aim-bar hidden" id="aimBar" aria-live="polite"></div>
      </div>
      </div>`;
    pane.dataset.map = "1";
    if (mapView) mapView.destroy();
    mapView = new MapView($("#pcanvas", pane), {
      mode: "party",
      onMove: (id, x, y) => {
        if (mapView.tool === "ping") return op("ping", { x, y, mapId: map.id, color: mine.color });
        op("token.move", { id, x, y });
        afterMove(id, x, y);
      },
      onPing: (x, y) => op("ping", { x, y, mapId: map.id, color: mine.color }),
      onDrawing: points => op("drawing.add", { mapId: map.id, drawing: { points, color: mine.color, width: 0.08 } }),
      onDrawingErase: id => op("drawing.remove", { mapId: map.id, id }),
      onLocalShape: shape => {
        const dentro = mapView.covered(shape).map(c => c.name);
        toast(dentro.length ? `${shape.label}: coge a ${dentro.join(", ")}` : `${shape.label}: no coge a nadie`);
        /* Si venía de «Colocar el área» al lanzar un conjuro, se vuelve a la
           ventana con quienes han quedado dentro ya marcados */
        if (afterArea) { lastArea = shape; const go = afterArea; afterArea = null; setTimeout(go, 350); }
      },
      onToken: (id, e, twice) => {
        const t = doc().chars.find(c => c.id === id);
        if (!t || !mine || mine.mx === null || t.mx === null) return;
        const yo = me(), pies = feetTo(t);
        if (!yo || yo.mx === null || t.id === yo.id) return;
        if (t.memory || t.hp <= 0 || !canAim()) return pies === null ? null : toast(`${t.name}: a ${pies} pies`);
        setAim(!twice && myAim() === t.id ? "" : t.id);   // un doble toque apunta, no apunta y suelta
        paintAim(pane, yo);
      }
    });
    mapView.drawColor = mine.color;
    const board = $(".board", pane);
    const fullBtn = fullscreenButton(board, { onChange: () => mapView.draw() });
    if (fullBtn) $(".map-float", board).appendChild(fullBtn);
    $("#areaBtn", pane).addEventListener("click", () => pickArea(pane));
    $("#areaClear", pane).addEventListener("click", () => {
      mapView.localShapes = [];
      mapView.pending = null;
      mapView.draw();
      $("#areaClear", pane).classList.add("hidden");
    });
  }
  paintAim(pane, mine);
  /* Si el DM quita el dibujo, desaparecen los botones (y se vuelve a mover) */
  const canDraw = doc().session.allowPlayerDraw !== false;
  pane.querySelectorAll('[data-ptool="draw"], [data-ptool="drawErase"]').forEach(b => b.classList.toggle("hidden", !canDraw));
  if (!canDraw && (mapView.tool === "draw" || mapView.tool === "drawErase")) {
    mapView.tool = "token";
    mapView.stroke = null;
    pane.querySelectorAll("[data-ptool]").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.ptool === "token")));
  }
  /* Seguir a mi personaje o la acción: cada jugador lo elige en su móvil */
  window.__mesaMap = mapView;   // para las pruebas
  if (mapView.followMe === undefined) { try { mapView.followMe = localStorage.getItem("mesa.followMe") === "1"; } catch { mapView.followMe = false; } }
  const fm = pane.querySelector('[data-pmap="followMe"]');
  if (fm) fm.setAttribute("aria-pressed", String(!!mapView.followMe));
  mapView.set({ map, chars: doc().chars, session: doc().session, log: doc().log, you: mine.id });
}

/* Los clics del mapa se delegan una sola vez por panel: al cambiar de pestaña
   y volver, el panel es el mismo nodo y antes se iban apilando escuchas
   (seguir al personaje se activaba y desactivaba en el mismo clic). */
const boundMapPanes = new WeakSet();
export function bindMapPane(pane, env = null) {
  if (!pane || boundMapPanes.has(pane)) return;
  boundMapPanes.add(pane);
  const viewOf = (env && env.view) || (() => mapView);
  const getMe = (env && env.me) || me;
  const getDoc = (env && env.doc) || doc;
  const attackWithNow = (env && env.attack) || (c => attackWith(c));
  const setAimNow = (env && env.setAim) || setAim;
  const paintAimNow = (env && env.paintAim) || paintAim;
  const say = (env && env.toast) || toast;
  on(pane, "click", "[data-ptool]", (event, b) => {
    const mapView = viewOf();
    if (!mapView) return;
    mapView.tool = b.dataset.ptool === "ping" ? "token" : b.dataset.ptool;
    mapView.pinging = b.dataset.ptool === "ping";
    pane.querySelectorAll("[data-ptool]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
  });
  on(pane, "click", "[data-aim]", (event, b) => {
    if (!viewOf()) return;
    const yo = getMe();
    if (b.dataset.aim === "attack" && yo) return attackWithNow(yo);
    setAimNow("");
    if (yo) paintAimNow(pane, yo);
  });
  on(pane, "click", "[data-pmap]", (event, b) => {
    const mapView = viewOf();
    if (!mapView) return;
    const what = b.dataset.pmap;
    if (what === "in") mapView.zoomBy(1.3);
    if (what === "out") mapView.zoomBy(1 / 1.3);
    if (what === "fit") mapView.fitZoom();
    if (what === "followMe") {
      const yo = getMe(), data = getDoc();
      const enMapa = yo && yo.mx !== null && data.maps[0] && yo.mapId === data.maps[0].id;
      if (!mapView.followMe && !enMapa) {
        mapView.fitZoom();
        mapView.followMe = true;
        try { localStorage.setItem("mesa.followMe", "1"); } catch {}
        b.setAttribute("aria-pressed", "true");
        say("Tu personaje no está en este mapa");
        return;
      }
      mapView.fitZoom();
      mapView.followMe = !mapView.followMe;
      try { localStorage.setItem("mesa.followMe", mapView.followMe ? "1" : "0"); } catch {}
      b.setAttribute("aria-pressed", String(mapView.followMe));
      say(mapView.followMe ? "La cámara sigue a tu personaje" : "La cámara sigue la acción");
      mapView.draw();
    }
  });
}

/* La pestaña del mapa ocupa justo lo que queda entre la barra de arriba y
   las pestañas de abajo, en cualquier pantalla. Antes el tablero tenía un
   alto fijo (en un móvil sobraba o faltaba una franja según el aparato) y
   no pasaba de 760 px de ancho (en un portátil o un iPad, una columna). */
function fitMapPane() {
  const pane = document.getElementById("pane");
  /* La de los dados mide lo mismo, pero sin contar el teclado: al escribir en
     la charla es el navegador quien sube el campo */
  const dice = pane && pane.classList.contains("pane-dice");
  if (!pane || !(dice || pane.classList.contains("pane-map"))) { if (pane && pane.style.height !== "") pane.style.height = ""; return; }
  if (window.scrollY && !dice) window.scrollTo(0, 0);
  const vh = window.visualViewport && !dice ? window.visualViewport.height : window.innerHeight;
  const bar = document.querySelector(".tabbar");
  const top = pane.getBoundingClientRect().top + window.scrollY;
  const below = bar && getComputedStyle(bar).position === "fixed" ? bar.getBoundingClientRect().height : 0;
  const h = Math.max(160, Math.floor(vh - top - below)) + "px";
  if (pane.style.height !== h) pane.style.height = h;
}

function renderDice(pane) {
  if (!pane.dataset.dice) {
    rescueOverlays(pane);
    forgetPaintedHTML(pane);
    pane.innerHTML = "";
    const panel = dicePanel({ isDM: false });
    panel.classList.add("open");
    panel.style.position = "static";
    panel.style.height = "100%";
    panel.style.transform = "none";
    panel.style.border = "1px solid var(--edge)";
    panel.style.borderRadius = "14px";
    pane.appendChild(panel);
    pane.dataset.dice = "1";
  }
  renderLog($("#log", pane));
}

/* ---------- Acciones ---------- */
function bindActions(root) {
  /* La party: tu fila lleva a tu ficha; la de otro, a la suya en solo lectura */
  on(root, "click", "[data-mate]", (e, b) => {
    const mine = me();
    if (mine && b.dataset.mate === mine.id) { const t = root.querySelector('[data-ptab="ficha"]'); if (t) t.click(); return; }
    openMateSheet(b.dataset.mate);
  });
  on(root, "click", "[data-claim]", (e, b) => op("char.claim", { id: b.dataset.claim }));

  on(root, "click", "[data-ask]", (e, b) => {
    const c = me();
    const dc = +b.dataset.dc;
    const r = throwDice(b.dataset.formula, { label: `${c ? c.name : store.session.name} · ${b.dataset.label}` });
    if (r && dc) tellTable(`${c ? c.name : store.session.name}: ${r.total >= dc ? "supera" : "falla"} ${b.dataset.label} (CD ${dc})`);
    op("request.done", { id: b.dataset.ask, charId: c ? c.id : "" });
  });
  on(root, "click", "[data-new]", () => openBuilder({ onManual: () => openCharEditor(null, { isDM: false }) }));
  on(root, "click", "[data-import-me]", () => importChars({ isDM: false }));

  on(root, "click", "[data-act]", (e, b) => {
    const c = me();
    if (!c) return;
    const amountEl = $("[data-amount]", root);
    const amount = () => Math.max(0, +(amountEl && amountEl.value || 0));
    /* Con el campo vacío, curar y daño van de uno en uno */
    const hpStep = () => amountEl && amountEl.value === "" ? 1 : amount();

    if (handleSheetAct(c, b.dataset.act, b, { spellCtx: spellCtx() })) return;
    switch (b.dataset.act) {
      case "sheetTab": sheetTab = b.dataset.tabId; return render();
      case "edit": return openCharEditor(c, { isDM: false });
      case "hp": {
        const n = +b.dataset.n;
        const hp = Math.max(0, Math.min(c.maxHp, c.hp + n));
        return patchChar(c.id, { hp });
      }
      case "damage": {
        const n = hpStep();
        if (!n) return;
        op("hp.apply", { id: c.id, damage: n });
        amountEl.value = "";
        return;
      }
      case "heal": {
        const n = hpStep();
        if (!n) return;
        op("hp.apply", { id: c.id, heal: n });
        amountEl.value = "";
        return;
      }
      case "attack": {
        return attackWith(c);
      }
      case "spells": return openSpellbook(c, spellCtx());
      case "hitDie": {
        const die = (c.hitDice || "").split(/d/i)[1];
        if (!die) return toast("Apunta tus dados de golpe en la ficha (por ejemplo 5d8)", "bad");
        if (c.level - c.hitDiceUsed <= 0) return toast("No te quedan dados de golpe");
        const r = throwDice(`1d${die}` + sign(modOf(c.con)), { label: c.name + " · dado de golpe" });
        if (!r) return;
        op("hp.apply", { id: c.id, heal: Math.max(1, r.total), note: "dado de golpe" });
        return patchChar(c.id, { hitDiceUsed: c.hitDiceUsed + 1 });
      }
      case "conc": {
        const r = throwDice("1d20" + sign(modOf(c.con) + (c.saves.includes("con") ? c.proficiency : 0)),
          { label: `${c.name} · concentración`, char: c, kind: "save" });
        if (r && r.total < 10) { patchChar(c.id, { concentration: "" }); tellTable(`${c.name} pierde la concentración`); }
        return;
      }
      case "conditions": return openConditions(c);
      case "tempAc": return openTempAC(c);
      case "exportMe": return exportChars([c]);
      case "ability": {
        const k = b.dataset.k;
        return throwDice("1d20" + sign(modOf(c[k])), { label: `${c.name} · ${ABILITIES.find(a => a[0] === k)[1]}`, char: c, kind: "check" });
      }
      case "initiative": {
        const r = throwDice("1d20" + sign(initBonus(c)), { label: c.name + " · iniciativa", char: c, kind: "check" });
        if (r) patchChar(c.id, { initiative: r.total });
        return;
      }
      case "rollMod": return throwDice("1d20" + sign(+b.dataset.mod), { label: `${c.name} · ${b.dataset.label}`, char: c, kind: b.dataset.kind === "save" ? "save" : "check" });
      case "slot": {
        const i = +b.dataset.level;
        const used = c.slotsUsed.slice();
        used[i] = used[i] >= c.slots[i] ? 0 : used[i] + 1;
        return patchChar(c.id, { slotsUsed: used });
      }
      case "res": {
        const i = +b.dataset.res;
        return patchChar(c.id, { resources: c.resources.map((r, j) => j !== i ? r : { ...r, uses: r.uses >= r.max ? 0 : r.uses + 1 }) });
      }
      case "death": {
        const key = b.dataset.kind === "ok" ? "deathOk" : "deathFail";
        const n = +b.dataset.n;
        return patchChar(c.id, { [key]: c[key] === n ? n - 1 : n });
      }
      case "deathRoll": {
        const r = throwDice("1d20", { label: c.name + " · salvación de muerte", char: c, kind: "save" });
        if (!r) return;
        if (r.natural === 20) return patchChar(c.id, { hp: 1, deathOk: 0, deathFail: 0 });
        if (r.natural === 1) return patchChar(c.id, { deathFail: Math.min(3, c.deathFail + 2) });
        return patchChar(c.id, r.total >= 10
          ? { deathOk: Math.min(3, c.deathOk + 1) }
          : { deathFail: Math.min(3, c.deathFail + 1) });
      }
    }
  });

  document.addEventListener("keydown", e => {
    if (e.key !== "Enter" || !e.target.matches("[data-amount]") || e.target.value === "") return;
    const btn = $('[data-act="damage"]');
    if (btn) btn.click();
  });
}

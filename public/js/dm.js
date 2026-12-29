/* Vista del DM: todo a la vista y todo editable. */

import { openExportChars, importChars } from "./chars-io.js";
import { afterMove } from "./portals.js";
import { voiceWidget } from "./voice.js";
import { $, el, on, esc, lines, sign, pct, hpTone, hpBar, tweenBars, initials, imgURL, sceneHTML, toast, modal, confirmBox, shrinkImage, clamp, hpExtra, overlayHost, keepsSpaceEnter, rescueOverlays, paintHTML, appendHTML, forgetPaintedHTML } from "./util.js";
import { acOf, initBonus, pbForCR, cellKey, CONDITIONS, conditionName, ABILITIES, SKILLS, skillMod, PIN_KINDS, normalizeSound, modOf, normalizeChar, reorderChars, normalizeBeast, bestiaryOf, isBaseBeast, normalizeMap, normalizePin, normalizePortal, uid, encounterDifficulty, MAX_COLS, MAX_ROWS } from "./schema.js";
import { openAttacks } from "./attacks.js";
import { feetChars, nextRoomId, visibleCells, foesInSight, roomsOf, hasSight, occupied } from "./los.js";
import { store, onState, onPresence, op, patchChar, patchSession, patchMap, uploadImage, leave, lobby, setOpGuard, aimAt, onGame, launcher, DEMO } from "./net.js";
import { dicePanel, renderLog, throwDice, tellTable, currentMode, isSecret, isQuiet } from "./dice-panel.js";
import { undeployed, deployTray } from "./despliegue.js";
import { sortCards } from "./orden-tarjetas.js";
import { startDice3D } from "./dice3d.js";
import { openCharEditor, openConditions, openTempAC, acShield } from "./char-editor.js";
import { openBuilder, quickRandom } from "./creador.js";
import { MapView } from "./map.js";
import { fullscreenButton, fullscreenElement, toggleFullscreen } from "./fullscreen.js";
import { openSpellbook } from "./spellbook.js";
import { openGridFit, openWallFit, teachFromMap, forgetLearned, learnedCount, exportLearned, importLearned } from "./gridfit.js";
import { langPicker } from "./i18n.js";
import { qrSVG } from "./qr.js";
import { icon, withIcon } from "./icons.js";
import { rollHitPoints } from "./dice.js";
import { TYPE_NAMES, typeOf, crValue, CATALOG_BY_ID } from "./catalog.js";
import { statBlockHTML } from "./statblock.js";
import { openPortrait, openPhotoBatch, quickPortrait } from "./retratos.js";
import { sheetTabsHTML, attackTableHTML, spellTableHTML, handleSheetAct } from "./sheet.js";
import { listEditor, linesToEntries, entriesToLines } from "./list-editor.js";
import { ambientToggle, previewSound, stopPreview } from "./ambient.js";
import { SOUND_LIBRARY, SOUND_CATS, libSound } from "./sound-library.js";
import { mountLibrary } from "./library.js";
import { mountParty } from "./party.js";
import { tourButton, inviteTour, openTourIndex } from "./tour.js";
import { watchCombat, watchKnockouts, watchLevels } from "./efectos.js";
import { FOE_VIEWS, groupFoes } from "./foes-order.js";
import { condPill } from "./chips.js";
import { exampleChars, exampleCombat, isExample, EXAMPLE_MARK } from "./tour-example.js";
import { currentLang } from "./i18n.js";
import { TIMES, WEATHERS, SEAS, normalizeAtmos } from "./atmos-core.js";
import { styleOf, styleLabel, fxHTML, sigilHTML, ensureStyles } from "./estilos.js";
import { openStyleGallery } from "./estilos-galeria.js";

let tab = "mesa";
let shownTab = null;
let party = null;            // la pestaña con lo que ve la party
let openCards = new Set();
const cardTabs = new Map();    // la pestaña abierta en cada ficha desplegada
let mapView = null;
let mapTool = "token";
/* El mapa se abre siempre para jugar; ribbonTab es la pestaña abierta en cada modo */
let mapMode = "jugar";
const ribbonTab = { jugar: "fichas", editar: "inicio" };
const RIBBON = {
  jugar: [["fichas", "Inicio"], ["areas", "Plantillas"], ["dibujo", "Dibujo"], ["clima", "Ambiente"]],
  editar: [["inicio", "Inicio"], ["insertar", "Insertar"], ["vision", "Visión"], ["mapa", "Mapa"]]
};
const modeOf = id => RIBBON.jugar.some(r => r[0] === id) ? "jugar" : "editar";
let beastQuery = "";
let beastType = "";         // filtro por tipo de criatura
let beastBand = "";         // filtro por franja de VD
let beastShow = "";         // todas, con foto, sin foto, homebrew o las del DM
const beastOpen = new Set();   // fichas desplegadas en el bestiario
const beastDraft = new Map();  // cantidad y «PV al azar» de cada fila, para que no se pierdan al repintar
let drawerOpen = false;
let shapeSize = 20;
let shapeColor = "#8878d8";
const SHAPE_COLORS = ["#8878d8", "#e56b6f", "#f08a2b", "#7fd0ff", "#8fd694", "#e0bd76"];
let targetId = null;
/* El objetivo marcado se ve en los mapas: apuntado por quien tiene el turno
   (fuera de combate, solo la mira). En secreto, solo lo ve el DM. */
function syncAim() {
  const c = doc() && session().combat;
  const from = c && c.on && c.order.length ? c.order[c.index] || "" : "";
  aimAt(from, targetId || "", { src: "pick", secret: isSecret() });
}
let lastAlert = null;   // null = todavía no se ha pintado nada
let lastArea = null;    // la última plantilla colocada para un conjuro
let afterArea = null;

/* Lo que necesita la ventana de conjuros desde la vista del DM */
function dmSpellCtx() {
  return {
    isDM: true,
    getChar: byId,
    targets: () => chars().filter(x => x.mapId === activeMap().id && x.mx !== null),
    preselect: sp => {
      if (sp.shape && lastArea && mapView) return mapView.covered(lastArea).map(x => x.id);
      return targetId ? [targetId] : [];
    },
    previewArea: (sp, reopen) => {
      tab = "mapa";
      document.querySelectorAll("[data-tab]").forEach(x => x.setAttribute("aria-selected", String(x.dataset.tab === "mapa")));
      render();
      mapView.tool = "shape";
      mapView.pending = { kind: sp.shape, size: sp.size, width: sp.width, angle: 0, x: 0, y: 0,
        color: "#e56b6f", label: sp.name, party: true };
      afterArea = reopen;
      toast("Coloca el área: pulsa para dejarla y arrastra para girarla");
    }
  };
}

const doc = () => store.doc;
const chars = () => doc().chars;
const pcs = () => chars().filter(c => c.kind === "pc");
const foes = () => chars().filter(c => c.kind === "monster");
const byId = id => chars().find(c => c.id === id) || (example ? example.list.find(c => c.id === id) : undefined);

/* ---------- Las fichas de ejemplo del tutorial ----------
   Solo en esta pantalla: se pintan junto a las de verdad, pero lo que se
   intente hacer con ellas no sale hacia la partida (las tiradas se quedan
   como secretas, solo para el DM). Apagar se retrasa un instante para que
   pasar de un paso a otro del tutorial no las haga parpadear. */
let example = null, exampleOff = null, exampleWarned = 0;
const exampleGuard = o => {
  const s = JSON.stringify(o);
  if (!s.includes("tour-ex") && !EXAMPLE_MARK.test(s)) return o;
  if (o.type === "aim.set") return null;
  if (o.type === "log.add" && o.entry && o.entry.kind === "roll") return { ...o, entry: { ...o.entry, secret: true } };
  if (Date.now() - exampleWarned > 2500) { exampleWarned = Date.now(); toast("Es un ejemplo del tutorial: no cambia la partida"); }
  return null;
};
export function tourExample(on, { open = null, turn = null } = {}) {
  clearTimeout(exampleOff);
  if (!on) {
    exampleOff = setTimeout(() => {
      if (!example) return;
      example.list.forEach(c => openCards.delete(c.id));
      example = null;
      setOpGuard(null);
      if (doc()) render();
    }, 80);
    return;
  }
  if (!example) {
    const ex = exampleChars(currentLang() === "en");
    example = { ...ex, combat: exampleCombat(ex, 0) };
    setOpGuard(exampleGuard);
  }
  if (open !== null) {
    example.list.forEach(c => openCards.delete(c.id));
    if (open) openCards.add(example[open].id);
  }
  /* El combate de ejemplo solo sale cuando el tutorial lo explica */
  example.showCombat = turn !== null;
  if (turn !== null) {
    example.combat = exampleCombat(example, turn);
    /* Al pasar turno se devuelven acción y movimiento a quien empieza */
    example.list.forEach((c, i) => { c.used = i === turn ? { action: false, bonus: false, reaction: false, move: 0 } : c.used; });
    if (turn === 0) example.pc.used = { action: true, bonus: false, reaction: false, move: 10 };
    /* Y al acabar su turno, el veneno de Brisa baja una ronda */
    example.pc.condMeta = { envenenado: turn === 0 ? 2 : 1 };
  }
  if (doc()) render();
}
/* El mapa como lo ve la party, para el tutorial */
export function tourPartyPreview(on) {
  if (!mapView) return;
  mapView.partyPreview = !!on;
  mapView.draw();
}
const session = () => doc().session;
const activeMap = () => doc().maps.find(m => m.id === session().activeMapId) || doc().maps[0];

export function mountDM(root) {
  ensureStyles();
  root.innerHTML = `
    <div class="shell">
      <div class="titlebar">
        <div class="brand">
          <h1>Mesa</h1>
          <span class="campaign" id="campaign"></span>
        </div>
        <div class="prep hidden" id="prep"><span class="prep-text" title="En preparación: tus jugadores no ven esta campaña.">${withIcon("eyeOff", "En preparación: tus jugadores no ven esta campaña.")}</span><button class="btn sm primary" id="goLive">Empezar partida</button></div>
      </div>
      <header class="topbar">
        <nav class="tabs" role="tablist">
          <button role="tab" data-tab="mesa" aria-selected="true">${withIcon("users", "La mesa")}</button>
          <button role="tab" data-tab="mapa" aria-selected="false" title="Mapa">${withIcon("map", "Mapa")}</button>
          <button role="tab" data-tab="party" aria-selected="false" title="Party">${withIcon("tv", "Party")}</button>
          <button role="tab" data-tab="biblioteca" aria-selected="false" title="Biblioteca">${withIcon("book", "Biblioteca")}</button>
        </nav>
        <span class="spacer"></span>
        <span id="voiceSlot"></span>
        <button class="presence" id="presence" type="button" title="Invitar y ver quién está conectado"></button>
        <div class="top-actions">
          <button class="btn sm" id="combatBtn" title="Iniciar combate">${withIcon("swords", "Iniciar combate")}</button>
          <button class="btn sm" id="restBtn" title="Descansar">${withIcon("moon", "Descansar")}</button>
          <i class="top-sep" aria-hidden="true"></i>
          <span id="tourSlot"></span>
          <button class="icon-btn" id="undoBtn" title="Deshacer el último cambio" aria-label="Deshacer el último cambio">${icon("undo")}</button>
          <button class="icon-btn" id="moreBtn" aria-label="Más opciones" title="Más opciones">${icon("more")}</button>
        </div>
      </header>
      <div class="rail hidden" id="rail"></div>
      <div class="showing hidden" id="showing"></div>
      <div class="layout">
        <main>
          <section id="tableView"></section>
          <section id="mapPane" class="hidden"></section>
          <section id="partyPane" class="hidden"></section>
          <section id="libraryPane" class="hidden"></section>
        </main>
      </div>
    </div>`;

  const layout = root.querySelector(".layout");
  layout.appendChild(dicePanel({ isDM: true }));
  paintTray = deployTray($("#deployTray", layout), {
    list: () => undeployed(chars(), activeMap().id),
    map: activeMap,
    view: () => tab === "mapa" ? mapView : null,
    face: miniFace,
    note: c => c.kind === "pc" && c.mx !== null ? "en otro mapa" : c.kind === "pc" ? [c.className, "nivel " + c.level].filter(Boolean).join(" · ") : c.sizeType || "criatura",
    openMap: () => {
      if (tab !== "mapa") $('[data-tab="mapa"]', root).click();
      $("#dock", root).classList.remove("open");      // en la tableta el panel tapa el mapa
    },
    drop: (c, x, y) => { op("token.move", { id: c.id, x, y, mapId: activeMap().id }); afterMove(c.id, x, y, { isDM: true }); },
    hint: () => toast("Arrástralo hasta una casilla del mapa")
  });
  startDice3D({ role: "dm", quiet: isQuiet });
  mountLibrary($("#libraryPane", root));
  party = mountParty($("#partyPane", root), { doc, map: activeMap, patchSession, patchMap, op, screen: tableScreen });

  /* Cabecera */
  on(root, "click", "[data-tab]", (e, b) => {
    tab = b.dataset.tab;
    root.querySelectorAll("[data-tab]").forEach(x => x.setAttribute("aria-selected", String(x === b)));
    dockDrawer();
    render();
  });
  /* Van en La mesa, que se repinta entera */
  on(root, "click", "#bestiaryBtn, [data-go=bestiary]", () => toggleDrawer());
  on(root, "click", "#addBtn, [data-go=add]", () => newCharacter());
  on(root, "click", "#randomBtn, [data-go=random]", () => quickRandom({ place: true }));
  $("#combatBtn", root).addEventListener("click", toggleCombat);
  $("#restBtn", root).addEventListener("click", openRest);
  $("#undoBtn", root).addEventListener("click", () => { op("undo"); toast("Deshecho"); });
  $("#moreBtn", root).addEventListener("click", openMenu);
  $("#presence", root).addEventListener("click", openPresence);
  fitTopbar($(".topbar", root));
  if (window.mesaEscritorio && window.mesaEscritorio.letra) { const ask = () => window.mesaEscritorio.letra("").then(v => { size = v; }).catch(() => {}); ask(); addEventListener("resize", ask); }
  $("#voiceSlot", root).replaceWith(voiceWidget());
  const help = tourButton("dm");
  $("#tourSlot", root).replaceWith(help);
  setTimeout(() => inviteTour("dm", help), 1500);

  $("#goLive", root).addEventListener("click", goLive);
  const showGame = info => {
    /* Los de fuera se han quedado con una dirección que ya no lleva aquí */
    if (info.web && lastWeb && info.web !== lastWeb) modal({ title: "La dirección de internet ha cambiado",
      body: `<p class="prose">El túnel se ha cortado y Cloudflare ha dado otra dirección. Pásasela a quien juegue desde fuera: con la de antes ya no puede entrar.</p><p><code class="addr" data-keep>${esc(info.web)}</code></p>`,
      actions: [{ label: "Copiar y cerrar", tone: "primary", run: () => { navigator.clipboard && navigator.clipboard.writeText(info.web).catch(() => {}); } }] });
    lastWeb = info.web || lastWeb;
    game = info; $("#prep", root).classList.toggle("hidden", !!info.live); $(".titlebar", root).classList.toggle("live", !!info.live);
    stayAwake(!!info.live);
  };
  onGame(showGame);
  if (store.game) showGame(store.game);
  onPresence(list => { renderPresence(list); if (tab === "mesa" && doc()) renderTable(); });
  onState(render);
  bindTable(root);
  sorter = sortCards($("#tableView"), {
    /* Se coloca ya aquí: sin esperar al servidor, la tarjeta no vuelve atrás un instante */
    drop: ids => { if (op("char.order", { ids })) doc().chars = reorderChars(chars(), ids); },
    done: render
  });
  bindKeys();
  /* También si se cambió de pestaña mientras el navegador aún estaba entrando */
  document.addEventListener("fullscreenchange", () => setTimeout(leaveHiddenBoard));
  /* La primera vez, las cartas entran escalonadas; después ya no, que la
     mesa se repinta a cada cambio */
  root.classList.add("vfx-arrive");
  setTimeout(() => root.classList.remove("vfx-arrive"), 1400);
  render();
  watchCombat({ compact: true });
  watchKnockouts({ compact: true });
  watchLevels({ compact: true });
}

/* Personaje nuevo: el creador paso a paso, o la ficha a mano para un PNJ rápido */
/* El tutorial cambia de pestaña: un tablero oculto a pantalla completa lo deja todo en negro */
function leaveHiddenBoard() {
  const full = fullscreenElement();
  if (full && tab !== "mapa" && $("#mapPane").contains(full)) toggleFullscreen(full);
}
function newCharacter() { openBuilder({ onManual: () => openCharEditor(null, {}), place: true }); }

/* ---------- Presencia ---------- */
function renderPresence(list = store.presence) {
  const host = $("#presence");
  if (!host) return;
  const others = list.filter(p => p.role !== "dm");
  const locked = doc() && session().locked;
  host.classList.toggle("locked", !!locked);
  const html = `<span class="dot ${store.online ? "" : "off"}"></span>${icon(locked ? "lock" : "wifi", 16)}<span class="lbl">Invitar</span>${others.length ? `<span class="count">${others.length}</span>` : ""}`;
  if (paintHTML(host, html))
    host.title = locked ? "Mesa cerrada: no entra nadie nuevo" : "Invitar y ver quién está conectado";
}

/* El tamaño de la letra, en %. 0: esto no es la aplicación */
let size = 0;
/* Las pestañas llevan su nombre mientras quepa. Si falta sitio se quedan en
   icono: primero la biblioteca, luego la party y al final el mapa. */
function fitTopbar(top) {
  let queued = 0, seen = false;
  const fit = () => {
    queued = 0;
    /* Al montarse aún puede no estar en la página: eso no es haberse ido */
    if (!top.isConnected) return seen && stop();
    seen = true;
    for (let n = 0; n <= 3; n++) {
      top.dataset.fit = n;
      if (top.scrollWidth <= top.clientWidth + 1) return;
    }
  };
  const ask = () => { queued = queued || requestAnimationFrame(fit); };
  const box = new ResizeObserver(ask), text = new MutationObserver(ask);
  const stop = () => { box.disconnect(); text.disconnect(); };
  box.observe(top); text.observe(top, { childList: true, characterData: true, subtree: true });
  if (document.fonts) document.fonts.ready.then(ask);
  ask();
}

/* Invitar (el QR y la dirección) y quién está conectado, con qué personaje.
   Desde aquí se libera uno. */
const ROLE_ICON = { dm: "crown", player: "user", screen: "tv" };
function openPresence() {
  const list = store.presence;
  const row = p => {
    const c = p.charId ? byId(p.charId) : null;
    return `<div class="person">
      <span class="person-ico">${icon(ROLE_ICON[p.role] || "user", 18)}</span>
      <span class="person-id"><b>${esc(p.name)}</b><small>${p.role === "dm" ? "Dirige la partida" : p.role === "screen" ? "Pantalla de la mesa" : c ? "Lleva a " + esc(c.name) : "Sin personaje"}</small></span>
      ${c ? `<button class="btn sm" data-release="${c.id}" title="Liberar personaje">${withIcon("unlink", "Liberar")}</button>` : ""}
      ${p.id !== store.session.id ? `<button class="icon-btn danger" data-kick="${p.id}" data-name="${esc(p.name)}" title="Expulsar" aria-label="Expulsar">${icon("ban", 17)}</button>` : ""}
    </div>`;
  };
  const locked = !!session().locked;
  const offline = pcs().filter(c => c.claimedBy && !list.some(p => p.charId === c.id));
  const body = el(`<div>${DEMO ? "" : `<div class="invite"></div>`}<div class="people">
    <button class="lock-row ${locked ? "on" : ""}" data-lock>
      <span class="menu-ico">${icon(locked ? "lock" : "unlock", 20)}</span>
      <span class="menu-text"><b>${locked ? "Mesa cerrada" : "Mesa abierta"}</b><small>${locked
        ? "No entra nadie nuevo. Quien ya está dentro sigue jugando."
        : "Cualquiera con la dirección puede entrar como jugador."}</small></span>
      <span class="switch" aria-hidden="true"><i></i></span>
    </button>
    ${list.map(row).join("") || `<p class="prose">Nadie conectado.</p>`}
    ${offline.length ? `<h4 class="people-sub">Desconectados</h4>${offline.map(c => `<div class="person off">
      <span class="person-ico">${icon("user", 18)}</span>
      <span class="person-id"><b>${esc(c.claimedBy)}</b><small>Llevaba a ${esc(c.name)}</small></span>
      <button class="btn sm" data-release="${c.id}" title="Liberar personaje">${withIcon("unlink", "Liberar")}</button>
    </div>`).join("")}` : ""}
  </div></div>`);
  const m = modal({ title: "Invitar a la partida", body, actions: [{ label: "Cerrar" }] });
  if (!DEMO) inviteBox(body.querySelector(".invite"), m);
  on(body, "click", "[data-release]", (e, b) => { releaseChar(byId(b.dataset.release)); m.close(); });
  on(body, "click", "[data-lock]", () => {
    patchSession({ locked: !locked });
    toast(locked ? "Mesa abierta: se puede entrar" : "Mesa cerrada: no entra nadie nuevo", "good");
    m.close();
  });
  on(body, "click", "[data-kick]", async (e, b) => {
    m.close();
    if (!await confirmBox(`¿Expulsar a ${b.dataset.name}? Su aparato vuelve a la entrada.${session().locked ? "" : " Cierra la mesa si no quieres que vuelva a entrar."}`, { okLabel: "Expulsar" })) return;
    op("client.kick", { id: b.dataset.kick });
    toast(`${b.dataset.name} ha salido de la mesa`, "good");
  });
}

/* El QR y la dirección para mandar, con todo a mano */
async function inviteBox(box, m) {
  const info = await lobby().catch(() => ({}));
  if (!box.isConnected) return;
  const local = /^(localhost|127\.|\[::1\])/.test(location.hostname);
  const wifi = (info.addresses || [])[0] || (local ? "" : location.origin), web = info.publicUrl || "";
  let kind = web ? "internet" : "wifi";
  const paint = () => {
    const base = kind === "internet" ? web : wifi;
    if (!base) { box.innerHTML = '<p class="prose">Este ordenador no está conectado a ninguna red</p>'; return; }
    box.innerHTML = `${qrSVG(base + "/?role=player&qr=1")}<div class="invite-side">
      ${web && wifi ? `<div class="invite-kind"><button class="chip" data-kind="wifi" aria-pressed="${kind === "wifi"}">En esta wifi</button><button class="chip" data-kind="internet" aria-pressed="${kind === "internet"}">Por internet</button></div>` : ""}
      <p><b>Que apunten aquí con la cámara del móvil</b><small>${kind === "internet" ? "Sirve con cualquier wifi o con datos." : "Tienen que estar en la misma wifi que este ordenador."}</small></p>
      <p><small>O que escriban esta dirección en el navegador:</small></p>
      <div class="addr-row"><code class="addr" data-keep>${esc(base)}</code><button class="btn sm" data-copy="${esc(base)}">${withIcon("copy", "Copiar", 16)}</button></div>
      ${game.live ? "" : '<p class="invite-note">Podrán entrar a jugar cuando pulses «Empezar partida».</p>'}
      <div class="invite-acts"><button class="btn sm" data-tvqr>${withIcon("tv", session().joinQR ? "Quitar el QR de la tele" : "Enseñar el QR en la tele", 16)}</button>${web ? "" : `<button class="btn sm" data-more>${withIcon("globe", "Alguien juega desde su casa", 16)}</button>`}</div></div>`;
  };
  paint();
  on(box, "click", "[data-kind]", (e, b) => { kind = b.dataset.kind; paint(); });
  on(box, "click", "[data-tvqr]", () => { m.close(); toggleQR(); });
  on(box, "click", "[data-more]", () => { m.close(); showJoinInfo(); });
  on(box, "click", "[data-copy]", async (e, b) => {
    try { await navigator.clipboard.writeText(b.dataset.copy); toast("Dirección copiada", "good"); }
    catch { toast("No se pudo copiar: selecciónala y cópiala a mano", "bad"); }
  });
}

async function releaseChar(c) {
  if (!c) return;
  if (!await confirmBox(`¿Liberar a ${c.name}? Quien lo lleve volverá a elegir personaje.`, { danger: false, okLabel: "Liberar" })) return;
  op("char.release", { id: c.id });
  toast(`${c.name} queda libre`, "good");
}

/* Alguien ha pisado una casilla con nota: se enseña una vez, aquí y ahora. */
function noticeStep() {
  const a = session().alert;
  const first = lastAlert === null;
  if (!a) { lastAlert = ""; return; }
  if (a.id === lastAlert) return;
  lastAlert = a.id;
  /* Al entrar en la partida no se reabre el último aviso: ya pasó. */
  if (first || Date.now() - a.ts > 30000) return;
  const label = (PIN_KINDS.find(([k]) => k === a.kind) || ["", "Nota"])[1];
  modal({
    title: `${a.who} pisa: ${label}`,
    body: `<p class="prose" style="font-size:12px;margin:0 0 6px">${esc(a.mapName || "")}</p>
      <p class="said" style="font-size:17px">${esc(a.text) || "(nota sin texto)"}</p>
      <p class="prose" style="font-size:12px">${a.party ? "La party también la ve." : "Esta nota solo la ves tú."}</p>`,
    actions: [
      ...(a.party ? [] : [{ label: "Enseñársela ahora", run: () => {
        const map = activeMap();
        const pin = (map.pins || []).find(p => p.id === a.pinId);
        if (pin) { op("pin.set", { mapId: map.id, pin: { ...pin, party: true } }); tellTable(`${a.who} encuentra algo: ${a.text}`); }
      } }]),
      { label: "Entendido", tone: "primary" }
    ]
  });
}

/* ---------- Pintado ---------- */
let aimTurn = null;
let paintTray = () => {};
function render() {
  if (!doc()) return;
  /* El objetivo marcado a mano es para el turno en que se marcó: al cambiar
     de turno se suelta y vuelve a mandar el apuntado automático */
  const cb = session().combat;
  const turnNow = cb.on && cb.order.length ? cb.order[cb.index] + ":" + cb.round : null;
  if (turnNow !== aimTurn) {
    if (aimTurn !== null && targetId) {
      targetId = null;
      if (mapView) mapView.target = null;
      syncAim();
    }
    aimTurn = turnNow;
  }
  const campaign = $("#campaign");
  const name = session().title || "Campaña sin nombre";
  if (campaign && campaign.dataset.name !== name) {
    campaign.dataset.name = name;
    /* Lo que escribe el DM no se traduce; el nombre de relleno, sí */
    campaign.toggleAttribute("data-keep", name !== "Campaña sin nombre");
    campaign.textContent = campaign.title = name;
  }

  const cBtn = $("#combatBtn"), fightOn = !!session().combat.on;
  if (cBtn.dataset.on !== String(fightOn)) {
    cBtn.dataset.on = String(fightOn);
    cBtn.innerHTML = withIcon("swords", fightOn ? "Terminar combate" : "Iniciar combate");
    cBtn.title = fightOn ? "Terminar combate" : "Iniciar combate";
    cBtn.classList.toggle("on", fightOn);
  }
  if (tab !== "mapa") closeTokenMenu();
  $("#tableView").classList.toggle("hidden", tab !== "mesa");
  $("#mapPane").classList.toggle("hidden", tab !== "mapa");
  leaveHiddenBoard();
  $("#partyPane").classList.toggle("hidden", tab !== "party");
  $("#libraryPane").classList.toggle("hidden", tab !== "biblioteca");
  party.show(tab === "party");

  noticeStep();

  const showing = $("#showing");
  const showSig = session().handoutId ? `h:${session().handoutId}:${session().handoutText || ""}` : session().joinQR ? `q:${session().joinQR}` : "";
  showing.classList.toggle("hidden", !showSig);
  if (showing.dataset.sig !== showSig) {
    showing.dataset.sig = showSig;
    if (session().handoutId) {
      showing.innerHTML = `<img src="${imgURL(session().handoutId)}" alt="">
        <span>Estás enseñando <b>${esc(session().handoutText || "una imagen")}</b> a toda la mesa</span>
        <button class="btn sm" id="hideHandout">Guardarla</button>`;
      showing.querySelector("#hideHandout").addEventListener("click", () => patchSession({ handoutId: "", handoutText: "" }));
    } else if (session().joinQR) {
      showing.innerHTML = `${icon("qr", 26)}<span>El QR para entrar está en la pantalla de la party</span>
        <button class="btn sm" id="hideQR">Quitar el QR</button>`;
      showing.querySelector("#hideQR").addEventListener("click", () => patchSession({ joinQR: "" }));
    }
  }

  renderRail();
  const switched = tab !== shownTab;
  if (tab === "mesa") { if (renderTable() || switched) tweenBars($("#tableView"), "dm:", switched); } else if (tab === "mapa") renderMap();
  if (switched) {
    shownTab = tab;
    const pane = $({ mesa: "#tableView", mapa: "#mapPane", party: "#partyPane", biblioteca: "#libraryPane" }[tab]);
    pane.classList.remove("view-in"); void pane.offsetWidth; pane.classList.add("view-in");
  }
  paintTray();
  renderLog($("#log"));
  renderPresence();
  if (drawerOpen) renderBestiary();
}

function renderRail() {
  const rail = $("#rail");
  const sample = !session().combat.on && example && example.showCombat;
  const c = sample ? example.combat : session().combat;
  rail.classList.toggle("tour-example", !!sample);
  rail.classList.toggle("hidden", !c.on);
  if (!c.on) return;
  const order = c.order.map(byId).filter(Boolean);
  const now = order[c.index];
  const used = (now && now.used) || {};
  const left = now ? Math.max(0, (now.speed || 30) - (used.move || 0)) : 0;

  const html = `${sample ? `<span class="ex-ribbon">${icon("help", 12)}<span>Combate de ejemplo del tutorial · solo lo ves tú</span></span>` : ""}
    <div class="rail-main">
      <div class="round"><b class="tnum">${c.round}</b><span>ronda</span></div>
      <div class="strip">
        ${order.map((x, i) => `
          <span class="turn-slot">
            <button class="turn ${i === c.index ? "now" : ""} ${x.hp <= 0 ? "down" : ""}"
                    data-goto="${i}" data-turn-id="${x.id}" draggable="true" title="${esc(x.name)}">
              <span class="pip" style="background:${esc(x.color)}">${x.initiative}</span>
              <b>${esc(x.name)}</b>
              <small>${x.kind === "pc" ? "CA " + x.ac : x.hp <= 0 ? "fuera" : x.hp + "/" + x.maxHp}${
                (x.conditions || []).length ? " · " + esc(x.conditions.map(conditionName).join(", ")) : ""}</small>
            </button>
            <button class="turn-drop" data-drop-turn="${x.id}" title="Sacar del combate" aria-label="Sacar del combate">${icon("close", 12)}</button>
          </span>`).join("")}
      </div>
      <div class="rail-nav">
        <button class="icon-btn" data-act="prevTurn" title="Turno anterior" aria-label="Turno anterior">${icon("prev")}</button>
        <button class="btn sm primary" data-act="nextTurn" title="Siguiente turno">${withIcon("skip", "Siguiente turno")}</button>
      </div>
    </div>
    <div class="rail-sub">
      ${now ? `<span class="rail-who">Le toca a <b>${esc(now.name)}</b></span>
      <div class="turn-tools" title="Lo que le queda a ${esc(now.name)} en este turno">
        <button class="chip ${used.action ? "spent" : ""}" data-use="action">Acción</button>
        <button class="chip ${used.bonus ? "spent" : ""}" data-use="bonus">Adicional</button>
        <button class="chip ${used.reaction ? "spent" : ""}" data-use="reaction">Reacción</button>
        <span class="chip ${left ? "" : "spent"}">${icon("boot", 14)}<span>${left} de ${now.speed} pies</span></span>
        <button class="chip" data-act="attackNow">${icon("sword", 14)}<span>Atacar</span></button>
        <button class="chip" data-act="delay">${icon("hourglass", 14)}<span>Retrasar</span></button>
      </div>` : ""}
      <span class="spacer"></span>
      <button class="chip" data-act="rollInit">${icon("dice", 14)}<span>Tirar iniciativa</span></button>
      <button class="chip" data-act="addToOrder">${icon("plus", 14)}<span>Añadir al combate</span></button>
    </div>`;
  let slid = 0;
  const painted = paintHTML(rail, html, "", () => {
    slid = (rail.querySelector(".rail-sub") || {}).scrollLeft || 0;   // en el móvil se desliza
  });
  if (!painted) return;

  const strip = rail.querySelector(".rail-sub");
  strip.scrollLeft = slid;

  /* Reordenar la iniciativa arrastrando */
  let from = null;
  rail.querySelectorAll("[data-turn-id]").forEach(node => {
    node.addEventListener("dragstart", e => { from = node.dataset.turnId; e.dataTransfer.effectAllowed = "move"; });
    node.addEventListener("dragover", e => { e.preventDefault(); node.classList.add("drop"); });
    node.addEventListener("dragleave", () => node.classList.remove("drop"));
    node.addEventListener("drop", e => {
      e.preventDefault();
      node.classList.remove("drop");
      const to = node.dataset.turnId;
      if (!from || from === to) return;
      const list = session().combat.order.filter(id => id !== from);
      const at = list.indexOf(to);
      list.splice(at, 0, from);
      patchSession({ combat: { ...session().combat, order: list, index: Math.max(0, list.indexOf((order[c.index] || {}).id)) } });
    });
  });
}

let sorter = null;
function renderTable() {
  if (sorter && sorter.busy()) return false;
  const view = $("#tableView");
  const monsters = foes();
  const shownPcs = example ? [example.pc, ...pcs()] : pcs();
  const shownFoes = example ? [example.foe, ...monsters] : monsters;
  const enc = encounterDifficulty(pcs(), monsters);
  const upright = pcs().filter(c => c.hp > 0);

  const seats = seatsOn();
  view.classList.toggle("seats", seats);

  const html = `
    <div class="band"><div class="band-stats">
      <div class="stat"><b class="tnum">${pcs().length}</b><span>personajes</span></div>
      <div class="stat"><b class="tnum">${upright.reduce((s, c) => s + c.hp, 0)}</b><span>puntos de vida en pie</span></div>
      <div class="stat"><b class="tnum">${pcs().length - upright.length}</b><span>caídos</span></div>
      ${monsters.length && !seats ? `<div class="stat"><b class="tnum">${monsters.filter(m => m.hp > 0).length}</b>
        <span>enemigos · ${enc ? enc.adjusted + " PX ajustados, dificultad " + enc.label : ""}</span></div>` : ""}
      </div>
      <div class="band-acts">
        <button class="btn sm" data-act="tableLook" title="${seats ? "Volver a las tarjetas en cuadrícula" : "Ver a los jugadores sentados a la mesa y a los enemigos tras tu pantalla"}">${seats ? withIcon("grid", "Vista de tarjetas") : withIcon("users", "Vista de mesa")}</button>
        <button class="btn sm" id="bestiaryBtn" title="Bestiario (Ctrl+B)">${withIcon("book", "Bestiario")}</button>
        <button class="btn primary sm" id="addBtn" title="Añadir personaje">${withIcon("userPlus", "Añadir personaje")}</button>
        <button class="btn sm" id="randomBtn" title="Personaje al azar, directo a la mesa y al mapa">${withIcon("dice", "Al azar")}</button>
      </div>
    </div>
    ${seats ? seatsHTML(shownPcs, shownFoes, monsters, enc) : `${shownPcs.length ? `<div class="grid">${shownPcs.map(cardHTML).join("")}</div>` : `
      <div class="empty">
        ${sceneHTML("mesa")}<h3>Aún no hay nadie en la mesa</h3>
        <p>Crea las fichas tú, o dile a cada jugador que entre desde su móvil y se haga la suya.</p>
      </div>`}
    ${shownFoes.length ? `
      <div class="section-title"><h2>Enemigos</h2><span class="line"></span>
        ${monsters.length ? '<button class="btn sm" data-act="clearFoes">Retirar monstruos</button>' : ""}</div>
      ${foesHTML(monsters)}` : ""}`}`;
  return paintHTML(view, html);
}

/* La mesa vista desde la silla del DM: los jugadores enfrente, sentados, y los
   enemigos a este lado de la pantalla. Son las mismas tarjetas. En cuanto la
   party ve a un enemigo, su tarjeta pasa al centro de la mesa, y cuando lo
   pierde de vista vuelve tras la pantalla. */
let sightBefore = null;
function seatsHTML(shownPcs, shownFoes, monsters, enc) {
  const view = foePref("view", "vida"), n = shownPcs.length;
  const list = monsters.length ? groupFoes(monsters, view, session().combat).flatMap(g => g.list) : [];
  const inSight = foesInSight(doc()), before = sightBefore;
  sightBefore = inSight;
  const out = list.filter(c => inSight.has(c.id)), behind = list.filter(c => !inSight.has(c.id));
  const cards = example ? [example.foe, ...behind] : behind;
  const foe = c => `<div class="foe-spot ${before && before.has(c.id) !== inSight.has(c.id) ? "moved" : ""}">${cardHTML(c)}</div>`;
  return `
    <div class="far-side">
      <div class="table-top"></div>
      ${n ? `<div class="seat-row" style="--n:${n}">${shownPcs.map((c, i) => {
        const t = (i - (n - 1) / 2) / Math.max(1, (n - 1) / 2);
        return `<div class="seat" style="--arc:${Math.round(t * t * 18)}px">${cardHTML(c)}</div>`;
      }).join("")}</div>` : `
      <div class="empty">
        ${sceneHTML("mesa")}<h3>Aún no hay nadie en la mesa</h3>
        <p>Crea las fichas tú, o dile a cada jugador que entre desde su móvil y se haga la suya.</p>
      </div>`}
      ${out.length ? `<section class="open-foes" aria-label="Enemigos a la vista de la party">${out.map(foe).join("")}</section>` : ""}
    </div>
    <section class="dm-screen ${out.length ? "some-out" : ""}" aria-label="Tu lado de la pantalla">
      <div class="dm-screen-head"><h2>Tras la pantalla</h2>
        ${monsters.length ? `<span class="dm-screen-sum"><b class="tnum">${monsters.filter(m => m.hp > 0).length}</b> <span>enemigos · ${enc ? enc.adjusted + " PX ajustados, dificultad " + enc.label : ""}</span></span>` : ""}
        ${out.length ? `<span class="dm-screen-seen" title="Enemigos que la party ve ahora mismo">${icon("eye", 14)}<b class="tnum">${out.length}</b> <span>a la vista</span></span>` : ""}
        ${monsters.length ? `<div class="foe-views" role="group" aria-label="Ordenar los enemigos">
          ${FOE_VIEWS.map(([k, l, i]) => `<button type="button" class="foe-view" data-act="foeView" data-view="${k}" aria-pressed="${view === k}">${icon(i, 15)}<span>${l}</span></button>`).join("")}
        </div><button class="btn sm" data-act="clearFoes">Retirar monstruos</button>` : ""}</div>
      ${cards.length ? `<div class="grid">${cards.map(foe).join("")}</div>` : out.length ? '<p class="dm-screen-empty">La party ve a todos tus monstruos.</p>' : `<div class="dm-screen-empty">${sceneHTML("monstruo")}<p>Aquí esperan tus monstruos. Sácalos del bestiario.</p></div>`}
    </section>`;
}

/* Los enemigos, ordenados y por grupos. Cómo se ven lo recuerda este
   navegador, igual que los grupos que se han plegado. */
const foePref = (k, d) => { try { return localStorage.getItem("mesa.foes." + k) || d; } catch { return d; } };
const seatsOn = () => foePref("vista", "mesa") === "mesa";
const setFoePref = (k, v) => { try { localStorage.setItem("mesa.foes." + k, v); } catch {} };
function foesHTML(monsters) {
  const view = foePref("view", "vida"), shut = foePref("shut", "").split(",");
  const demo = example ? `<div class="grid">${cardHTML(example.foe)}</div>` : "";
  if (!monsters.length) return demo;
  const groups = groupFoes(monsters, view, session().combat);
  return demo + `
    <div class="foe-views" role="group" aria-label="Ordenar los enemigos">
      ${FOE_VIEWS.map(([k, l, i]) => `<button type="button" class="foe-view" data-act="foeView" data-view="${k}" aria-pressed="${view === k}">${icon(i, 15)}<span>${l}</span></button>`).join("")}
    </div>
    ${view === "az" ? `<div class="grid">${groups[0].list.map(cardHTML).join("")}</div>` : groups.map(g => {
      const open = !shut.includes(g.key);
      return `<section class="foe-group g-${g.key}">
        <button type="button" class="foe-head" data-act="foeFold" data-group="${g.key}" aria-expanded="${open}">
          ${icon(g.icon, 16)}<b>${g.title}</b><i class="tnum">${g.list.length}</i><span class="line"></span>${icon(open ? "up" : "down", 16)}</button>
        ${open ? `<div class="grid">${g.list.map(cardHTML).join("")}</div>` : ""}
      </section>`;
    }).join("")}`;
}

/* Quién lleva este personaje y si está conectado ahora mismo */
function holderPill(c) {
  const live = store.presence.find(p => p.charId === c.id && p.role === "player");
  return `<span class="pill holder ${live ? "on" : "off"}" title="${live ? "Conectado" : "Desconectado"}">${icon("user", 12)}${esc(live ? live.name : c.claimedBy)}</span>`;
}

function cardHTML(c) {
  const p = pct(c);
  const open = openCards.has(c.id);
  const monster = c.kind === "monster";
  const portrait = c.avatarId
    ? `<img class="avatar" src="${imgURL(c.avatarId)}" alt="" style="--tone:${esc(c.color)}">`
    : `<div class="avatar" style="--tone:${esc(c.color)}">${initials(c.name)}</div>`;
  /* El estilo de su clase, especie y subclase (los monstruos no llevan) */
  const st = styleOf(c);
  const avatar = st ? `<span class="st-av">${portrait}${sigilHTML(st, styleLabel(st, currentLang()))}</span>` : portrait;

  return `
  <article class="card ${c.hp <= 0 ? "down" : ""} ${isExample(c.id) ? "tour-example" : monster ? "" : "sortable"} ${st ? st.classes : ""}" data-id="${c.id}" data-flash style="--tone:${esc(c.color)}">
    ${isExample(c.id) ? `<span class="ex-ribbon">${icon("help", 12)}<span>Ejemplo del tutorial · solo lo ves tú</span></span>` : ""}
    <div class="head ${st ? "st-surface" : ""}">
      ${fxHTML(st)}
      ${avatar}
      <div class="id" title="${esc([c.name, ...(monster ? [c.sizeType] : [c.className, c.race])].filter(Boolean).join(" · "))}">
        <b>${esc(c.name)}</b>
        <small>${monster
          ? esc([c.sizeType, c.cr ? "VD " + c.cr : ""].filter(Boolean).join(" · "))
          : esc([c.className, c.race, "nivel " + c.level].filter(Boolean).join(" "))}${!monster && c.subclass ? ` · <span class="st-subname">${esc(c.subclass)}</span>` : ""}</small>
      </div>
      <div class="acts">
        ${monster ? `<button class="icon-btn" data-act="hide" title="${c.hidden ? "Oculto para la party" : "Visible para la party"}">${icon(c.hidden ? "eyeOff" : "eye")}</button>
          <button class="icon-btn" data-act="clone" title="Duplicar">${icon("copy")}</button>` : ""}
        ${!monster && c.claimedBy ? `<button class="icon-btn" data-act="release" title="Liberar personaje">${icon("unlink")}</button>` : ""}
        <button class="icon-btn" data-act="edit" title="Editar ficha">${icon("pencil")}</button>
        <button class="icon-btn" data-act="remove" title="Quitar de la mesa">${icon("close")}</button>
        <button class="icon-btn" data-act="fold" title="Ver más" aria-expanded="${open}">${icon(open ? "up" : "down")}</button>
      </div>
    </div>

    <div class="hp">
      <div class="nums">
        <b class="tnum" data-num="${esc(c.id)}">${c.hp}</b><span>/ ${c.maxHp}</span>
        ${c.tempHp ? `<span class="temp"><i class="hp-extra">+${c.tempHp}</i> temporales</span>` : ""}
        <span class="spacer"></span>
        ${acShield(c, { act: "tempAc" })}
      </div>
      ${hpBar(c.id, p)}
    </div>

    <div class="dealer">
      <button class="btn sm hurt" data-act="damage" title="Restar vida (1 si no pones cantidad)" aria-label="Restar vida">${icon("minus")}</button>
      <input class="tnum" data-amount type="number" min="0" placeholder="0" inputmode="numeric" aria-label="Cantidad">
      <button class="btn sm heal" data-act="heal" title="Curar (1 si no pones cantidad)" aria-label="Curar">${icon("plus")}</button>
      <button class="btn sm" data-act="temp" title="Vida temporal">${withIcon("shieldPlus", "Temp", 16)}</button>
      <button class="btn sm" data-act="conditions" title="Estados">${withIcon("sparkle", "Estados", 16)}</button>
      <button class="btn sm" data-act="attack" title="Tirar un ataque">${withIcon("sword", "Atacar", 16)}</button>
      ${!monster || c.spellbook.length ? `<button class="btn sm" data-act="spells" title="Conjuros">${withIcon("wand", "Conjuros", 16)}</button>` : ""}
      <button class="btn sm ${targetId === c.id ? "primary" : ""}" data-act="target" title="Apuntar con los ataques" aria-label="Apuntar con los ataques">${icon("target")}</button>
    </div>

    <div class="meta">
      <span class="pill">Iniciativa <b>${c.initiative}</b></span>
      <span class="pill">Velocidad <b>${c.speed}</b></span>
      ${c.concentration ? `<span class="pill conc" data-act="concSave" data-dc="10" title="Tirar la salvación de concentración">Concentrado en ${esc(c.concentration)} · tirar</span>` : ""}
      ${c.exhaustion ? `<span class="pill cond">Agotamiento ${c.exhaustion}</span>` : ""}
      ${c.conditions.map(id => condPill(c, id, { act: "dropCond" })).join("")}
      ${c.inspiration ? `<span class="pill tag">${icon("star", 12)}Inspiración</span>` : ""}
      ${!monster && c.claimedBy ? holderPill(c) : ""}
      ${c.mx !== null ? '<span class="pill tag onmap">En el mapa</span>' : ""}
    </div>

    ${open ? detailHTML(c) : ""}
  </article>`;
}

function detailHTML(c) {
  const monster = c.kind === "monster";
  const block = (title, text) => text ? `<div class="block"><h4>${title}</h4>${lines(text).map(l => `<p>${esc(l)}</p>`).join("")}</div>` : "";
  return `
  <div class="detail">
    ${monster ? "" : `<div class="abilities">
      ${ABILITIES.map(([k, l]) => `<button class="abil" data-act="checkAbility" data-ability="${k}">
        <span>${l}</span><b class="tnum">${sign(modOf(c[k]))}</b><small class="tnum">${c[k]}</small></button>`).join("")}
    </div>`}
    <div class="row">
      <button class="btn sm" data-act="rollInitOne">Iniciativa</button>
      <button class="btn sm" data-act="rollSave">Salvación…</button>
      <button class="btn sm" data-act="rollSkill">Habilidad…</button>
      ${!monster ? '<button class="btn sm" data-act="inspire">Inspiración</button>' : ""}
      ${!monster && c.hitDice ? `<button class="btn sm" data-act="hitDie">Dado de golpe (${Math.max(0, c.level - c.hitDiceUsed)})</button>` : ""}
    </div>
    ${monster ? attackTableHTML(c) : ""}
    ${monster && (c.spellbook || []).length ? spellTableHTML(c) : ""}
    ${!monster && c.slots.some(n => n > 0) ? `<div class="slots">
      ${c.slots.map((n, i) => n ? `<span class="slot" data-act="slot" data-level="${i}">${i + 1}º
        ${Array.from({ length: n }, (_, j) => `<i class="${j < c.slotsUsed[i] ? "used" : ""}"></i>`).join("")}</span>` : "").join("")}
    </div>` : ""}
    ${c.resources.length ? `<div class="slots">
      ${c.resources.map((r, i) => `<span class="slot" data-act="res" data-res="${i}">${esc(r.name)}
        <b class="tnum">${r.max - r.uses}/${r.max}</b></span>`).join("")}</div>` : ""}
    ${!monster ? `<div class="deaths">
      <span class="set ok">Éxitos ${[0, 1, 2].map(i => `<button data-act="death" data-kind="ok" data-n="${i + 1}" class="${c.deathOk > i ? "on" : ""}"></button>`).join("")}</span>
      <span class="set bad">Fallos ${[0, 1, 2].map(i => `<button data-act="death" data-kind="fail" data-n="${i + 1}" class="${c.deathFail > i ? "on" : ""}"></button>`).join("")}</span>
      <button class="btn sm" data-act="deathRoll">${withIcon("skull", "Tirar salvación de muerte", 16)}</button>
    </div>` : ""}
    ${monster ? statBlockHTML(c, { hp: String(c.maxHp), act: "checkAbility" }) + block("Notas", c.notes)
      : block("Sentidos", c.senses) + block("Idiomas", c.languages) + block("Resistencias", c.resistances) + sheetTabsHTML(c, cardTabs.get(c.id))}
  </div>`;
}

/* ---------- Acciones de la mesa ---------- */
function bindTable(root) {
  on(root, "click", "[data-act]", (e, btn) => {
    const card = btn.closest("[data-id]");
    const c = card ? byId(card.dataset.id) : null;
    const amount = () => Math.max(0, +(card.querySelector("[data-amount]").value || 0));
    /* Con el campo vacío, − y + van de uno en uno */
    const hpStep = () => card.querySelector("[data-amount]").value === "" ? 1 : amount();
    const act = btn.dataset.act;

    /* Hay acciones que son de la mesa (pasar turno, tirar iniciativa) y otras
       que son de una ficha concreta. Si la segunda llega sin ficha, se deja
       pasar en vez de reventar. */
    const sinFicha = ["add", "nextTurn", "prevTurn", "rollInit", "addToOrder", "delay", "attackNow", "clearFoes", "foeView", "foeFold", "tableLook"];
    if (!c && !sinFicha.includes(act)) return;
    if (c && handleSheetAct(c, act, btn, { mode: currentMode(), secret: isSecret(), spellCtx: dmSpellCtx() })) return;

    switch (act) {
      case "sheetTab": cardTabs.set(c.id, btn.dataset.tabId); return render();
      case "add": return newCharacter();
      case "foeView": setFoePref("view", btn.dataset.view); return render();
      case "tableLook": setFoePref("vista", seatsOn() ? "tarjetas" : "mesa"); return render();
      case "foeFold": {
        const shut = new Set(foePref("shut", "").split(",").filter(Boolean)), k = btn.dataset.group;
        shut.has(k) ? shut.delete(k) : shut.add(k);
        setFoePref("shut", [...shut].join(","));
        return render();
      }
      case "fold":
        openCards.has(c.id) ? openCards.delete(c.id) : openCards.add(c.id);
        return render();
      case "edit": return c.kind === "monster" ? openMonsterInstance(c) : openCharEditor(c, {});
      case "remove": return removeChar(c);
      case "release": return releaseChar(c);
      case "clone": return cloneMonster(c);
      case "hide": return patchChar(c.id, { hidden: !c.hidden });
      case "damage": return dealDamage(c, hpStep(), card);
      case "heal": return dealHeal(c, hpStep(), card);
      case "temp": {
        const n = amount();
        if (!n) return;
        patchChar(c.id, { tempHp: Math.max(c.tempHp, n) });
        card.querySelector("[data-amount]").value = "";
        return;
      }
      case "conditions": return openConditions(c);
      case "tempAc": return openTempAC(c);
      case "dropCond": return patchChar(c.id, { conditions: c.conditions.filter(x => x !== btn.dataset.cond) });
      case "checkAbility": {
        const k = btn.dataset.ability;
        const label = `${c.name} · ${ABILITIES.find(a => a[0] === k)[1]}`;
        return throwDice("1d20" + sign(modOf(c[k])), { label, mode: currentMode(), secret: isSecret(), char: c, kind: "check" });
      }
      case "rollSave": return pickAndRoll(c, "save");
      case "rollSkill": return pickAndRoll(c, "skill");
      case "rollInitOne": {
        const r = throwDice("1d20" + sign(initBonus(c)), { label: c.name + " · iniciativa", char: c, kind: "check" });
        if (r) patchChar(c.id, { initiative: r.total });
        return;
      }
      case "inspire": return patchChar(c.id, { inspiration: !c.inspiration });
      case "slot": {
        const i = +btn.dataset.level;
        const used = c.slotsUsed.slice();
        used[i] = used[i] >= c.slots[i] ? 0 : used[i] + 1;
        return patchChar(c.id, { slotsUsed: used });
      }
      case "res": {
        const i = +btn.dataset.res;
        const list = c.resources.map((r, j) => j !== i ? r : { ...r, uses: r.uses >= r.max ? 0 : r.uses + 1 });
        return patchChar(c.id, { resources: list });
      }
      case "death": {
        const n = +btn.dataset.n;
        const key = btn.dataset.kind === "ok" ? "deathOk" : "deathFail";
        return patchChar(c.id, { [key]: c[key] === n ? n - 1 : n });
      }
      case "deathRoll": return deathSave(c);
      case "clearFoes": return clearMonsters();
      case "nextTurn": return step(1);
      case "prevTurn": return step(-1);
      case "rollInit": return rollInitiative();
      case "addToOrder": return pickForOrder();
      case "delay": return delayTurn();
      case "attackNow": {
        const who = byId(session().combat.order[session().combat.index]);
        return who && attack(who);
      }
      case "attack": return attack(c);
      case "spells": return openSpellbook(c, dmSpellCtx());
      case "target": {
        targetId = targetId === c.id ? null : c.id;
        if (mapView) mapView.target = targetId;
        syncAim();
        toast(targetId ? "Apuntando a " + c.name : "Sin objetivo");
        return render();
      }
      case "concSave": {
        const dc = +btn.dataset.dc || 10;
        const r = throwDice("1d20" + sign(modOf(c.con) + (c.saves.includes("con") ? c.proficiency : 0)),
          { label: `${c.name} · concentración CD ${dc}`, char: c, kind: "save" });
        if (r && r.total < dc) { patchChar(c.id, { concentration: "" }); tellTable(`${c.name} pierde la concentración`); }
        return;
      }
      case "hitDie": return spendHitDie(c);
    }
  });

  on(root, "click", "[data-goto]", (e, b) => {
    patchSession({ combat: { ...session().combat, index: +b.dataset.goto } });
  });

  on(root, "click", "[data-drop-turn]", (e, b) => {
    const c = session().combat;
    const id = b.dataset.dropTurn;
    const order = c.order.filter(x => x !== id);
    if (!order.length) return patchSession({ combat: { on: false, round: 1, index: 0, order: [] } });
    const wasAt = c.order.indexOf(id);
    patchSession({ combat: { ...c, order, index: Math.min(c.index > wasAt ? c.index - 1 : c.index, order.length - 1) } });
    toast((byId(id) || {}).name + " sale del combate");
  });

  on(root, "click", "[data-use]", (e, b) => {
    const c = session().combat;
    const who = byId(c.order[c.index]);
    if (!who) return;
    const k = b.dataset.use;
    patchChar(who.id, { used: { ...(who.used || {}), [k]: !(who.used || {})[k] } });
  });

  on(root, "keydown", "[data-amount]", e => {
    if (e.key !== "Enter") return;
    const card = e.target.closest("[data-id]");
    const c = byId(card.dataset.id);
    const n = Math.max(0, +e.target.value || 0);
    e.shiftKey ? dealHeal(c, n, card) : dealDamage(c, n, card);
  });
}

/* El reparto de vida lo hace el servidor: ahí están escritas de una sola vez
   las reglas de vida temporal, caída y concentración. */
function dealDamage(c, n, card) {
  if (!n) return;
  op("hp.apply", { id: c.id, damage: n });
  if (card) card.querySelector("[data-amount]").value = "";
}

function dealHeal(c, n, card) {
  if (!n) return;
  op("hp.apply", { id: c.id, heal: n });
  if (card) card.querySelector("[data-amount]").value = "";
}

/* ---------- Ataques ---------- */
function targetsFor(c) {
  const map = activeMap();
  const rivals = [...chars(), ...(example ? example.list : [])].filter(x => x.id !== c.id && x.hp > 0);
  return rivals.map(x => {
    const near = map && x.mx !== null && c.mx !== null && x.mapId === c.mapId ? feetChars(map, c, x) : null;
    return { ...x, name: x.name + (near !== null ? ` (a ${near} pies)` : "") };
  }).sort((a, b) => (a.kind === c.kind) - (b.kind === c.kind));
}

function attack(c) {
  openAttacks(c, { targets: targetsFor(c), preselect: targetId, secret: c.kind === "monster" && isSecret(), spellCtx: dmSpellCtx() });
}

function delayTurn() {
  const c = { ...session().combat };
  const id = c.order[c.index];
  if (!id) return;
  const list = c.order.filter(x => x !== id);
  list.push(id);
  patchSession({ combat: { ...c, order: list, index: Math.max(0, c.index) % Math.max(1, list.length) } });
  tellTable(`${byId(id).name} retrasa su turno`);
}

function pickForOrder() {
  const out = chars().filter(c => !session().combat.order.includes(c.id));
  if (!out.length) return toast("Ya están todos en la iniciativa");
  const body = el(`<div class="cond-grid">${out.map(c =>
    `<button class="btn sm" data-add="${c.id}">${esc(c.name)} · ${c.initiative}</button>`).join("")}</div>`);
  const m = modal({ title: "Meter en la iniciativa", body, wide: true, actions: [{ label: "Cerrar" }] });
  on(body, "click", "[data-add]", (e, b) => {
    const c = session().combat;
    const list = [...c.order, b.dataset.add]
      .map(byId).filter(Boolean)
      .sort((a, z) => z.initiative - a.initiative || modOf(z.dex) - modOf(a.dex))
      .map(x => x.id);
    patchSession({ combat: { ...c, order: list } });
    m.close();
  });
}

function deathSave(c) {
  const r = throwDice("1d20", { label: c.name + " · salvación de muerte", char: c, kind: "save" });
  if (!r) return;
  if (r.natural === 20) return patchChar(c.id, { hp: 1, deathOk: 0, deathFail: 0 });
  if (r.natural === 1) return patchChar(c.id, { deathFail: Math.min(3, c.deathFail + 2) });
  if (r.total >= 10) patchChar(c.id, { deathOk: Math.min(3, c.deathOk + 1) });
  else patchChar(c.id, { deathFail: Math.min(3, c.deathFail + 1) });
}

function pickAndRoll(c, kind) {
  const list = kind === "save"
    ? ABILITIES.map(([k, l]) => ({ id: k, name: l, mod: modOf(c[k]) + (c.saves.includes(k) ? c.proficiency : 0) }))
    : SKILLS.map(([id, name]) => ({ id, name, mod: skillMod(c, id) }));
  const body = el(`<div class="cond-grid">${list.map(x =>
    `<button class="btn sm" data-pick="${x.id}" data-mod="${x.mod}">${esc(x.name)} ${sign(x.mod)}</button>`).join("")}</div>`);
  const m = modal({ title: (kind === "save" ? "Salvación de " : "Prueba de ") + c.name, body, wide: true, actions: [{ label: "Cerrar" }] });
  on(body, "click", "[data-pick]", (e, b) => {
    throwDice("1d20" + sign(+b.dataset.mod), { label: `${c.name} · ${b.textContent.trim()}`, mode: currentMode(), secret: isSecret(), char: c, kind: kind === "save" ? "save" : "check" });
    m.close();
  });
}

async function removeChar(c) {
  if (!await confirmBox(`¿Quitar a ${c.name} de la mesa? Su ficha se pierde.`)) return;
  op("char.remove", { ids: [c.id] });
}

function cloneMonster(c) {
  const copy = normalizeChar({ ...c, id: uid(), name: nextName(c.name), claimedBy: "" });
  op("char.add", { char: copy });
}

function nextName(base) {
  const stem = base.replace(/\s\d+$/, "");
  const used = chars().filter(c => c.name.startsWith(stem)).length;
  return `${stem} ${used + 1}`;
}

async function clearMonsters() {
  if (!await confirmBox("¿Retirar del encuentro a todos los monstruos?")) return;
  op("char.remove", { ids: foes().map(c => c.id) });
}

/* ---------- Combate ---------- */
function toggleCombat() {
  const c = session().combat;
  if (c.on) {
    patchSession({ combat: { on: false, round: 1, index: 0, order: [] } });
    tellTable("Termina el combate");
    return;
  }
  openCombatRoster();
}

/* A cuántas casillas se considera que una criatura está «en el ajo». Se
   puede cambiar al empezar el combate. */
let combatReach = 6;

/* Quién entra al empezar un combate.

   La party que está en el mapa, y de las criaturas solo las que tienen
   sentido: vivas, en este mapa, no ocultas, y además
   - que la party las vea ahora mismo, o
   - que estén en la misma sala que alguien de la party, o
   - que ya las hayan visto y estén a «combatReach» casillas o menos de un
     personaje (o de quien se movió el último) sin un muro por medio.
   Lo de la otra punta del mapa, lo muerto y lo que nadie ha descubierto se
   queda fuera. La lista se puede retocar a mano antes de empezar. */
function combatCandidates(reach = combatReach) {
  const map = activeMap();
  const onThis = c => map && c.mx !== null && c.mapId === map.id;
  const heroes = pcs().filter(c => c.hp > 0 && onThis(c));
  const focus = byId(session().focusId);
  const anchors = [...heroes, ...(focus && onThis(focus) && !heroes.includes(focus) ? [focus] : [])];
  const seen = map ? visibleCells(doc(), map) : new Set();
  const rooms = map ? roomsOf(map) : { of: new Map() };
  const heroRooms = new Set(heroes.flatMap(h => occupied(h).flatMap(([x, y]) => rooms.of.get(cellKey(x, y)) || [])));
  const why = new Map();
  const list = chars().filter(c => {
    if (c.hp <= 0) return false;
    if (c.kind === "pc") return !map || c.mx === null || onThis(c);
    if (c.hidden || !onThis(c)) return false;
    const cells = occupied(c);
    if (cells.some(([x, y]) => seen.has(cellKey(x, y)))) { why.set(c.id, "a la vista"); return true; }
    if (cells.some(([x, y]) => (rooms.of.get(cellKey(x, y)) || []).some(r => heroRooms.has(r)))) { why.set(c.id, "en la misma sala"); return true; }
    if (!c.discovered) return false;
    const close = anchors.find(h => feetChars(map, h, c) <= reach * (map.feet || 5) && hasSight(map, h.mx, h.my, c.mx, c.my));
    if (close) { why.set(c.id, `a ${Math.round(feetChars(map, close, c))} pies de ${close.name}`); return true; }
    return false;
  });
  combatWhy = why;
  return list;
}
let combatWhy = new Map();

const sortByInitiative = list => list.slice()
  .sort((a, b) => b.initiative - a.initiative || modOf(b.dex) - modOf(a.dex) || a.name.localeCompare(b.name))
  .map(c => c.id);

const buildOrder = () => sortByInitiative(combatCandidates());

/* Antes de empezar, se enseña quién va a entrar y se puede quitar a cualquiera. */
function openCombatRoster() {
  /* Con el tutorial delante entran también las fichas de ejemplo (lo que se
     haga con ellas no sale de esta pantalla) */
  const extra = example ? example.list : [];
  const inside = new Set([...combatCandidates(), ...extra].map(c => c.id));
  const rest = chars().filter(c => !inside.has(c.id));
  const row = c => `<label class="pick-row init">
    <input type="checkbox" value="${c.id}" ${inside.has(c.id) ? "checked" : ""}>
    ${miniFace(c, 26)}
    <span><b>${esc(c.name)}</b><small>${esc(whyOut(c, inside))}</small></span>
    <input type="number" class="tnum" data-init="${c.id}" value="${c.initiative}" min="-10" max="99"
      aria-label="Iniciativa de ${esc(c.name)}" title="Iniciativa. Escríbela a mano o tírala.">
    <button type="button" class="btn sm" data-roll="${c.id}" title="Tirar su iniciativa">d20</button>
  </label>`;
  const body = el(`<div>
    <p class="prose" style="font-size:13px;margin:0 0 10px">Entran la party y las criaturas vivas que la party ve, que están en su misma sala o que ya ha visto y están cerca sin un muro por medio. Quita o añade a quien quieras, y escribe la iniciativa a mano o tírala.</p>
    <label class="field combat-reach"><span>Cerca es a cuántas casillas</span><input type="number" id="combatReach" min="1" max="60" value="${combatReach}"></label>
    <div class="row" style="margin-bottom:10px">
      <button type="button" class="btn sm" id="rollAllInit">Tirar por todos</button>
      <button type="button" class="btn sm" id="rollFoesInit">Tirar solo por las criaturas</button>
    </div>
    <div class="pick-list">${[...extra, ...combatCandidates(), ...rest].map(row).join("")}</div>
  </div>`);

  /* Tirar aquí mismo y que el número caiga en su casilla */
  const rollOne = (c, secret) => {
    const r = throwDice("1d20" + sign(initBonus(c)), { label: c.name + " · iniciativa", secret, char: c, kind: "check" });
    if (!r) return;
    const box = body.querySelector(`[data-init="${c.id}"]`);
    if (box) box.value = r.total;
  };
  on(body, "click", "[data-roll]", (e, b) => { const c = byId(b.dataset.roll); if (c) rollOne(c, c.kind === "monster"); });
  body.querySelector("#rollAllInit").addEventListener("click", () =>
    [...body.querySelectorAll("input:checked")].forEach(i => { const c = byId(i.value); if (c) rollOne(c, c.kind === "monster"); }));
  body.querySelector("#rollFoesInit").addEventListener("click", () =>
    [...body.querySelectorAll("input:checked")].forEach(i => { const c = byId(i.value); if (c && c.kind === "monster") rollOne(c, true); }));

  const reachBox = body.querySelector("#combatReach");
  reachBox.addEventListener("change", () => {
    combatReach = clamp(Math.trunc(+reachBox.value || 6), 1, 60);
    rosterWin.close();
    openCombatRoster();
  });
  const rosterWin = modal({
    title: "Quién entra en combate", body, wide: true,
    actions: [{ label: "Cancelar" }, {
      label: "Empezar", tone: "primary",
      run: host => {
        const chosen = [...host.querySelectorAll("input[type=checkbox]:checked")].map(i => i.value);
        if (!chosen.length) return false;
        /* La iniciativa escrita a mano manda sobre la que tuvieran guardada */
        const nums = new Map();
        chosen.forEach(id => {
          const box = host.querySelector(`[data-init="${id}"]`);
          const n = box ? +box.value : null;
          if (n !== null && !Number.isNaN(n)) nums.set(id, n);
        });
        nums.forEach((n, id) => { if (byId(id) && byId(id).initiative !== n) patchChar(id, { initiative: n }); });
        const order = chosen.map(byId).filter(Boolean)
          .sort((a, b) => (nums.get(b.id) ?? b.initiative) - (nums.get(a.id) ?? a.initiative)
            || modOf(b.dex) - modOf(a.dex) || a.name.localeCompare(b.name))
          .map(c => c.id);
        patchSession({ combat: { on: true, round: 1, index: 0, order } });
        tellTable("Empieza el combate");
      }
    }]
  });
}

function whyOut(c, inside) {
  if (inside.has(c.id)) return c.kind === "pc" ? "de la party" : [combatWhy.get(c.id), "iniciativa " + c.initiative].filter(Boolean).join(" · ");
  if (c.hidden) return "oculto a la party";
  if (c.mapId !== activeMap().id && c.mx !== null) return "en otro mapa";
  if (c.hp <= 0) return "fuera de combate";
  if (c.kind === "monster" && !c.discovered) return "la party aún no lo ha visto";
  if (c.mx === null) return "no está en el tablero";
  return "lejos de la pelea";
}

function rollInitiative() {
  const rolled = new Map();
  const c0 = session().combat;
  const list = c0.on && c0.order.length ? c0.order.map(byId).filter(Boolean) : combatCandidates();
  list.forEach(c => {
    const r = throwDice("1d20" + sign(initBonus(c)), { label: c.name + " · iniciativa", secret: c.kind === "monster", char: c, kind: "check" });
    if (r) rolled.set(c.id, r.total);
  });
  rolled.forEach((total, id) => patchChar(id, { initiative: total }));
  // el orden se calcula aquí mismo, sin esperar a que vuelva el estado
  const order = list.slice()
    .sort((a, b) => (rolled.get(b.id) ?? b.initiative) - (rolled.get(a.id) ?? a.initiative)
      || modOf(b.dex) - modOf(a.dex) || a.name.localeCompare(b.name))
    .map(c => c.id);
  patchSession({ combat: { ...session().combat, on: true, order, index: 0 } });
}

/* El paso de turno lo lleva el servidor: ahí caducan los estados por rondas,
   se devuelven acción y movimiento y se saltan los monstruos caídos. */
function step(dir) {
  if (!session().combat.on) return;
  op("combat.step", { dir });
}

/* ---------- Descansos ---------- */
function openRest() {
  const body = el(`<div class="choice-list">
    <button class="choice" data-rest="short">
      <span class="choice-ico">${icon("fire", 26)}</span>
      <span class="choice-text"><b>Descanso corto</b><small>Una hora. Cada personaje decide cuántos dados de golpe gasta desde su ficha.</small></span>
    </button>
    <button class="choice" data-rest="long">
      <span class="choice-ico">${icon("moon", 26)}</span>
      <span class="choice-text"><b>Descanso largo</b><small>Ocho horas. Vida, dados de golpe, espacios de conjuro y recursos al máximo; baja un nivel de agotamiento.</small></span>
    </button>
  </div>`);
  const m = modal({ title: "Descansar", body, actions: [{ label: "Cerrar" }] });
  on(body, "click", "[data-rest]", (e, b) => { m.close(); b.dataset.rest === "long" ? longRest() : shortRest(); });
}

async function shortRest() {
  if (!await confirmBox("Descanso corto: se recuperan los recursos de uso corto y cada personaje puede gastar dados de golpe desde su ficha.", { danger: false, okLabel: "Descansar" })) return;
  pcs().forEach(c => patchChar(c.id, { used: { action: false, bonus: false, reaction: false, move: 0 } }));
  tellTable("La party toma un descanso corto");
}

/* Gastar un dado de golpe: cura la tirada más el modificador de Constitución */
function spendHitDie(c) {
  const die = (c.hitDice || "").split(/d/i)[1];
  if (!die) return toast("Apunta los dados de golpe en su ficha (por ejemplo 5d8)", "bad");
  const left = +c.level - c.hitDiceUsed;
  if (left <= 0) return toast("No le quedan dados de golpe");
  const r = throwDice(`1d${die}` + sign(modOf(c.con)), { label: c.name + " · dado de golpe" });
  if (!r) return;
  op("hp.apply", { id: c.id, heal: Math.max(1, r.total), note: "dado de golpe" });
  patchChar(c.id, { hitDiceUsed: c.hitDiceUsed + 1 });
}

async function longRest() {
  if (!await confirmBox("Descanso largo: la party recupera toda la vida, todos los dados de golpe, los espacios de conjuro y los recursos, y baja un nivel de agotamiento. Los monstruos no se enteran.", { danger: false, okLabel: "Descansar" })) return;
  pcs().forEach(c => patchChar(c.id, {
    hp: c.maxHp, tempHp: 0, deathOk: 0, deathFail: 0,
    slotsUsed: c.slots.map(() => 0),
    resources: c.resources.map(r => ({ ...r, uses: 0 })),
    exhaustion: Math.max(0, c.exhaustion - 1),
    hitDiceUsed: 0,               // 2024: el descanso largo devuelve todos los dados de golpe
    conditions: c.conditions.filter(x => !["inconsciente", "envenenado", "derribado"].includes(x)),
    concentration: ""
  }));
  tellTable("La party toma un descanso largo");
}

/* ---------- Monstruo ya en la mesa ---------- */
/* La ficha entera, como en el bestiario, y debajo lo que se ajusta en la mesa */
function openMonsterInstance(c) {
  const beast = bestiaryOf(doc()).find(x => x.id === c.monsterKey);
  const body = el(`<div>
    ${statBlockHTML({ ...c, origin: beast && beast.origin, srd: beast && beast.srd }, { hp: `${c.hp} / ${c.maxHp}` })}
    <details class="mon-tune">
    <summary>Ajustar en la mesa</summary>
    <div class="cols2">
      <label class="field"><span>Nombre</span><input name="name" value="${esc(c.name)}"></label>
      <label class="field"><span>Clase de armadura</span><input name="ac" type="number" value="${c.ac}"></label>
      <label class="field"><span>Vida</span><input name="hp" type="number" value="${c.hp}"></label>
      <label class="field"><span>Vida máxima</span><input name="maxHp" type="number" value="${c.maxHp}"></label>
      <label class="field"><span>Iniciativa</span><input name="initiative" type="number" value="${c.initiative}"></label>
      <label class="field"><span>Color</span><input name="color" type="color" value="${esc(c.color)}" style="height:38px"></label>
    </div>
    <label class="field"><span>Notas del DM sobre esta criatura</span><textarea name="notes">${esc(c.notes)}</textarea></label>
    <label class="check"><input type="checkbox" name="hidden" ${c.hidden ? "checked" : ""}> Oculto para la party</label>
    </details>
  </div>`);
  modal({
    title: "Ficha de " + c.name,
    body,
    wide: true,
    actions: [{ label: "Cerrar" }, {
      label: "Guardar", tone: "primary",
      run: host => {
        const v = n => host.querySelector(`[name="${n}"]`).value;
        patchChar(c.id, {
          name: v("name"), ac: +v("ac"), hp: +v("hp"), maxHp: Math.max(1, +v("maxHp")),
          initiative: +v("initiative"), color: v("color"), notes: v("notes"),
          hidden: host.querySelector('[name="hidden"]').checked
        });
      }
    }]
  });
}

/* ---------- Bestiario ---------- */
/* En el ordenador va acoplado a la izquierda de «Dados y mesa», como una
   columna más: no tapa nada y se puede dejar abierto. En el mapa solo si la
   ventana es ancha, que si no el tablero se queda en nada. En pantallas
   estrechas, o con el tablero a pantalla completa, flota por encima. */
function dockDrawer() {
  const node = $("#drawer"), layout = $(".layout");
  if (!layout) return;
  const home = overlayHost(), beside = !!node && innerWidth > (tab === "mapa" ? 1599 : 1080) && home === document.body;
  layout.classList.toggle("with-drawer", beside);
  if (!node) return;
  node.classList.toggle("docked", beside);
  const dock = $("#dock"), there = beside ? node.nextElementSibling === dock && node.parentNode === layout : node.parentNode === home;
  if (there) return;
  const list = node.querySelector("#beastList"), top = list.scrollTop;   // al mudarlo se pierde
  if (beside) layout.insertBefore(node, dock); else home.appendChild(node);
  list.scrollTop = top;
}
addEventListener("resize", dockDrawer);
/* En la captura: antes de que util.js mude lo flotante, que perdería por dónde iba la lista */
for (const ev of ["fullscreenchange", "webkitfullscreenchange"]) document.addEventListener(ev, dockDrawer, true);

function toggleDrawer(force) {
  drawerOpen = force === undefined ? !drawerOpen : force;
  let node = $("#drawer");
  if (!drawerOpen) { if (node) node.remove(); dockDrawer(); return; }
  if (node) return;
  node = el(`
    <aside class="drawer" id="drawer">
      <header>
        <h2>${icon("book", 20)}<span>Bestiario</span></h2>
        <span class="spacer"></span>
        <button class="btn sm" data-beast="photos" title="Poner fotos a muchas criaturas de golpe">${withIcon("image", "Fotos", 16)}</button>
        <button class="btn sm" data-beast="new" title="Crear criatura">${withIcon("plus", "Crear", 16)}</button>
        <button class="icon-btn" data-beast="close" title="Cerrar" aria-label="Cerrar">${icon("close")}</button>
      </header>
      <div class="drawer-search">
        <input type="search" id="beastSearch" placeholder="Buscar criatura" aria-label="Buscar criatura" value="${esc(beastQuery)}">
        <div class="beast-filters">
          <select id="beastType" aria-label="Tipo de criatura">
            <option value="">Todos los tipos</option>
            ${TYPE_NAMES.map(t => `<option value="${esc(t)}" ${t === beastType ? "selected" : ""}>${esc(t)}</option>`).join("")}
          </select>
          <select id="beastBand" aria-label="Valor de desafío">
            ${CR_BANDS.map(([v, l]) => `<option value="${v}" ${v === beastBand ? "selected" : ""}>${l}</option>`).join("")}
          </select>
          <select id="beastShow" aria-label="Qué criaturas mostrar">
            ${BEAST_SHOW.map(([v, l]) => `<option value="${v}" ${v === beastShow ? "selected" : ""}>${l}</option>`).join("")}
          </select>
        </div>
        <div class="face-mode" role="group" aria-label="Caras de las criaturas">
          <span>Caras</span>
          <button type="button" data-face="photo" aria-pressed="false">${withIcon("image", "Fotos", 14)}</button>
          <button type="button" data-face="icon" aria-pressed="false">${withIcon("sparkle", "Iconos", 14)}</button>
        </div>
      </div>
      <div class="body" id="beastList"></div>
    </aside>`);
  overlayHost().appendChild(node);
  dockDrawer();
  /* Acoplado no estorba: Esc solo lo cierra si se está usando */
  const onEsc = e => {
    if (!node.isConnected) return document.removeEventListener("keydown", onEsc);
    if (e.key !== "Escape" || document.querySelector(".modal-back")) return;
    if (node.classList.contains("docked") && !node.contains(document.activeElement)) return;
    document.removeEventListener("keydown", onEsc);
    toggleDrawer(false);
  };
  document.addEventListener("keydown", onEsc);
  node.querySelector("#beastSearch").addEventListener("input", e => { beastQuery = e.target.value; renderBestiary(); });
  node.querySelector("#beastType").addEventListener("change", e => { beastType = e.target.value; renderBestiary(); });
  node.querySelector("#beastBand").addEventListener("change", e => { beastBand = e.target.value; renderBestiary(); });
  node.querySelector("#beastShow").addEventListener("change", e => { beastShow = e.target.value; renderBestiary(); });
  /* Soltar una foto encima de una criatura le pone cara */
  node.addEventListener("dragover", e => {
    const row = e.target.closest(".beast[data-id]");
    if (!row || ![...(e.dataTransfer.types || [])].includes("Files")) return;
    e.preventDefault();
    node.querySelectorAll(".beast.drop-over").forEach(r => r !== row && r.classList.remove("drop-over"));
    row.classList.add("drop-over");
  });
  node.addEventListener("dragleave", e => { const row = e.target.closest(".beast"); if (row && !row.contains(e.relatedTarget)) row.classList.remove("drop-over"); });
  node.addEventListener("drop", e => {
    const row = e.target.closest(".beast[data-id]");
    if (!row) return;
    e.preventDefault();
    row.classList.remove("drop-over");
    const file = [...(e.dataTransfer.files || [])].find(f => f.type.startsWith("image/"));
    const beast = bestiaryOf(doc()).find(x => x.id === row.dataset.id);
    if (file && beast) quickPortrait(beast, file);
  });
  node.addEventListener("input", e => {
    const row = e.target.closest(".beast[data-id]");
    if (!row || !e.target.matches("[data-qty], [data-rollhp]")) return;
    beastDraft.set(row.dataset.id, { qty: row.querySelector("[data-qty]").value, rollHp: row.querySelector("[data-rollhp]").checked });
  });
  node.addEventListener("toggle", e => {
    const row = e.target.closest && e.target.closest(".beast[data-id]");
    if (!row || e.target.tagName !== "DETAILS") return;
    if (e.target.open) beastOpen.add(row.dataset.id); else beastOpen.delete(row.dataset.id);
    /* La ficha se pinta al abrirla: con más de trescientas criaturas, pintarlas
       todas en cada repintado hacía el bestiario lento */
    const slot = e.target.querySelector("[data-sheet]");
    if (e.target.open && slot && !slot.childElementCount) {
      const beast = bestiaryOf(doc()).find(x => x.id === row.dataset.id);
      if (beast) slot.innerHTML = statBlockHTML(beast);
    }
    /* Abrir y cerrar cambia el DOM fuera de lo pintado: si luego se edita
       solo la ficha, la tarjeta sale idéntica y tiene que repintarse igual,
       o quedaría dentro la ficha vieja */
    forgetPaintedHTML(row.closest("#beastList"));
  }, true);
  /* Fotos o iconos para todo el bestiario (y los monstruos ya en la mesa) */
  on(node, "click", "[data-face]", (e, b) => {
    const mode = b.dataset.face;
    if (mode === (doc().faceMode || "photo")) return;
    op("face.set", { mode });
    toast(mode === "icon" ? "Las criaturas salen con su icono" : "Las criaturas salen con su foto", "good");
  });
  on(node, "click", "[data-beast]", (e, b) => {
    const action = b.dataset.beast;
    if (action === "close") return toggleDrawer(false);
    if (action === "new") return openBeastEditor(null);
    if (action === "photos") return openPhotoBatch();
    const beast = bestiaryOf(doc()).find(x => x.id === b.dataset.id);
    if (action === "spawn") return spawn(beast, b.closest(".beast"));
    if (action === "edit") return openBeastEditor(beast);
    if (action === "photo") return openPortrait(beast);
    if (action === "drop") return dropBeast(beast);
  });
  const blist = node.querySelector("#beastList");
  blist.addEventListener("scroll", () => {
    if (blist._bList && blist._bShown < blist._bList.length
      && blist.scrollTop + blist.clientHeight >= blist.scrollHeight - 400) moreBeasts(blist);
  }, { passive: true });
  renderBestiary();
}

/* Franjas de VD: lo que se busca al preparar un encuentro para un nivel */
const BEAST_SHOW = [["", "Todas"], ["photo", "Con foto"], ["nophoto", "Sin foto"], ["homebrew", "Homebrew"], ["mine", "Las mías"]];
const CR_BANDS = [["", "Cualquier VD"], ["0-0.5", "VD 0 a 1/2"], ["1-2", "VD 1 a 2"], ["3-4", "VD 3 a 4"],
  ["5-8", "VD 5 a 8"], ["9-16", "VD 9 a 16"], ["17-30", "VD 17 o más"]];

const BEAST_PAGE = 40;
const beastWordsCache = new WeakMap();
const beastSortedCache = new WeakMap();

function beastCardHTML(b) {
  const draft = beastDraft.get(b.id) || { qty: 1, rollHp: true };
  const base = isBaseBeast(b.id);
  return `
    <div class="beast" data-id="${esc(b.id)}" style="--tone:${esc(b.color)}">
      <div class="top">
        <button type="button" class="beast-face ${b.photo ? "photo" : ""}" data-beast="photo" data-id="${esc(b.id)}" style="--tone:${esc(b.color)}"
          title="${b.photo ? "Cambiar la foto" : "Ponerle una foto"}" aria-label="${b.photo ? "Cambiar la foto" : "Ponerle una foto"}">
          ${b.avatarId
            ? `<img class="avatar" src="${imgURL(b.avatarId)}" alt="" loading="lazy" style="--tone:${esc(b.color)};width:40px;height:40px">`
            : `<div class="avatar" style="--tone:${esc(b.color)};width:40px;height:40px;font-size:13px">${initials(b.name)}</div>`}
          <span class="beast-cam" aria-hidden="true">${icon("image", 12)}</span>
        </button>
        <div class="beast-id"><b>${esc(b.name)}</b><small>${esc(b.sizeType)} · CA ${b.ac} · ${b.hpAvg} PV${b.hpDice ? " (" + esc(b.hpDice) + ")" : ""}</small></div>
        <span class="spacer"></span>
        <small class="cr">VD ${esc(b.cr)} · ${b.xp} PX</small>
      </div>
      <details ${beastOpen.has(b.id) ? "open" : ""}>
        <summary>Ficha</summary>
        <div data-sheet>${beastOpen.has(b.id) ? statBlockHTML(b) : ""}</div>
      </details>
      <div class="go">
        <input type="number" min="1" max="20" value="${esc(draft.qty)}" data-qty aria-label="Cantidad">
        <label class="check" style="font-size:12px"><input type="checkbox" data-rollhp ${draft.rollHp ? "checked" : ""}> PV al azar</label>
        <span class="spacer"></span>
        <button class="btn sm" data-beast="edit" data-id="${esc(b.id)}" title="Editar">${icon("pencil")}</button>
        ${b.custom ? `<button class="icon-btn" data-beast="drop" data-id="${esc(b.id)}" title="${base ? "Volver a la ficha de serie" : "Borrar"}">${icon("close")}</button>` : ""}
        <button class="btn sm primary" data-beast="spawn" data-id="${esc(b.id)}">Al combate</button>
      </div>
    </div>`;
}

function moreBeasts(host) {
  const list = host._bList;
  if (!list || host._bShown >= list.length) return;
  const end = Math.min(list.length, host._bShown + BEAST_PAGE);
  let html = "";
  for (let i = host._bShown; i < end; i++) html += beastCardHTML(list[i]);
  host._bShown = end;
  appendHTML(host, html);
}

function renderBestiary() {
  const host = $("#beastList");
  if (!host) return;
  const d = doc();
  const mode = d.faceMode || "photo";
  const prev = host._bState;
  const filterChanged = !prev || prev.q !== beastQuery || prev.type !== beastType
    || prev.band !== beastBand || prev.show !== beastShow;
  if (!filterChanged && prev.bestiary === d.bestiary && prev.faceMode === mode
    && prev.faceChoice === d.faceChoice && prev.portraits === d.portraits) return;
  host._bState = { bestiary: d.bestiary, faceMode: mode, faceChoice: d.faceChoice, portraits: d.portraits,
    q: beastQuery, type: beastType, band: beastBand, show: beastShow };
  document.querySelectorAll("#drawer [data-face]").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.face === mode)));
  /* Sin tildes: «dragon» encuentra «dragón» */
  const q = beastQuery.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const [lo, hi] = beastBand ? beastBand.split("-").map(Number) : [0, Infinity];
  /* Se busca también por el nombre en inglés: «owlbear» encuentra al oso lechuza */
  const words = b => {
    let w = beastWordsCache.get(b);
    if (w !== undefined) return w;
    const en = CATALOG_BY_ID.get(b.id);
    w = (b.name + " " + b.sizeType + (b.aka ? " " + b.aka : "") + (en && !b.custom ? " " + en.en.name + " " + en.en.sizeType : ""))
      .toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    beastWordsCache.set(b, w);
    return w;
  };
  const all = bestiaryOf(d);
  let sorted = beastSortedCache.get(all);
  if (!sorted) {
    sorted = all.slice().sort((a, b) => crValue(a.cr) - crValue(b.cr) || a.name.localeCompare(b.name, "es"));
    beastSortedCache.set(all, sorted);
  }
  const list = sorted.filter(b => (!q || words(b).includes(q))
    && (!beastType || typeOf(b.sizeType) === beastType)
    && (!beastShow || (beastShow === "photo" ? b.photo : beastShow === "nophoto" ? !b.photo
      : beastShow === "homebrew" ? b.edition === "homebrew" : b.custom))
    && (!beastBand || (crValue(b.cr) >= lo && crValue(b.cr) <= hi)));
  /* Pintamos por tandas: montar las 400 criaturas de golpe crea más de 10 000
     nodos DOM y traba móviles, tabletas y cambios de pestaña */
  const take = filterChanged ? BEAST_PAGE : Math.max(BEAST_PAGE, host._bShown || BEAST_PAGE);
  const shown = Math.min(list.length, take);
  const count = `<p class="beast-count">${list.length === 1 ? "1 criatura" : list.length + " criaturas"}</p>`;
  let body = "";
  for (let i = 0; i < shown; i++) body += beastCardHTML(list[i]);
  const html = list.length ? count + body : `<div class="scene-note">${sceneHTML("monstruo")}<p>No hay ninguna criatura así.</p></div>`;
  host._bList = list;
  host._bShown = shown;
  paintHTML(host, html);
  if (filterChanged) host.scrollTop = 0;
}

function spawn(beast, row) {
  const qty = clamp(+row.querySelector("[data-qty]").value || 1, 1, 20);
  const rollHp = row.querySelector("[data-rollhp]").checked;
  const list = [];
  for (let i = 0; i < qty; i++) {
    const hp = rollHp && beast.hpDice ? rollHitPoints(beast.hpDice, beast.hpAvg) : beast.hpAvg;
    list.push(normalizeChar({
      id: uid(), kind: "monster", monsterKey: beast.id, name: beast.name,
      color: beast.color, avatarId: beast.avatarId, size: beast.size || "Mediano",
      hp, maxHp: hp, ac: beast.ac, speed: beast.speed, speedText: beast.speedText,
      init: beast.init, initiative: rollHitPoints("1d20", 10) + initBonus(beast),
      str: beast.str, dex: beast.dex, con: beast.con, int: beast.int, wis: beast.wis, cha: beast.cha,
      saves: beast.saves, proficiency: beast.pb || pbForCR(beast.cr), alignment: beast.alignment,
      sizeType: beast.sizeType, cr: beast.cr, xp: beast.xp, senses: beast.senses, languages: beast.languages,
      skillsText: beast.skills, gear: beast.gear, vulnerabilities: beast.vulnerabilities,
      resistances: beast.resistances, immunities: beast.immunities, edition: beast.edition,
      traits: beast.traits, actions: beast.actions, bonus: beast.bonus, reactions: beast.reactions, legendary: beast.legendary
    }));
  }
  // nombres correlativos aunque se añadan de golpe: Goblin 1, Goblin 2…
  let n = chars().filter(c => c.name.replace(/\s\d+$/, "") === beast.name).length;
  list.forEach(m => { n++; m.name = qty > 1 || n > 1 ? `${beast.name} ${n}` : beast.name; });
  op("char.add", { chars: list });
  /* Con Muro o Nota en la mano, el toque para colocarlos pintaría en el plano */
  const move = document.querySelector('[data-tool="token"]');
  if (move && mapTool !== "token") move.click();
  toast(`${qty} × ${beast.name} al encuentro. Pulsa una casilla del mapa para colocarlos.`, "good");
}

function openBeastEditor(beast) {
  const b = normalizeBeast(beast || {});
  const isNew = !beast;
  const f = (label, name, value, type = "text") =>
    `<label class="field"><span>${label}</span><input name="${name}" type="${type}" value="${esc(value)}"></label>`;
  let avatarId = b.avatarId;
  const body = el(`<div>
    <div class="row" style="align-items:flex-start;margin-bottom:12px">
      <div style="flex:0 0 96px">
        <div class="avatar" id="bavPreview" style="width:78px;height:78px;font-size:22px;--tone:${esc(b.color)}${
          b.avatarId ? `;background-image:url(${imgURL(b.avatarId)});background-size:cover` : ""}">${b.avatarId ? "" : initials(b.name || "?")}</div>
        <button type="button" class="btn sm" id="bavPick" style="margin-top:8px;width:78px">Retrato</button>
        <input type="file" id="bavFile" accept="image/*" hidden>
      </div>
      <div style="flex:1 1 300px">
        <div class="cols2">
          ${f("Nombre", "name", b.name)}
          <label class="field"><span>Tamaño</span><select name="size">
            ${["Diminuto", "Pequeño", "Mediano", "Grande", "Enorme", "Gargantuesco"].map(t =>
              `<option ${String(b.size).includes(t) ? "selected" : ""}>${t}</option>`).join("")}
          </select></label>
        </div>
      </div>
    </div>
    <div class="cols2">
      ${f("Tamaño y tipo (texto)", "sizeType", b.sizeType)}${f("Alineamiento", "alignment", b.alignment)}
      ${f("Valor de desafío", "cr", b.cr)}${f("Puntos de experiencia", "xp", b.xp, "number")}
      ${f("Clase de armadura", "ac", b.ac, "number")}${f("Iniciativa (en blanco: la de Destreza)", "init", b.init ?? "", "number")}
      ${f("Vida media", "hpAvg", b.hpAvg, "number")}${f("Dados de vida", "hpDice", b.hpDice)}
      ${f("Velocidad a pie (pies)", "speed", b.speed, "number")}${f("Velocidades (texto)", "speedText", b.speedText)}
    </div>
    <div class="row">${ABILITIES.map(([k, l]) => `<label class="field" style="flex:1 1 80px"><span>${l}</span>
      <input name="${k}" type="number" value="${b[k]}"></label>`).join("")}</div>
    <div class="row beast-saves"><span class="field-label">Competente en las salvaciones de</span>
      ${ABILITIES.map(([k, l]) => `<label class="check mini"><input type="checkbox" name="save-${k}" ${b.saves.includes(k) ? "checked" : ""}> ${l}</label>`).join("")}
      ${f("Bonificador por competencia", "pb", b.pb, "number")}</div>
    <div class="cols2">${f("Habilidades", "skills", b.skills)}${f("Equipo", "gear", b.gear)}
      ${f("Sentidos", "senses", b.senses)}${f("Idiomas", "languages", b.languages)}</div>
    <div class="cols2">${f("Vulnerabilidades", "vulnerabilities", b.vulnerabilities)}${f("Resistencias", "resistances", b.resistances)}
      ${f("Inmunidades", "immunities", b.immunities)}</div>
    <fieldset><legend>Rasgos</legend><div id="traitHost"></div></fieldset>
    <fieldset><legend>Acciones</legend><div id="actionHost"></div>
      <p class="prose small-note">Un ataque se escribe así para poder tirarlo: «+4 al ataque — 1d6+2 cortante · alcance 5 pies», y una salvación, «CD 13 de Destreza — … Fallo: 6d6 fuego».</p></fieldset>
    <fieldset><legend>Acciones adicionales</legend><div id="bonusHost"></div></fieldset>
    <fieldset><legend>Reacciones</legend><div id="reactionHost"></div></fieldset>
    <fieldset><legend>Acciones legendarias</legend><div id="legendHost"></div></fieldset>
    <label class="field"><span>Color</span><input name="color" type="color" value="${esc(b.color)}" style="height:38px"></label>
  </div>`);

  const entryFields = (ph, phText) => [{ key: "name", label: "Nombre", grow: 1, basis: "140px", placeholder: ph },
    { key: "text", label: "Qué hace", type: "area", grow: 3, basis: "220px", placeholder: phText }];
  const traitEd = listEditor({ add: "Añadir rasgo", rows: linesToEntries(b.traits), blank: { name: "", text: "" },
    fields: entryFields("Huida ágil", "Se desengancha o se esconde como acción adicional.") });
  const actionEd = listEditor({ add: "Añadir acción", rows: linesToEntries(b.actions), blank: { name: "", text: "" },
    fields: entryFields("Cimitarra", "+4 al ataque — 1d6+2 cortante") });
  const bonusEd = listEditor({ add: "Añadir acción adicional", rows: linesToEntries(b.bonus), blank: { name: "", text: "" },
    fields: entryFields("Huida ágil", "Realiza la acción de Destrabarse o de Esconderse.") });
  const reactionEd = listEditor({ add: "Añadir reacción", rows: linesToEntries(b.reactions), blank: { name: "", text: "" },
    fields: entryFields("Parada", "Desencadenante: le impacta un ataque cuerpo a cuerpo. Respuesta: +2 a la CA.") });
  const legendEd = listEditor({ add: "Añadir acción legendaria", rows: linesToEntries(b.legendary), blank: { name: "", text: "" },
    fields: entryFields("Latigazo", "Hace un ataque de Tentáculo.") });
  body.querySelector("#traitHost").appendChild(traitEd.node);
  body.querySelector("#actionHost").appendChild(actionEd.node);
  body.querySelector("#bonusHost").appendChild(bonusEd.node);
  body.querySelector("#reactionHost").appendChild(reactionEd.node);
  body.querySelector("#legendHost").appendChild(legendEd.node);

  const bfile = body.querySelector("#bavFile");
  body.querySelector("#bavPick").addEventListener("click", () => bfile.click());
  bfile.addEventListener("change", async () => {
    if (!bfile.files[0]) return;
    try {
      const { blob } = await shrinkImage(bfile.files[0], 192);
      avatarId = await uploadImage(blob);
      const prev = body.querySelector("#bavPreview");
      prev.textContent = "";
      prev.style.backgroundImage = `url(${imgURL(avatarId)})`;
      prev.style.backgroundSize = "cover";
      toast("Retrato guardado", "good");
    } catch (err) { toast(err.message, "bad"); }
  });

  modal({
    title: isNew ? "Nueva criatura" : "Editar " + b.name,
    body, wide: true,
    actions: [{ label: "Cancelar" }, {
      label: "Guardar", tone: "primary",
      run: host => {
        const v = n => host.querySelector(`[name="${n}"]`).value;
        const next = normalizeBeast({
          ...b, custom: true,
          name: v("name") || "Criatura", sizeType: v("sizeType"), cr: v("cr"), xp: +v("xp"),
          avatarId, size: v("size") || "Mediano",
          ac: +v("ac"), hpAvg: +v("hpAvg"), hpDice: v("hpDice"), speed: +v("speed"), speedText: v("speedText"),
          alignment: v("alignment"), init: v("init") === "" ? null : +v("init"), pb: +v("pb"),
          saves: ABILITIES.map(([k]) => k).filter(k => host.querySelector(`[name="save-${k}"]`).checked),
          skills: v("skills"), gear: v("gear"), vulnerabilities: v("vulnerabilities"), immunities: v("immunities"),
          senses: v("senses"), languages: v("languages"), resistances: v("resistances"),
          traits: entriesToLines(traitEd.read()), actions: entriesToLines(actionEd.read()),
          bonus: entriesToLines(bonusEd.read()), reactions: entriesToLines(reactionEd.read()), legendary: entriesToLines(legendEd.read()), color: v("color"),
          ...Object.fromEntries(ABILITIES.map(([k]) => [k, +v(k)]))
        });
        /* Retocar una de serie la guarda en la partida con su mismo id */
        const own = doc().bestiary || [];
        const list = own.some(x => x.id === next.id) ? own.map(x => x.id === next.id ? next : x) : [...own, next];
        op("bestiary.set", { list });
      }
    }]
  });
}

async function dropBeast(b) {
  const ask = isBaseBeast(b.id) ? `¿Devolver ${b.name} a su ficha de serie? Se pierden tus cambios.` : `¿Borrar ${b.name} del bestiario?`;
  if (!await confirmBox(ask)) return;
  op("bestiary.set", { list: (doc().bestiary || []).filter(x => x.id !== b.id) });
}

/* ---------- Mapa ---------- */
export const DRAW_COLORS = ["#e0bd76", "#e56b6f", "#7fd0ff", "#8fd694", "#ffffff"];

function renderMap() {
  const pane = $("#mapPane");
  const map = activeMap();
  if (!pane.dataset.ready || !mapView) {
    pane.dataset.ready = "1";
    /* Dos maneras de usar el mapa: Jugar, con lo de la partida, y Editar, con lo
       de prepararlo. Las dos llevan las herramientas en una cinta con pestañas
       y grupos, encima del tablero. */
    const group = (title, tools, id = "") => `<section class="rb-group" aria-label="${title}"><div class="tool-set"${id ? ` id="${id}"` : ""}>${tools}</div><small aria-hidden="true">${title}</small></section>`;
    const form = (title, body, cls = "") => `<section class="rb-group" aria-label="${title}"><div class="rb-form ${cls}">${body}</div><small aria-hidden="true">${title}</small></section>`;
    const page = (id, groups) => `<div class="rb-page" role="tabpanel" data-panel="${id}" aria-labelledby="rb-${id}" hidden>${groups.join("")}</div>`;
    rescueOverlays(pane);
    pane.innerHTML = `
      <div class="map-wrap">
        <div class="ms-mode" role="group" aria-label="Qué quieres hacer con el mapa">
          <button type="button" data-mode="jugar" title="Mover fichas, medir, plantillas y dibujo">${icon("play", 15)}<span>Jugar</span></button>
          <button type="button" data-mode="editar" title="Muros, terreno, salas, notas y ajustes del mapa">${icon("pencil", 15)}<span>Editar</span></button>
        </div>
        <div class="ms-head">
          <select id="mapPick" aria-label="Mapa activo"></select>
        </div>
        <div class="rb-tabs">
          <div role="tablist" aria-label="Herramientas del mapa">${Object.values(RIBBON).flat().map(([id, name]) => `<button type="button" role="tab" data-rb="${id}" id="rb-${id}">${name}</button>`).join("")}</div>
          <button class="icon-btn rb-fold">${icon("up", 16)}</button>
        </div>
        <div class="rb">
          ${page("fichas", [
            group("Fichas y medidas", `
              <button data-tool="token" aria-pressed="true" title="Mover y seleccionar fichas">${icon("move", 20)}Mover</button>
              <button data-tool="measure" aria-pressed="false" title="Medir distancias">${icon("ruler", 20)}Regla</button>
              <button data-tool="door" aria-pressed="false" title="Abrir o cerrar una puerta que ya esté puesta">${icon("door", 20)}Puertas</button>`, "tools"),
            group("Añadir", `
              <button data-go="bestiary" title="Bestiario (Ctrl+B)">${icon("book", 20)}Bestiario</button>
              <button data-go="add" title="Añadir personaje">${icon("userPlus", 20)}Personaje</button>
              <button data-go="random" title="Personaje al azar, directo a la mesa y al mapa">${icon("dice", 20)}Al azar</button>`),
            group("Memoria", `
              <button data-map="forgetFoes" title="La party olvida dónde vio a cada criatura. Las que tiene a la vista siguen ahí">${icon("eyeOff", 20)}Olvidar criaturas</button>`)
          ])}
          ${page("areas", [
            group("Plantillas de área", `
          <button data-shape="circle" title="Esfera o ráfaga (radio)">${icon("circle")}Esfera</button>
          <button data-shape="cone" title="Cono (largo y abertura)">${icon("cone")}Cono</button>
          <button data-shape="line" title="Línea (largo y ancho)">${icon("line")}Línea</button>
          <button data-shape="square" title="Cubo">${icon("square")}Cubo</button>
          <button data-shape="ring" title="Anillo (radio de fuera y de dentro): un muro de fuego redondo">${icon("circle")}Anillo</button>
          <button data-shape="rect" title="Rectángulo girable (largo y ancho)">${icon("roomShape")}Rectángulo</button>
          <button data-shape="poly" title="Forma libre: pulsa los vértices, doble clic o Intro para cerrar">${icon("polygon")}Libre</button>
          <button data-shape="clear" title="Quitar todas las plantillas">${icon("close")}Quitar</button>
`, "shapes"),
            form("Medidas", `
              <label class="field"><span>Tamaño (pies)</span><input type="number" id="shapeSize" min="5" max="300" step="5" value="20" title="Radio, largo o lado en pies" aria-label="Tamaño de la plantilla en pies"></label>
              <label class="field" data-for="line rect"><span>Ancho (pies)</span><input type="number" id="shapeWidth" min="5" max="60" step="5" value="5"></label>
              <label class="field" data-for="cone"><span>Abertura (grados)</span><input type="number" id="shapeAngle" min="10" max="360" step="5" value="60"></label>
              <label class="field" data-for="ring"><span>Radio de dentro (pies)</span><input type="number" id="shapeInner" min="0" max="290" step="5" value="10"></label>`),
            form("Aspecto", `
              <input id="shapeLabel" maxlength="40" placeholder="Bola de fuego" aria-label="Nombre" title="Nombre">
              <label class="check mini"><input type="checkbox" id="shapeParty" checked> La ve la party</label>
              <div class="rb-colors">${SHAPE_COLORS.map((c, i) => `<button type="button" class="swatch" data-shape-color="${c}" aria-pressed="${i === 0}" title="Color" style="--sw:${c}"></button>`).join("")}</div>`, "two")
          ])}
          ${page("dibujo", [
            group("Dibujo", `
              <button data-tool="draw" aria-pressed="false" title="Dibujar a mano alzada">${icon("scribble", 20)}Dibujar</button>`),
            form("Aspecto", `
              <div class="rb-colors">${DRAW_COLORS.map((c, i) => `<button type="button" class="swatch" data-color="${c}" aria-pressed="${i === 0}" title="Color" style="--sw:${c}"></button>`).join("")}</div>
              <label class="check mini" title="Si no, solo lo ves tú"><input type="checkbox" id="drawParty" checked> Lo ve la party</label>`, "stack"),
            group("Borrar", `
              <button data-draw="erase" aria-pressed="false" title="Borrar un trazo">${icon("eraser", 20)}Trazo</button>
              <button data-draw="clear" title="Borrar todos los dibujos de este mapa">${icon("trash", 20)}Todo</button>`)
          ])}
          ${page("clima", [
            form("Hora y tiempo", `
              <div class="rb-chips">${ATMOS_QUICK.map(([n], i) => `<button type="button" data-aquick="${i}">${esc(n)}</button>`).join("")}</div>
              <div class="rb-atmos" id="atmosBox">
                <select data-atmos="time" aria-label="Hora">${Object.entries(TIMES).map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join("")}</select>
                <select data-atmos="weather" aria-label="Tiempo">${Object.entries(WEATHERS).map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join("")}</select>
                <select data-atmos="sea" aria-label="El mar">${Object.entries(SEAS).map(([k, n]) => `<option value="${k}">Mar: ${esc(n.toLowerCase())}</option>`).join("")}</select>
                <label title="Cuánto llueve, nieva, arde o se espesa la niebla">Intensidad <input type="range" data-atmos="intensity" min="0" max="1" step="0.05"></label>
              </div>`),
            group("Sonido", `<span id="ambientSlot"></span>`)
          ])}
          ${page("inicio", [
            group("Selección", `
              <button data-tool="token" aria-pressed="true" title="Mover y seleccionar fichas, y abrir lo que ya está puesto">${icon("move", 20)}Mover</button>`),
            group("Muros y puertas", `
              <button data-tool="wall" aria-pressed="false" title="Muro: arrastra en recto, en esquina o en diagonal">${icon("wall", 20)}Muro</button>
              <button data-tool="freewall" aria-pressed="false" title="Muro a mano alzada; si dejas quieto el puntero, se convierte en la forma que dibujas">${icon("scribble", 20)}Muro libre</button>
              <button data-tool="door" aria-pressed="false" title="Puerta, recta, en diagonal o en un muro libre: se abre y se cierra">${icon("door", 20)}Puerta</button>
              <button data-tool="window" aria-pressed="false" title="Ventana: deja ver a través, pero no se cruza. Recta, en diagonal o en un muro libre">${icon("window", 20)}Ventana</button>
              <button data-tool="erase" aria-pressed="false" title="Quitar muros, diagonales, muros libres, puertas y ventanas">${icon("eraser", 20)}Borrar</button>`),
            group("Terreno", `
              <button data-brush="fog" title="Niebla: ver a través cuesta el triple">${icon("cloud", 20)}Niebla</button>
              <button data-brush="dark" title="Oscuridad: no se ve a través">${icon("moon", 20)}Oscuridad</button>
              <button data-brush="lit" title="Luz fija: alumbra aunque el mapa esté a oscuras">${icon("bulb", 20)}Luz</button>
              <button data-layer="rough" data-value="1" title="Terreno difícil: entrar cuesta el doble de movimiento">${icon("boot", 20)}Difícil</button>
              <button data-brush="none" title="Quitar terreno pintado y terreno difícil">${icon("eraser", 20)}Limpiar</button>`, "terrain")
          ])}
          ${page("insertar", [
            group("Añadir", `
              <button data-go="bestiary" title="Bestiario (Ctrl+B)">${icon("book", 20)}Bestiario</button>`),
            group("Marcas", `
              <button data-tool="pin" aria-pressed="false" title="Clavar una nota">${icon("note", 20)}Nota</button>
              <button data-tool="portal" aria-pressed="false" title="Escalera o pasadizo: a otro mapa o a otro punto de este">${icon("stairs", 20)}Acceso</button>`),
            group("Ambiente", `
              <button data-tool="sound" aria-pressed="false" title="Sonido ambiente: una hoguera, un río, la música de la taberna">${icon("volume", 20)}Sonido</button>`)
          ])}
          ${page("vision", [
            group("Salas y zonas", `
              <button data-layer="rooms" data-value="1" title="Sala: la cámara de la party la encuadra entera. No revela nada">${icon("room", 20)}Sala</button>
              <button data-layer="vis" data-value="show" title="Revelar: la party lo ve siempre">${icon("eye", 20)}Revelar</button>
              <button data-layer="vis" data-value="hide" title="Ocultar: la party no lo ve nunca">${icon("eyeOff", 20)}Ocultar</button>
              <button data-layer="zones" data-value="" title="Quitar salas y zonas reveladas u ocultas">${icon("eraser", 20)}Quitar</button>`, "zones"),
            group("Cámara", `
              <button data-map="roomCam" id="roomCamBtn" aria-pressed="false"
                title="Cuando la party entre en una sala, su cámara la encuadra entera; al salir, vuelve a la de antes">${icon("expand", 20)}Encuadrar salas</button>`)
          ])}
          ${page("mapa", [
            group("Plano", `
              <button data-map="forge" title="Dibujar el plano aquí mismo">${icon("map", 20)}Forja de mapas</button>`),
            group("Mapa", `
              <button data-map="settings" title="Imagen, cuadrícula, visión y cámara. También crear otro mapa">${icon("gear", 20)}Ajustes del mapa</button>`)
          ])}
        </div>
        <div class="board" id="board"><canvas id="canvas"></canvas><div class="coords" id="coords"></div>
          <div class="map-hint" id="mapHint"></div>
          <div class="ms-zoom board-zoom">
            <button class="btn sm" data-map="zoomOut" aria-label="Alejar">−</button>
            <span class="pill" id="zoomLabel">100%</span>
            <button class="btn sm" data-map="zoomIn" aria-label="Acercar">+</button>
            <button class="btn sm" data-map="fit">Encajar</button>
          </div></div>
      </div>`;
    if (mapView) mapView.destroy();
    mapView = new MapView($("#canvas", pane), {
      mode: "dm",
      onMove: (id, x, y) => { op("token.move", { id, x, y, mapId: activeMap().id }); afterMove(id, x, y, { isDM: true }); },
      onMoveMany: moves => op("token.moveMany", { moves: moves.map(m => ({ ...m, mapId: activeMap().id })) }),
      onCell: (x, y) => placeHere(x, y),
      onToken: (id, e) => {
        if (e && (e.ctrlKey || e.metaKey)) {
          targetId = targetId === id ? null : id;
          mapView.target = targetId;
          syncAim();
          return render();
        }
        tokenMenu(id);
      },
      onEdge: (keys, tool) => paintEdges(keys, tool),
      onWall: points => op("wall.add", { mapId: activeMap().id, wall: { points } }),
      onWallCut: (x, y) => op("wall.cut", { mapId: activeMap().id, x, y, r: 0.3 }),
      onWallDoor: (x, y) => {
        const w = mapView.freeWallAt(x, y);
        if (mapMode === "jugar" && !(w && isDoor(w.type))) return noDoor();
        op("wall.door", { mapId: activeMap().id, x, y, kind: mapView.tool === "window" ? "window" : "door" });
      },
      onPaintCell: (x, y, brush) => {
        const k = x + "," + y, mapId = activeMap().id;
        op("map.cells", { mapId, patch: { [k]: brush === "none" ? null : brush } });
        if (brush === "none") op("map.layer", { mapId, layer: "rough", patch: { [k]: null } });
      },
      onPaintLayer: (x, y, layer, value) => {
        const k = x + "," + y, mapId = activeMap().id;
        if (layer === "zones") {
          op("map.layer", { mapId, layer: "rooms", patch: { [k]: null } });
          op("map.layer", { mapId, layer: "vis", patch: { [k]: null } });
        } else op("map.layer", { mapId, layer, patch: { [k]: value || null } });
      },
      onDrawing: points => op("drawing.add", { mapId: activeMap().id, drawing: { points, color: mapView.drawColor, width: mapView.drawWidth, party: $("#drawParty") ? $("#drawParty").checked : true } }),
      onDrawingErase: id => op("drawing.remove", { mapId: activeMap().id, id }),
      onShape: shape => {
        op("shape.add", { mapId: activeMap().id, shape });
        if (afterArea) { lastArea = shape; const go = afterArea; afterArea = null; setTimeout(go, 350); }
      },
      onPin: (x, y) => editPin({ x, y }),
      onSound: (x, y) => editSound({ x, y }),
      onPortal: (x, y) => editPortal({ x, y }),
      onRoom: id => { const h = $("#mapHint"); if (h) h.textContent = roomHint(id); },
      onPing: (x, y) => op("ping", { x, y, mapId: activeMap().id }),
      onSelect: ids => { const h = $("#mapHint"); if (h) h.textContent = ids.length ? ids.length + " fichas elegidas" : ""; },
      onZoom: z => { closeTokenMenu(); const l = $("#zoomLabel"); if (l) l.textContent = Math.round(z * 100) + "%"; }
    });

    window.__mesaMap = mapView;   // para las pruebas
    const fullBtn = fullscreenButton($("#board", pane), { onChange: () => mapView.draw() });
    if (fullBtn) $("#board", pane).appendChild(fullBtn);
    mapView.drawColor = DRAW_COLORS[0];
    mapView.drawWidth = 0.08;
    /* Fichas y Puerta están en Jugar y en Editar: se marcan las dos */
    const same = (x, b) => ["tool", "shape", "brush", "layer", "value", "draw"].every(k => x.dataset[k] === b.dataset[k]);
    const pressOnly = b => pane.querySelectorAll("[data-tool],[data-shape],[data-brush],[data-layer],[data-draw]").forEach(x => x.setAttribute("aria-pressed", String(same(x, b))));
    const wrap = $(".map-wrap", pane);
    const paintMode = () => {
      mapView.playing = mapMode === "jugar";
      const folded = ribbonFolded(), now = ribbonTab[mapMode];
      wrap.classList.toggle("rb-folded", folded);
      wrap.querySelectorAll("[data-mode]").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.mode === mapMode)));
      wrap.querySelectorAll("[data-rb]").forEach(x => { const on = x.dataset.rb === now; x.hidden = modeOf(x.dataset.rb) !== mapMode; x.setAttribute("aria-selected", String(on)); x.tabIndex = on ? 0 : -1; });
      wrap.querySelectorAll(".rb-page").forEach(x => { x.hidden = x.dataset.panel !== now; });
      const f = $(".rb-fold", wrap), t = folded ? "Enseñar la cinta" : "Plegar la cinta";
      f.title = t; f.setAttribute("aria-label", t); f.setAttribute("aria-expanded", String(!folded));
    };
    /* Al cambiar de modo se vuelve a la herramienta normal, para no seguir
       poniendo muros en plena partida */
    const setMode = mode => {
      if (mode !== mapMode) { mapMode = mode; $('[data-tool="token"]', pane).click(); }
      paintMode();
    };
    const openRibbon = id => { ribbonTab[mapMode] = id; ribbonFolded(false); paintMode(); };
    paintMode();
    on(wrap, "click", "[data-mode]", (e, b) => setMode(b.dataset.mode));
    on(wrap, "click", "[data-rb]", (e, b) => openRibbon(b.dataset.rb));
    on(wrap, "dblclick", "[data-rb]", () => { ribbonFolded(true); paintMode(); });
    on(wrap, "click", ".rb-fold", () => { ribbonFolded(!ribbonFolded()); paintMode(); });
    on(wrap, "keydown", "[data-rb]", (e, b) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      e.preventDefault(); e.stopPropagation();
      const tabs = RIBBON[mapMode], i = tabs.findIndex(r => r[0] === b.dataset.rb), to = tabs[(i + step + tabs.length) % tabs.length][0];
      openRibbon(to);
      $("#rb-" + to, wrap).focus();
    });
    /* El tutorial pide enseñar un control que está en otra pestaña */
    wrap.addEventListener("mesa:panel", e => {
      const id = e.target.dataset.panel;
      setMode(modeOf(id));
      openRibbon(id);
    });
    on(pane, "click", "[data-tool]", (e, b) => {
      mapTool = b.dataset.tool;
      arrivalFor = null;
      mapView.tool = mapTool;
      mapView.pending = null;
      pressOnly(b);
      const hint = {
        token: "Arrastra para mover · recuadro para elegir varias · Alt+clic para señalar",
        measure: "Arrastra de una casilla a otra para medir",
        wall: "Arrastra para una línea recta; dobla con decisión para hacer esquina y ve en diagonal para un muro a 45°. Se pone al soltar; Esc lo deja",
        draw: "Dibuja con el ratón o el dedo; elige color y si lo ve la party",
        freewall: "Traza la pared como un dibujo. Deja quieto el puntero sin soltar y se convierte en recta, círculo, rectángulo… (Mayúsculas: recta)",
        door: mapMode === "jugar" ? "Pulsa una puerta para abrirla o cerrarla" : "Pulsa un borde, el centro de una casilla (diagonal) o un muro libre; arrastra para poner varias en línea. Otra pulsación la abre o la cierra; para quitarla, Borrar",
        window: "Pulsa un borde, el centro de una casilla (diagonal) o un muro libre; arrastra para poner varias en línea. Se ve a través; para quitarla, Borrar",
        erase: "Arrastra para quitar muros, puertas y ventanas, también trozos de muro libre",
        pin: "Pulsa donde quieras clavar la nota",
        sound: "Pulsa donde suena: una casilla vacía pone un sonido nuevo; uno que ya esté, lo abre",
        portal: "Pulsa donde esté la escalera"
      }[mapTool] || "";
      $("#mapHint", pane).textContent = hint;
    });

    on(pane, "click", "[data-layer]", (e, b) => {
      mapView.tool = "layer";
      mapView.layer = b.dataset.layer;
      /* Cada pulsación de «Sala» empieza una sala nueva */
      if (b.dataset.layer === "rooms" && b.dataset.value === "1") mapView.roomId = nextRoomId(activeMap());
      mapView.layerValue = b.dataset.value === "1" ? 1 : b.dataset.value;
      mapView.pending = null;
      pressOnly(b);
      $("#mapHint", pane).textContent = {
        rough: "Pinta el terreno difícil: entrar en esas casillas cuesta el doble",
        rooms: roomHint(mapView.roomId),
        vis: b.dataset.value === "show" ? "Pinta lo que la party verá siempre" : "Pinta lo que la party no verá nunca, aunque lo tenga delante",
        zones: "Arrastra para quitar salas y zonas"
      }[mapView.layer] || "";
    });
    on(pane, "click", "[data-color]", (e, b) => {
      mapView.drawColor = b.dataset.color;
      pane.querySelectorAll("[data-color]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
    });
    on(pane, "click", "[data-draw]", async (e, b) => {
      if (b.dataset.draw === "erase") {
        if (mapView.tool === "drawErase") return $('[data-tool="draw"]', pane).click();
        mapView.tool = "drawErase";
        mapView.pending = null;
        pressOnly(b);
        $("#mapHint", pane).textContent = "Pulsa un trazo para borrarlo";
      } else if (await confirmBox("¿Borrar todos los dibujos de este mapa?", { okLabel: "Borrar" })) {
        op("drawing.clear", { mapId: activeMap().id });
      }
    });

    on(pane, "click", "[data-brush]", (e, b) => {
      mapView.tool = "cell";
      mapView.brush = b.dataset.brush;
      mapView.pending = null;
      pressOnly(b);
      $("#mapHint", pane).textContent = b.dataset.brush === "none"
        ? "Arrastra para dejar las casillas limpias"
        : "Arrastra para pintar casillas; cambia lo que la party alcanza a ver";
    });

    /* Plantillas: la forma y sus medidas. Solo se enseñan los campos que
       usa la forma elegida. */
    const shapeFields = kind => pane.querySelectorAll('[data-panel="areas"] [data-for]').forEach(f => f.classList.toggle("hidden", !f.dataset.for.split(" ").includes(kind)));
    shapeFields("circle");
    on(pane, "click", "[data-shape-color]", (e, b) => {
      shapeColor = b.dataset.shapeColor;
      pane.querySelectorAll("[data-shape-color]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
      refreshPending();
    });
    /* La plantilla que se va a colocar, con las medidas que haya escritas */
    const shapeFromForm = kind => {
      shapeSize = clamp(+$("#shapeSize", pane).value || 20, 5, 300);
      const width = clamp(+$("#shapeWidth", pane).value || 5, 5, 60);
      const coneAngle = clamp(+$("#shapeAngle", pane).value || 60, 10, 360);
      const inner = clamp(+$("#shapeInner", pane).value || 0, 0, shapeSize - 5);
      const name = $("#shapeLabel", pane).value.trim();
      const label = name || (kind === "poly" ? "" : kind === "line" || kind === "rect" ? `${shapeSize} × ${width} pies` : kind === "ring" ? `${inner}–${shapeSize} pies` : kind === "cone" && coneAngle !== 60 ? `${shapeSize} pies · ${coneAngle}°` : shapeSize + " pies");
      return { kind, size: shapeSize, width, coneAngle, inner, color: shapeColor, label, party: $("#shapeParty", pane).checked };
    };
    on(pane, "click", "[data-shape]", (e, b) => {
      const kind = b.dataset.shape;
      if (kind === "clear") return op("shape.clear", { mapId: activeMap().id });
      shapeFields(kind);
      mapView.tool = "shape";
      mapView.pending = { ...shapeFromForm(kind), angle: 0, x: 0, y: 0, points: [] };
      pressOnly(b);
      $("#mapHint", pane).textContent = kind === "poly"
        ? "Pulsa los vértices de la forma; doble clic, Intro o el primer punto para cerrarla. Esc la deja"
        : "Ajusta las medidas arriba si quieres; pulsa para colocar y arrastra para girar";
    });
    /* Cambiar una medida o el color cambia la plantilla que aún no se ha puesto */
    function refreshPending() {
      const pd = mapView && mapView.pending;
      if (!pd || pd.local || !["circle", "cone", "line", "square", "ring", "rect", "poly"].includes(pd.kind)) return;
      mapView.pending = { ...pd, ...shapeFromForm(pd.kind) };
      mapView.draw();
    }
    $('[data-panel="areas"]', pane).addEventListener("input", refreshPending);
    on(pane, "click", "[data-map]", (e, b) => mapAction(b.dataset.map));
    /* El ambiente, en directo: la party lo ve cambiar poco a poco */
    const setAtmos = patch => { const m = activeMap(); patchMap(m.id, { atmos: normalizeAtmos({ ...m.atmos, ...patch }) }); };
    on(pane, "click", "[data-aquick]", (e, b) => setAtmos(ATMOS_QUICK[+b.dataset.aquick][1]));
    $("#atmosBox", pane).addEventListener("change", e => { const k = e.target.dataset.atmos; if (k) setAtmos({ [k]: e.target.type === "range" ? +e.target.value : e.target.value }); });
    $("#mapPick", pane).addEventListener("change", e => patchSession({ activeMapId: e.target.value }));
    $("#ambientSlot", pane).replaceWith(ambientToggle("dm", true));
    const coordsEl = $("#coords", pane);
    let lastCoord = "";
    $("#canvas", pane).addEventListener("pointermove", e => {
      const p = mapView.toCell(e.clientX, e.clientY);
      if (!p) return;
      const txt = `${p.x}, ${p.y}`;
      if (txt !== lastCoord) { lastCoord = txt; coordsEl.textContent = txt; }
    });
  }

  const pick = $("#mapPick", pane);
  const pickHtml = doc().maps.map(m => `<option value="${m.id}" ${m.id === map.id ? "selected" : ""}>${esc(m.name)}</option>`).join("");
  paintHTML(pick, pickHtml);
  if (pick.value !== map.id) pick.value = map.id;
  if (tokenPop) requestAnimationFrame(placeTokenMenu);
  const roomCam = $("#roomCamBtn", pane);
  roomCam.setAttribute("aria-pressed", String(map.roomCamera));
  roomCam.classList.toggle("on", map.roomCamera);
  const at = normalizeAtmos(map.atmos);
  pane.querySelectorAll("[data-atmos]").forEach(x => { if (document.activeElement !== x) x.value = at[x.dataset.atmos]; });
  pane.querySelectorAll("[data-aquick]").forEach(b => { const q = ATMOS_QUICK[+b.dataset.aquick][1]; b.setAttribute("aria-pressed", String(Object.keys(q).every(k => at[k] === q[k]))); });
  mapView.set({ map, chars: chars(), session: session(), log: doc().log, you: null });
}

/* Ambientes de un toque para la partida */
const ATMOS_QUICK = [
  ["Día", { time: "day" }], ["Atardecer", { time: "dusk" }], ["Noche", { time: "night" }], ["Despejado", { weather: "clear" }],
  ["Lluvia", { weather: "rain" }], ["Tormenta", { weather: "storm" }], ["Niebla", { weather: "fog" }], ["Niebla espesa", { weather: "fogThick" }],
  ["Nieve", { weather: "snow" }], ["Incendio", { weather: "wildfire" }], ["Volcán", { weather: "volcano" }], ["Bajo tierra", { time: "underground" }]
];

/* La cara pequeña de alguien en una lista para elegir: la misma imagen que su
   tarjeta y su ficha del mapa (su retrato o la foto de serie de la criatura),
   y sus iniciales si no tiene */
function miniFace(c, size) {
  const box = `--tone:${esc(c.color)};width:${size}px;height:${size}px`;
  return c.avatarId
    ? `<img class="avatar" src="${imgURL(c.avatarId)}" alt="" style="${box}">`
    : `<span class="avatar" style="${box};font-size:${Math.round(size * 0.38)}px">${initials(c.name)}</span>`;
}

/* Poner una ficha en el tablero: al pulsar en una casilla vacía se ofrece a
   quien todavía no esté puesto en este mapa. */
function placeHere(x, y) {
  const map = activeMap();
  const out = chars().filter(c => c.mapId !== map.id || c.mx === null);
  if (!out.length) return toast("Ya están todos colocados en este mapa");
  const body = el(`<div class="pick-list">
    ${out.map(c => `<button class="pick" data-place="${c.id}">
      ${miniFace(c, 30)}
      <span><b>${esc(c.name)}</b><br><small>${esc(c.kind === "pc" ? [c.className, "nivel " + c.level].filter(Boolean).join(" · ") : c.sizeType || "criatura")}</small></span>
    </button>`).join("")}
    ${out.length > 1 ? '<button class="btn sm" data-place-all>Colocar aquí a todos los que faltan</button>' : ""}
  </div>`);
  const m = modal({ title: `Colocar en ${x}, ${y}`, body, actions: [{ label: "Cerrar" }] });
  on(body, "click", "[data-place]", (e, b) => { op("token.move", { id: b.dataset.place, x, y, mapId: map.id }); m.close(); });
  on(body, "click", "[data-place-all]", () => {
    op("token.moveMany", { moves: out.map((c, i) => ({ id: c.id, x: x + (i % 4), y: y + Math.floor(i / 4), mapId: map.id })) });
    m.close();
  });
}

/* Menú de una ficha del tablero */
/* El menú de una ficha del mapa: un globo pequeño encima de ella que la
   señala, con su vida y lo que se le puede hacer. Se cierra al pulsar fuera,
   con Esc, al mover o acercar el mapa, o al elegir algo. */
let tokenPop = null;
function closeTokenMenu() {
  if (!tokenPop) return;
  tokenPop.cleanup();
  tokenPop.node.remove();
  tokenPop = null;
}
function placeTokenMenu() {
  if (!tokenPop || !mapView) return;
  const at = mapView.tokenBox(tokenPop.id);
  if (!at) return closeTokenMenu();
  /* La vida y la CA de la cabecera, al día */
  const c = byId(tokenPop.id);
  if (c) {
    const small = tokenPop.node.querySelector(".tk-id small");
    if (small) small.innerHTML = `<span class="tnum">${c.hp}/${c.maxHp}</span>${hpExtra(c)} PV · CA <span class="tnum">${acOf(c)}</span>${c.tempAc ? ` <i class="ac-extra">${c.tempAc > 0 ? "+" : "−"}${Math.abs(c.tempAc)}</i>` : ""}`;
    const bar = tokenPop.node.querySelector(".tk-id .bar i");
    if (bar) { bar.style.width = pct(c) + "%"; bar.className = hpTone(pct(c)); }
    const acb = tokenPop.node.querySelector(".tk-ac b");
    if (acb && !(tokenPop.acLocal && Date.now() - tokenPop.acLocal.t < 1500)) acb.textContent = acOf(c);
    const hpb = tokenPop.node.querySelector(".tk-hp b");
    /* Si se acaba de pulsar, manda la cuenta del globo hasta que la partida la alcance */
    const L = tokenPop.hpLocal && Date.now() - tokenPop.hpLocal.t < 1500 ? tokenPop.hpLocal : null;
    if (hpb && !L) { hpb.textContent = c.hp + (c.tempHp || 0); hpb.classList.toggle("over", c.tempHp > 0); }
  }
  const n = tokenPop.node, w = n.offsetWidth, h = n.offsetHeight, gap = 10, pad = 8;
  const minX = Math.max(pad, at.board.left + pad), maxX = Math.min(innerWidth - pad, at.board.right - pad);
  const left = clamp(at.x - w / 2, minX, Math.max(minX, maxX - w));
  /* Encima si cabe en el tablero; si no, debajo; y si no cabe en ninguno,
     donde haya más sitio, sin salirse de la pantalla */
  const roomAbove = at.y - at.r - gap - Math.max(pad, at.board.top + pad);
  const roomBelow = Math.min(innerHeight, at.board.bottom) - pad - (at.y + at.r + gap);
  const above = roomAbove >= h || (roomBelow < h && roomAbove > roomBelow);
  const top = above ? Math.max(pad, at.y - at.r - gap - h) : Math.min(at.y + at.r + gap, innerHeight - h - pad);
  n.classList.toggle("below", !above);
  n.style.left = left + "px";
  n.style.top = top + "px";
  n.style.setProperty("--arrow", clamp(at.x - left, 16, w - 16) + "px");
}
function tokenMenu(id) {
  closeTokenMenu();
  const c = byId(id);
  if (!c || !mapView.tokenBox(id)) return;
  const p = pct(c);
  const monster = c.kind === "monster";
  const item = (tk, ico, label, tone = "") =>
    `<button class="tk-item ${tone}" data-tk="${tk}" role="menuitem">${icon(ico, 16)}<span>${label}</span></button>`;
  const node = el(`<div class="token-pop" role="menu" aria-label="${esc(c.name)}" style="--tone:${esc(c.color)}">
    <div class="tk-head">
      ${c.avatarId ? `<img class="avatar" src="${imgURL(c.avatarId)}" alt="">` : `<div class="avatar">${initials(c.name)}</div>`}
      <div class="tk-id">
        <b>${esc(c.name)}</b>
        <small><span class="tnum">${c.hp}/${c.maxHp}</span>${hpExtra(c)} PV · CA <span class="tnum">${acOf(c)}</span>${c.tempAc ? ` <i class="ac-extra">${c.tempAc > 0 ? "+" : "−"}${Math.abs(c.tempAc)}</i>` : ""}</small>
        ${hpBar(c.id, p)}
      </div>
    </div>
    <div class="tk-quick">
      <div class="tk-hp" title="Vida: cada toque resta o suma 1. Por encima del máximo, el + da vida temporal; el − gasta antes la temporal">
        <span>PV</span>
        <button type="button" class="btn sm bad" data-tkq="dmg" aria-label="Restar 1 de vida">−</button>
        <b class="tnum ${c.tempHp > 0 ? "over" : ""}">${c.hp + (c.tempHp || 0)}</b>
        <button type="button" class="btn sm good" data-tkq="heal" aria-label="Sumar 1 de vida">+</button>
      </div>
      <div class="tk-ac" title="CA temporal: Escudo, cobertura…">
        <span>CA</span>
        <button type="button" class="btn sm" data-tkq="acDown" aria-label="Bajar la CA temporal">−</button>
        <b class="tnum">${acOf(c)}</b>
        <button type="button" class="btn sm" data-tkq="acUp" aria-label="Subir la CA temporal">+</button>
      </div>
    </div>
    <div class="tk-list">
      ${item("target", "target", targetId === id ? "Dejar de apuntarle" : "Apuntar con los ataques")}
      ${item("attack", "sword", "Atacar con " + esc(c.name))}
      ${item("focus", "tv", "Centrar la cámara de la party aquí")}
      ${item("conditions", "sparkle", "Estados")}
      ${item("edit", "pencil", "Abrir la ficha")}
      ${monster ? item("hide", c.hidden ? "eye" : "eyeOff", c.hidden ? "Enseñar a la party" : "Ocultar a la party") : ""}
      ${item("off", "close", "Sacar del mapa", "danger")}
    </div>
  </div>`);
  overlayHost().appendChild(node);

  const outside = e => { if (!node.contains(e.target)) closeTokenMenu(); };
  const keys = e => { if (e.key === "Escape") { e.stopPropagation(); closeTokenMenu(); } };
  const canvas = $("#canvas");
  const away = () => closeTokenMenu();
  /* El clic que lo abre todavía está en curso: se escucha desde el siguiente */
  setTimeout(() => { if (tokenPop && tokenPop.node === node) document.addEventListener("pointerdown", outside, true); }, 0);
  document.addEventListener("keydown", keys, true);
  window.addEventListener("resize", away);
  if (canvas) canvas.addEventListener("wheel", away, { passive: true });
  tokenPop = { id, node, cleanup: () => {
    document.removeEventListener("pointerdown", outside, true);
    document.removeEventListener("keydown", keys, true);
    window.removeEventListener("resize", away);
    if (canvas) canvas.removeEventListener("wheel", away);
  } };
  placeTokenMenu();
  const first = node.querySelector(".tk-item");
  if (first) first.focus({ preventScroll: true });

  /* Vida y CA al momento, sin cerrar el globo, de uno en uno como la CA:
     para encajar tres golpes seguidos o el Escudo de un mago */
  on(node, "click", "[data-tkq]", (e, b) => {
    const now = byId(id);
    if (!now) return;
    const what = b.dataset.tkq;
    /* La vida del globo es la total (vida + temporal), como la CA: el +
       cura hasta el máximo y, ya lleno, suma vida temporal; el − es daño, que
       gasta antes la temporal y luego la vida. Mientras se pulsa, el globo
       lleva su propia cuenta (la partida tarda un instante en contestar) */
    if (what === "dmg" || what === "heal") {
      const L = tokenPop.hpLocal && Date.now() - tokenPop.hpLocal.t < 1500 ? tokenPop.hpLocal : { hp: now.hp, temp: now.tempHp || 0 };
      if (what === "dmg") {
        if (L.hp + L.temp <= 0) return;
        op("hp.apply", { id, damage: 1 });
        if (L.temp > 0) L.temp--; else L.hp--;
      } else if (L.hp < now.maxHp) { op("hp.apply", { id, heal: 1 }); L.hp++; }
      else { if (L.temp >= 999) return; L.temp++; patchChar(id, { tempHp: L.temp }); }
      tokenPop.hpLocal = { ...L, t: Date.now() };
      const shown = node.querySelector(".tk-hp b");
      shown.textContent = L.hp + L.temp;
      shown.classList.toggle("over", L.temp > 0);
      return;
    }
    /* Igual que la vida: el globo lleva la cuenta mientras se pulsa seguido */
    const base = tokenPop.acLocal && Date.now() - tokenPop.acLocal.t < 1500 ? tokenPop.acLocal.v : (now.tempAc || 0);
    const next = Math.max(-20, Math.min(30, base + (what === "acUp" ? 1 : -1)));
    tokenPop.acLocal = { v: next, t: Date.now() };
    patchChar(id, { tempAc: next });
    node.querySelector(".tk-ac b").textContent = (now.ac || 0) + next;
  });
  on(node, "click", "[data-tk]", (e, b) => {
    const what = b.dataset.tk;
    closeTokenMenu();
    if (what === "target") { targetId = targetId === id ? null : id; mapView.target = targetId; syncAim(); return render(); }
    if (what === "attack") return attack(c);
    if (what === "focus") { patchSession({ focusId: id }); return toast("La cámara sigue a " + c.name); }
    if (what === "conditions") return openConditions(c);
    if (what === "edit") return c.kind === "monster" ? openMonsterInstance(c) : openCharEditor(c, {});
    if (what === "hide") return patchChar(c.id, { hidden: !c.hidden });
    if (what === "off") return patchChar(c.id, { mapId: "", mx: null, my: null });
  });
}

/* ---------- Notas clavadas y accesos ---------- */
/* Un sonido del mapa: qué archivo, cómo se oye y hasta dónde */
const SOUND_MODES_UI = [["point", "Desde este punto"], ["room", "En toda la sala"], ["map", "En todo el mapa (música)"]];
function editSound(seed) {
  const map = activeMap();
  const existing = (map.sounds || []).find(s => s.x === seed.x && s.y === seed.y);
  const snd = normalizeSound(existing || { ...seed, radius: 6 });
  let audioId = snd.audioId, fileName = snd.fileName, lib = snd.lib;
  const libName = id => (libSound(id) || {}).name || "";
  const srcName = () => lib ? `${libName(lib)} · biblioteca` : fileName || (audioId ? "Audio subido" : "Sin audio todavía");
  const inRoom = Object.prototype.hasOwnProperty.call(map.rooms || {}, seed.x + "," + seed.y);
  const body = el(`<div class="sound-edit">
    <label class="field"><span>Nombre</span><input name="name" value="${esc(snd.name)}" placeholder="Hoguera, río, taberna…"></label>
    <div class="sound-file">
      <button type="button" class="btn sm" data-sf="pick">${withIcon("upload", "Elegir audio", 15)}</button>
      <span class="sound-file-name" id="sfName">${esc(srcName())}</span>
      <button type="button" class="icon-btn" data-sf="play" title="Escuchar" aria-label="Escuchar" ${audioId || lib ? "" : "disabled"}>${icon("play")}</button>
      <input type="file" id="sfFile" accept="audio/*" hidden>
    </div>
    <p class="prose small-note">MP3, OGG, WAV o M4A, hasta 15 MB. Mejor un bucle que empiece y acabe igual: sonará sin cortes.</p>
    <details class="sound-lib" ${!audioId ? "open" : ""}>
      <summary>${icon("music", 15)}<span>Biblioteca de Mesa</span><small class="tnum">${SOUND_LIBRARY.length}</small></summary>
      <div class="lib-cats" role="tablist">${SOUND_CATS.map(([k, l], i) => `<button type="button" role="tab" data-lcat="${k}" aria-selected="${i === 0}">${l}</button>`).join("")}</div>
      <div class="lib-list"></div>
      <p class="prose small-note" id="libNote"></p>
    </details>
    <div class="cols2">
      <label class="field"><span>Cómo se oye</span><select name="mode">
        ${SOUND_MODES_UI.map(([k, l]) => `<option value="${k}" ${k === snd.mode ? "selected" : ""}>${l}</option>`).join("")}
      </select></label>
      <label class="field"><span>Volumen</span><input name="volume" type="range" min="0" max="100" value="${Math.round(snd.volume * 100)}"></label>
    </div>
    <div class="sound-point">
      <label class="field"><span>Alcance (casillas)</span><input name="radius" type="number" min="1" max="60" value="${snd.radius}"></label>
      <label class="check"><input type="checkbox" name="falloff" ${snd.falloff ? "checked" : ""}> Más fuerte a medida que se acercan</label>
      <label class="check"><input type="checkbox" name="walls" ${snd.walls ? "checked" : ""}> Las paredes lo tapan: detrás de un muro o una puerta cerrada apenas se oye</label>
    </div>
    <p class="prose small-note sound-room-note">${inRoom ? "Suena igual en toda la sala de esta casilla, y fuera de ella no se oye." : "Esta casilla no está en ninguna sala: márcala con la herramienta «Sala» para que suene en toda ella."}</p>
    <label class="check"><input type="checkbox" name="on" ${snd.on ? "checked" : ""}> Sonando</label>
  </div>`);
  const paintMode = () => {
    const mode = body.querySelector('[name="mode"]').value;
    body.querySelector(".sound-point").classList.toggle("hidden", mode !== "point");
    body.querySelector(".sound-room-note").classList.toggle("hidden", mode !== "room");
  };
  body.querySelector('[name="mode"]').addEventListener("change", paintMode);
  paintMode();

  /* La biblioteca: por categorías, con escucha y «Usar» */
  let cat = (lib && (libSound(lib) || {}).cat) || SOUND_CATS[0][0];
  let hearing = "";
  const paintLib = () => {
    body.querySelectorAll("[data-lcat]").forEach(b => b.setAttribute("aria-selected", String(b.dataset.lcat === cat)));
    body.querySelector("#libNote").textContent = cat === "clasica"
      ? "Grabaciones históricas de otros intérpretes, de dominio público. Los detalles están en LICENCIA-CLASICA.txt."
      : "Sonidos y música hechos para Mesa: se pueden usar sin pedir permiso a nadie.";
    body.querySelector(".lib-list").innerHTML = SOUND_LIBRARY.filter(x => x.cat === cat).map(x => `<div class="lib-item ${x.id === lib ? "on" : ""}">
        <button type="button" class="icon-btn" data-lplay="${x.id}" aria-pressed="${x.id === hearing}" title="Escuchar o parar" aria-label="Escuchar o parar">${icon("play", 15)}</button>
        <span class="lib-name"><b>${esc(x.name)}</b><small class="tnum">${Math.round(x.len)} s</small></span>
        <button type="button" class="btn sm ${x.id === lib ? "primary" : ""}" data-luse="${x.id}">${x.id === lib ? "Elegido" : "Usar"}</button>
      </div>`).join("");
  };
  paintLib();
  on(body, "click", "[data-lcat]", (e, b) => { cat = b.dataset.lcat; paintLib(); });
  /* Escuchar y, pulsando otra vez, parar */
  on(body, "click", "[data-lplay]", (e, b) => {
    body.querySelectorAll("[data-lplay]").forEach(x => x.setAttribute("aria-pressed", "false"));
    if (hearing === b.dataset.lplay) { stopPreview(); hearing = ""; return; }
    const vol = +body.querySelector('[name="volume"]').value / 100;
    if (previewSound({ lib: b.dataset.lplay }, vol)) { hearing = b.dataset.lplay; b.setAttribute("aria-pressed", "true"); }
  });
  on(body, "click", "[data-luse]", (e, b) => {
    const it = libSound(b.dataset.luse);
    const nameBox = body.querySelector('[name="name"]');
    if (!nameBox.value.trim() || nameBox.value === libName(lib)) nameBox.value = it.name;
    lib = it.id; audioId = ""; fileName = "";
    /* Lo que suele ir bien con ese sonido; el DM lo cambia si quiere */
    body.querySelector('[name="mode"]').value = it.mode;
    body.querySelector('[name="radius"]').value = it.radius;
    body.querySelector('[name="volume"]').value = Math.round(it.volume * 100);
    paintMode();
    body.querySelector("#sfName").textContent = srcName();
    playBtn.disabled = false;
    paintLib();
  });
  const file = body.querySelector("#sfFile");
  const playBtn = body.querySelector('[data-sf="play"]');
  on(body, "click", "[data-sf]", (e, b) => {
    if (b.dataset.sf === "pick") return file.click();
    const vol = +body.querySelector('[name="volume"]').value / 100;
    hearing = "";
    body.querySelectorAll("[data-lplay]").forEach(x => x.setAttribute("aria-pressed", "false"));
    const a = previewSound({ audioId, lib }, vol);
    if (a) toast("Sonando de prueba. Se para al cerrar la ventana");
  });
  file.addEventListener("change", async () => {
    const f = file.files[0];
    if (!f) return;
    if (f.size > 15 * 1024 * 1024) return toast("Ese audio pasa de 15 MB. Prueba con un MP3 u OGG más corto", "bad");
    try {
      body.querySelector("#sfName").textContent = "Subiendo…";
      audioId = await uploadImage(f);
      fileName = f.name;
      lib = "";
      paintLib();
      body.querySelector("#sfName").textContent = f.name;
      playBtn.disabled = false;
      if (!body.querySelector('[name="name"]').value) body.querySelector('[name="name"]').value = f.name.replace(/\.[a-z0-9]+$/i, "");
    } catch (err) { body.querySelector("#sfName").textContent = fileName || "Sin audio todavía"; toast(err.message, "bad"); }
  });
  modal({
    title: existing ? "Sonido del mapa" : "Poner un sonido",
    body,
    onClose: stopPreview,
    actions: [
      ...(existing ? [{ label: "Quitar", tone: "danger", run: () => { stopPreview(); op("sound.set", { mapId: map.id, sound: snd, remove: true }); } }] : []),
      { label: "Cancelar", run: stopPreview },
      { label: "Guardar", tone: "primary", run: host => {
        stopPreview();
        const v = n => host.querySelector(`[name="${n}"]`);
        if (!audioId && !lib) { toast("Elige un audio tuyo o uno de la biblioteca", "bad"); return false; }
        op("sound.set", { mapId: map.id, sound: { ...snd, audioId, fileName, lib,
          name: v("name").value.trim(), mode: v("mode").value, volume: +v("volume").value / 100,
          radius: +v("radius").value || 6, falloff: v("falloff").checked, walls: v("walls").checked, on: v("on").checked } });
      } }
    ]
  });
}

function editPin(seed) {
  const map = activeMap();
  const existing = (map.pins || []).find(p => p.x === seed.x && p.y === seed.y);
  const pin = normalizePin(existing || seed);
  const body = el(`<div>
    <label class="field"><span>Nota</span><textarea name="text" placeholder="Trampa de dardos: CD 13 de Destreza">${esc(pin.text)}</textarea></label>
    <div class="cols2">
      <label class="field"><span>Qué es</span><select name="kind">
        ${PIN_KINDS.map(([k, l]) => `<option value="${k}" ${k === pin.kind ? "selected" : ""}>${l}</option>`).join("")}
      </select></label>
      <label class="check" style="align-self:end"><input type="checkbox" name="party" ${pin.party ? "checked" : ""}> También la ve la party</label>
    </div>
    <p class="prose" style="font-size:12px">Cuando un personaje pise esta casilla te saltará el aviso con la nota, la vea la party o no.</p>
  </div>`);
  modal({
    title: existing ? "Nota del mapa" : "Clavar una nota",
    body,
    actions: [
      ...(existing ? [{ label: "Quitar", tone: "danger", run: () => op("pin.set", { mapId: map.id, pin, remove: true }) }] : []),
      { label: "Cancelar" },
      { label: "Guardar", tone: "primary", run: host => {
        const v = n => host.querySelector(`[name="${n}"]`);
        op("pin.set", { mapId: map.id, pin: { ...pin, text: v("text").value, kind: v("kind").value, party: v("party").checked } });
      } }
    ]
  });
}

/* Accesos: a otro mapa o a otro punto del mismo (un pasadizo, una
   trampilla, un círculo de teletransporte). Al pisarlo puede preguntar quién
   cruza, llevar solo a quien lo pisa o no hacer nada (solo marca). */
let arrivalFor = null;     // acceso a medio editar mientras se elige la llegada en el mapa
function editPortal(seed) {
  const map = activeMap();
  if (arrivalFor) {
    const draft = { ...arrivalFor, toX: seed.x, toY: seed.y };
    arrivalFor = null;
    $("#mapHint") && ($("#mapHint").textContent = "");
    return editPortal({ draft });
  }
  const existing = seed.draft ? null : (map.portals || []).find(p => p.x === seed.x && p.y === seed.y);
  const portal = normalizePortal(seed.draft || existing || { ...seed, toMap: map.id });
  const isNew = !existing && !(seed.draft && (map.portals || []).some(p => p.id === seed.draft.id));
  const mode = !portal.auto ? "none" : portal.ask ? "ask" : "one";
  const body = el(`<div>
    <div class="cols2">
      <label class="field"><span>Nombre</span><input name="label" value="${esc(portal.label)}"></label>
      <label class="field"><span>Lleva a</span><select name="toMap">
        <option value="${map.id}" ${!portal.toMap || portal.toMap === map.id ? "selected" : ""}>Este mismo mapa</option>
        ${doc().maps.filter(m => m.id !== map.id).map(m => `<option value="${m.id}" ${m.id === portal.toMap ? "selected" : ""}>${esc(m.name)}</option>`).join("")}
      </select></label>
      <label class="field"><span>Casilla de llegada X</span><input name="toX" type="number" min="0" value="${portal.toX ?? ""}" placeholder="misma"></label>
      <label class="field"><span>Casilla de llegada Y</span><input name="toY" type="number" min="0" value="${portal.toY ?? ""}" placeholder="misma"></label>
    </div>
    <button type="button" class="btn sm" data-pick-arrival>${withIcon("target", "Marcar la llegada en el mapa", 15)}</button>
    <label class="field" style="margin-top:12px"><span>Al pisarlo</span><select name="mode">
      <option value="ask" ${mode === "ask" ? "selected" : ""}>Preguntar quién cruza (puede ir la party entera)</option>
      <option value="one" ${mode === "one" ? "selected" : ""}>Cruza solo quien lo pisa</option>
      <option value="none" ${mode === "none" ? "selected" : ""}>Nada: solo lo marca</option>
    </select></label>
    <p class="prose small"><span>Si lleva a otro mapa, la mesa cambia de plano con quien cruce.</span></p>
  </div>`);
  const pickBtn = body.querySelector("[data-pick-arrival]");
  const syncPick = () => { pickBtn.disabled = body.querySelector('[name="toMap"]').value !== map.id; };
  body.querySelector('[name="toMap"]').addEventListener("change", syncPick);
  syncPick();
  const read = host => {
    const v = n => host.querySelector(`[name="${n}"]`);
    const m = v("mode").value;
    return {
      ...portal, label: v("label").value || "Escalera", toMap: v("toMap").value,
      toX: v("toX").value === "" ? null : +v("toX").value,
      toY: v("toY").value === "" ? null : +v("toY").value,
      auto: m !== "none", ask: m === "ask"
    };
  };
  const win = modal({
    title: isNew ? "Nuevo acceso" : "Acceso",
    body,
    actions: [
      ...(!isNew ? [{ label: "Quitar", tone: "danger", run: () => op("portal.set", { mapId: map.id, portal, remove: true }) }] : []),
      { label: "Cancelar" },
      { label: "Guardar", tone: "primary", run: host => {
        const out = read(host);
        if (out.toMap === map.id && (out.toX === null || out.toY === null || (out.toX === out.x && out.toY === out.y))) {
          toast("Marca a qué casilla de este mapa lleva", "bad");
          return false;
        }
        op("portal.set", { mapId: map.id, portal: out });
      } }
    ]
  });
  pickBtn.addEventListener("click", () => {
    arrivalFor = read(body);
    win.close();
    const h = $("#mapHint");
    if (h) h.textContent = "Pulsa la casilla de llegada";
    toast("Pulsa en el mapa la casilla de llegada");
  });
}

const roomHint = id => `Sala ${id}: pinta a trazos, todo es la misma sala. Empieza dentro de otra para seguirla, o pulsa «Sala» otra vez para una nueva`;

/* En Jugar, las puertas solo se abren y se cierran: ponerlas es de Editar */
const isDoor = t => t === "door" || t === "doorOpen";
const noDoor = () => { const h = $("#mapHint"); if (h) h.textContent = "Ahí no hay ninguna puerta. Para poner una, pasa a Editar"; };
function paintEdges(keys, tool) {
  const map = activeMap();
  if (tool === "door" && mapMode === "jugar" && !isDoor(map.edges[keys[0]])) return noDoor();
  /* Una puerta solo se abre y se cierra; se quita con Borrar. Varias de un
     trazo se ponen cerradas */
  const value = key => (tool === "erase" ? null : tool === "door" && keys.length === 1 && map.edges[key] === "door" ? "doorOpen" : tool);
  op("map.edges", { mapId: map.id, patch: Object.fromEntries(keys.map(k => [k, value(k)])) });
}

/* La cinta del mapa se pliega para dejar la vista limpia; cada aparato recuerda
   cómo la dejó. Sin haberla tocado, en un móvil empieza plegada. */
function ribbonFolded(set) {
  try {
    if (set !== undefined) localStorage.setItem("mesa.mapribbon.folded", set ? "1" : "0");
    const v = localStorage.getItem("mesa.mapribbon.folded");
    return v === null ? innerWidth <= 700 || innerHeight <= 560 : v === "1";
  } catch { return false; }
}
function mapAction(what) {
  const map = activeMap();
  if (what === "zoomIn") return mapView.zoomBy(1.25);
  if (what === "zoomOut") return mapView.zoomBy(1 / 1.25);
  if (what === "fit") return mapView.fitZoom();
  if (what === "forgetFoes") { op("foes.forget"); return toast("La party olvida las criaturas que no tiene a la vista"); }
  if (what === "settings") return openMapSettings(map);
  if (what === "forge") return openMapForge(map);
  if (what === "roomCam") {
    const on = !map.roomCamera;
    patchMap(map.id, { roomCamera: on });
    const rooms = Object.keys(map.rooms || {}).length;
    return toast(on ? (rooms ? "La cámara de la party encuadrará cada sala al entrar"
      : "Activado. Marca las salas con la herramienta «Sala» para que se encuadren") : "La cámara de la party ya no encuadra las salas");
  }
}

/* La forja de mapas: dibujar el plano aquí mismo. Al usarlo, la imagen pasa
   a ser el fondo con la cuadrícula ya encajada, y sus paredes y puertas
   sustituyen a los muros del mapa. El proyecto se guarda en el mapa (solo
   lo ve el DM) para poder seguir editándolo. */
export async function openMapForge(map = activeMap()) {
  const { openForja } = await import("./forja.js").catch(() => ({}));
  if (!openForja) return toast("No se ha podido abrir la forja. Prueba otra vez.", "bad");
  openForja({
    design: map.design || null, draftId: map.id, title: map.name,
    cols: map.cols, rows: map.rows, upload: uploadImage,
    onUse: async (design, res) => {
      const imageId = await uploadImage(res.blob);
      const cells = { ...map.cells };
      for (const k of Object.keys(cells)) if (cells[k] === "lit") delete cells[k];
      patchMap(map.id, {
        imageId, imageW: res.width, imageH: res.height, cols: design.cols, rows: design.rows, lockRatio: true,
        imgGrid: { x: 0, y: 0, w: res.ppc, h: res.ppc }, walls: res.walls, edges: {},
        cells: { ...cells, ...res.cells }, explored: [], design, fx: res.fx || [], ...(res.atmos ? { atmos: res.atmos } : {})
      });
      toast(`Plano listo: ${res.walls.filter(w => w.type === "wall").length} tramos de pared y ${res.walls.filter(w => w.type !== "wall").length} puertas y ventanas`, "good");
    }
  });
}

function openMapSettings(map) {
  const body = el(`<div>
    <div class="cols2">
      <label class="field"><span>Nombre</span><input name="name" value="${esc(map.name)}"></label>
      <label class="field"><span>Radio de visión (casillas)</span><input name="radius" type="number" min="1" max="40" value="${map.radius}"></label>
      <label class="field"><span>Columnas</span><input name="cols" type="number" min="5" max="${MAX_COLS}" value="${map.cols}"></label>
      <label class="field"><span>Filas</span><input name="rows" type="number" min="5" max="${MAX_ROWS}" value="${map.rows}"></label>
    </div>
    <div class="row" style="margin-bottom:12px">
      <button type="button" class="btn sm" id="forgeBtn">${withIcon("map", "Forja de mapas", 15)}</button>
      <button type="button" class="btn sm" id="imgBtn">Imagen de fondo</button>
      <button type="button" class="btn sm" id="fitGrid">Encajar cuadrícula con el plano</button>
      <button type="button" class="btn sm" id="fitWalls">Muros y puertas del plano</button>
    </div>
    <fieldset>
      <legend>Lo aprendido para proponer muros</legend>
      <p class="hint" id="learnedInfo" style="margin:0 0 10px">…</p>
      <div class="row">
        <button type="button" class="btn sm" id="teachWalls" title="Cuando los muros de este plano estén bien puestos, la propuesta aprende de ellos para los próximos planos">Enseñar con este plano</button>
        <button type="button" class="btn sm" id="exportWalls" title="Un archivo con los planos enseñados, para otra instalación o una versión nueva">Exportar</button>
        <button type="button" class="btn sm" id="importWalls" title="Aprender de un archivo exportado desde Mesa">Importar</button>
        <button type="button" class="btn sm" id="forgetWalls">Olvidar lo aprendido</button>
        <input type="file" id="importFile" accept=".json,application/json" hidden>
      </div>
    </fieldset>
    <div class="row" style="margin-bottom:12px">
      <input type="file" id="imgFile" accept="image/*" hidden>
    </div>
    <fieldset>
      <legend>Qué ve la party</legend>
      <label class="check"><input type="checkbox" name="show" ${session().showMapToParty ? "checked" : ""}> Enseñar este mapa en la pantalla de la party</label>
      <label class="check" style="margin-top:8px"><input type="checkbox" name="reveal" ${session().revealAll ? "checked" : ""}> Revelar el mapa entero</label>
      <label class="check" style="margin-top:8px"><input type="checkbox" name="remember" ${map.remember ? "checked" : ""}> Recordar lo explorado</label>
      <label class="check" style="margin-top:8px"><input type="checkbox" name="grid" ${map.grid ? "checked" : ""}> Dibujar la cuadrícula</label>
      <label class="check" style="margin-top:8px"><input type="checkbox" name="move" ${session().allowPlayerMove ? "checked" : ""}> Dejar que cada jugador mueva su ficha</label>
      <label class="check" style="margin-top:8px"><input type="checkbox" name="draw" ${session().allowPlayerDraw !== false ? "checked" : ""}> Dejar que los jugadores dibujen en el mapa</label>
      <label class="check" style="margin-top:8px"><input type="checkbox" name="walls" ${session().showWallsToParty !== false ? "checked" : ""}> Enseñar los muros y las puertas a la party</label>
      <label class="check" style="margin-top:8px"><input type="checkbox" name="dark" ${map.dark ? "checked" : ""}> Mapa a oscuras (solo se ve con antorchas o visión en la oscuridad)</label>
      <label class="check" style="margin-top:8px"><input type="checkbox" name="animate" ${map.animate !== false ? "checked" : ""}> ${(map.fx || []).length ? "Animar el plano: agua, marea, fuego, niebla y humo. Solo se ve; no cambia las reglas" : "Animar el plano (el agua, el fuego y la niebla los pone la forja de mapas). Solo se ve; no cambia las reglas"}</label>
      <label class="check" style="margin-top:8px"><input type="checkbox" name="playerZoom" ${map.playerZoom ? "checked" : ""}> Dejar que los jugadores se acerquen y alejen</label>
      <label class="check" style="margin-top:8px"><input type="checkbox" name="range" ${session().showMoveRange !== false ? "checked" : ""}> Pintar el alcance al arrastrar una ficha</label>
      <label class="check" style="margin-top:8px"><input type="checkbox" name="aims" ${session().showAims !== false ? "checked" : ""}> Enseñar a la party a quién se apunta al atacar (tú lo ves siempre)</label>
      <label class="check" style="margin-top:8px"><input type="checkbox" name="foehp" ${session().showFoeHP ? "checked" : ""}> Enseñar a la party cuánta vida les queda a los enemigos</label>
      <div class="cols2" style="margin-top:12px">
        <label class="field"><span>Cámara</span>
          <select name="camera">
            <option value="full" ${map.camera === "full" ? "selected" : ""}>Todo el mapa</option>
            <option value="follow" ${map.camera === "follow" ? "selected" : ""}>Centrada en el personaje</option>
          </select></label>
        <label class="check" style="grid-column:1 / -1"><input type="checkbox" name="roomCamera" ${map.roomCamera ? "checked" : ""}> Encuadrar cada sala marcada cuando la party entre en ella (al salir, vuelve esta cámara)</label>
        <label class="field"><span>Casillas a lo ancho al seguir</span>
          <input name="followSpan" type="number" min="4" max="60" value="${map.followSpan}"></label>
        <label class="field"><span>Pies por casilla</span>
          <input name="feet" type="number" min="1" max="100" value="${map.feet}"></label>
        <label class="field"><span>Diagonales</span>
          <select name="diagonals">
            <option value="5e" ${map.diagonals !== "alt" ? "selected" : ""}>Cada una, 5 pies</option>
            <option value="alt" ${map.diagonals === "alt" ? "selected" : ""}>Variante 5-10-5</option>
          </select></label>
      </div>
    </fieldset>
    <div class="row">
      <button type="button" class="btn sm" id="resetFog">Restablecer niebla</button>
      <button type="button" class="btn sm" id="clearWalls">Vaciar muros</button>
      <button type="button" class="btn sm" id="clearCells">Quitar niebla y oscuridad</button>
      <button type="button" class="btn sm" id="frameWalls">Cerrar contorno</button>
    </div>
    <div class="row" style="margin-top:10px">
      <button type="button" class="btn sm" id="newMap">Mapa nuevo</button>
      <button type="button" class="btn sm danger" id="dropMap">Borrar este mapa</button>
    </div>
  </div>`);

  const file = body.querySelector("#imgFile");
  /* Si se encaja la cuadrícula con este formulario abierto, que «Guardar» no
     devuelva las columnas y filas de antes */
  const onApply = ({ cols, rows }) => {
    body.querySelector('[name="cols"]').value = cols;
    body.querySelector('[name="rows"]').value = rows;
  };
  body.querySelector("#imgBtn").addEventListener("click", () => file.click());
  body.querySelector("#forgeBtn").addEventListener("click", () => { win.close(); openMapForge(map); });
  file.addEventListener("change", async () => {
    if (!file.files[0]) return;
    try {
      const { blob, w, h } = await shrinkImage(file.files[0], 2200);
      const imageId = await uploadImage(blob);
      const cols = map.cols, rows = clamp(Math.round(cols / (w / h)), 5, MAX_ROWS);
      patchMap(map.id, { imageId, imageW: w, imageH: h, rows, imgGrid: null, fx: [] });
      onApply({ cols, rows });
      toast("Plano cargado", "good");
      /* Plano nuevo: se busca su cuadrícula y se enseña para confirmarla */
      openGridFit({ ...map, imageId, imageW: w, imageH: h, imgGrid: null }, { onApply, walls: true });
    } catch (err) { toast(err.message, "bad"); }
  });
  body.querySelector("#fitGrid").addEventListener("click", () => openGridFit(activeMap(), { onApply }));
  body.querySelector("#fitWalls").addEventListener("click", () => openWallFit(activeMap()));
  const learnedInfo = async () => {
    const n = await learnedCount().catch(() => 0);
    const info = body.querySelector("#learnedInfo");
    if (info) info.textContent = n
      ? `Ha aprendido de ${n} ${n === 1 ? "plano enseñado" : "planos enseñados"}. Exporta para llevártelo a otra instalación o a una versión nueva.`
      : "Todavía no se ha enseñado con ningún plano. Cuando los muros de un plano estén bien, «Enseñar con este plano».";
  };
  learnedInfo();
  body.querySelector("#teachWalls").addEventListener("click", async () => { await teachFromMap(activeMap()); learnedInfo(); });
  body.querySelector("#exportWalls").addEventListener("click", () => exportLearned());
  const importFile = body.querySelector("#importFile");
  body.querySelector("#importWalls").addEventListener("click", () => importFile.click());
  importFile.addEventListener("change", async () => {
    if (!importFile.files[0]) return;
    await importLearned(importFile.files[0]);
    importFile.value = "";
    learnedInfo();
  });
  body.querySelector("#forgetWalls").addEventListener("click", async () => {
    const n = await learnedCount();
    if (!n) return toast("Todavía no ha aprendido de ningún plano");
    if (await confirmBox(`¿Olvidar lo aprendido de ${n} ${n === 1 ? "plano" : "planos"}? La propuesta de muros vuelve a la de serie. Si quieres conservarlo, exporta antes.`, { okLabel: "Olvidar" })) {
      await forgetLearned();
      learnedInfo();
    }
  });
  body.querySelector("#resetFog").addEventListener("click", () => patchMap(map.id, { explored: [] }));
  body.querySelector("#clearWalls").addEventListener("click", () => patchMap(map.id, { edges: {}, walls: [] }));
  body.querySelector("#clearCells").addEventListener("click", () => patchMap(map.id, { cells: {} }));
  body.querySelector("#frameWalls").addEventListener("click", () => {
    const edges = { ...map.edges };
    for (let x = 0; x < map.cols; x++) { edges[`${x},0,h`] = "wall"; edges[`${x},${map.rows},h`] = "wall"; }
    for (let y = 0; y < map.rows; y++) { edges[`0,${y},v`] = "wall"; edges[`${map.cols},${y},v`] = "wall"; }
    patchMap(map.id, { edges });
  });
  /* Mapa nuevo: esta ventana es la del mapa de antes, así que se cierra y se
     abren los ajustes del nuevo. Si no, la imagen de fondo (y «Guardar») iban
     a parar al mapa en el que estabas. */
  body.querySelector("#newMap").addEventListener("click", () => {
    const fresh = normalizeMap({ name: "Mapa " + (doc().maps.length + 1) });
    op("map.add", { map: fresh });
    win.close();
    toast("Mapa creado", "good");
    let tries = 0;
    const open = () => {
      const made = doc().maps.find(m => m.id === fresh.id);
      if (made) return openMapSettings(made);
      if (++tries < 20) setTimeout(open, 100);
    };
    setTimeout(open, 100);
  });
  body.querySelector("#dropMap").addEventListener("click", async () => {
    if (await confirmBox("¿Borrar este mapa y todo lo que tiene dibujado?")) op("map.remove", { id: map.id });
  });

  const win = modal({
    title: "Ajustes de " + map.name, body, wide: true,
    actions: [{ label: "Cerrar" }, {
      label: "Guardar", tone: "primary",
      run: host => {
        const v = n => host.querySelector(`[name="${n}"]`);
        patchMap(map.id, {
          name: v("name").value || "Mapa",
          radius: +v("radius").value || 5,
          cols: clamp(Math.trunc(+v("cols").value || map.cols), 5, MAX_COLS),
          rows: clamp(Math.trunc(+v("rows").value || map.rows), 5, MAX_ROWS),
          remember: v("remember").checked,
          grid: v("grid").checked,
          camera: v("camera").value,
          roomCamera: v("roomCamera").checked,
          followSpan: +v("followSpan").value || 14,
          dark: v("dark").checked,
          animate: v("animate").checked,
          playerZoom: v("playerZoom").checked,
          feet: +v("feet").value || 5,
          diagonals: v("diagonals").value
        });
        patchSession({
          showMapToParty: v("show").checked,
          revealAll: v("reveal").checked,
          allowPlayerMove: v("move").checked,
          allowPlayerDraw: v("draw").checked,
          showWallsToParty: v("walls").checked,
          showMoveRange: v("range").checked,
          showAims: v("aims").checked,
          showFoeHP: v("foehp").checked
        });
      }
    }]
  });
}

/* ---------- La sesión: en directo o en preparación ---------- */
let game = { id: "", live: true };
let lastWeb = "";

/* Con la partida en directo, el ordenador que hace de servidor no se duerme:
   se quedarían todos fuera. Mover fichas desde los móviles no cuenta como uso.
   El navegador suelta el permiso al esconder la pestaña: se vuelve a pedir. */
let awake = null, wantAwake = false;
async function stayAwake(on = wantAwake) {
  wantAwake = on && /^(localhost|127\.|\[::1\])/.test(location.hostname);
  if (!wantAwake) { if (awake) awake.release().catch(() => {}); awake = null; return; }
  if (document.hidden || !navigator.wakeLock || (awake && !awake.released)) return;
  awake = await navigator.wakeLock.request("screen").catch(() => null);
}
document.addEventListener("visibilitychange", () => stayAwake());
async function goLive() {
  try {
    const now = (await launcher.get()).campaigns.find(c => c.live && c.id !== game.id);
    if (now && now.players.some(p => p.taken) && !await confirmBox(`Se cerrará «${now.title}», que está en directo, y sus jugadores volverán al launcher. ¿Iniciamos «${session().title}»?`, { danger: false, okLabel: "Iniciar" })) return;
    await launcher.command({ type: "start", id: game.id });
    toast("Sesión en directo: tus jugadores ya pueden entrar", "good");
  } catch (err) { toast(err.message, "bad"); }
}
async function endSession() {
  if (!await confirmBox("Tus jugadores volverán al launcher. La partida queda guardada como está.", { danger: false, okLabel: "Terminar la sesión" })) return;
  try { await launcher.command({ type: "stop" }); leave(); } catch (err) { toast(err.message, "bad"); }
}

/* ---------- Menú ---------- */
function openMenu() {
  /* Dos columnas: a la izquierda, buscador y categorías, con los apartados de
     la que está abierta; a la derecha, sus opciones. En estrecho, primero la
     lista y luego la página. */
  const item = (key, ico, title, sub, value = "") => `<button class="menu-item" data-menu="${key}">
      <span class="menu-ico">${icon(ico, 20)}</span>
      <span class="menu-text"><b>${title}</b><small>${sub}</small></span>
      ${value ? `<span class="set-val">${value}</span>` : ""}<span class="menu-go">${icon("next", 16)}</span>
    </button>`;
  const tv = () => store.presence.some(p => p.role === "screen");
  /* El tamaño de la letra lo lleva la aplicación; en el navegador está el suyo */
  const app = window.mesaEscritorio;
  const cats = () => [
    { id: "table", ico: "dice", name: "En la mesa", secs: [
      ["Imágenes", item("handout", "image", "Enseñar una imagen", "Un mapa del tesoro, una carta, un retrato", session().handoutId ? "En pantalla" : "")],
      ["Tiradas", item("ask", "dice", "Pedir una tirada", "A quién, qué y con qué dificultad")]] },
    { id: "screen", ico: "tv", name: "Pantalla y jugadores", secs: [
      ["La tele", item("screen", "tv", "Pantalla de la party", "Abrir la tele o el proyector y elegir qué enseña", tv() ? "Abierta" : "Cerrada")],
      ["Entrar a la partida", item("link", "wifi", "Cómo entran mis jugadores", "La dirección y el código para unirse")
        + (DEMO ? "" : session().joinQR ? item("qr", "qr", "Quitar el QR", "Está puesto en la pantalla de la party", "Puesto") : item("qr", "qr", "Mostrar el QR para entrar", "En la pantalla de la party: lo escanean y ya están dentro"))]] },
    { id: "chars", ico: "users", name: "Personajes", secs: [
      ["Llevar y traer", item("charsOut", "download", "Exportar personajes", "Uno, varios o toda la party, con sus retratos, para otra campaña")
        + item("charsIn", "upload", "Importar personajes", "Fichas de otra campaña: entran como nuevas, sin pisar a nadie")],
      ["Aspecto", item("styles", "sparkle", "Estilos de personaje", "Cada clase con su piel; la especie y la subclase la matizan")]] },
    { id: "copies", ico: "save", name: "Copias de la partida", secs: [
      ["Copias de la partida", item("export", "download", "Guardar copia", "Descarga un archivo con toda la partida")
        + item("import", "upload", "Cargar una copia", "Sustituye la partida por la de un archivo")]] },
    { id: "general", ico: "gear", name: "General", secs: [
      ["Campaña", item("rename", "pencil", "Nombre de la campaña", "Sale en la cabecera, en los móviles y en la tele", session().title && session().title !== "Campaña sin nombre" ? `<span data-keep>${esc(session().title)}</span>` : "Sin nombre")],
      ["Idioma", `<div class="menu-item static"><span class="menu-ico">${icon("lang", 20)}</span><span class="menu-text"><b>Idioma</b><small>Solo cambia en este aparato</small></span><span id="menuLang"></span></div>`],
      ...(size ? [["Tamaño de letra", `<div class="menu-item static"><span class="menu-ico">${icon("search", 20)}</span><span class="menu-text"><b>Tamaño de letra</b><small>Agranda toda la aplicación. También con Ctrl y +, Ctrl y − o Ctrl y 0</small></span><span class="menu-size"><button class="btn sm" data-size="menos" aria-label="Letra más pequeña" title="Letra más pequeña" ${size <= 80 ? "disabled" : ""}>−</button><output>${size} %</output><button class="btn sm" data-size="mas" aria-label="Letra más grande" title="Letra más grande" ${size >= 200 ? "disabled" : ""}>+</button></span></div>`]] : []),
      ["Ayuda", item("tour", "help", "Tutorial", "Un recorrido guiado por cada pantalla, por secciones")]] }
  ];
  const list = cats();
  const navCat = c => `<button class="set-cat" data-cat="${c.id}">${icon(c.ico, 18)}<span>${c.name}</span></button>
    ${c.secs.length > 1 ? `<div class="set-subs" data-subs="${c.id}" hidden>${c.secs.map(([t], i) => `<button data-sec="${i}">${t}</button>`).join("")}</div>` : ""}`;
  const navAct = (key, ico, title, tip, tone = "") => `<button class="set-cat ${tone}" data-menu="${key}" title="${tip}">${icon(ico, 18)}<span>${title}</span></button>`;
  const body = el(`<div class="set">
    <nav class="set-nav" data-panel="nav">
      <label class="set-find">${icon("search", 16)}<input type="search" placeholder="Buscar" aria-label="Buscar en los ajustes" autocomplete="off" spellcheck="false"></label>
      ${list.slice(0, 4).map(navCat).join("")}
      <hr><h4>Ajustes</h4>
      ${navCat(list[4])}
      <hr><h4>Sesión</h4>
      ${navAct("leave", "grid", "Volver al launcher", game.live ? "Tus campañas y las novedades. La sesión sigue en directo" : "Tus campañas y las novedades")}
      ${game.live ? navAct("stop", "exit", "Terminar la sesión", "Se guarda todo y los jugadores vuelven al launcher", "danger") : navAct("live", "play", "Empezar partida", "Tus jugadores entran en cuanto la inicies")}
    </nav>
    <div class="set-main">
      ${list.map(c => `<div class="set-page" data-panel="${c.id}" hidden></div>`).join("")}
      <p class="set-none" hidden>No hay ningún ajuste con ese nombre</p>
    </div>
    <input type="file" id="handoutFile" accept="image/*" hidden>
    <input type="file" id="importFile" accept="application/json" hidden>
  </div>`);
  const m = modal({ title: "Ajustes", body, cls: "settings", onClose: () => leaveSub(false) });

  const back = body.closest(".modal-back"), main = body.querySelector(".set-main"), find = body.querySelector(".set-find input");
  const pages = [...main.querySelectorAll(".set-page")];
  const goBack = el(`<button class="icon-btn set-back" title="Volver" aria-label="Volver">${icon("prev")}</button>`);
  back.querySelector("header").prepend(goBack);
  /* Las opciones se pintan aparte: enseñan estados (el nombre, la tele, el QR)
     que cambian con la ventana abierta */
  const paintPages = () => {
    const now = cats();
    pages.forEach(p => { p.innerHTML = now.find(c => c.id === p.dataset.panel).secs.map(([t, rows]) => `<section><h3>${t}</h3>${rows}</section>`).join(""); });
    main.querySelector("#menuLang").appendChild(langPicker());
  };
  const state = () => [session().title, session().joinQR, session().handoutId, tv(), size].join("|");
  let said = state();
  paintPages();
  on(main, "click", "[data-size]", async (e, b) => {
    const k = b.dataset.size;
    size = await app.letra(k).catch(() => size);
    said = state(); paintPages(); filter();
    (main.querySelector(`[data-size="${k}"]:not(:disabled)`) || main.querySelector("[data-size]:not(:disabled)")).focus();
  });
  const live = setInterval(() => {
    if (!body.isConnected) return clearInterval(live);
    if (state() === said) return;
    said = state();
    const key = main.contains(document.activeElement) && document.activeElement.dataset.menu;
    paintPages(); filter();
    if (key) { const b = main.querySelector(`[data-menu="${key}"]`); if (b) b.focus(); }
  }, 400);

  /* Lo que abre una opción se ve aquí dentro, como una carpeta: arriba la ruta
     para volver. Quien lo abre recibe «inside», que hace lo mismo que modal().
     Si entre medias se ha ido a otro sitio (hay que esperar al servidor), no
     se le planta encima. */
  let sub = null, turn = 0;
  function leaveSub(focus = true) {
    if (!sub) return;
    const { node, key, onClose } = sub;
    sub = null; turn++;
    node.remove();
    body.classList.remove("in-sub");
    if (onClose) onClose();
    const b = focus && main.querySelector(`[data-menu="${key}"]`);
    if (b) b.focus();
  }
  const inside = key => {
    const mine = turn;
    return ({ title, body: content, actions = [], onOpen, onClose }) => {
      if (!body.isConnected || turn !== mine) return { close() {}, closeAll() {}, body: el("<div></div>") };
      if (sub) { const old = sub; sub = null; old.node.remove(); if (old.onClose) old.onClose(); }
      const name = list.find(c => c.id === at).name;
      const node = el(`<div class="set-sub">
        <nav class="set-path" aria-label="Ruta"><button class="icon-btn" data-up title="Volver" aria-label="Volver">${icon("prev")}</button><button class="set-crumb" data-up>${name}</button>${icon("next", 14)}<b aria-current="page">${esc(title)}</b></nav>
        <div class="set-sub-body"></div><footer></footer></div>`);
      const host = node.querySelector(".set-sub-body");
      if (typeof content === "string") host.innerHTML = content; else host.appendChild(content);
      const me = { node, key, onClose };
      const close = () => { if (sub === me) leaveSub(); };
      /* Los botones que solo cerraban sobran: para eso está la ruta */
      actions.filter(a => a.run).forEach(a => {
        const b = el(`<button class="btn ${a.tone || ""}">${esc(a.label)}</button>`);
        b.addEventListener("click", () => { if (a.run(host) === false) return; close(); });
        node.querySelector("footer").appendChild(b);
      });
      node.querySelectorAll("[data-up]").forEach(b => b.addEventListener("click", close));
      sub = me;
      body.appendChild(node);
      body.classList.add("in-sub", "in-page"); mark(Math.max(0, [...main.querySelectorAll(`[data-panel="${at}"] section`)].findIndex(s => s.querySelector(`[data-menu="${key}"]`))));
      (host.querySelector("input, textarea, select, button") || node.querySelector("[data-up]")).focus();
      if (onOpen) onOpen(host, close);
      return { close, closeAll: m.close, body: host };
    };
  };

  const filter = () => {
    const plain = t => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), q = plain(find.value.trim());
    let hits = 0;
    main.querySelectorAll("section").forEach(s => {
      let any = 0;
      const head = q && plain(s.querySelector("h3").textContent).includes(q);
      s.querySelectorAll(".menu-item").forEach(i => { const ok = !q || head || plain(i.querySelector(".menu-text").textContent).includes(q); i.hidden = !ok; any += ok; });
      s.hidden = !any; hits += any;
    });
    pages.forEach(p => { p.hidden = q ? !p.querySelector("section:not([hidden])") : p.dataset.panel !== at; });
    main.querySelector(".set-none").hidden = hits > 0;
    body.classList.toggle("finding", !!q);
  };
  const mark = i => body.querySelectorAll(`[data-subs="${at}"] button`).forEach((b, k) => b.setAttribute("aria-current", String(k === i)));
  let at = "", quiet = 0;
  const show = (key, open = true) => {
    leaveSub(false); turn++;
    at = key; find.value = ""; filter();
    body.classList.toggle("in-page", open);
    body.querySelectorAll("[data-cat]").forEach(b => b.setAttribute("aria-current", String(b.dataset.cat === key)));
    body.querySelectorAll("[data-subs]").forEach(s => { s.hidden = s.dataset.subs !== key; });
    main.scrollTop = 0; mark(0);
  };
  show("table", false);
  if (!matchMedia("(hover: hover)").matches) body.querySelector("[data-cat]").focus();
  goBack.addEventListener("click", () => { if (sub) return leaveSub(); find.value = ""; filter(); body.classList.remove("in-page"); });
  find.addEventListener("input", () => { leaveSub(false); filter(); });
  on(body, "click", "[data-cat]", (e, b) => show(b.dataset.cat));
  on(body, "click", "[data-sec]", (e, b) => {
    if (find.value || sub) show(at);
    const i = +b.dataset.sec, s = main.querySelectorAll(`[data-panel="${at}"] section`)[i];
    quiet = Date.now() + 600; mark(i);
    s.scrollIntoView({ block: "nearest" });
    s.classList.remove("ping"); void s.offsetWidth; s.classList.add("ping");
  });
  main.addEventListener("scroll", () => {
    if (find.value || Date.now() < quiet) return;
    const secs = [...main.querySelectorAll(`[data-panel="${at}"] section`)], top = main.getBoundingClientRect().top + 60;
    mark(Math.max(0, secs.findLastIndex(s => s.getBoundingClientRect().top < top)));
  }, { passive: true });
  /* Esc sube un nivel; si no, borra la búsqueda. Y el tutorial abre la página que explica */
  back.addEventListener("keydown", e => { if (e.key === "Escape" && sub) { e.stopPropagation(); e.preventDefault(); leaveSub(); } else if (e.key === "Escape" && find.value) { e.stopPropagation(); e.preventDefault(); find.value = ""; filter(); find.focus(); } });
  body.addEventListener("mesa:panel", e => { const k = e.target.dataset.panel; if (k === "nav") body.classList.remove("in-page"); else show(k); });

  const hand = body.querySelector("#handoutFile");
  hand.addEventListener("change", async () => {
    if (!hand.files[0]) return;
    try {
      const { blob } = await shrinkImage(hand.files[0], 1600);
      const handoutId = await uploadImage(blob);
      patchSession({ handoutId, handoutText: hand.files[0].name.replace(/\.[a-z0-9]+$/i, "") });
      toast("La mesa está viendo la imagen", "good");
      m.close();
    } catch (err) { toast(err.message, "bad"); }
  });

  const file = body.querySelector("#importFile");
  file.addEventListener("change", async () => {
    if (!file.files[0]) return;
    try {
      const data = JSON.parse(await file.files[0].text());
      if (!await confirmBox("Cargar esta copia reemplaza la partida actual. ¿Seguimos?")) return;
      op("doc.replace", { doc: data.doc || data });
      toast("Partida cargada", "good");
      m.close();
    } catch { toast("Ese archivo no parece una copia de Mesa", "bad"); }
  });

  on(body, "click", "[data-menu]", (e, b) => {
    const what = b.dataset.menu;
    /* Desde un resultado de la búsqueda, la ruta es la de su página */
    const page = b.closest(".set-page");
    if (page && find.value) show(page.dataset.panel);
    if (what === "export") {
      const blob = new Blob([JSON.stringify({ doc: doc() }, null, 1)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `mesa-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    }
    if (what === "import") file.click();
    if (what === "charsOut") openExportChars(chars().filter(c => !isExample(c.id)), inside(what));
    if (what === "charsIn") importChars({ isDM: true, open: inside(what) });
    if (what === "handout") {
      if (session().handoutId) {
        inside(what)({ title: "Ya estás enseñando una imagen", body: '<p class="prose">Puedes cambiarla o guardarla.</p>',
          actions: [{ label: "Guardar la imagen", run: () => patchSession({ handoutId: "", handoutText: "" }) }, { label: "Cambiarla", tone: "primary", run: () => hand.click() }] });
      } else hand.click();
    }
    if (what === "qr") toggleQR(inside(what));
    if (what === "ask") askForRoll(inside(what));
    if (what === "rename") renameCampaign(inside(what));
    if (what === "tour") openTourIndex(null, inside(what));
    if (what === "styles") openStyleGallery(inside(what));
    if (what === "screen") openScreenPanel(inside(what));
    if (what === "link") showJoinInfo(inside(what));
    if (what === "leave") leave();
    if (what === "live") { m.close(); goLive(); }
    if (what === "stop") { m.close(); endSession(); }
  });
}

/* El nombre de la campaña: en la cabecera solo se lee, se cambia aquí */
function renameCampaign(open = modal) {
  const now = session().title === "Campaña sin nombre" ? "" : session().title;
  const body = el(`<label class="field"><span>Nombre</span><input id="campName" maxlength="60" value="${esc(now)}" placeholder="Campaña sin nombre" autocomplete="off"></label>`);
  const input = body.querySelector("input");
  const save = () => { const title = input.value.trim() || "Campaña sin nombre"; if (title !== session().title) patchSession({ title }); };
  const m = open({ title: "Nombre de la campaña", body, actions: [{ label: "Cancelar" }, { label: "Guardar", tone: "primary", run: save }] });
  input.addEventListener("keydown", e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); save(); m.close(); } });
  setTimeout(() => { input.focus(); input.select(); }, 60);
}

/* Cómo entran los jugadores. Desde el ordenador del DM la dirección es
   «localhost», que en el móvil de otro no lleva a ningún sitio: se enseña la
   de la red, que es la que sirve, con un botón para copiarla. */
/* El QR para entrar, en la tele. Con la partida abierta también por internet,
   el DM elige a cuál lleva: la wifi va más rápido, internet sirve con datos. */
async function toggleQR(open = modal) {
  if (session().joinQR) return patchSession({ joinQR: "" });
  const put = kind => {
    patchSession({ joinQR: kind });
    if (store.presence.some(p => p.role === "screen")) toast("El QR ya está en la pantalla de la party", "good");
    else openScreenPanel(open);
  };
  const info = await lobby().catch(() => ({}));
  if (!info.publicUrl) return put("wifi");
  open({ title: "Mostrar el QR para entrar", body: '<p class="prose">¿Están todos en esta wifi? Si alguien va con datos, usa el de internet.</p>',
    actions: [{ label: "Por internet", run: () => put("internet") }, { label: "En esta wifi", tone: "primary", run: () => put("wifi") }] });
}

async function showJoinInfo(open = modal) {
  const local = /^(localhost|127\.|\[::1\])/.test(location.hostname);
  const info = await lobby().catch(() => ({}));
  let addrs = [location.origin];
  if (local && info.addresses && info.addresses.length) addrs = info.addresses;
  const addr = a => `<div class="addr-row"><code class="addr" data-keep>${esc(a)}</code>
      <button class="btn sm" data-copy="${esc(a)}" title="Copiar">${withIcon("copy", "Copiar", 16)}</button></div>`;
  const body = el(`<div class="join-info"></div>`);
  const paint = info => {
    const web = info.publicUrl || (!local && location.protocol === "https:" ? location.origin : "");
    const t = info.tunnel || {}, off = !web && t.state !== "opening" && t.state !== "failed";
    const canOpen = !DEMO && location.protocol === "http:";
    const openBtn = label => canOpen ? `<p><button class="btn ${off ? "primary" : ""}" data-net="open">${withIcon("globe", label, 16)}</button></p>` : "";
    body.innerHTML = `${web ? `<div class="join-block">
        <h4 class="join-h">${icon("globe", 16)}<span>Desde cualquier sitio</span></h4>
        ${addr(web)}
        <p class="prose small">Sirve desde casa de cada uno, con datos o con cualquier wifi, y se puede instalar como aplicación. Cualquiera con la dirección puede entrar: pásala solo a tu grupo, y cierra la mesa cuando estéis todos.</p>
      </div>` : t.state === "opening" ? `<div class="join-block"><h4 class="join-h">${icon("globe", 16)}<span>Desde cualquier sitio</span></h4>
        <p class="prose small"><span>${t.fixed ? "Abriendo tu dirección fija. Suele tardar unos segundos." : "Abriendo la dirección de internet. Cloudflare suele tardar unos minutos en activarla. Aparecerá aquí en cuanto funcione."}</span></p></div>`
      : t.state === "failed" ? `<div class="join-block warn"><h4 class="join-h">${icon("globe", 16)}<span>No se ha podido abrir la dirección de internet</span></h4>
        <p class="prose small"><span>${esc(t.error || "")}</span></p>
        <p class="prose small"><span>Mientras, se puede jugar en la misma wifi.</span></p>${openBtn("Volver a intentarlo")}</div>` : ""}
      <div class="join-block">
        <h4 class="join-h">${icon("wifi", 16)}<span>${web ? "En la misma wifi" : "En la misma wifi que este ordenador"}</span></h4>
        ${addrs.map(addr).join("")}
        ${addrs.length > 1 ? `<p class="prose small">Hay varias redes en este ordenador: la buena suele empezar por 192.168.</p>` : ""}
      </div>
      <p class="prose small">${icon("user", 14)}<span>En la entrada eligen <b>Jugador</b>, escriben su nombre y se quedan con su personaje.</span></p>
      ${off && canOpen ? `<div class="join-block"><h4 class="join-h">${icon("globe", 16)}<span>¿Alguien juega desde su casa?</span></h4>
        <p class="prose small"><span>${t.fixed ? "Tu dirección fija está cerrada ahora mismo." : "Crea una dirección que sirve desde cualquier sitio mientras Mesa esté abierta. Tarda unos minutos: ábrela un rato antes de jugar."}</span></p>${openBtn("Abrir por internet")}</div>` : ""}`;
    return t.state === "opening";
  };
  paint(info);
  /* Mientras se abre, se vuelve a preguntar hasta que haya dirección o motivo */
  const follow = async () => {
    while (body.isConnected) {
      await new Promise(r => setTimeout(r, 2000));
      const now = await lobby().catch(() => null);
      if (now && body.isConnected && !paint(now)) return;
    }
  };
  on(body, "click", "[data-net]", async (e, b) => {
    b.disabled = true;
    try { await launcher.tunnel("open"); paint({ ...info, publicUrl: "", tunnel: { ...info.tunnel, state: "opening" } }); follow(); }
    catch (err) { b.disabled = false; toast(err.message, "bad"); }
  });
  on(body, "click", "[data-copy]", async (e, b) => {
    try { await navigator.clipboard.writeText(b.dataset.copy); toast("Dirección copiada", "good"); }
    catch { toast("No se pudo copiar: selecciónala y cópiala a mano", "bad"); }
  });
  open({ title: "Cómo entran tus jugadores", body, actions: [{ label: "Entendido", tone: "primary" }] });
  if ((info.tunnel || {}).state === "opening") follow();
}

/* La tele de la mesa: una sesión aparte, que el DM gobierna desde aquí. */
/* En la aplicación hay una sola pantalla y la maneja el programa: los botones
   dicen lo que se puede hacer con ella ahora mismo */
async function appScreen(box) {
  const app = window.mesaEscritorio, camp = teleCampaign();
  const b = (k, label, main) => `<button type="button" class="btn ${main ? "primary" : ""}" data-tele="${k}">${label}</button>`;
  const paint = s => {
    if (!s) return;
    const two = s.monitores > 1;
    box.innerHTML = s.abierta
      ? b("frente", "Traerla al frente", true) + (two ? b("monitor", "Pasarla al otro monitor") : "") + b("cerrar", "Cerrar la pantalla")
      : two ? b("abrir", "Abrir en el otro monitor", true) + b("ventana", "Abrir en una ventana") : b("abrir", "Abrir la pantalla", true);
  };
  on(box, "click", "[data-tele]", async (e, x) => {
    box.querySelectorAll("button").forEach(y => { y.disabled = true; });
    try { paint(await app.tele(x.dataset.tele === "frente" ? "abrir" : x.dataset.tele, camp)); }
    catch (err) { toast(err.message, "bad"); paint(await app.tele("estado").catch(() => null)); }
  });
  paint(await app.tele("estado").catch(() => null));
  /* Puede cerrarse o enchufarse un monitor con este panel abierto */
  let last = "";
  const t = setInterval(async () => {
    if (!box.isConnected) return clearInterval(t);
    const s = await app.tele("estado").catch(() => null), k = JSON.stringify(s && [s.abierta, s.monitores]);
    if (s && k !== last && !box.querySelector("button:disabled")) { last = k; paint(s); }
  }, 1000);
}

/* Lo mismo para la pestaña Party. En el navegador no se puede traer al frente
   ni cerrar una ventana ajena: solo se sabe si hay alguna conectada. */
const appTele = () => window.mesaEscritorio && window.mesaEscritorio.tele;
const teleCampaign = () => game.live || !game.id ? "" : game.id;
const tableScreen = {
  async isOpen() {
    if (!appTele()) return { open: store.presence.some(p => p.role === "screen"), front: false };
    const s = await window.mesaEscritorio.tele("estado").catch(() => null);
    return { open: !!(s && s.abierta), front: true };
  },
  open: () => appTele() ? window.mesaEscritorio.tele("abrir", teleCampaign()) : openScreenWindow("window"),
  close: () => window.mesaEscritorio.tele("cerrar"),
  more: () => openScreenPanel()
};

function openScreenPanel(open = modal) {
  const inApp = !!(window.mesaEscritorio && window.mesaEscritorio.tele);
  const count = () => {
    const connected = store.presence.filter(p => p.role === "screen");
    return connected.length
      ? `Hay <b>${connected.length}</b> pantalla${connected.length > 1 ? "s" : ""} conectada${connected.length > 1 ? "s" : ""}: ${esc(connected.map(p => p.name).join(", "))}.`
      : "Ahora mismo no hay ninguna pantalla conectada.";
  };
  const body = el(`<div>
    <p class="prose" data-screens style="font-size:13px">${count()}</p>
    ${inApp ? `<div class="screen-open"></div>
    <p class="prose" style="font-size:12px;margin:0 0 14px">Doble clic o F11 dentro de la pantalla la pone y la quita de pantalla completa.</p>` : `<div class="screen-open">
      <button type="button" class="btn primary" data-open="window">Abrir en una ventana aparte</button>
      ${"getScreenDetails" in window ? `<button type="button" class="btn" data-open="other">Abrir en el otro monitor</button>` : ""}
      <button type="button" class="btn" data-open="tab">${window.mesaEscritorio ? "Abrir en otra ventana" : "Abrir en otra pestaña"}</button>
    </div>
    <p class="prose" style="font-size:12px;margin:0 0 14px">
      Para la tele: arrastra esa ventana al monitor o al proyector, o compártela
      con Chromecast desde el menú del navegador (Enviar… → Enviar pestaña).
      Doble clic dentro la pone a pantalla completa.
    </p>`}
    <fieldset>
      <legend>Qué enseña</legend>
      <label class="check"><input type="checkbox" name="map" ${session().showMapToParty ? "checked" : ""}> El mapa</label>
      <label class="check" style="margin-top:8px"><input type="checkbox" name="hp" ${session().showPartyHP ? "checked" : ""}> Los puntos de vida exactos de la party</label>
      <label class="check" style="margin-top:8px"><input type="checkbox" name="foehp" ${session().showFoeHP ? "checked" : ""}> Cómo de heridos están los enemigos</label>
      <label class="check" style="margin-top:8px"><input type="checkbox" name="reveal" ${session().revealAll ? "checked" : ""}> El mapa entero, sin niebla</label>
    </fieldset>
    <p class="prose" style="font-size:12px">
      ${inApp ? "La pantalla solo enseña: desde ella no se puede tocar nada de la partida." : `La tele entra con su propia sesión: no hereda la tuya y no puede tocar nada.
      Si la abres en este mismo ordenador, seguirás siendo el DM en esta ventana.
      Desde la tele, el botón de salir vuelve al menú.`}
    </p>
  </div>`);
  const win = open({
    title: "Pantalla de la party", body,
    actions: [{ label: "Cerrar" }, {
      label: "Guardar", tone: "primary",
      run: host => {
        const v = n => host.querySelector(`[name="${n}"]`).checked;
        patchSession({ showMapToParty: v("map"), showPartyHP: v("hp"), showFoeHP: v("foehp"), revealAll: v("reveal") });
      }
    }]
  });
  if (inApp) appScreen(body.querySelector(".screen-open"));
  let said = count();
  const live = setInterval(() => {
    if (!body.isConnected) return clearInterval(live);
    const now = count();
    if (now !== said) { said = now; body.querySelector("[data-screens]").innerHTML = now; }
  }, 700);
  body.querySelectorAll("[data-open]").forEach(b => b.addEventListener("click", () => {
    openScreenWindow(b.dataset.open);
    win.close();
  }));
}

/* La tele es otra ventana del mismo navegador. Una ventana aparte se puede
   arrastrar al segundo monitor o enviar al Chromecast sin llevarse la vista
   del DM; con la API de pantallas de Chrome se coloca ya en el otro monitor. */
async function openScreenWindow(where) {
  const url = new URL("./?role=screen" + (game.live || !game.id ? "" : "&c=" + encodeURIComponent(game.id)), location.href).href;
  if (where === "tab") return window.open(url, "_blank");
  let features = "popup,width=1280,height=720";
  if (where === "other") {
    try {
      const details = await window.getScreenDetails();
      const other = details.screens.find(x => x !== details.currentScreen);
      if (other) features = `popup,left=${other.availLeft},top=${other.availTop},width=${other.availWidth},height=${other.availHeight}`;
      else toast("Solo se ve un monitor conectado: se abre en una ventana aparte");
    } catch { toast("El navegador no ha dado permiso para ver los otros monitores"); }
  }
  const w = window.open(url, "mesa-screen", features);
  if (!w) toast("El navegador ha bloqueado la ventana emergente: permítela para este sitio", "bad");
}

/* Pedir una tirada: al jugador le sale un botón grande en su móvil. */
function askForRoll(open = modal) {
  const body = el(`<div>
    <label class="field"><span>Qué pides</span><input name="label" placeholder="Salvación de Destreza" value="Percepción"></label>
    <div class="cols2">
      <label class="field"><span>Fórmula</span><input name="formula" value="1d20"></label>
      <label class="field"><span>Dificultad (opcional)</span><input name="dc" type="number" placeholder="13"></label>
    </div>
    <p class="prose" style="font-size:12px;margin:6px 0">¿A quién?</p>
    <div class="cond-grid">
      ${pcs().map(c => `<label><input type="checkbox" value="${c.id}" checked>${esc(c.name)}</label>`).join("")}
    </div>
  </div>`);
  open({
    title: "Pedir una tirada", body, wide: true,
    actions: [{ label: "Cancelar" }, {
      label: "Pedirla", tone: "primary",
      run: host => {
        const v = n => host.querySelector(`[name="${n}"]`).value;
        const ids = [...host.querySelectorAll("input[type=checkbox]:checked")].map(i => i.value);
        if (!ids.length) return false;
        op("request.set", { request: { ids, label: v("label") || "Tirada", formula: v("formula") || "1d20", dc: +v("dc") || 0 } });
        tellTable(`El DM pide ${v("label")}${v("dc") ? " (CD " + v("dc") + ")" : ""}`);
      }
    }]
  });
}

/* ---------- Atajos ---------- */
function bindKeys() {
  let clicked = null;
  document.addEventListener("pointerdown", e => {
    clicked = e.target.closest
      ? e.target.closest("button, a[href], summary, label, [role='button'], [role='tab']")
      : null;
  }, true);
  document.addEventListener("keydown", e => {
    if (e.key === "Tab") clicked = null;
    if (e.target.matches("input, textarea, select")) return;
    const meta = e.ctrlKey || e.metaKey;
    /* Con una ventana delante, estos no: se apilaría otra igual o se desharía algo que no se ve */
    if (meta && /^[kbnz]$/i.test(e.key) && document.querySelector(".modal-back, .builder-back, .tome-back, .forja")) { if (!/^z$/i.test(e.key)) e.preventDefault(); return; }
    if (meta && e.key.toLowerCase() === "k") { e.preventDefault(); toggleCombat(); }
    else if (meta && e.key.toLowerCase() === "b") { e.preventDefault(); toggleDrawer(); }
    else if (meta && e.key.toLowerCase() === "n") { e.preventDefault(); newCharacter(); }
    else if ((e.key === " " || e.key === "Enter") && !meta && !e.altKey && !e.shiftKey
      && !(mapView && mapView.pending && mapView.pending.kind === "poly" && e.key === "Enter")
      && !keepsSpaceEnter(e.target, document, clicked)) {
      if (doc() && session().combat.on) { e.preventDefault(); if (!e.repeat) step(1); }
    }
    else if (meta && e.key === "ArrowRight") { e.preventDefault(); step(1); }
    else if (meta && e.key.toLowerCase() === "z") { e.preventDefault(); op("undo"); toast("Deshecho"); }
    else if (e.key === "Escape" && mapView) { mapView.selection.clear(); mapView.pending = null; mapView.draw(); }
    else if (meta && e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
  });
}

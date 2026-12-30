/* Dados, charla y registro de la partida. Lo ven todos: cuando alguien tira,
   sale en la pantalla de los demás. El DM además puede tirar en secreto y
   cualquiera puede susurrarle sin que se entere la mesa. */

import { el, on, esc, hhmm, toast, modal, confirmBox } from "./util.js";
import { icon, withIcon } from "./icons.js";
import { roll, detail, diceOf } from "./dice.js";
import { store, addLog, op } from "./net.js";
import { withBuffs } from "./schema.js";

let mode = "normal";
let secret = false;
/* El DM puede pedir que las tiradas de los jugadores no le salten en su
   pantalla con los dados en 3D (siguen en la tele y en el registro) */
let quiet = false;
try { quiet = localStorage.getItem("mesa.dice3d.quiet") === "1"; } catch {}
export const isQuiet = () => quiet;
/* Un jugador puede encender o apagar los dados en 3D en su propio móvil */
let myDice3D = true;
try { myDice3D = localStorage.getItem("mesa.dice3d.player") !== "0"; } catch {}
export const wantsPlayerDice3D = () => myDice3D;
let filter = "todo";
let whisperTo = [];      // identificadores de ficha, y "dm" para el máster

/* Teclas al pulsar, como en Beyond20: Mayús tira con ventaja, Ctrl (o Cmd)
   con desventaja y Alt en secreto (el jugador, solo para el DM). Se apunta en
   cada clic antes de que llegue a su botón y vale para la tirada que salga de
   ese clic, aunque se pida un momento después. */
let held = { at: -1e9 };
const holdFrom = e => { held = { adv: e.shiftKey, dis: e.ctrlKey || e.metaKey, secret: e.altKey, at: performance.now() }; };
addEventListener("pointerdown", holdFrom, true);
addEventListener("click", holdFrom, true);
/* Una fórmula pulsable en un texto (rollable.js): se tira con el modo del
   panel y, en el DM, con su interruptor de secreto */
addEventListener("click", e => {
  const b = e.target.closest && e.target.closest("[data-roll-formula]");
  if (!b) return;
  e.preventDefault();
  e.stopPropagation();
  throwDice(b.dataset.rollFormula, { label: b.dataset.rollLabel || "", secret });
}, true);

export function keyMods() {
  if (performance.now() - held.at > 1500) return {};
  const mode = held.adv && !held.dis ? "adv" : held.dis && !held.adv ? "dis" : "";
  return { mode, secret: !!held.secret };
}

/* kind: attack, damage, save o check, para sumar los efectos de la ficha (char) */
export function throwDice(formula, { label = "", mode: m = mode, secret: s = false, char = null, kind = "" } = {}) {
  const keys = keyMods();
  if (keys.mode) m = keys.mode;
  if (keys.secret) s = true;
  if (char && kind) ({ formula, label } = withBuffs(char, kind, formula, label));
  const result = roll(formula, m);
  if (!result) { toast("No entiendo esa fórmula. Prueba con 1d20+3", "bad"); return null; }
  addLog({
    kind: "roll",
    label,
    formula: result.formula,
    mode: result.mode,
    total: result.total,
    detail: detail(result),
    crit: result.crit,
    fumble: result.fumble,
    secret: !!s,
    dice: diceOf(result)
  });
  return result;
}

export function tellTable(text, { secret: s = false } = {}) {
  addLog({ kind: "event", text, secret: !!s });
}

export function say(text, to = []) {
  const clean = String(text || "").trim();
  if (!clean) return;
  op("chat", { text: clean, to });
}

/* A quién se puede susurrar: al DM y a cada personaje que no seas tú. */
function audience() {
  const doc = store.doc;
  const me = store.session || {};
  const list = [];
  if (me.role !== "dm") list.push({ id: "dm", name: "DM" });
  for (const c of (doc ? doc.chars : [])) {
    if (c.kind !== "pc" || c.id === me.charId) continue;
    list.push({ id: c.id, name: c.name, color: c.color });
  }
  return list;
}

export function dicePanel({ isDM = false } = {}) {
  const node = el(`
    <aside class="dock" id="dock">
      <header>
        <h2>${icon("dice", 18)}<span>Dados y mesa</span></h2>
        <span class="spacer"></span>
        ${isDM ? `<button class="icon-btn" data-clear title="Vaciar el registro">${icon("trash")}</button>` : ""}
        <button class="icon-btn" data-toggle title="Abrir o cerrar">${icon("up")}</button>
      </header>
      ${isDM ? `<div class="dice-mat">` : ""}
      <div class="dice-pad">
        ${[4, 6, 8, 10, 12, 20, 100].map(d => `<button class="die" data-die="${d}">d${d}</button>`).join("")}
        <button class="die" data-die="20" data-many="2">2d20</button>
      </div>
      <div class="roll-opts">
        <p class="roll-opts-label">Cómo se tira</p>
        <div class="adv" role="group" aria-label="Cómo se tira">
          <button data-mode="dis" aria-pressed="false">Desventaja</button>
          <button data-mode="normal" aria-pressed="true">Normal</button>
          <button data-mode="adv" aria-pressed="false">Ventaja</button>
        </div>
        <p class="hint-keys"><kbd>Mayús</kbd> <span>ventaja</span> · <kbd>Ctrl</kbd> <span>desventaja</span> · <kbd>Alt</kbd> <span>${isDM ? "en secreto" : "solo al DM"}</span></p>
        ${isDM ? `<button class="secret-toggle" data-secret aria-pressed="false" title="En secreto: nadie más lo ve">
          ${icon("eyeOff", 16)}<span class="secret-text"><b>Tirada secreta</b><small>Solo la ves tú</small></span>
          <span class="switch"><i></i></span></button>
        <button class="secret-toggle" data-quiet aria-pressed="${quiet}" title="Los dados 3D de los jugadores solo salen en la pantalla de la mesa">
          ${icon("tv", 16)}<span class="secret-text"><b>Dados de los jugadores solo en la tele</b><small>No te saltan en tu pantalla</small></span>
          <span class="switch"><i></i></span></button>` : `<button class="secret-toggle" data-my-dice3d aria-pressed="${myDice3D}" title="Ver rodar tus tiradas en 3D en esta pantalla">
          ${icon("dice", 16)}<span class="secret-text"><b>Dados en 3D en tu pantalla</b><small>Solo tus tiradas, en un rincón</small></span>
          <span class="switch"><i></i></span></button>`}
      </div>
      <form class="dice-form">
        <input name="f" placeholder="1d20+5, 2d6, 8d6…" aria-label="Fórmula de dados" autocomplete="off">
        <button class="btn primary sm" type="submit">${withIcon("dice", "Tirar", 16)}</button>
      </form>
      ${isDM ? "</div>" : ""}
      <div class="log-tabs">
        <button data-filter="todo" aria-pressed="true">Todo</button>
        <button data-filter="roll" aria-pressed="false">Tiradas</button>
        <button data-filter="chat" aria-pressed="false">Charla</button>
      </div>
      ${isDM ? `<section class="deploy-tray hidden" id="deployTray" aria-label="Sin desplegar"></section>` : ""}
      <div class="log-wrap">
        <div class="log" id="log" aria-live="polite"></div>
        <button class="log-new hidden" data-log-new type="button">${icon("down", 14)}<span>Mensajes nuevos</span></button>
      </div>
      <div class="whisper-to hidden" id="whisperTo"></div>
      <form class="chat-form">
        <button type="button" class="icon-btn" data-whisper title="Susurrar a alguien en concreto" aria-pressed="false">${icon("whisper")}</button>
        <input name="t" placeholder="Escribe a la mesa…" aria-label="Mensaje" autocomplete="off" maxlength="500">
        <button class="btn sm" type="submit" title="Enviar" aria-label="Enviar">${icon("send", 16)}</button>
      </form>
    </aside>`);

  node.querySelector(".dice-form").addEventListener("submit", e => {
    e.preventDefault();
    const input = e.target.f;
    if (throwDice(input.value.trim(), { secret })) input.select();
  });

  node.querySelector(".chat-form").addEventListener("submit", e => {
    e.preventDefault();
    const input = e.target.t;
    say(input.value, whisperTo);
    input.value = "";
  });

  const wBtn = node.querySelector("[data-whisper]");
  const paintTo = () => {
    const bar = node.querySelector("#whisperTo");
    const people = audience().filter(p => whisperTo.includes(p.id));
    bar.classList.toggle("hidden", !people.length);
    bar.innerHTML = people.length
      ? `<span>En privado a</span>${people.map(p => `<button class="tagx" data-untag="${p.id}">${esc(p.name)} ${icon("close", 12)}</button>`).join("")}`
      : "";
    wBtn.setAttribute("aria-pressed", String(people.length > 0));
    node.querySelector(".chat-form input").placeholder = people.length
      ? `Solo lo leerán ${people.map(p => p.name).join(", ")}…`
      : "Escribe a la mesa…";
  };
  on(node, "click", "[data-untag]", (e, b) => { whisperTo = whisperTo.filter(x => x !== b.dataset.untag); paintTo(); });
  wBtn.addEventListener("click", () => openWhisperPicker(paintTo));
  paintTo();

  on(node, "click", "[data-die]", (e, b) => throwDice((b.dataset.many || 1) + "d" + b.dataset.die, { secret }));

  on(node, "click", "[data-mode]", (e, b) => {
    mode = b.dataset.mode;
    node.querySelectorAll("[data-mode]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
  });

  on(node, "click", "[data-filter]", (e, b) => {
    filter = b.dataset.filter;
    node.querySelectorAll("[data-filter]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
    renderLog(node.querySelector("#log"), { toEnd: true });
  });

  const quietBtn = node.querySelector("[data-quiet]");
  if (quietBtn) quietBtn.addEventListener("click", () => {
    quiet = !quiet;
    quietBtn.setAttribute("aria-pressed", String(quiet));
    try { localStorage.setItem("mesa.dice3d.quiet", quiet ? "1" : "0"); } catch {}
  });
  const myDiceBtn = node.querySelector("[data-my-dice3d]");
  if (myDiceBtn) myDiceBtn.addEventListener("click", () => {
    myDice3D = !myDice3D;
    myDiceBtn.setAttribute("aria-pressed", String(myDice3D));
    try { localStorage.setItem("mesa.dice3d.player", myDice3D ? "1" : "0"); } catch {}
  });
  const secretBtn = node.querySelector("[data-secret]");
  if (secretBtn) secretBtn.addEventListener("click", () => {
    secret = !secret;
    secretBtn.setAttribute("aria-pressed", String(secret));
  });

  /* Mientras se mantiene la tecla, se enciende el modo que va a usar */
  const hold = e => {
    const adv = e.shiftKey, dis = e.ctrlKey || e.metaKey;
    node.dataset.hold = adv && !dis ? "adv" : dis && !adv ? "dis" : "";
    node.dataset.secretHold = e.altKey ? "1" : "";
  };
  addEventListener("keydown", hold);
  addEventListener("keyup", hold);
  addEventListener("blur", () => { node.dataset.hold = ""; node.dataset.secretHold = ""; });

  /* Plegar el panel: en el teléfono baja como una hoja; en el ordenador se
     queda en una tira estrecha a la derecha y el resto de la mesa gana el
     sitio. Cada aparato recuerda cómo lo dejó. */
  const foldKey = "mesa.dock." + (isDM ? "dm" : "player");
  const toggleBtn = node.querySelector("[data-toggle]");
  const paintFold = () => {
    const folded = node.classList.contains("collapsed");
    toggleBtn.innerHTML = icon(window.innerWidth > 1080 ? (folded ? "prev" : "next") : "up");
    toggleBtn.title = folded ? "Abrir los dados y la mesa" : "Plegar los dados y la mesa";
    toggleBtn.setAttribute("aria-label", toggleBtn.title);
    toggleBtn.setAttribute("aria-expanded", String(!folded));
  };
  const fold = on => {
    node.classList.toggle("collapsed", on);
    if (node.parentElement) node.parentElement.classList.toggle("dock-hidden", on);
    if (!on) delete node.dataset.unread;
    try { localStorage.setItem(foldKey, on ? "1" : "0"); } catch {}
    paintFold();
  };
  toggleBtn.addEventListener("click", e => {
    e.stopPropagation();
    if (window.innerWidth <= 1080) return node.classList.toggle("open");
    fold(!node.classList.contains("collapsed"));
  });
  /* En una tableta apaisada el DM empieza con el panel plegado: el mapa gana
     un cuarto de pantalla y los dados siguen a un toque */
  let kept = null;
  try { kept = localStorage.getItem(foldKey); } catch {}
  const small = isDM && innerWidth > 1080 && innerWidth <= 1210 && matchMedia("(pointer: coarse)").matches;
  if (kept === "1" || (kept === null && small)) requestAnimationFrame(() => fold(true));
  addEventListener("resize", paintFold);
  paintFold();
  node.querySelector("header").addEventListener("click", e => {
    if (e.target.closest("button")) return;
    if (window.innerWidth <= 1080) node.classList.toggle("open");
    else if (node.classList.contains("collapsed")) fold(false);
  });
  const clear = node.querySelector("[data-clear]");
  if (clear) clear.addEventListener("click", async () => { if (await confirmBox("¿Vaciar el registro? Se borran las tiradas y la charla de toda la mesa.", { okLabel: "Vaciar" })) op("log.clear"); });

  return node;
}

/* Quién va a leerlo: se eligen uno o varios; sin nadie marcado, lo lee la mesa. */
function openWhisperPicker(done) {
  const people = audience();
  if (!people.length) return toast("No hay nadie más en la mesa todavía");
  const body = el(`<div>
    <div class="cond-grid">
      ${people.map(p => `<label><input type="checkbox" value="${p.id}" ${whisperTo.includes(p.id) ? "checked" : ""}>${esc(p.name)}</label>`).join("")}
    </div>
    <p class="prose" style="font-size:12px;margin-top:10px">
      Sin marcar a nadie, el mensaje lo lee toda la mesa. Lo que susurres no llega
      siquiera al navegador de los demás, y la pantalla de la tele nunca lo enseña.
    </p>
  </div>`);
  modal({
    title: "¿A quién se lo dices?", body, wide: true,
    actions: [
      { label: "A toda la mesa", run: host => { whisperTo = []; done(); } },
      { label: "Susurrar", tone: "primary", run: host => {
        whisperTo = [...host.querySelectorAll("input:checked")].map(i => i.value);
        done();
      } }
    ]
  });
}

export const currentMode = () => mode;
export const isSecret = () => secret;

/* El registro va como cualquier chat: lo último abajo y lo anterior subiendo.
   Si estás abajo, se queda abajo; si has subido a leer, no te mueve y avisa
   de que hay mensajes nuevos. Lo que mandas tú siempre te lleva abajo. */
const logStates = new WeakMap();

function entryHTML(e, kindOf, fresh) {
  const kind = kindOf(e);
  const cls = esc([kind, e.crit ? "crit" : "", e.fumble ? "fumble" : "", e.secret || e.private ? "secret" : "", fresh ? "fresh" : ""].join(" "));
  if (kind === "chat") {
    const mine = store.session && e.actor === store.session.name;
    const who = (Array.isArray(e.names) ? e.names : e.names ? [e.names] : []).join(", ");
    return `<div class="entry chat ${e.private ? "secret" : ""} ${fresh ? "fresh" : ""}">
      <div class="top"><span class="who">${esc(e.actor || "")}</span>
        ${e.private ? `<span class="detail">${mine ? "solo a " + esc(who) : "en privado"}</span>` : ""}
        <span class="time">${hhmm(e.ts)}</span></div>
      <p class="said">${esc(e.text)}</p></div>`;
  }
  if (kind === "note") {
    return `<div class="entry event ${fresh ? "fresh" : ""}">
      <div class="top"><span class="who">${esc(e.actor || "")}</span><span class="time">${hhmm(e.ts)}</span></div>
      <p>${esc(e.text)}</p></div>`;
  }
  if (kind === "event") {
    return `<div class="entry ${cls}">
      <div class="top"><span class="who">${esc(e.actor || "")}</span><span class="time">${hhmm(e.ts)}</span></div>
      <p>${esc(e.text)}</p></div>`;
  }
  if (kind === "attack") {
    return `<div class="entry ${cls}">
      <div class="top"><span class="who">${esc(e.actor || "")}</span>
        <span class="detail">${esc(e.label || "")}</span><span class="time">${hhmm(e.ts)}</span></div>
      <p>${esc(e.text)}</p>
      <div class="detail">${esc(e.detail || "")}</div></div>`;
  }
  const tag = e.mode === "adv" ? " con ventaja" : e.mode === "dis" ? " con desventaja" : "";
  return `<div class="entry ${cls}">
    <div class="top">
      <span class="who">${esc(e.actor || "")}</span>
      <span class="detail">${esc(e.label || e.formula)}${tag}${e.secret ? " · en secreto" : ""}${e.private ? " · solo al DM" : ""}</span>
      <span class="time">${hhmm(e.ts)}</span>
    </div>
    <div><span class="result tnum">${esc(e.total)}</span>
      <span class="detail">${esc(e.detail)}</span>
      ${e.crit ? '<span class="detail"> · crítico</span>' : ""}${e.fumble ? '<span class="detail"> · pifia</span>' : ""}
    </div>
  </div>`;
}

export function renderLog(host, { toEnd = false } = {}) {
  const doc = store.doc;
  if (!host || !doc) return;
  const kindOf = e => ["roll", "chat", "event", "attack", "note"].includes(e.kind) ? e.kind
    : e.text ? "event" : "roll";
  const keep = e => filter === "todo" ? true
    : filter === "chat" ? kindOf(e) === "chat"
    : kindOf(e) === "roll" || kindOf(e) === "attack";
  const list = (Array.isArray(doc.log) ? doc.log : [])
    .filter(e => e && typeof e === "object" && keep(e)).slice(-70);
  const keyOf = e => String(e.id || e.ts);
  const last = list[list.length - 1];
  const newest = last ? keyOf(last) : "";
  const first = host.dataset.newest === undefined;
  const grew = !first && newest !== host.dataset.newest;
  const pill = host.parentElement && host.parentElement.querySelector("[data-log-new]");
  if (pill && !host.dataset.bound) {
    host.dataset.bound = "1";
    host.addEventListener("scroll", () => {
      if (host.scrollHeight - host.scrollTop - host.clientHeight < 60) pill.classList.add("hidden");
    }, { passive: true });
    pill.addEventListener("click", () => { host.scrollTo({ top: host.scrollHeight, behavior: "smooth" }); pill.classList.add("hidden"); });
  }
  if (!grew && !first && !toEnd) return;   // nada nuevo: sin leer el layout
  const atEnd = host.scrollHeight - host.scrollTop - host.clientHeight < 60;
  const mine = grew && last && store.session && last.actor === store.session.name;
  /* Las que acaban de llegar entran con su animación (la tirada cae y se
     asienta); al repintar por otra cosa, las de antes no se vuelven a mover */
  const before = host.dataset.newest;
  const from = grew ? list.findIndex(e => keyOf(e) === before) + 1 || list.length - 1 : list.length;
  host.dataset.newest = newest;

  const prev = logStates.get(host);
  const sameFilter = !!prev && prev.filter === filter;
  const keys = list.map(keyOf);
  let appended = false;
  if (grew && !first && sameFilter && prev.keys.length && prev.keys[prev.keys.length - 1] === before
    && host.children && host.childElementCount === prev.keys.length && typeof host.insertAdjacentHTML === "function") {
    const at = keys.indexOf(before);
    const shifted = prev.keys.length - 1 - at;
    const prefixOK = at >= 0 && shifted >= 0 && prev.keys.slice(shifted).every((k, i) => k === keys[i]);
    if (prefixOK && at + 1 < list.length) {
      for (const child of host.children) if (child.classList) child.classList.remove("fresh");
      host.insertAdjacentHTML("beforeend", list.slice(at + 1).map(e => entryHTML(e, kindOf, true)).join(""));
      let over = host.childElementCount - list.length;
      while (over-- > 0 && host.firstElementChild) host.firstElementChild.remove();
      appended = true;
    }
  }
  if (!appended && (first || grew || toEnd || !sameFilter)) {
    host.innerHTML = list.map((e, i) => entryHTML(e, kindOf, i >= from)).join("");
  }
  logStates.set(host, { filter, keys });

  if (first || toEnd || atEnd || mine) {
    host.scrollTop = host.scrollHeight;
    if (pill) pill.classList.add("hidden");
  } else if (grew && pill) pill.classList.remove("hidden");
  const dock = host.closest(".dock");
  if (grew && dock && dock.classList.contains("collapsed")) dock.dataset.unread = "1";
}

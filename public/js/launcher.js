/* Mesa: el launcher.

   Lo primero que se ve. A la izquierda, las campañas; en medio, la elegida
   con su escena viva y el botón de jugar; a la derecha, sus personajes.

   El DM lleva aquí todas sus campañas, inicia la que toca esta noche y
   actualiza Mesa. Los jugadores eligen o se hacen el personaje antes de que
   empiece, y entran solos en cuanto el DM inicia la sesión. La tele espera
   con la escena puesta.

   Todo llega por un flujo en directo (net.js, launcher.stream): si alguien
   coge un personaje o el DM abre otra campaña, se ve al momento. */

import { useArtSet, altImage } from "./conjuntos.js";
import { $, el, esc, on, toast, modal, confirmBox, initials, imgURL, sceneHTML, reducedMotion } from "./util.js";
import { icon, withIcon } from "./icons.js";
import { store, join, ping, launcher, dmKey, setDMKey, savedSeat, saveSeat, forgetSeat, DEMO } from "./net.js";
import { whyLost } from "./conexion.js";
import { langPicker, currentLang, t } from "./i18n.js";
import { tourButton } from "./tour.js";
import { styleOf, fxHTML, sigilHTML, ensureStyles, styleLabel } from "./estilos.js";
import { createScenes } from "./escenas.js";
import { DEFAULT_SCENE } from "./escena-inicial.js";

const ROLES = [["dm", "crown", "DM"], ["player", "user", "Jugador"], ["screen", "tv", "Pantalla"]];

const SCENES = [["castillo", "Castillo del lago", "musica-exploracion"], ["dragon", "Ojo del dragón", "lava"], ["bosque", "Bosque lunar", "bosque-oscuro"],
  ["tormenta", "Faro en la tormenta", "tormenta"], ["cripta", "Cripta", "cripta"], ["portal", "Portal", "magia"],
  ["taberna", "Taberna", "taberna"], ["fragua", "Fragua enana", "forja"], ["cascada", "Templo de la cascada", "cascada"],
  /* Paisajes al óleo: imagen quieta y música clásica de dominio público */
  ["desierto", "Ciudad del desierto", "clasica-desierto"],
  ["paso", "Paso nevado", "clasica-paso"],
  ["robledal", "Robledal antiguo", "clasica-robledal"],
  ["capital", "Capital del reino", "clasica-capital"],
  ["pantano", "Aldea del pantano", "clasica-pantano"],
  ["llanura", "Campos de trigo", "clasica-llanura"],
  ["fiordo", "Fiordo del norte", "clasica-fiordo"],
  ["costa", "Costa del volcán", "clasica-costa"],
  ["ruinas", "Ruinas del templo", "clasica-ruinas"],
  ["minas", "Ciudad minera", "clasica-minas"],
  ["puerto", "Puerto al atardecer", "clasica-puerto"]];
const painted = id => (SCENES.find(s => s[0] === id) || SCENES[0])[2].startsWith("clasica-");
/* En el selector se ven de entrada nueve animadas; lo demás va plegado */
const FIRST = SCENES.filter(s => !painted(s[0])).slice(0, 9), REST = SCENES.filter(s => !FIRST.includes(s));
const thumb = id => `art/escenas/${painted(id) ? "mini/" : ""}${id}.webp`;
const EMBLEMS = ["shield", "swords", "crown", "skull", "fire", "moon", "leaf", "wand", "star", "key", "book", "globe", "cave", "eye", "zap", "drop"];
/* La aplicación de escritorio (escritorio/puente.cjs) deja aquí lo que sabe hacer */
const desk = typeof window !== "undefined" ? window.mesaEscritorio || null : null;
const memo = {
  get: k => { try { return localStorage.getItem("mesa.lz." + k) || ""; } catch { return ""; } },
  set: (k, v) => { try { localStorage.setItem("mesa.lz." + k, v); } catch { /* modo privado */ } }
};
const say = pair => pair ? (typeof pair === "string" ? pair : pair[currentLang()] || pair.es || "") : "";
const mod = v => { const n = Math.floor(((+v || 10) - 10) / 2); return (n >= 0 ? "+" : "−") + Math.abs(n); };
const wait = ms => new Promise(r => setTimeout(r, ms));

let news = null;
const loadNews = () => news || (news = fetch("novedades.json", { cache: "no-cache" }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(() => { news = null; return { versiones: [] }; }));
export const cmpVersion = (a, b) => {
  const x = String(a || 0).split("."), y = String(b || 0).split(".");
  for (let i = 0; i < 3; i++) { const d = (parseInt(x[i], 10) || 0) - (parseInt(y[i], 10) || 0); if (d) return d > 0 ? 1 : -1; }
  return 0;
};

/* Un asiento guardado solo se tira si el servidor lo rechaza de verdad. Si el
   ping no contesta (corte pasajero), se conserva y se avisa: perder el
   personaje elegido obligaría a volver a entrar sin motivo. */
export async function seatStillValid(s, campaign, pingFn = ping, forget = forgetSeat) {
  const a = await pingFn(s.token);
  if (a == null) throw new Error("Sin conexión con la partida");
  if (!a.ok || a.campaign !== campaign) { forget(s); return false; }
  return true;
}
export async function dmSeat(id, { name = "DM", pingFn = ping, joinFn = join, saved = savedSeat, save = saveSeat, forget = forgetSeat } = {}) {
  const old = saved(id, "dm");
  if (old && await seatStillValid(old, id, pingFn, forget)) return { ...old, campaign: id };
  const s = { ...await joinFn({ name, role: "dm", campaign: id }), name };
  save(s);
  return s;
}

/* app: el contenedor. enter(session): entrar en la partida; devuelve una
   promesa que acaba con la vista puesta. */
export function openLauncher(host, { wanted = null, enter, installBox }) {
  ensureStyles();
  /* En su propio nodo: al entrar en la partida se va con sus escuchas */
  const app = el(`<div class="lz"></div>`);
  host.className = "lz-host";
  host.replaceChildren(app);
  const S = {
    info: { campaigns: [], dm: false, live: "" }, ready: false, offline: false,
    role: wanted || memo.get("role") || (/^(localhost|127\.|\[::1\])/.test(location.hostname) && !DEMO ? "dm" : "player"),
    camp: memo.get("camp"), tab: "resumen", query: "", focus: "", firstVersion: "", versions: [],
    leaving: false, busy: false, count: null, sound: memo.get("sound") === "1", still: memo.get("still") === "1", relay: false
  };
  if (!["dm", "player", "screen"].includes(S.role)) S.role = "player";

  app.innerHTML = `
    <div class="lz-back" aria-hidden="true"><img class="lz-still" alt=""><canvas class="lz-scene"></canvas><i class="lz-shade"></i></div>
    <aside class="lz-rail" aria-label="Campañas">
      <div class="lz-mark" title="Mesa"><img src="icons/icon.svg" alt="" width="42" height="42"></div>
      <div class="lz-camps" role="tablist" aria-orientation="vertical"></div>
      <div class="lz-rail-foot"></div>
    </aside>
    <main class="lz-stage">
      <header class="lz-top">
        <nav class="lz-tabs" role="tablist"></nav>
        <div class="lz-tools"><button class="lz-tool" data-act="sound"></button><button class="lz-tool" data-act="still"></button>${desk ? `<button class="lz-tool" data-act="app" title="La aplicación" aria-label="La aplicación" aria-haspopup="menu">${icon("gear", 18)}</button>` : ""}<span id="lzTour"></span><span class="lz-lang" id="gateLang"></span></div>
      </header>
      <div class="lz-notice" role="alert"></div>
      <section class="lz-body" id="lzBody"></section>
      <div class="lz-hero"></div>
    </main>
    <aside class="lz-panel" aria-label="Personajes">
      <div class="lz-me">
        <span class="lz-face"></span>
        <label class="lz-name"><span class="sr">Tu nombre</span><input id="name" maxlength="24" placeholder="Tu nombre" autocomplete="nickname" spellcheck="false"></label>
        <span class="lz-dot" title="Conectado"></span>
      </div>
      <div class="lz-roles" role="radiogroup" aria-label="Cómo entras">
        ${ROLES.map(([r, i, n]) => `<button role="radio" data-role="${r}" title="${n}">${icon(i, 19)}<span>${n}</span></button>`).join("")}
        <i class="lz-ink"></i>
      </div>
      <div class="lz-panel-head"></div>
      <div class="lz-list" id="picker"></div>
      <footer class="lz-panel-foot"></footer>
    </aside>
    <div class="lz-dock"></div>
    <div class="lz-veil" hidden></div>`;

  const ui = Object.fromEntries(["rail", "camps", "rail-foot", "tabs", "notice", "body", "hero", "me", "face", "dot", "roles", "panel-head", "list", "panel-foot", "dock", "veil", "scene", "still", "stage"].map(k => [k.replace(/-(\w)/g, (m, c) => c.toUpperCase()), $(".lz-" + k, app)]));
  const put = (node, html) => { if (node._h === html) return false; node._h = html; node.innerHTML = html; return true; };
  const camp = () => S.info.campaigns.find(c => c.id === S.camp) || null;
  const liveCamp = () => S.info.campaigns.find(c => c.live) || null;
  const seat = () => S.role === "player" && camp() ? savedSeat(camp().id, "player") : null;
  /* El personaje que llevo: lo dice el servidor, no lo que recuerde el aparato */
  const mine = () => { const m = S.info.me, c = camp(); return m && c && m.campaign === c.id && m.charId ? c.players.find(p => p.id === m.charId) || null : null; };

  /* ---------- La escena ---------- */
  const scenes = createScenes(ui.scene, { still: reducedMotion(), onFail: () => app.classList.add("lz-noscene"), onShow: (id, live) => { if (id !== shown) return; app.classList.toggle("lz-viva", live); app.classList.toggle("lz-painted", !live); } });
  if (!scenes) app.classList.add("lz-noscene");
  if (scenes && S.still) scenes.pause(true);
  const wide = matchMedia("(min-width: 901px)");
  const aim = () => scenes && scenes.focus(wide.matches && S.role !== "screen" ? .055 : 0);
  wide.addEventListener("change", aim);
  aim();
  const version = () => S.info.version || (DEMO && S.versions[0] ? S.versions[0].version : "");
  let shown = "";
  function setScene(id) {
    if (!id || id === shown) return;
    /* La animación entra cuando ha llegado; hasta entonces se ve su foto */
    const first = !shown || painted(shown);
    shown = id;
    if (first || painted(id)) app.classList.remove("lz-viva");
    ui.still.src = `art/escenas/${id}.webp`;
    app.classList.toggle("lz-painted", painted(id));
    if (scenes) { scenes.pause(S.still || painted(id)); if (!painted(id)) scenes.show(id, { instant: first }); }
    playSound();
  }

  /* ---------- Sonido ---------- */
  let audio = null;
  function playSound() {
    const src = S.sound && !document.hidden && !S.leaving ? `sonidos/${(SCENES.find(s => s[0] === shown) || SCENES[0])[2]}.mp3` : "";
    if (audio && audio.dataset.src === src) return;
    if (audio) { const old = audio; audio = null; fade(old, 0, src ? 3000 : 900).then(() => old.pause()); }
    if (!src) return;
    const a = new Audio(src);
    a.loop = true; a.volume = 0; a.dataset.src = src;
    audio = a;
    a.play().then(() => audio === a && fade(a, .4, 3000)).catch(() => { if (audio === a) audio = null; });
  }
  function fade(a, to, ms) {
    /* Un solo fundido por audio, con curva de seno: al cruzarse dos músicas no
       hay ni bache ni escalón, y cambiar deprisa de escena no los enfrenta */
    clearInterval(a._fade);
    const from = a.volume, t0 = performance.now();
    return new Promise(done => { const k = a._fade = setInterval(() => { const x = Math.min(1, (performance.now() - t0) / ms), y = to > from ? Math.sin(x * Math.PI / 2) : 1 - Math.cos(x * Math.PI / 2); a.volume = Math.max(0, Math.min(1, from + (to - from) * y)); if (x === 1) { clearInterval(k); done(); } }, 40); });
  }
  const onHide = () => playSound();
  document.addEventListener("visibilitychange", onHide);

  /* ---------- Pintar ---------- */
  function paint() {
    if (S.leaving) return;
    const c = camp();
    app.dataset.role = S.role;
    useArtSet(c && c.artSet);
    app.classList.toggle("lz-tv", S.role === "screen");
    app.classList.toggle("lz-live", !!(c && c.live));
    app.classList.toggle("lz-offline", S.offline);
    setScene(c ? c.scene : DEFAULT_SCENE);
    paintRail(); paintTabs(); paintBody(); paintPanel(); paintHero(); paintDock(); paintTools();
  }

  function paintTools() {
    const b1 = $('[data-act="sound"]', app), b2 = $('[data-act="still"]', app);
    put(b1, icon(S.sound ? "volume" : "volumeOff", 18)); b1.title = S.sound ? "Quitar el sonido" : "Poner el sonido de la escena"; b1.setAttribute("aria-label", b1.title); b1.setAttribute("aria-pressed", String(S.sound));
    put(b2, icon(S.still ? "play" : "pause", 18)); b2.title = S.still ? "Mover la escena" : "Parar la escena"; b2.setAttribute("aria-label", b2.title);
    b2.hidden = !scenes || reducedMotion() || painted(shown);
  }

  function paintRail() {
    const list = S.info.campaigns;
    put(ui.camps, list.map((c, i) => `<button class="lz-camp ${c.live ? "live" : ""} ${c.hidden ? "ghosted" : ""}" role="tab" data-camp="${esc(c.id)}" style="--i:${i}" title="${esc(c.title)}" data-keep>
        <span class="lz-emblem">${icon(c.emblem, 22)}</span><span class="lz-camp-name">${esc(c.title)}</span>${c.live ? `<i class="lz-pulse"></i>` : ""}</button>`).join("")
      + (S.info.dm && S.role === "dm" ? `<button class="lz-camp add" data-act="new" title="Nueva campaña" aria-label="Nueva campaña"><span class="lz-emblem">${icon("plus", 20)}</span><span class="lz-camp-name">Nueva</span></button>` : "")
      + `<i class="lz-here"></i>`);
    ui.camps.querySelectorAll("[data-camp]").forEach(b => b.setAttribute("aria-selected", String(b.dataset.camp === S.camp)));
    const cur = ui.camps.querySelector('[aria-selected="true"]'), here = ui.camps.querySelector(".lz-here");
    if (cur && here) { here.style.opacity = "1"; here.style.transform = wide.matches ? `translateY(${cur.offsetTop}px)` : `translateX(${cur.offsetLeft}px)`; }
    const u = S.info.update;
    const has = S.role === "dm" && u && ["new", "confirm", "downloading", "verifying", "installing", "restarting"].includes(u.state);
    put(ui.railFoot, has ? `<button class="lz-up ${u.state === "new" || u.state === "confirm" ? "" : "busy"}" data-tab="novedades" title="Hay una versión nueva" aria-label="Hay una versión nueva">${icon("download", 20)}<i></i></button>` : "");
  }

  function paintTabs() {
    const tabs = [["resumen", "Resumen"], ["novedades", "Novedades"], ["entrar", "Cómo entrar"], ...(S.role === "dm" && S.info.dm && camp() ? [["campana", "Campaña"]] : [])];
    if (!tabs.some(x => x[0] === S.tab)) S.tab = "resumen";
    const fresh = version() && memo.get("seen") !== version();
    put(ui.tabs, tabs.map(([k, n]) => `<button role="tab" data-tab="${k}">${n}${k === "novedades" && fresh ? `<i class="lz-new"></i>` : ""}</button>`).join("") + `<i class="lz-ink"></i>`);
    ink(ui.tabs, `[data-tab="${S.tab}"]`, "aria-selected");
  }
  /* La raya que se desliza bajo la opción elegida */
  function ink(box, sel, attr) {
    box.querySelectorAll("button").forEach(b => b.setAttribute(attr, String(b.matches(sel))));
    const b = box.querySelector(sel), i = box.querySelector(".lz-ink");
    if (b && i) i.style.transform = `translateX(${b.offsetLeft}px) scaleX(${b.offsetWidth / 100})`;
  }

  /* ---------- El centro ---------- */
  function paintBody() {
    const html = S.tab === "novedades" ? newsHTML() : S.tab === "entrar" ? joinHTML() : S.tab === "campana" ? campHTML() : homeHTML();
    if (ui.body.dataset.tab !== S.tab) {
      ui.body.dataset.tab = S.tab;
      ui.body._h = null;
      ui.body.classList.remove("swap"); void ui.body.offsetWidth; ui.body.classList.add("swap");
      ui.body.scrollTop = 0;
    }
    /* Mientras se escribe en la pestaña de la campaña no se repinta debajo del cursor */
    if (S.tab === "campana" && ui.body._h && ui.body.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (put(ui.body, html) && S.tab === "resumen" && installBox) installBox();
    if (scenes) scenes.dim(S.tab === "resumen" ? 1 : .38);
    app.dataset.tab = S.tab;
  }

  const since = at => {
    if (!at) return "";
    const d = Math.round((Date.now() - at) / 864e5), f = new Intl.RelativeTimeFormat(currentLang(), { numeric: "auto" });
    return d < 1 ? f.format(0, "day") : d < 30 ? f.format(-d, "day") : f.format(-Math.round(d / 30), "month");
  };

  function homeHTML() {
    const c = camp();
    if (!S.ready) return `<div class="lz-title"><h1 data-keep>Mesa</h1><p class="lz-tag">${S.offline ? whyLost() : "Abriendo la mesa"}</p></div>`;
    if (!c) return `<div class="lz-title"><h1 data-keep>Mesa</h1><p class="lz-tag">El DM todavía no ha preparado ninguna campaña.</p></div>`;
    const p = plan(), players = c.players, ready = players.filter(x => x.taken).length;
    const latest = S.versions[0];
    const others = S.role !== "dm" && !c.live && liveCamp();
    return `
      <div class="lz-title" data-swap="${esc(c.id)}">
        <p class="lz-status ${c.live ? "live" : ""}"><i></i><span>${c.live ? "En directo" : S.role === "dm" ? "En preparación" : "Todavía no ha empezado"}</span>${c.hidden ? `<em>${icon("eyeOff", 13)}<span>Solo la ves tú</span></em>` : ""}${c.locked ? `<em>${icon("lock", 13)}<span>Mesa cerrada</span></em>` : ""}</p>
        <h1 data-keep>${esc(c.title)}</h1>
        ${c.tagline ? `<p class="lz-tag" data-keep>${esc(c.tagline)}</p>` : ""}
      </div>
      <div class="lz-actions">${playHTML(p)}</div>
      ${others ? `<button class="lz-other" data-camp="${esc(others.id)}"><i></i><span>Ahora mismo se juega</span> <b data-keep>${esc(others.title)}</b></button>` : ""}
      <div class="lz-cards">
        <button class="lz-card" data-act="party" style="--i:0"><small>La party</small>
          <span class="lz-stack">${players.slice(0, 6).map(x => faceHTML(x, "sm")).join("") || `<span class="lz-empty-face">${icon("users", 18)}</span>`}${players.length > 6 ? `<b data-keep>+${players.length - 6}</b>` : ""}</span>
          <span class="lz-card-t">${players.length ? (c.live ? `${ready} de ${players.length} en la mesa` : `${ready} de ${players.length} ${players.length === 1 ? "listo" : "listos"}`) : "Sin personajes todavía"}</span></button>
        ${latest ? `<button class="lz-card" data-tab="novedades" style="--i:1"><small>Notas del parche</small><b class="lz-card-v" data-keep>${esc(latest.version)}</b><span class="lz-card-t" data-keep>${esc(say(latest.titulo))}</span></button>` : ""}
        ${S.role === "dm"
          ? `<button class="lz-card" data-tab="entrar" style="--i:2"><small>Invitar a la mesa</small><b class="lz-card-v">${icon("wifi", 22)}</b><span class="lz-card-t" data-keep>${esc(address().replace(/^https?:\/\//, ""))}</span></button>`
          : S.role === "screen" ? "" : `<button class="lz-card" data-act="create" style="--i:2"><small>Creador de personajes</small><b class="lz-card-v">${icon("wand", 22)}</b><span class="lz-card-t">Hazte un héroe paso a paso</span></button>`}
      </div>
      <div class="install hidden" id="install"></div>
      ${DEMO ? `<div class="demo-note lz-demo"><b>Versión de prueba</b><p>Todo corre en este navegador, sin servidor. Entra como <b>DM</b> aquí y abre la <b>Pantalla</b> en otra pestaña.</p><p>Para jugar con los móviles de tus jugadores hace falta el servidor: <a href="https://github.com/aleexnager/DnD/archive/refs/heads/main.zip" rel="noopener">descargar Mesa</a> y abrir <i>Abrir Mesa</i>.</p></div>` : ""}`;
  }

  /* Qué hace el botón grande ahora mismo */
  function plan() {
    const c = camp(), live = liveCamp();
    if (S.offline) return { label: "Sin conexión", off: true, hint: S.ready ? whyLost() : "Se vuelve a intentar solo" };
    if (!c) return { label: "Esperando al DM", off: true, waiting: true };
    if (S.role === "dm") {
      if (!S.info.dm) return { label: "Entrar como DM", act: "login", hint: DEMO ? "En la versión de prueba no hace falta código." : "Con el código que sale en la ventana de Mesa" };
      return c.live ? { label: "Continuar", act: "dm", hint: "Tus jugadores ya pueden entrar", more: true }
        : { label: "Empezar partida", act: "start", hint: live ? "La campaña que está en directo se cerrará" : "Tus jugadores entran en cuanto la inicies", more: true };
    }
    if (c.locked && !mine()) return { label: "Mesa cerrada", off: true, hint: "Pídele al DM que la abra" };
    if (S.role === "screen") return c.live ? { label: "Proyectar", act: "screen", hint: "Doble clic para pantalla completa" } : { label: "Esperando al DM", off: true, waiting: true, hint: "La pantalla se encenderá sola" };
    const me = mine();
    if (c.live) return me ? { label: "Jugar", act: "play", hint: "" } : { label: "Entrar sin personaje", act: "play", soft: true, hint: "O elige uno de la lista antes de entrar" };
    return me ? { label: "Esperando al DM", off: true, waiting: true, hint: "Personaje listo. Entrarás en cuanto empiece" } : { label: "Elegir personaje", act: "party", soft: true, hint: "Déjalo listo antes de la sesión" };
  }
  function playHTML(p) {
    const me = S.role === "player" && mine();
    return `<div class="lz-play-row"><button class="lz-play ${p.soft ? "soft" : ""} ${p.waiting ? "waiting" : ""}" id="go" ${p.off ? "disabled" : `data-act="${p.act}"`}><span class="lz-play-in">${p.waiting ? `<i class="lz-hour">${icon("hourglass", 18)}</i>` : ""}<span>${p.label}</span></span></button>
      ${p.more ? `<button class="lz-more" data-act="more" aria-label="Más opciones" aria-haspopup="menu" title="Más opciones">${icon("down", 18)}</button>` : ""}
      ${p.hint || me ? `<p class="lz-hint">${me ? `<span class="lz-as">${faceHTML(me, "xs")}<b data-keep>${esc(me.name)}</b></span>` : ""}${p.hint ? `<span>${p.hint}</span>` : ""}</p>` : ""}</div>`;
  }
  /* En el móvil, el botón vive abajo, siempre a mano */
  function paintDock() {
    put(ui.dock, S.ready && camp() && S.tab === "resumen" ? `<div class="lz-as-who" role="radiogroup" aria-label="Cómo entras">
      ${ROLES.map(([r, i, n]) => `<button role="radio" data-role="${r}" aria-checked="${r === S.role}">${icon(i, 16)}<span>${n}</span></button>`).join("")}</div>${playHTML(plan())}` : "");
  }

  const faceHTML = (x, size = "") => x.avatarId
    ? `<img class="lz-av ${size}" style="--tone:${esc(x.color)}" src="${imgURL(x.avatarId)}" alt="">`
    : `<span class="lz-av ${size}" style="--tone:${esc(x.color)}">${esc(initials(x.name))}</span>`;

  /* ---------- El personaje elegido, en grande ---------- */
  function paintHero() {
    const c = camp(), x = c && S.tab === "resumen" && S.role !== "screen" && c.players.find(p => p.id === S.focus);
    if (!x) { if (ui.hero._h) { ui.hero.classList.remove("in"); ui.hero._h = ""; ui.hero._id = ""; clearTimeout(ui.hero._t); ui.hero._t = setTimeout(() => { if (!ui.hero._h) ui.hero.innerHTML = ""; }, 260); } app.classList.remove("has-hero"); return; }
    clearTimeout(ui.hero._t);
    app.classList.add("has-hero");
    const st = styleOf(x), me = mine(), own = me && me.id === x.id;
    const art = st.cls !== "neutral" ? `<img class="lz-hero-art" src="${x.avatarId ? imgURL(x.avatarId) : altImage(`art/creador/fotos/clase/${st.cls}.webp`)}" data-alt="art/creador/${st.cls}.svg" alt="">` : x.avatarId ? `<img class="lz-hero-art" src="${imgURL(x.avatarId)}" alt="">` : `<span class="lz-hero-ini" style="--tone:${esc(x.color)}">${esc(initials(x.name))}</span>`;
    const swap = ui.hero._id !== x.id;
    const changed = put(ui.hero, `<article class="lz-champ ${st.classes}" style="--tone:${esc(x.color)}">
        <div class="lz-champ-art">${art}${fxHTML(st)}</div>
        <button class="lz-champ-x" data-act="unfocus" aria-label="Cerrar">${icon("close", 16)}</button>
        <div class="lz-champ-txt">
          <small data-keep>${esc(styleLabel(st, currentLang()).split(" · ")[0])}</small>
          <h2 data-keep>${esc(x.name)}</h2>
          <p>${[x.className, x.race, `nivel ${x.level}`].filter(Boolean).map(s => `<span>${esc(s)}</span>`).join("")}</p>
          <ul class="lz-stats"><li><b data-keep>${x.maxHp || 0}</b><span>PV</span></li><li><b data-keep>${x.ac || 0}</b><span>CA</span></li><li><b data-keep>${x.speed || 0}</b><span>Velocidad</span></li></ul>
          <ul class="lz-abil">${[["FUE", x.str], ["DES", x.dex], ["CON", x.con], ["INT", x.int], ["SAB", x.wis], ["CAR", x.cha]].map(([n, v]) => `<li><small>${n}</small><b data-keep>${mod(v)}</b></li>`).join("")}</ul>
          ${S.role === "player" ? own
            ? `<button class="btn" data-act="drop">Soltar este personaje</button>`
            : x.taken ? `<p class="lz-taken">${icon("user", 14)}<span data-keep>${esc(x.takenBy)}</span></p>` : `<button class="btn primary" data-act="claim" data-id="${esc(x.id)}">${withIcon("check", "Jugar con este personaje")}</button>`
            : x.taken ? `<p class="lz-taken">${icon("user", 14)}<span data-keep>${esc(x.takenBy)}</span></p>` : ""}
        </div>${sigilHTML(st)}</article>`);
    ui.hero._id = x.id;
    if (changed) {
      const img = $(".lz-hero-art", ui.hero);
      if (img && img.dataset.alt) img.addEventListener("error", () => { const a = img.dataset.alt; if (a) { img.dataset.alt = ""; img.src = a; img.classList.add("svg"); } });
      if (swap) { ui.hero.classList.remove("in"); void ui.hero.offsetWidth; }
      ui.hero.classList.add("in");
    }
  }

  /* ---------- La derecha: quién juega ---------- */
  function paintPanel() {
    const nameBox = $("#name", app);
    ui.roles.querySelectorAll("[data-role]").forEach(b => b.setAttribute("aria-checked", String(b.dataset.role === S.role)));
    ink(ui.roles, `[data-role="${S.role}"]`, "aria-checked");
    const me = mine();
    put(ui.face, me ? faceHTML(me) : `<span class="lz-av" style="--tone:#c89b4a">${esc(initials(nameBox.value || "?"))}</span>`);
    ui.dot.className = "lz-dot " + (S.offline ? "off" : "on");
    ui.dot.title = S.offline ? "Sin conexión" : "Conectado";
    const c = camp();
    if (S.role === "dm" && !S.info.dm) {
      put(ui.panelHead, "");
      if (!ui.list.querySelector("#pin")) {
        put(ui.list, `<form class="lz-login"><h3>${icon("key", 18)}<span>Entrar como DM</span></h3>
          ${DEMO ? `<p>En la versión de prueba no hace falta código.</p><input id="pin" type="hidden" value="demo">` : `<p>El código de seis cifras sale en la ventana donde arrancaste Mesa. Este aparato lo recordará.</p>
          <label class="field" id="pinField"><span>Código del DM</span><input id="pin" inputmode="numeric" autocomplete="off" maxlength="12"></label>`}
          <p class="form-error hidden" id="gateError" role="alert"></p><button class="btn primary">Entrar</button></form>`);
      }
      put(ui.panelFoot, "");
      return;
    }
    if (!c || !S.ready) { put(ui.panelHead, ""); put(ui.list, `<p class="lz-none">${S.offline ? "Sin conexión con la mesa" : "Nadie por aquí todavía"}</p>`); put(ui.panelFoot, ""); return; }
    if (ui.panelHead._for !== c.id + S.role) { ui.panelHead._for = c.id + S.role; ui.panelHead._h = null; S.query = ""; ui.list.classList.remove("enter"); void ui.list.offsetWidth; ui.list.classList.add("enter"); }
    put(ui.panelHead, `<h3><span>Personajes</span><b data-keep>${c.players.length}</b></h3>${c.players.length > 7 ? `<label class="lz-search">${icon("search", 15)}<input id="lzFind" placeholder="Buscar" aria-label="Buscar personaje"></label>` : ""}`);
    const q = S.query.trim().toLowerCase();
    const list = c.players.filter(p => !q || `${p.name} ${p.className} ${p.race}`.toLowerCase().includes(q));
    const rows = arr => arr.map((p, i) => {
      const own = me && me.id === p.id, st = styleOf(p);
      return `<button class="lz-row ${p.id === S.focus ? "sel" : ""} ${own ? "own" : ""} ${p.taken && !own ? "taken" : ""} st-c-${st.cls}" data-char="${esc(p.id)}" style="--i:${i}">
        ${faceHTML(p)}<span class="lz-row-t"><b data-keep>${esc(p.name)}</b><small><span>${esc(p.className || "Aventurero")}</span> <span>nivel ${p.level}</span></small></span>
        ${p.taken ? `<span class="lz-who ${p.ready ? "ready" : ""}"><i></i><span data-keep>${esc(own ? t("Tú") : p.takenBy)}</span></span>` : ""}</button>`;
    }).join("");
    const group = (n, arr) => arr.length ? `<h4><span>${n}</span><b data-keep>${arr.length}</b></h4>${rows(arr)}` : "";
    const waiting = S.role === "dm" ? (c.waiting || []).filter(w => !w.charId) : [];
    put(ui.list, (S.role === "player"
      ? group("Tu personaje", list.filter(p => me && p.id === me.id)) + group("Libres", list.filter(p => !p.taken)) + group("Con jugador", list.filter(p => p.taken && !(me && p.id === me.id)))
      : group(c.live ? "En la mesa" : "Listos", list.filter(p => p.taken)) + group("Libres", list.filter(p => !p.taken)))
      + (waiting.length ? `<h4><span>Eligiendo personaje</span><b data-keep>${waiting.length}</b></h4>${waiting.map(w => `<p class="lz-guest">${icon("user", 15)}<span data-keep>${esc(w.name)}</span></p>`).join("")}` : "")
      || `<div class="lz-none">${q ? icon("users", 26) : sceneHTML("mesa")}<p>${q ? "Nadie se llama así" : S.role === "screen" ? "Aún no hay personajes" : "Esta campaña aún no tiene personajes"}</p></div>`);
    put(ui.panelFoot, S.role === "screen" ? "" : `<button class="lz-create" data-act="create">${withIcon("userPlus", "Crear personaje", 18)}</button><button class="lz-tool" data-act="chars" title="Traer o llevar personajes" aria-label="Traer o llevar personajes">${icon("more", 18)}</button>`);
  }

  /* ---------- Notas del parche ---------- */
  const KIND = { nuevo: ["sparkle", "Nuevo"], mejora: ["up", "Mejora"], arreglo: ["check", "Arreglo"] };
  const DATA = { igual: ["check", "Tus campañas siguen igual"], convierte: ["redo", "Tus campañas se convierten solas"], manual: ["flag", "Hay algo que revisar a mano"] };
  function versionHTML(v, tag = "") {
    const kinds = Object.keys(KIND).map(k => [k, (v.cambios || []).filter(c => c.tipo === k)]).filter(x => x[1].length);
    const d = v.datos;
    return `<article class="lz-patch"><header><b data-keep>${esc(v.version)}</b><div><h3 data-keep>${esc(say(v.titulo))}</h3><time data-keep>${esc(v.fecha ? new Date(v.fecha + "T12:00:00").toLocaleDateString(currentLang(), { day: "numeric", month: "long", year: "numeric" }) : "")}</time></div>${tag}</header>
      ${v.resumen ? `<p class="lz-patch-sum" data-keep>${esc(say(v.resumen))}</p>` : ""}
      ${kinds.map(([k, arr]) => `<section class="k-${k}"><h4>${icon(KIND[k][0], 14)}<span>${KIND[k][1]}</span></h4><ul>${arr.map(c => `<li data-keep>${esc(say(c))}</li>`).join("")}</ul></section>`).join("")}
      ${d ? `<section class="lz-data d-${esc(d.estado)}"><h4>${icon((DATA[d.estado] || DATA.igual)[0], 14)}<span>${(DATA[d.estado] || DATA.igual)[1]}</span></h4><p data-keep>${esc(say(d))}</p>${(d.puntos || []).length ? `<ul>${d.puntos.map(c => `<li data-keep>${esc(say(c))}</li>`).join("")}</ul>` : ""}</section>` : ""}
    </article>`;
  }
  const PART = { personajes: "Personajes", mapas: "Mapas", bestiario: "Bestiario", biblioteca: "Biblioteca", conjuros: "Conjuros", campana: "Campaña" };
  const FIELD = { items: "inventario", attacks: "ataques", spellbook: "conjuros", features: "rasgos", notes: "notas", resources: "recursos", skills: "habilidades", saves: "salvaciones", walls: "muros", edges: "muros y puertas", shapes: "áreas", pins: "marcadores", sounds: "sonidos", portals: "portales", drawings: "dibujos", imageId: "plano", avatarId: "retrato", explored: "zonas exploradas" };
  function lostHTML(report) {
    return report.games.filter(g => g.error || g.lost.length).map(g => `<div class="lz-lost"><b data-keep>${esc(g.title || "")}</b>${g.error ? `<p>No se puede abrir con la versión nueva</p>` : `<ul>${g.lost.map(l => `<li><span>${PART[l.part] || esc(l.part)}</span>: <span>${l.field ? esc(FIELD[l.field.split(".")[0]] || l.field) : "fichas enteras"}</span>${l.names.length ? ` <small data-keep>(${esc(l.names.join(", "))})</small>` : ""}</li>`).join("")}</ul>`}</div>`).join("");
  }
  const STEPS = [["downloading", "Descargando"], ["verifying", "Comprobando tus campañas"], ["installing", "Copia de seguridad e instalación"], ["restarting", "Reiniciando Mesa"]];
  const MANUAL = {
    dirty: "Esta carpeta es un clon de git con cambios sin guardar. Guárdalos y usa git pull en la rama main.",
    branch: "Esta carpeta es un clon de git en otra rama. Cambia a main y usa git pull.",
    nogit: "Esta carpeta es un clon de git, pero no se encuentra el programa git en este ordenador.",
    readonly: "Mesa no tiene permiso para escribir en su propia carpeta. Muévela a Documentos y vuelve a abrirla."
  };
  function updateHTML() {
    const u = S.info.update;
    if (S.role !== "dm" || !u) return `<div class="lz-update flat"><p>${icon("check", 16)}<span>Versión instalada</span> <b data-keep>${esc(version())}</b></p>${S.role !== "dm" && !DEMO ? `<small>Las actualizaciones las instala el DM desde su launcher.</small>` : DEMO ? `<small>La versión de prueba siempre es la última.</small>` : ""}</div>`;
    const step = STEPS.findIndex(s => s[0] === u.state);
    if (step >= 0) return `<div class="lz-update busy"><h3>Actualizando Mesa</h3><ol>${STEPS.map(([k, n], i) => `<li class="${i < step ? "done" : i === step ? "now" : ""}">${i < step ? icon("check", 14) : `<i></i>`}<span>${n}</span></li>`).join("")}</ol>
      <div class="lz-bar"><i style="transform:scaleX(${(Math.min(1, (step + (u.state === "downloading" ? u.progress || .05 : .5)) / STEPS.length)).toFixed(3)})"></i></div>${u.state === "downloading" ? `<button class="btn sm" data-act="up-cancel">Cancelar</button>` : `<small>No cierres la ventana de Mesa</small>`}</div>`;
    if (u.state === "confirm") return `<div class="lz-update warn"><h3>${icon("flag", 18)}<span>Hay datos que no caben en la versión nueva</span></h3><p>Se ha probado con una copia de tus campañas y esto se perdería. No se ha instalado nada todavía.</p>${lostHTML(u.report)}
      <p>Antes de instalar se guarda una copia de seguridad. También puedes exportar la campaña entera desde su pestaña.</p>
      <div class="lz-btns"><button class="btn primary" data-act="up-cancel">Quedarme como estoy</button><button class="btn danger" data-act="up-force">Actualizar igualmente</button></div></div>`;
    if (u.state === "new") {
      const v = u.kind === "version", first = v && u.notes && u.notes[0];
      return `<div class="lz-update new"><small>${v ? "Versión nueva" : "Mejoras nuevas"}</small><h2 data-keep>${esc(v ? u.latest.version : first ? say(first.titulo) : u.latest.version)}${first ? `<span>${esc(say(first.titulo))}</span>` : ""}</h2>
        ${u.error ? `<p class="form-error">${icon("info", 15)}<span>${esc(u.error)}</span></p>` : ""}
        ${u.mode === "manual" ? `<p>${MANUAL[u.why] || MANUAL.readonly}</p>` : `<p>Se guarda una copia de seguridad, se comprueba que tus campañas caben en la versión nueva y Mesa se reinicia sola. Quien esté conectado vuelve a entrar sin hacer nada.</p>
        <div class="lz-btns"><button class="btn primary lz-go-up" data-act="up-install">${withIcon("download", "Actualizar ahora", 18)}</button><button class="btn" data-act="up-later">Más tarde</button></div>`}</div>
        ${(u.notes || []).map(n => versionHTML(n, `<span class="lz-chip">Por instalar</span>`)).join("")}
        ${(u.commits || []).length ? `<details class="lz-commits"><summary>Todos los cambios, uno a uno</summary><ul data-keep>${u.commits.map(c => `<li><code>${esc(c.sha)}</code>${esc(c.title)}</li>`).join("")}</ul></details>` : ""}`;
    }
    const inst = u.installed;
    return `${inst ? `<div class="lz-update ${inst.failed ? "warn" : "done"}"><h3>${icon(inst.failed ? "flag" : "check", 18)}<span>${inst.failed ? "La versión nueva no arrancó y se ha vuelto a la anterior" : "Mesa se ha actualizado"}</span></h3><p>${inst.failed ? "Tus campañas están como estaban." : "Tus campañas, personajes y mapas están aquí, como los dejaste."}</p><button class="btn sm" data-act="up-seen">Entendido</button></div>` : ""}
      <div class="lz-update flat"><p>${icon("check", 16)}<span>${u.state === "current" ? "Tienes la última versión" : "Versión instalada"}</span> <b data-keep>${esc(u.version)}</b></p>
      ${u.state === "off" ? `<small>La búsqueda de versiones nuevas está desactivada.</small>` : `<button class="btn sm" data-act="up-check" ${u.state === "checking" ? "disabled" : ""}>${u.state === "checking" ? "Buscando" : "Buscar ahora"}</button>`}
      ${u.error ? `<small class="bad">${esc(u.error)}</small>` : ""}</div>`;
  }
  function newsHTML() {
    return `<div class="lz-page"><h2 class="lz-h">Notas del parche</h2>${updateHTML()}${S.versions.map((v, i) => versionHTML(v, v.version === version() ? `<span class="lz-chip on">Instalada</span>` : "")).join("")}</div>`;
  }

  /* ---------- Cómo entrar ---------- */
  const isLocal = /^(localhost|127\.|\[::1\])/.test(location.hostname);
  function address() {
    if (S.info.publicUrl) return S.info.publicUrl;
    if (isLocal && S.info.addresses && S.info.addresses[0]) return S.info.addresses[0];
    return location.origin + location.pathname.replace(/index\.html$/, "").replace(/\/$/, "");
  }
  function joinHTML() {
    const i = S.info, tun = i.tunnel || {}, addrs = isLocal && i.addresses && i.addresses.length ? i.addresses : [address()];
    const host = S.role === "dm" && i.dm, own = host && i.fixed;
    /* La dirección fija solo se toca en el ordenador donde está abierta Mesa */
    const setup = host && isLocal && location.protocol === "http:" ? `<button class="btn sm" data-act="net-own">${own ? "Configurar la dirección fija" : "Usar mi propio dominio"}</button>` : "";
    const row = a => `<div class="addr-row"><code class="addr" data-keep>${esc(a)}</code><button class="btn sm" data-copy="${esc(a)}">${withIcon("copy", "Copiar", 16)}</button></div>`;
    return `<div class="lz-page"><h2 class="lz-h">Cómo entrar</h2>
      <ol class="lz-steps"><li><b>Abre la dirección</b><span>En el móvil, la tableta o el ordenador de cada uno. No hay que instalar nada.</span></li><li><b>Pon tu nombre y elige personaje</b><span>O créalo con el asistente. Se puede hacer días antes, sin esperar a nadie.</span></li><li><b>Espera al DM</b><span>En cuanto inicie la sesión, entras sin tocar nada.</span></li></ol>
      ${DEMO ? `<div class="lz-box"><h3>${icon("tv", 17)}<span>Versión de prueba</span></h3><p>Todo ocurre en este navegador: abre otra pestaña con el papel de jugador o de pantalla.</p>${row(address() + "/")}</div>` : `
      ${i.publicUrl ? `<div class="lz-box"><h3>${icon("globe", 17)}<span>Desde cualquier sitio</span></h3>${row(i.publicUrl)}<p>${tun.fixed ? "Es siempre la misma: tus jugadores pueden guardarla o instalar Mesa desde ella." : "Cualquiera con la dirección puede entrar: pásala solo a tu grupo."}</p>${host ? `<div class="lz-btns"><button class="btn sm" data-act="net-close">Dejar de compartir</button>${setup}</div>` : ""}</div>`
        : tun.state === "opening" ? `<div class="lz-box"><h3>${icon("globe", 17)}<span>Desde cualquier sitio</span></h3><p>${tun.fixed ? "Abriendo tu dirección fija. Suele tardar unos segundos." : "Abriendo la dirección de internet. Cloudflare suele tardar unos minutos en activarla. Aparecerá aquí en cuanto funcione."}</p>${host ? `<div class="lz-btns"><button class="btn sm" data-act="net-close">Cancelar</button></div>` : ""}</div>`
        : tun.state === "failed" ? `<div class="lz-box warn"><h3>${icon("globe", 17)}<span>No se ha podido abrir la dirección de internet</span></h3><p>${esc(tun.error || "")}</p>${host ? `<div class="lz-btns"><button class="btn sm" data-act="net-open">Volver a intentarlo</button>${setup}</div>` : ""}</div>`
        : host && location.protocol === "http:" ? `<div class="lz-box"><h3>${icon("globe", 17)}<span>Desde cualquier sitio</span></h3>${own ? `<p data-keep>${esc(own.host)}</p><p>Tu dirección fija está cerrada ahora mismo.</p>` : `<p>Para que alguien juegue desde su casa o con datos. Crea una dirección que sirve mientras Mesa esté abierta. Tarda unos minutos: ábrela un rato antes de jugar.</p>`}<div class="lz-btns"><button class="btn primary" data-act="net-open">${withIcon("globe", "Abrir por internet", 17)}</button>${setup}</div></div>` : ""}
      <div class="lz-box"><h3>${icon("wifi", 17)}<span>En la misma wifi</span></h3>${addrs.map(row).join("")}${addrs.length > 1 ? `<p>Hay varias redes en este ordenador: la buena suele empezar por 192.168.</p>` : ""}</div>
      ${S.role === "dm" && i.pin ? `<div class="lz-box"><h3>${icon("key", 17)}<span>Código del DM</span></h3><p>Para entrar como DM desde otro aparato. No se lo des a tus jugadores.</p>${row(i.pin)}</div>` : ""}`}</div>`;
  }

  /* Arte oficial o arte nuevo: un interruptor por campaña, antes de empezarla */
  const artSwitch = (cur, attr, off = false) => `<label class="lz-switch lz-art"><input type="checkbox" role="switch" ${attr} ${cur === "oleo" ? "checked" : ""} ${off ? "disabled" : ""}><i></i>
    <span><b>Arte nuevo</b><small>Apagado se juega con el arte oficial. Encendido cambian 84 criaturas, 9 clases y 8 trasfondos.</small>${off ? "<small>Para cambiarlo, termina antes la sesión.</small>" : ""}</span>
    <span class="lz-art-view" aria-hidden="true">${[["caras/cat-ogro.webp", "Oficial"], ["art/conjuntos/oleo/caras/cat-ogro.webp", "Nuevo"]].map(([img, name]) => `<figure><img src="${img}" alt="" loading="lazy"><figcaption>${name}</figcaption></figure>`).join("")}</span></label>`;

  /* ---------- La campaña, por dentro ---------- */
  function campHTML() {
    const c = camp();
    if (!c) return "";
    return `<div class="lz-page"><h2 class="lz-h">Campaña</h2>
      <div class="lz-form"><label class="field"><span>Nombre</span><input data-field="title" maxlength="60" value="${esc(c.title)}" data-keep></label>
        <label class="field"><span>Una frase para el launcher</span><input data-field="tagline" maxlength="180" value="${esc(c.tagline)}" placeholder="Lo que verán tus jugadores antes de entrar"></label></div>
      <h3 class="lz-sub">Escena</h3>${scenePick(c.scene)}
      <h3 class="lz-sub">Emblema</h3>${emblemPick(c.emblem)}
      <h3 class="lz-sub">Arte</h3>${artSwitch(c.artSet, `data-field="artSet" data-on="oleo"`, c.live)}
      <label class="lz-switch"><input type="checkbox" data-field="hidden" ${c.hidden ? "checked" : ""} ${c.live ? "disabled" : ""}><i></i><span><b>Solo la veo yo</b><small>No sale en el launcher de tus jugadores hasta que la inicies.</small></span></label>
      <h3 class="lz-sub">Llevar y traer</h3>
      <div class="lz-grid">
        ${tile("ex-todo", "download", "Exportar la campaña", "Todo en un archivo: personajes, mapas, bestiario, imágenes y sonidos")}
        ${tile("ex-personajes", "users", "Exportar los personajes", "Las fichas con sus retratos")}
        ${tile("ex-mapas", "map", "Exportar los mapas", "Con sus muros, luces, marcadores y planos")}
        ${tile("im", "upload", "Traer mapas o personajes", "De un archivo de Mesa, a esta campaña")}
      </div>
      <h3 class="lz-sub">Más</h3>
      <div class="lz-btns"><button class="btn" data-act="dup">${withIcon("copy", "Duplicar", 16)}</button><button class="btn danger" data-act="del">${withIcon("trash", "Mover a la papelera", 16)}</button></div>
      ${(S.info.trash || []).length ? `<h3 class="lz-sub">Papelera</h3><div class="lz-trash">${S.info.trash.map(x => `<div><b data-keep>${esc(x.title)}</b><small data-keep>${esc(since(x.at))}</small><button class="btn sm" data-restore="${esc(x.id)}">${withIcon("undo", "Recuperar", 15)}</button></div>`).join("")}</div>` : ""}</div>`;
  }
  const tile = (act, ic, a, b) => `<button class="lz-tile" data-act="${act}">${icon(ic, 20)}<span><b>${a}</b><small>${b}</small></span></button>`;
  const scenePick = cur => {
    const grid = list => `<div class="lz-scenes">${list.map(([id, n]) => `<button type="button" role="radio" aria-checked="${id === cur}" data-scene="${id}"><img src="${thumb(id)}" alt="" loading="lazy"><span>${n}</span></button>`).join("")}</div>`;
    return `<div class="lz-pick" role="radiogroup" aria-label="Escena">${grid(FIRST)}
      <details class="lz-mas" ${S.more || REST.some(s => s[0] === cur) ? "open" : ""}><summary>${icon("down", 18)}<b>Ver más escenas</b><small data-keep>${REST.length}</small></summary>${grid(REST)}</details></div>`;
  };
  const emblemPick = cur => `<div class="lz-emblems" role="radiogroup" aria-label="Emblema">${EMBLEMS.map(id => `<button type="button" role="radio" aria-checked="${id === cur}" data-emblem="${id}" aria-label="${id}">${icon(id, 20)}</button>`).join("")}</div>`;

  /* ---------- Avisos ---------- */
  function notice(text, tone = "bad") {
    ui.notice.className = "lz-notice " + (text ? "on " + tone : "");
    if (text) ui.notice.innerHTML = `${icon(tone === "bad" ? "info" : "check", 16)}<span>${esc(text)}</span><button class="lz-tool" data-act="hush" aria-label="Cerrar">${icon("close", 14)}</button>`;
  }
  const oops = e => { const m = (e && e.message) || String(e); const box = $("#gateError", app); if (box) { box.innerHTML = `${icon("info", 16)}<span>${esc(m)}</span>`; box.classList.remove("hidden"); } else notice(m); };
  const guard = async fn => { if (S.busy) return; S.busy = true; notice(""); try { return await fn(); } catch (e) { oops(e); } finally { S.busy = false; } };

  /* ---------- Sesiones ---------- */
  const myName = () => $("#name", app).value.trim();
  async function needName() {
    if (myName()) return myName();
    const old = seat();
    if (old && old.name) { $("#name", app).value = old.name; saveName(); return old.name; }
    return new Promise((yes, no) => {
      let ok = false;
      const body = el(`<div><label class="field"><span>Como te llaman en la mesa</span><input maxlength="24" autocomplete="nickname"></label></div>`);
      const take = () => { const v = body.querySelector("input").value.trim(); if (!v) return false; ok = true; $("#name", app).value = v; saveName(); yes(v); };
      const m = modal({ title: "¿Quién eres?", body, actions: [{ label: "Cancelar" }, { label: "Seguir", tone: "primary", run: take }], onClose: () => { if (!ok) setTimeout(() => { if (!ok) no(new Error("Escribe tu nombre para entrar.")); }, 0); } });
      body.querySelector("input").addEventListener("keydown", e => { if (e.key === "Enter" && take() !== false) m.close(); });
    });
  }
  const saveName = () => { try { localStorage.setItem("mesa.name", myName()); } catch {} };

  /* Un asiento de jugador en la campaña elegida, con ese personaje */
  async function sit(charId = null) {
    const c = camp(), name = await needName();
    let s = savedSeat(c.id, "player");
    if (s) {
      if (!await seatStillValid(s, c.id)) s = null;
      else if (s.name !== name) { await launcher.release(s.token).catch(() => {}); forgetSeat(s); s = null; }
    }
    if (!s) s = { ...await join({ name, role: "player", campaign: c.id, charId, lobby: true }), name };
    else if (charId) await launcher.ops(s.token, [{ type: "char.claim", id: charId }]);
    s = { ...s, campaign: c.id, charId: charId || s.charId || null };
    saveSeat(s);
    listen();
    return s;
  }
  const dmSeatFor = id => dmSeat(id, { name: myName() || "DM" });

  /* El salto a la partida: la mesa se abre, la escena se lanza hacia delante */
  async function go(session) {
    if (S.leaving) return;
    S.leaving = true;
    clearCount();
    stopListening();
    const calm = reducedMotion();
    app.classList.add("lz-leave");
    if (audio) { const a = audio; audio = null; fade(a, 0, 900).then(() => a.pause()); }
    if (scenes && !calm) scenes.launch(1250);
    const flash = el(`<div class="lz-flash" aria-hidden="true"></div>`);
    if (!calm) document.body.appendChild(flash);
    try {
      await enter(session, calm ? Promise.resolve() : wait(1180));
      close();
      flash.classList.add("out");
      setTimeout(() => flash.remove(), 900);
    } catch (e) { flash.remove(); S.leaving = false; app.classList.remove("lz-leave"); throw e; }
  }
  const doPlay = () => guard(async () => { const s = await sit(); await go({ ...s, role: "player" }); });
  const doScreen = () => guard(async () => { const c = camp(); await go({ ...await join({ name: "Pantalla", role: "screen", campaign: c.id }), name: "Pantalla" }); });
  const doDM = () => guard(async () => go(await dmSeatFor(S.camp)));
  const doStart = () => guard(async () => {
    const c = camp(), now = liveCamp();
    const inside = now && now.players.some(p => p.taken);
    if (inside && !await confirmBox(`Se cerrará «${now.title}», que está en directo, y sus jugadores volverán al launcher. ¿Iniciamos «${c.title}»?`, { danger: false, okLabel: "Iniciar" })) return;
    await launcher.command({ type: "start", id: c.id });
    await go(await dmSeatFor(c.id));
  });
  let autoDM = false;
  const doLogin = pin => guard(async () => { await launcher.login(pin); listen(); });

  /* Al empezar la sesión con todo listo, cuenta atrás y dentro */
  function clearCount() { if (S.count) { clearInterval(S.count); S.count = null; } ui.veil.hidden = true; }
  function countdown(run) {
    if (S.count || S.leaving) return;
    let n = 4;
    const c = camp(), me = mine();
    ui.veil.hidden = false;
    ui.veil.innerHTML = `<div class="lz-count" role="alertdialog" aria-label="La sesión empieza"><small>La sesión empieza</small><h2 data-keep>${esc(c.title)}</h2>${me ? faceHTML(me, "xl") : ""}<b class="lz-num" data-keep>${n}</b><div class="lz-btns"><button class="btn primary" data-act="now">Entrar ya</button><button class="btn" data-act="hold">Todavía no</button></div></div>`;
    S.go = () => { clearCount(); run(); };
    S.count = setInterval(() => {
      if (--n <= 0) return S.go();
      const b = $(".lz-num", ui.veil);
      b.textContent = n; b.classList.remove("tick"); void b.offsetWidth; b.classList.add("tick");
    }, 1000);
    const b = $('[data-act="now"]', ui.veil);
    if (b) b.focus();
  }

  /* ---------- Crear, traer y llevar ---------- */
  /* El creador y el importador trabajan sobre la partida abierta; aquí se les
     da una a medida: la sesión de esta campaña y lo justo del estado */
  async function borrow() {
    const c = camp(), s = S.role === "dm" ? await dmSeatFor(c.id) : await sit();
    store.session = s;
    store.doc = { session: { title: c.title, creatorArt: c.art || {} }, chars: c.players.map(p => ({ ...p })), maps: [], log: [] };
    return s;
  }
  const doCreate = () => guard(async () => {
    if (S.role === "dm" && !S.info.dm) return $("#pin", app) && $("#pin", app).focus();
    if (S.role === "player" && mine() && !await confirmBox("Ya tienes personaje en esta campaña. ¿Creamos otro y lo cambias por ese?", { danger: false, okLabel: "Crear otro" })) return;
    const s = await borrow();
    const { openBuilder } = await import("./creador.js");
    openBuilder({ onCreate: async fresh => {
      await launcher.ops(s.token, [{ type: "char.add", char: fresh }]);
      if (S.role === "player") saveSeat({ ...s, charId: fresh.id });
      S.focus = fresh.id;
      S.born = fresh.id;
      listen();
    } });
  });
  async function saveFile(name, data) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  const slug = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\W+/g, "-").replace(/^-|-$/g, "") || "campana";
  const doExport = what => guard(async () => {
    const c = camp();
    toast("Preparando el archivo");
    await saveFile(`${slug(c.title)}${what === "todo" ? "" : "-" + what}.mesa-${what === "todo" ? "campana" : what}.json`, await launcher.exportGame({ id: c.id, what }));
    toast("Archivo guardado en tus descargas", "good");
  });
  function doImport(into = "") {
    const input = document.createElement("input");
    input.type = "file"; input.accept = "application/json,.json";
    input.addEventListener("change", () => input.files[0] && guard(async () => {
      toast("Leyendo el archivo");
      const out = await launcher.importGame(await input.files[0].text(), into);
      if (out.id) pick(out.id);
      listen();
      const notes = (out.notes || []).map(n => n.kind === "newer" ? `<li>El archivo es de una versión más nueva de Mesa. Puede faltar algo: actualiza Mesa y vuelve a traerlo.</li>`
        : n.kind === "images" ? `<li><span>Imágenes o sonidos que no se han podido traer:</span> <b data-keep>${n.n}</b></li>`
        : `<li><span>Esto no existe en esta versión y no se ha traído:</span> <span data-keep>${esc(n.lost.map(l => `${t(PART[l.part] || l.part)}: ${t(FIELD[l.field.split(".")[0]] || l.field)}`).join(", "))}</span></li>`).join("");
      modal({ title: "Archivo traído", body: `<p class="prose"><span>Personajes:</span> <b data-keep>${out.chars}</b>. <span>Mapas:</span> <b data-keep>${out.maps}</b>.</p>${notes ? `<ul class="prose">${notes}</ul>` : `<p class="prose">Ha entrado todo, sin perder nada.</p>`}`, actions: [{ label: "Entendido", tone: "primary" }] });
    }));
    input.click();
  }
  function openNew() {
    const next = SCENES[S.info.campaigns.length % SCENES.length][0];
    const pickd = { scene: next, emblem: EMBLEMS[S.info.campaigns.length % EMBLEMS.length], artSet: "" };
    const body = el(`<div class="lz-newcamp"><label class="field"><span>Nombre</span><input id="ncTitle" maxlength="60" placeholder="La mina perdida"></label>
      <label class="field"><span>Una frase para el launcher</span><input id="ncTag" maxlength="180" placeholder="Lo que verán tus jugadores antes de entrar"></label>
      <h3 class="lz-sub">Escena</h3>${scenePick(pickd.scene)}<h3 class="lz-sub">Emblema</h3>${emblemPick(pickd.emblem)}<h3 class="lz-sub">Arte</h3>${artSwitch("", "data-new-art")}
      <button type="button" class="lz-tile" data-im>${icon("upload", 20)}<span><b>Traer de un archivo</b><small>Una campaña exportada, de esta versión o de otra, o una copia antigua</small></span></button></div>`);
    const radio = (sel, key) => on(body, "click", `[${sel}]`, (e, b) => { pickd[key] = b.getAttribute(sel); body.querySelectorAll(`[${sel}]`).forEach(x => x.setAttribute("aria-checked", String(x === b))); if (key === "scene") setScene(pickd.scene); });
    radio("data-scene", "scene"); radio("data-emblem", "emblem");
    on(body, "change", "[data-new-art]", (e, b) => { pickd.artSet = b.checked ? "oleo" : ""; });
    const m = modal({ title: "Nueva campaña", body, wide: true, onClose: () => setScene((camp() || {}).scene), actions: [{ label: "Cancelar" }, { label: "Crear", tone: "primary", run: () => {
      const title = $("#ncTitle", body).value.trim();
      if (!title) { $("#ncTitle", body).focus(); return false; }
      guard(async () => { const out = await launcher.command({ type: "create", title, tagline: $("#ncTag", body).value, ...pickd }); S.wantCamp = out.id; });
    } }] });
    $("[data-im]", body).addEventListener("click", () => { m.close(); doImport(); });
  }
  /* La dirección fija, con dominio propio en Cloudflare */
  function openOwn() {
    const now = S.info.fixed || null, service = "http://127.0.0.1:47820";
    const body = el(`<div class="lz-own"><p>Con un dominio en Cloudflare, tu mesa tiene siempre la misma dirección y se abre en segundos.</p>
      <ol><li>En el panel de Cloudflare, crea un túnel y copia su clave. Cada DM necesita el suyo.</li><li>Añade al túnel una ruta con la dirección que quieras y este servicio:<div class="addr-row"><code class="addr" data-keep>${service}</code><button type="button" class="btn sm" data-copy>${withIcon("copy", "Copiar", 16)}</button></div></li><li>Pon aquí la dirección y la clave.</li></ol>
      <p><a href="https://github.com/aleexnager/DnD/blob/main/docs/MANUAL.md#una-dirección-fija-con-tu-dominio" target="_blank" rel="noopener">Los pasos con detalle, en el manual</a></p>
      <label class="field"><span>Dirección</span><input id="owHost" maxlength="260" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="mesa.tudominio.com" value="${esc(now ? now.host : "")}"></label>
      <label class="field"><span>Clave del túnel</span><input id="owKey" type="password" maxlength="4000" autocomplete="off" placeholder="${now ? "Guardada. Escribe otra para cambiarla" : "Empieza por eyJ"}"></label>
      <label class="lz-check"><input type="checkbox" id="owAuto" ${!now || now.auto ? "checked" : ""}><span>Abrirla sola al arrancar Mesa</span></label>
      <p>La clave se guarda solo en este ordenador. No la compartas.</p>
      <p class="form-error hidden" id="owError" role="alert"></p></div>`);
    const fail = text => { const p = $("#owError", body); p.textContent = t(text); p.classList.remove("hidden"); };
    let busy = false;
    const send = async (action, extra) => {
      if (busy) return;
      busy = true;
      try {
        const out = await launcher.tunnel(action, extra);
        m.close();
        toast(action === "forget" ? "Dirección fija olvidada" : out.restart ? "Guardada. Cierra Mesa y vuelve a abrirla para usarla" : "Guardada. Abriendo tu dirección", "good");
      } catch (e) { fail(e.message); } finally { busy = false; }
    };
    const m = modal({ title: "Dirección fija", body, actions: [
      ...(now ? [{ label: "Olvidarla", run: () => { send("forget"); return false; } }] : [{ label: "Cancelar" }]),
      { label: "Guardar y abrir", tone: "primary", run: () => { send("save", { host: $("#owHost", body).value, token: $("#owKey", body).value, auto: $("#owAuto", body).checked }); return false; } }
    ] });
    on(body, "click", "[data-copy]", async () => { try { await navigator.clipboard.writeText(service); toast("Copiado", "good"); } catch { toast("No se pudo copiar: selecciónala y cópiala a mano", "bad"); } });
  }
  /* Primero qué pasa con las partidas; después, si es que sí */
  async function openUninstall() {
    const { folder, foreign } = await launcher.uninstall();
    const body = el(`<div class="choice-list"><p class="prose">Se quitan de este ordenador el programa, sus iconos y sus ajustes. ¿Qué hacemos con tus campañas, mapas y personajes?</p>
      <button type="button" class="choice" data-games="conservar"><span class="choice-ico">${icon("save", 26)}</span><span class="choice-text"><b>Conservarlos</b><small>Se quedan en su carpeta, y ahí estarán si vuelves a instalar Mesa.</small></span></button>
      <button type="button" class="choice" data-games="borrar"><span class="choice-ico">${icon("trash", 26)}</span><span class="choice-text"><b>Borrarlo todo</b><small>También las fotos y las copias de seguridad. No se puede recuperar.</small></span></button>
      ${foreign.length ? `<p class="prose"><span>En la carpeta de Mesa hay cosas que no son suyas y no se tocan:</span> <b data-keep>${esc(foreign.join(", "))}</b></p>` : ""}</div>`);
    const m = modal({ title: "Desinstalar Mesa", body, actions: [{ label: "Cancelar" }] });
    on(body, "click", "[data-games]", (e, b) => { m.close(); sureUninstall(b.dataset.games, folder); });
  }
  function sureUninstall(games, folder) {
    const all = games === "borrar", names = S.info.campaigns.map(c => c.title);
    const body = `${all
      ? `<p class="prose">Se borra Mesa entera con todo lo que has creado. No va a la papelera y no hay forma de recuperarlo.</p>${names.length ? `<p class="prose"><span>Campañas que se pierden:</span> <b data-keep>${esc(names.join(", "))}</b></p>` : ""}`
      : `<p class="prose"><span>Se borra Mesa, menos tus campañas, mapas y personajes. Se quedan en:</span> <b class="lz-path" data-keep>${esc(folder)}</b></p>`}
      ${liveCamp() ? `<p class="prose">Hay una partida en directo: se cerrará para todos.</p>` : ""}`;
    modal({ title: "¿Seguro que quieres desinstalar Mesa?", body, actions: [{ label: "Cancelar" }, { label: all ? "Borrar todo y desinstalar" : "Desinstalar", tone: "danger", run: () => { guard(() => uninstall(games)); } }] });
  }
  async function uninstall(games) {
    await launcher.uninstall({ go: true, games });
    S.leaving = true;
    stopListening();
    ui.veil.hidden = false;
    put(ui.veil, `<div class="lz-count"><i class="lz-spin"></i><h2>Desinstalando Mesa</h2><p>Esta ventana se cierra sola y lo demás termina en menos de un minuto.</p></div>`);
    /* Lo que esta página guardó en el navegador, por si no es la ventana de Mesa */
    for (const store of [localStorage, sessionStorage]) for (const k of Object.keys(store)) if (k.startsWith("mesa.")) store.removeItem(k);
    for (const r of await navigator.serviceWorker?.getRegistrations().catch(() => []) || []) await r.unregister();
    for (const k of await globalThis.caches?.keys().catch(() => []) || []) if (k.startsWith("mesa-")) await caches.delete(k);
    setTimeout(() => window.close(), 1500);
  }
  function menu(anchor, items) {
    const old = $(".lz-menu"); if (old) { old.remove(); if (old._a === anchor) return; }
    const r = anchor.getBoundingClientRect(), up = r.bottom + items.length * 46 + 20 > innerHeight;
    const box = el(`<div class="lz-menu ${up ? "up" : ""}" role="menu">${items.map(([k, ic, n]) => `<button role="menuitem" data-k="${k}">${icon(ic, 17)}<span>${n}</span></button>`).join("")}</div>`);
    box._a = anchor;
    app.appendChild(box);
    const left = Math.min(innerWidth - box.offsetWidth - 10, Math.max(10, r.right - box.offsetWidth));
    box.style.left = left + "px";
    box.style[up ? "bottom" : "top"] = (up ? innerHeight - r.top + 8 : r.bottom + 8) + "px";
    const bye = e => { if (e && e.type === "keydown" && e.key !== "Escape") return; if (e && e.type === "pointerdown" && (box.contains(e.target) || anchor.contains(e.target))) return; box.remove(); removeEventListener("pointerdown", bye, true); removeEventListener("keydown", bye); };
    addEventListener("pointerdown", bye, true); addEventListener("keydown", bye);
    on(box, "click", "[data-k]", (e, b) => { bye(); run(b.dataset.k, b); });
    box.querySelector("button").focus({ preventScroll: true });
  }

  /* ---------- Órdenes ---------- */
  const setField = fields => launcher.command({ type: "patch", id: S.camp, fields }).catch(oops);
  function run(act, b) {
    const c = camp();
    if (desk && act === "app-cerrar") return void confirmBox("Se guarda todo. Quien esté jugando se quedará sin conexión hasta que la vuelvas a abrir.", { danger: false, okLabel: "Cerrar Mesa" }).then(ok => ok && desk.hacer("cerrar").then(() => window.close()));
    if (desk && act.startsWith("app-")) return void desk.hacer(act.slice(4));
    switch (act) {
      case "play": return doPlay();
      case "screen": return doScreen();
      case "dm": case "prep": return doDM();
      case "start": return doStart();
      case "login": { const p = $("#pin", app); return DEMO ? doLogin("") : p && p.focus(); }
      case "party": ui.panelHead.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" }); app.classList.remove("nudge"); void app.offsetWidth; app.classList.add("nudge"); return;
      case "more": return menu(b, c.live
        ? [["newtab", "expand", desk ? "Abrir en otra ventana" : "Abrir en otra pestaña"], ["tele", "tv", "Abrir la pantalla de la party"], ["stop", "exit", "Terminar la sesión"]]
        : [["prep", "gear", "Preparar sin abrirla"], ["newtab", "expand", desk ? "Preparar en otra ventana" : "Preparar en otra pestaña"], ["tele", "tv", "Probar la pantalla de la party"]]);
      case "net-open": return guard(async () => { await launcher.tunnel("open"); });
      case "net-own": return openOwn();
      case "net-close": return guard(async () => { if (!S.info.publicUrl || await confirmBox((S.info.tunnel || {}).fixed ? "Quien esté jugando desde fuera se quedará sin conexión hasta que la vuelvas a abrir." : "Quien esté jugando desde fuera se quedará sin conexión. La próxima dirección será distinta.", { danger: false, okLabel: "Dejar de compartir" })) await launcher.tunnel("close"); });
      case "app": return menu(b, [["app-partidas", "save", "Abrir la carpeta de mis partidas"], ["app-fotos", "image", "Abrir la carpeta de fotos"], ["app-traer", "upload", "Traer partidas de otra carpeta de Mesa"], ["app-pantalla", "expand", "Pantalla completa"], ["app-letra-mas", "plus", "Letra más grande"], ["app-letra-menos", "minus", "Letra más pequeña"], ["app-registro", "note", "Ver el registro del servidor"], ["app-acerca", "info", "Acerca de Mesa"], ["app-cerrar", "exit", "Cerrar Mesa"], ["uninstall", "trash", "Desinstalar Mesa"]]
        .filter(([k]) => k === "uninstall" || (desk.menu ? desk.menu.includes(k.slice(4)) : k !== "app-cerrar")));
      case "uninstall": return guard(openUninstall);
      case "newtab": return void window.open(`./?role=dm&c=${encodeURIComponent(S.camp)}`, "_blank");
      case "tele": return void window.open(`./?role=screen${c.live ? "" : "&c=" + encodeURIComponent(S.camp)}`, "_blank", "popup,width=1280,height=720");
      case "stop": return guard(async () => { if (await confirmBox("Tus jugadores volverán al launcher. La partida queda guardada como está.", { danger: false, okLabel: "Terminar la sesión" })) await launcher.command({ type: "stop" }); });
      case "new": return openNew();
      case "create": return doCreate();
      case "claim": return guard(async () => { await sit(b.dataset.id); if (!wide.matches) { S.focus = ""; paint(); } });
      case "drop": return guard(async () => { const s = seat(); if (s) { await launcher.release(s.token).catch(() => {}); forgetSeat(s); listen(); } });
      case "unfocus": S.focus = ""; return paint();
      case "chars": return menu(b, S.role === "dm" ? [["im", "upload", "Traer mapas o personajes"], ["ex-personajes", "download", "Exportar los personajes"]] : [["mysheet", "upload", "Traer mi ficha"], ...(S.info.dm ? [["logout", "exit", "Olvidar que soy el DM aquí"]] : [])]);
      case "mysheet": return guard(async () => { await borrow(); const { importChars } = await import("./chars-io.js"); importChars({ isDM: false, onDone: () => setTimeout(listen, 400) }); });
      case "ex-todo": case "ex-personajes": case "ex-mapas": return doExport(act.slice(3));
      case "im": return doImport(S.camp);
      case "dup": return guard(async () => { const out = await launcher.command({ type: "duplicate", id: S.camp }); S.wantCamp = out.id; toast("Campaña duplicada", "good"); });
      case "del": return guard(async () => { if (await confirmBox(`«${c.title}» irá a la papelera. Podrás recuperarla desde aquí mismo.`, { okLabel: "Mover a la papelera" })) { await launcher.command({ type: "remove", id: S.camp }); toast("En la papelera"); } });
      case "sound": S.sound = !S.sound; memo.set("sound", S.sound ? "1" : ""); playSound(); return paintTools();
      case "still": S.still = !S.still; memo.set("still", S.still ? "1" : ""); if (scenes) scenes.pause(S.still || painted(shown)); return paintTools();
      case "hush": return notice("");
      case "now": return S.go && S.go();
      case "hold": return clearCount();
      case "up-check": return guard(async () => { await launcher.update("check"); });
      case "up-install": return guard(async () => { await launcher.update("install"); });
      case "up-force": return guard(async () => { if (await confirmBox("Lo que sale en la lista se perderá en la versión nueva. La copia de seguridad queda junto a tus partidas, en la carpeta copias.", { okLabel: "Actualizar igualmente" })) await launcher.update("install", { force: true }); });
      case "up-cancel": return guard(async () => { await launcher.update("cancel"); });
      case "up-later": memo.set("later", (S.info.update.latest || {}).version || ""); S.tab = "resumen"; return paint();
      case "up-seen": return guard(async () => { await launcher.update("seen"); });
      case "logout": return guard(async () => { await launcher.logout(); listen(); });
    }
  }
  function pick(id) {
    if (!S.info.campaigns.some(c => c.id === id)) { S.wantCamp = id; return; }
    if (id === S.camp) return;
    S.camp = id; S.focus = ""; memo.set("camp", id);
    if (S.tab !== "campana") S.tab = "resumen";
    paint();
    listen();
  }

  on(app, "click", "[data-camp]", (e, b) => pick(b.dataset.camp));
  on(app, "click", "[data-tab]", (e, b) => {
    if (b.closest(".lz-body") === null && b.dataset.tab === S.tab) return;
    S.tab = b.dataset.tab;
    if (S.tab === "novedades") app.querySelectorAll(".lz-teaser").forEach(x => x.remove());
    if (S.tab === "novedades" && version()) memo.set("seen", version());
    paint();
  });
  on(app, "click", "[data-role]", (e, b) => {
    if (b.dataset.role === S.role) return;
    S.role = b.dataset.role; S.focus = ""; memo.set("role", S.role);
    notice("");
    choose(); aim(); paint(); listen();
  });
  on(app, "click", "[data-char]", (e, b) => { S.focus = S.focus === b.dataset.char ? "" : b.dataset.char; S.tab = "resumen"; paint(); });
  on(app, "click", "[data-act]", (e, b) => run(b.dataset.act, b));
  on(app, "click", "[data-copy]", async (e, b) => { try { await navigator.clipboard.writeText(b.dataset.copy); toast("Copiado", "good"); } catch { toast("No se pudo copiar: selecciónala y cópiala a mano", "bad"); } });
  on(app, "click", "[data-restore]", (e, b) => guard(async () => { const out = await launcher.command({ type: "restore", id: b.dataset.restore }); S.wantCamp = out.id; toast("Campaña recuperada", "good"); }));
  on(app, "click", ".lz-page [data-scene]", (e, b) => { b.closest(".lz-pick").querySelectorAll("[data-scene]").forEach(x => x.setAttribute("aria-checked", String(x === b))); setScene(b.dataset.scene); if (scenes) { scenes.dim(1); setTimeout(() => S.tab !== "resumen" && scenes.dim(.38), 1900); } setField({ scene: b.dataset.scene }); });
  /* Al guardar la escena la página se vuelve a pintar: que no se pliegue sola */
  app.addEventListener("toggle", e => { if (e.target.matches(".lz-page .lz-mas")) S.more = e.target.open; }, true);
  on(app, "click", ".lz-page [data-emblem]", (e, b) => setField({ emblem: b.dataset.emblem }));
  app.addEventListener("change", e => { const t = e.target, f = t.dataset && t.dataset.field; if (f) setField({ [f]: t.type !== "checkbox" ? t.value : t.dataset.on ? (t.checked ? t.dataset.on : "") : t.checked }); });
  app.addEventListener("submit", e => { if (!e.target.matches(".lz-login")) return; e.preventDefault(); doLogin($("#pin", app).value.trim()); });
  app.addEventListener("input", e => {
    if (e.target.id === "lzFind") { S.query = e.target.value; paintPanel(); }
    if (e.target.id === "name") { saveName(); paintPanel(); }
  });
  const onSize = () => { paintRail(); ink(ui.tabs, `[data-tab="${S.tab}"]`, "aria-selected"); ink(ui.roles, `[data-role="${S.role}"]`, "aria-checked"); };
  addEventListener("resize", onSize);
  const onShow = e => { if (e.persisted && !S.leaving) listen(); };
  const fullscreen = e => { if (S.role === "screen" && !e.target.closest("button, input, a")) { if (desk) return void desk.hacer("pantalla"); const d = document.documentElement; document.fullscreenElement ? document.exitFullscreen() : d.requestFullscreen && d.requestFullscreen().catch(() => {}); } };
  app.addEventListener("dblclick", fullscreen);

  /* ---------- El flujo en directo ---------- */
  /* Qué campaña se enseña: la que está en directo para quien va a jugar; la
     última que tocó, para el DM */
  function choose() {
    const list = S.info.campaigns, live = liveCamp();
    if (S.wantCamp && list.some(c => c.id === S.wantCamp)) { S.camp = S.wantCamp; S.wantCamp = ""; S.focus = ""; memo.set("camp", S.camp); return; }
    if (S.role === "screen" && live) S.camp = live.id;
    if (!list.some(c => c.id === S.camp)) { S.camp = (live || list[0] || {}).id || ""; S.focus = ""; }
  }
  let stop = null, was = null, first = true;
  function stopListening() { if (stop) { stop(); stop = null; } }
  function listen() {
    if (S.leaving) return;
    stopListening();
    const s = seat();
    stop = launcher.stream(s ? s.token : "", { lobby: onLobby, relay: () => { S.relay = true; relayVeil(); }, lost: () => { if (!S.offline) { S.offline = true; paint(); } if (S.relay) relayVeil(); } });
  }
  function relayVeil() {
    ui.veil.hidden = false;
    put(ui.veil, `<div class="lz-count"><i class="lz-spin"></i><h2>Actualizando Mesa</h2><p>Vuelve en unos segundos. No hace falta que hagas nada.</p></div>`);
  }
  function onLobby(info) {
    if (S.leaving) return;
    /* Mesa se ha actualizado: se carga el código nuevo */
    if (S.firstVersion && info.version && info.version !== S.firstVersion) return location.reload();
    S.firstVersion = info.version || S.firstVersion;
    if (S.relay) { S.relay = false; ui.veil.hidden = true; ui.veil._h = null; }
    const before = was;
    S.info = info; S.ready = true; S.offline = false;
    was = new Map(info.campaigns.map(c => [c.id, c.live]));
    if (dmKey() && !info.dm) setDMKey("");
    /* En la aplicación, quien la abre es el DM: ella misma pone el código */
    if (desk && !autoDM) { autoDM = true; if (!info.dm) desk.codigo().then(pin => pin && doLogin(pin)).catch(() => {}); }
    if (first && S.role !== "dm") { const live = liveCamp(); if (live) S.camp = live.id; }
    choose();
    /* Un asiento que el servidor ya no conoce no sirve de nada */
    const s = seat();
    if (s && !("me" in info && info.me) && !first) forgetSeat(s);
    if (first) {
      first = false;
      if (info.dm && S.role === "dm" && info.update && info.update.installed) S.tab = "novedades";
      if (seat()) listen();
    } else if (before && S.role !== "dm") {
      const started = info.campaigns.find(c => c.live && before.get(c.id) !== true);
      if (started) {
        if (started.id !== S.camp && savedSeat(started.id, S.role)) { S.camp = started.id; listen(); }
        if (started.id === S.camp && (S.role === "screen" || mine())) { paint(); countdown(S.role === "screen" ? doScreen : doPlay); return; }
      }
      if (S.count && !(camp() && camp().live)) clearCount();
    }
    const n = S.focus && camp() && S.born === S.focus && camp().players.some(p => p.id === S.focus);
    paint();
    if (n) { S.born = ""; toast("Personaje listo", "good"); }
    const u = info.update;
    if (u && u.state === "new" && S.role === "dm" && S.tab === "resumen" && memo.get("later") !== u.latest.version && !S.told) { S.told = true; teaser(u); }
  }
  /* El aviso de versión nueva, sin tapar nada */
  function teaser(u) {
    const n = (u.notes || [])[0];
    const box = el(`<div class="lz-teaser" role="status"><span class="lz-teaser-i">${icon("download", 20)}</span><div><b>${u.kind === "version" ? "Hay una versión nueva" : "Hay mejoras nuevas"}</b><small data-keep>${esc([u.kind === "version" ? u.latest.version : "", n ? say(n.titulo) : ""].filter(Boolean).join(", "))}</small></div><button class="btn sm primary" data-tab="novedades">Ver novedades</button><button class="lz-tool" data-shut aria-label="Cerrar">${icon("close", 14)}</button></div>`);
    app.appendChild(box);
    box.addEventListener("click", e => { if (e.target.closest("button")) { box.classList.add("out"); setTimeout(() => box.remove(), 200); } });
  }

  function close() {
    stopListening();
    if (scenes) scenes.destroy();
    if (audio) { audio.pause(); audio = null; }
    document.removeEventListener("visibilitychange", onHide);
    wide.removeEventListener("change", aim);
    removeEventListener("resize", onSize);
    removeEventListener("pagehide", stopListening);
    removeEventListener("pageshow", onShow);
    app.removeEventListener("dblclick", fullscreen);
  }

  /* ---------- Arranque ---------- */
  try { $("#name", app).value = localStorage.getItem("mesa.name") || ""; } catch {}
  $("#gateLang", app).appendChild(langPicker());
  $("#lzTour", app).replaceWith(tourButton("gate"));
  try { const why = sessionStorage.getItem("mesa.notice"); if (why) { sessionStorage.removeItem("mesa.notice"); notice(why, "calm"); } } catch {}
  addEventListener("pagehide", stopListening);
  addEventListener("pageshow", onShow);
  paint();
  requestAnimationFrame(() => requestAnimationFrame(() => app.classList.add("lz-in")));
  listen();
  setTimeout(() => { if (!S.ready) { S.offline = true; paint(); } }, 3500);
  loadNews().then(n => { S.versions = Array.isArray(n.versiones) ? n.versiones : []; paint(); });
  return { close, run, state: S, repaint: paint };
}

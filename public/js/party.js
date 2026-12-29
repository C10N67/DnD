/* La pestaña Party del DM: la pantalla de la party en pequeño y, encima, lo que
   decide qué se ve en ella.

   La vista previa es la misma página de la tele (main.js, ?vista=1) dentro de un
   marco, pero sin sesión: no cuenta como pantalla conectada, no suena y no puede
   tocar la partida. Lo que pinta sale de aquí, con el mismo filtro que usa el
   servidor, así que funciona igual con la campaña en preparación. */

import { $, on, clamp, toast } from "./util.js";
import { icon } from "./icons.js";
import { createEngine } from "./engine.js";

const engine = createEngine();
/* La partida tal como le llega a la tele, a partir de la que tiene el DM */
export function asParty(doc) {
  engine.doc = doc;
  return engine.snapshot({ role: "screen", id: "", name: "", charId: null });
}

/* Se pinta como una tele de 1080p y se encoge: así la disposición es la suya */
const W = 1920, H = 1080;

/* clave: [cómo está, qué cambia]. s, la sesión; m, el mapa activo */
const SWITCHES = {
  map: [s => s.showMapToParty, v => ({ s: { showMapToParty: v } })],
  reveal: [s => s.revealAll, v => ({ s: { revealAll: v } })],
  walls: [s => s.showWallsToParty !== false, v => ({ s: { showWallsToParty: v } })],
  hp: [s => s.showPartyHP, v => ({ s: { showPartyHP: v } })],
  foehp: [s => s.showFoeHP, v => ({ s: { showFoeHP: v } })],
  aims: [s => s.showAims !== false, v => ({ s: { showAims: v } })],
  grid: [(s, m) => m.grid, v => ({ m: { grid: v } })],
  remember: [(s, m) => m.remember, v => ({ m: { remember: v } })],
  dark: [(s, m) => m.dark, v => ({ m: { dark: v } })],
  follow: [(s, m) => m.camera === "follow", v => ({ m: { camera: v ? "follow" : "full" } })],
  rooms: [(s, m) => m.roomCamera, v => ({ m: { roomCamera: v } })]
};

/* get: { doc, map }. screen: { isOpen(), open(), close(), more() }, la tele de verdad */
export function mountParty(pane, { doc, map, patchSession, patchMap, op, screen }) {
  const group = (title, cls, body) => `<section class="rb-group" aria-label="${title}"><div class="tool-set ${cls}">${body}</div><small aria-hidden="true">${title}</small></section>`;
  const sw = (key, ico, name, title) => `<button type="button" data-see="${key}" aria-pressed="false" title="${title}">${icon(ico, 15)}${name}</button>`;
  pane.innerHTML = `
    <div class="pv">
      <div class="rb"><div class="rb-page">
        ${group("Pantalla", "", `
          <button type="button" data-party="open" title="Abrir la pantalla de la party en su propia ventana">${icon("tv", 20)}<span>Abrir</span></button>
          <button type="button" data-party="close" title="Cerrar la pantalla de la party" hidden>${icon("close", 20)}Cerrar</button>
          <button type="button" data-party="more" title="Otro monitor y más formas de abrirla">${icon("more", 20)}Opciones</button>`)}
        ${group("Qué ve", "pv-two pv-see", [
          sw("map", "map", "Mapa", "Enseñar el mapa a la party"),
          sw("reveal", "eye", "Sin niebla", "Revelar el mapa entero"),
          sw("walls", "wall", "Muros", "Enseñar los muros y las puertas a la party"),
          sw("grid", "grid", "Cuadrícula", "Dibujar la cuadrícula"),
          sw("hp", "heart", "Vida de la party", "Los puntos de vida exactos de la party"),
          sw("foehp", "skull", "Vida enemiga", "Enseñar a la party cuánta vida les queda a los enemigos"),
          sw("aims", "target", "Objetivos", "Enseñar a la party a quién se apunta al atacar (tú lo ves siempre)")].join(""))}
        ${group("Niebla y luz", "pv-two", [
          sw("remember", "book", "Recordar lo visto", "Lo ya explorado se queda dibujado, apagado, aunque dejen de verlo"),
          sw("dark", "moon", "A oscuras", "Mapa a oscuras (solo se ve con antorchas o visión en la oscuridad)"),
          `<button type="button" class="pv-do" data-party="fog" title="La party olvida lo explorado en este mapa. Lo que tiene a la vista sigue ahí">${icon("cloud", 15)}Restablecer niebla</button>`,
          `<button type="button" class="pv-do" data-party="foes" title="La party olvida dónde vio a cada criatura. Las que tiene a la vista siguen ahí">${icon("eyeOff", 15)}Olvidar criaturas</button>`].join(""))}
        <section class="rb-group" aria-label="Alcance"><div class="rb-form"><label class="field"><span>Casillas</span><input type="number" data-party="radius" min="1" max="40" title="Hasta cuántas casillas ve la party"></label></div><small aria-hidden="true">Alcance</small></section>
        ${group("Cámara", "pv-two pv-one", [
          sw("follow", "user", "Seguir al personaje", "La cámara sigue a quien tiene el turno o al personaje elegido, en vez de enseñar todo el mapa"),
          sw("rooms", "expand", "Encuadrar salas", "Cuando la party entre en una sala, su cámara la encuadra entera; al salir, vuelve a la de antes")].join(""))}
      </div></div>
      <div class="pv-stage"><p class="pv-wait" role="status">Preparando la vista de la party…</p></div>
    </div>`;

  const stage = $(".pv-stage", pane);
  let frame = null, ready = false, timer = null, label = "Abrir";

  const fit = () => {
    const k = Math.min(stage.clientWidth / W, stage.clientHeight / H);
    if (k > 0) { stage.style.setProperty("--k", k); }
  };
  new ResizeObserver(fit).observe(stage);

  /* El marco solo existe con la pestaña a la vista: escondido seguiría animando */
  function open() {
    if (frame) return;
    frame = document.createElement("iframe");
    frame.title = "Lo que ve la party";
    frame.inert = true;
    frame.tabIndex = -1;
    frame.addEventListener("mesa:lista", () => { ready = true; stage.classList.add("ready"); paint(); });
    frame.src = "./?role=screen&vista=1";
    stage.appendChild(frame);
    fit();
    paintScreen();
    timer = setInterval(paintScreen, 1000);
  }
  function close() {
    if (!frame) return;
    clearInterval(timer);
    frame.remove();
    frame = null; ready = false;
    stage.classList.remove("ready");
  }

  /* La tele puede cerrarse por su cuenta */
  async function paintScreen() {
    const is = await screen.isOpen();
    const b = $('[data-party="open"]', pane);
    b.setAttribute("aria-pressed", String(is.open));
    const text = is.open && is.front ? "Traer al frente" : "Abrir";
    if (label !== text) b.lastElementChild.textContent = label = text;   // no se lee del botón: puede estar traducido
    $('[data-party="close"]', pane).hidden = !(is.open && is.front);
  }

  function paint() {
    if (!frame) return;
    const s = doc().session, m = map();
    pane.querySelectorAll("[data-see]").forEach(b => b.setAttribute("aria-pressed", String(!!SWITCHES[b.dataset.see][0](s, m))));
    const radius = $('[data-party="radius"]', pane);
    if (document.activeElement !== radius) radius.value = m.radius;
    if (ready) frame.contentWindow.mesaVista(asParty(doc()));
  }

  on(pane, "click", "[data-see]", (e, b) => {
    const [is, change] = SWITCHES[b.dataset.see], what = change(!is(doc().session, map()));
    if (what.s) patchSession(what.s); else patchMap(map().id, what.m);
  });
  on(pane, "click", "button[data-party]", async (e, b) => {
    const what = b.dataset.party;
    if (what === "more") return screen.more();
    if (what === "fog") {
      const { id, explored } = map();
      patchMap(id, { explored: [] });
      return toast("Niebla restablecida: la party solo ve lo que tiene delante", "", { label: "Deshacer", run: () => patchMap(id, { explored }) });
    }
    if (what === "foes") { op("foes.forget"); return toast("La party olvida las criaturas que no tiene a la vista"); }
    b.disabled = true;
    try { await screen[what](); await paintScreen(); } catch (err) { toast(err.message, "bad"); } finally { b.disabled = false; }
  });
  $('[data-party="radius"]', pane).addEventListener("change", e => {
    const v = clamp(Math.trunc(+e.target.value || map().radius), 1, 40);
    e.target.value = v;
    patchMap(map().id, { radius: v });
  });

  return { show(yes) { if (yes) { open(); paint(); } else close(); } };
}

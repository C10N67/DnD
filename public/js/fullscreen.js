import { icon } from "./icons.js";
import { toast } from "./util.js";

export function fullscreenSupported(el, doc = typeof document !== "undefined" ? document : null) {
  if (!el || !doc) return false;
  const enabled = doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled;
  if (enabled === false) return false;
  return typeof el.requestFullscreen === "function"
    || typeof el.webkitRequestFullscreen === "function";
}

export function fullscreenElement(doc = typeof document !== "undefined" ? document : null) {
  if (!doc) return null;
  return doc.fullscreenElement || doc.webkitFullscreenElement || null;
}

const pending = new WeakSet();
export async function toggleFullscreen(el, doc = typeof document !== "undefined" ? document : null) {
  if (!el || !doc || pending.has(doc)) return false;
  const current = fullscreenElement(doc);
  /* Con la página entera a pantalla completa (entró por el QR), el mapa se pone encima */
  if (current && current !== el && current !== doc.documentElement) return false;
  pending.add(doc);
  try {
    let result;
    if (current === el) {
      const exit = doc.exitFullscreen || doc.webkitExitFullscreen;
      if (!exit) return false;
      result = exit.call(doc);
    } else {
      const request = el.requestFullscreen || el.webkitRequestFullscreen;
      if (!request) return false;
      result = request.call(el);
    }
    if (result && typeof result.then === "function") await result;
    else await waitFullscreenChange(doc, current);
    return true;
  } catch {
    return false;
  } finally {
    pending.delete(doc);
  }
}
/* Safari viejo no devuelve promesa: se espera al evento, con un tope. */
function waitFullscreenChange(doc, before) {
  if (fullscreenElement(doc) !== before) return Promise.resolve();
  if (!doc.addEventListener || !doc.removeEventListener) return Promise.resolve();
  return new Promise(resolve => {
    const done = () => {
      clearTimeout(timer);
      doc.removeEventListener("fullscreenchange", done);
      doc.removeEventListener("webkitfullscreenchange", done);
      resolve();
    };
    const timer = setTimeout(done, 500);
    doc.addEventListener("fullscreenchange", done);
    doc.addEventListener("webkitfullscreenchange", done);
  });
}

/* Quien entra por el QR juega a pantalla completa. El navegador solo lo permite
   tras un toque: se pide en el primero, sin robarle el foco a un campo. Una vez
   por carga: si el jugador sale, no se le vuelve a meter a la fuerza. En iPhone
   Safari no lo admite y no pasa nada. */
export function fullscreenOnTouch(doc = document) {
  const el = doc.documentElement;
  if (!fullscreenSupported(el, doc)) return false;
  const go = async e => {
    if (e.target.closest && e.target.closest("input, select, textarea, label")) return;
    if (fullscreenElement(doc) || await toggleFullscreen(el, doc)) doc.removeEventListener("click", go, true);
  };
  doc.addEventListener("click", go, true);
  return true;
}

export function fullscreenButton(target, { onChange } = {}) {
  const doc = target && target.ownerDocument;
  if (!fullscreenSupported(target, doc)) return null;
  const btn = doc.createElement("button");
  btn.type = "button";
  btn.className = "icon-btn board-full";

  const paint = () => {
    const on = fullscreenElement(doc) === target;
    const label = on ? "Salir de pantalla completa" : "Pantalla completa";
    btn.title = label;
    btn.setAttribute("aria-label", label);
    btn.setAttribute("aria-pressed", String(on));
    btn.innerHTML = icon(on ? "compress" : "expand", 17);
  };
  paint();

  btn.addEventListener("click", async () => {
    const ok = await toggleFullscreen(target, doc);
    if (!ok && fullscreenElement(doc) !== target)
      toast("El navegador no ha dejado poner el mapa a pantalla completa. Si Mesa está dentro de otra página, puede que no tenga permiso.", "bad");
  });

  let observer = null, wasConnected = false;
  const cleanup = () => {
    doc.removeEventListener("fullscreenchange", changed);
    doc.removeEventListener("webkitfullscreenchange", changed);
    if (observer) observer.disconnect();
  };
  const changed = () => {
    if (!btn.isConnected) return cleanup();
    paint();
    if (onChange) onChange(fullscreenElement(doc) === target);
  };
  doc.addEventListener("fullscreenchange", changed);
  doc.addEventListener("webkitfullscreenchange", changed);
  /* El botón nace suelto: solo se limpia tras haber estado en la página. */
  const MO = doc.defaultView && doc.defaultView.MutationObserver;
  if (typeof MO === "function" && doc.body) {
    observer = new MO(() => {
      if (btn.isConnected) wasConnected = true;
      else if (wasConnected) cleanup();
    });
    observer.observe(doc.body, { childList: true, subtree: true });
  }
  return btn;
}

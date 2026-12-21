/* El mapa a pantalla completa. Se pide al navegador la pantalla completa de
   verdad (sin barras del sistema) y, a la vez, el mapa tapa el resto de la
   aplicación. Donde el navegador no la da (Safari en iPhone) o la niega, se
   queda solo lo segundo, que ya aprovecha todo lo que deja el navegador.

   Se pide para la página entera y no para el mapa: así los avisos, las
   ventanas de conjuros y los dados en 3D siguen viéndose encima. */

const html = () => document.documentElement;
const nativeEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;

export const isMapMax = () => document.body.classList.contains("map-max");

function announce() {
  document.dispatchEvent(new CustomEvent("mesa:mapmax", { detail: isMapMax() }));
}

export function setMapMax(on) {
  on = !!on;
  if (on === isMapMax()) return;
  document.body.classList.toggle("map-max", on);
  const root = html();
  try {
    if (on && !nativeEl()) {
      const req = root.requestFullscreen || root.webkitRequestFullscreen;
      if (req) {
        const p = req.call(root, { navigationUI: "hide" });
        if (p && p.catch) p.catch(() => {});
      }
    } else if (!on && nativeEl()) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      const p = exit && exit.call(document);
      if (p && p.catch) p.catch(() => {});
    }
  } catch { /* sin pantalla completa del sistema: basta con tapar la app */ }
  announce();
}

export const toggleMapMax = () => setMapMax(!isMapMax());

/* Si se sale con la tecla Esc o con el gesto de volver de Android, el mapa
   deja también de tapar la aplicación: nunca se queda a medias. */
let bound = false;
export function bindMapMax() {
  if (bound) return;
  bound = true;
  const sync = () => { if (!nativeEl() && isMapMax() && document.body.dataset.fsNative === "1") setMapMax(false); document.body.dataset.fsNative = nativeEl() ? "1" : ""; };
  document.addEventListener("fullscreenchange", sync);
  document.addEventListener("webkitfullscreenchange", sync);
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && isMapMax() && !nativeEl() && !document.querySelector(".modal-back")) setMapMax(false);
  });
}

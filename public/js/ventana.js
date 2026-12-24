/* Mesa abierta desde el icono, sin el programa instalado (servidor/ventana.js):
   la ventana trae un pase en la dirección y con él la página hace lo mismo que
   en la aplicación de escritorio. Va el primero en main.js. */

const KEY = "mesa.ventana";
const brought = /^#ventana=([0-9a-f]{36})$/.exec(location.hash);
if (brought) {
  try { localStorage.setItem(KEY, brought[1]); } catch { /* sin almacenamiento, se escribe el código */ }
  history.replaceState(history.state, "", location.pathname + location.search);
}
let pass = "";
try { pass = (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && localStorage.getItem(KEY)) || ""; } catch { /* igual */ }

if (pass && !window.mesaEscritorio) {
  const call = async action => {
    const res = await fetch("api/launcher/ventana", { method: "POST", body: JSON.stringify({ pass, action }) });
    return res.ok ? res.json() : {};
  };
  window.mesaEscritorio = {
    /* Lo que ofrece el botón de la rueda */
    menu: ["partidas", "fotos", "pantalla", "registro", "cerrar"],
    codigo: async () => (await call("codigo")).pin || "",
    hacer: async what => {
      if (what !== "pantalla") return void await call(what);
      if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen();
    }
  };
}

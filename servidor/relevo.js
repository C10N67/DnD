/* Mesa: el relevo entre una versión y la siguiente.

   Al actualizar, el proceso que arrancó la ventana no se cierra: deja de
   servir y se queda de guardián de uno nuevo, que arranca con el código
   recién instalado en el mismo puerto. Así la ventana sigue abierta, Ctrl+C
   sigue cerrando Mesa y el túnel de internet (que es hijo del primero)
   conserva su dirección. Si la versión nueva no llega a arrancar, el guardián
   deshace la instalación y vuelve a poner la anterior. */

import { fork } from "node:child_process";

export const isRelay = process.env.MESA_RELEVO === "1" && typeof process.send === "function";
const AGAIN = 75;                 // «me acabo de actualizar: arráncame de nuevo»
const START_LIMIT = 60 * 1000;

/* onAsk: lo que el proceso nuevo le pide al guardián (abrir o cerrar el túnel) */
export function createRelay({ script, args, onMessage = () => {}, onAsk = () => {} }) {
  let child = null, lastTold = null;
  if (isRelay) {
    process.on("message", onMessage);
    /* Si el guardián desaparece, no se queda un servidor huérfano. Con emit y
       no con kill: en Windows una señal a sí mismo lo mata sin dejarle guardar */
    process.on("disconnect", () => process.emit("SIGTERM"));
  }

  function launch(undo, canUndo) {
    let ready = false, killed = false;
    child = fork(script, args, { stdio: ["inherit", "inherit", "inherit", "ipc"], execArgv: process.execArgv, windowsHide: true, env: { ...process.env, MESA_RELEVO: "1" } });
    const timer = setTimeout(() => { if (!ready) { killed = true; child.kill("SIGKILL"); } }, START_LIMIT);
    child.on("message", m => {
      if (!m) return;
      if (m.type === "pide") return onAsk(m);
      if (m.type !== "listo") return;
      ready = true;
      clearTimeout(timer);
      if (lastTold) child.send(lastTold, () => {});
    });
    child.on("error", () => {});
    child.on("exit", async code => {
      clearTimeout(timer);
      child = null;
      if (ready && code === AGAIN) return launch(undo, true);
      if (!ready && canUndo) {
        console.error(`\n  La versión nueva no ha arrancado${killed ? " a tiempo" : ""}. Se vuelve a la anterior con los datos de antes.\n`);
        try { await undo(); } catch (e) { console.error("  No se pudo deshacer:", e.message); }
        return launch(undo, false);
      }
      process.exit(code || 0);
    });
  }

  return {
    ready() { if (isRelay) process.send({ type: "listo" }); },
    /* Lo que el nuevo tiene que saber del viejo: la dirección del túnel */
    tell(msg) { lastTold = msg; if (child && child.connected) child.send(msg, () => {}); },
    ask(msg) { if (process.connected) process.send({ ...msg, type: "pide" }, () => {}); },
    takeOver(undo) {
      if (isRelay) return process.exit(AGAIN);
      launch(undo, true);
    },
    /* Al cerrar: si ya manda el proceso nuevo, es él quien guarda y termina */
    busy(sig) {
      if (!child) return false;
      if (sig === "SIGTERM") { if (child.connected) child.send({ type: "cerrar" }, () => {}); else child.kill("SIGTERM"); }
      return true;
    }
  };
}

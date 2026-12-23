/* Lo único de la aplicación que ve la página: pedir el código del DM y abrir
   sus menús. Todo pasa por la aplicación, que comprueba quién lo pide. */
const { contextBridge, ipcRenderer } = require("electron");

const HACER = ["partidas", "fotos", "traer", "pantalla", "registro", "acerca", "letra-mas", "letra-menos"];
contextBridge.exposeInMainWorld("mesaEscritorio", {
  /* La ventana no tiene barra de título: la hace la cabecera de la página */
  barra: process.argv.includes("--mesa-barra"),
  codigo: () => ipcRenderer.invoke("mesa:codigo"),
  /* La pantalla de la party: hace lo que se pide y contesta cómo ha quedado */
  tele: (que, campana = "") => ipcRenderer.invoke("mesa:tele", String(que), String(campana)),
  /* El tamaño de la letra: «mas», «menos», «igual» o nada; contesta el que queda */
  letra: paso => ipcRenderer.invoke("mesa:letra", String(paso)),
  hacer: que => HACER.includes(que) ? ipcRenderer.invoke("mesa:hacer", que) : Promise.resolve()
});

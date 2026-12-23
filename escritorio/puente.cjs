/* Lo único de la aplicación que ve la página: pedir el código del DM y abrir
   sus menús. Todo pasa por la aplicación, que comprueba quién lo pide. */
const { contextBridge, ipcRenderer } = require("electron");

const HACER = ["partidas", "fotos", "traer", "pantalla", "registro", "acerca"];
contextBridge.exposeInMainWorld("mesaEscritorio", {
  codigo: () => ipcRenderer.invoke("mesa:codigo"),
  hacer: que => HACER.includes(que) ? ipcRenderer.invoke("mesa:hacer", que) : Promise.resolve()
});

/* Los mensajes de la aplicación, según el idioma del sistema */
const ES = {
  preparando: "Preparando la mesa", nuevaVersion: "Poniendo la versión nueva", guardando: "Guardando la partida",
  bienvenida: "Bienvenido a Mesa", yaUsabas: "¿Ya usabas Mesa en este ordenador?",
  yaDetalle: "Si tienes una carpeta de Mesa con tus campañas, puedo traerlas: personajes, mapas, imágenes y todo lo demás. La carpeta antigua se queda como está.",
  deCero: "Empezar de cero", traer: "Traer mis partidas", eligeCarpeta: "Elige la carpeta de Mesa que usabas",
  noHay: "En esa carpeta no hay partidas de Mesa", noHayDetalle: "Busca la carpeta donde estaba «Abrir Mesa (Windows).bat». Dentro tiene que haber una carpeta «data».",
  otra: "Elegir otra carpeta", cancelar: "Cancelar", listo: "Partidas traídas", aparte: "Las que había aquí se han guardado aparte en:",
  sustituir: "¿Usar las partidas de otra carpeta?", sustituirDetalle: "Sustituyen a las que ves ahora. Las de ahora no se borran: se guardan en una carpeta aparte. Si alguien está jugando, se desconectará unos segundos.",
  salir: "¿Cerrar Mesa?", salirDetalle: "Hay una partida en directo. Se guarda como está y tus jugadores se quedarán sin conexión hasta que vuelvas a abrirla.", cerrar: "Cerrar Mesa", seguir: "Seguir jugando",
  noArranca: "Mesa no ha podido arrancar", noArrancaDetalle: "Reparar vuelve a poner los archivos del juego. Tus partidas no se tocan.", reparar: "Reparar", verRegistro: "Ver el registro",
  parada: "El servidor de Mesa se ha parado", paradaDetalle: "Lo último que se hizo está guardado.", reabrir: "Volver a abrir",
  programaNuevo: "Hay un instalador nuevo de Mesa", programaDetalle: "Mejora el programa en sí. Descárgalo y ábrelo: se instala encima y tus partidas se quedan como están.", descargar: "Descargar", luego: "Ahora no",
  acerca: "Acerca de Mesa", programa: "Programa", juego: "Juego", datos: "Tus partidas", aceptar: "Aceptar"
};
const EN = {
  preparando: "Setting the table", nuevaVersion: "Installing the new version", guardando: "Saving the game",
  bienvenida: "Welcome to Mesa", yaUsabas: "Did you already use Mesa on this computer?",
  yaDetalle: "If you have a Mesa folder with your campaigns, I can bring them over: characters, maps, pictures and everything else. The old folder stays as it is.",
  deCero: "Start fresh", traer: "Bring my games", eligeCarpeta: "Choose the Mesa folder you were using",
  noHay: "There are no Mesa games in that folder", noHayDetalle: "Look for the folder that has “Abrir Mesa (Windows).bat”. It should contain a “data” folder.",
  otra: "Choose another folder", cancelar: "Cancel", listo: "Games brought over", aparte: "The ones that were here have been kept in:",
  sustituir: "Use the games from another folder?", sustituirDetalle: "They replace the ones you see now. The current ones are not deleted: they are kept in a separate folder. Anyone playing will be disconnected for a few seconds.",
  salir: "Close Mesa?", salirDetalle: "A game is live. It is saved as it is and your players will lose their connection until you open it again.", cerrar: "Close Mesa", seguir: "Keep playing",
  noArranca: "Mesa couldn't start", noArrancaDetalle: "Repair puts the game files back. Your games are not touched.", reparar: "Repair", verRegistro: "View the log",
  parada: "The Mesa server has stopped", paradaDetalle: "The last thing you did is saved.", reabrir: "Open again",
  programaNuevo: "There is a new Mesa installer", programaDetalle: "It improves the program itself. Download it and open it: it installs over this one and your games stay as they are.", descargar: "Download", luego: "Not now",
  acerca: "About Mesa", programa: "Program", juego: "Game", datos: "Your games", aceptar: "OK"
};
export const textos = idioma => /^(es|ca|gl|eu)/i.test(idioma || "") ? ES : EN;
export const IDIOMAS = { ES, EN };

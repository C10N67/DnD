# Mesa: guía para agentes

Este archivo lo leen los agentes de código que trabajan en el repositorio.
No lo edites salvo que te lo pidan expresamente: si una regla te estorba,
dilo en el PR, no la cambies por tu cuenta.

## Qué es Mesa y dónde corre

Mesa es una mesa virtual de D&D sin cuentas ni suscripciones. El DM hace de
anfitrión y cada jugador entra desde el navegador de su móvil o tableta.

- En casa: el servidor corre en el ordenador del DM y los jugadores entran
  por el mismo wifi. La tele o el proyector abre la vista Pantalla.
- Por internet: un túnel de Cloudflare expone ese mismo servidor, con
  dirección temporal o fija si el DM configura su dominio.
- En Windows: `escritorio/` empaqueta todo como programa instalable
  (Electron) para el DM; los jugadores no instalan nada.
- Versión de prueba: `public/` se publica en GitHub Pages y corre entera
  en el navegador (motor en un worker, datos en IndexedDB), sin servidor.

## Arquitectura

JavaScript plano, sin framework, sin paso de compilación y sin dependencias
en el juego: solo Node.js 18 o más moderno. Es una decisión deliberada, no
un descuido: cualquiera puede descargar el ZIP y arrancar. Por defecto no
añadas dependencias ni herramientas de build al juego: si crees que una
tarea las necesita, hay que acordarlo antes, no meterlas de paso en un PR.
Las únicas dependencias son las de desarrollo de `escritorio/` (Electron y
electron-builder) y las librerías vendorizadas en `public/vendor/` (pdf.js
y three.js), que se actualizan a mano y no se editan.

- `server.js` y `servidor/`: red, disco, reparto del estado a cada aparato,
  actualizador y túnel. El estado de la partida es un documento JSON en
  `data/` (no se sube al repositorio).
- `public/`: la aplicación entera. `public/js/` mezcla interfaz, reglas y
  motor del mapa en módulos por zona (mapa, combate, forja, creador...);
  los módulos `*-core.js` son la lógica pura y probable sin navegador.
- `escritorio/`: el programa de Windows. Envuelve el mismo juego, no lo
  reimplementa.
- `test/`: pruebas con el runner de Node (`node --test`). `tools/`:
  guiones para regenerar datos (bestiario, objetos, sonidos, retratos).

## Cómo trabajar

```bash
npm start   # servidor en http://localhost:8080
npm run dev # igual, reinicia solo al cambiar el código
npm test    # todas las pruebas
```

- Cambia solo lo que la tarea pide. Nada de refactors de paso ni renombrar
  cosas que no te han pedido tocar: ahí es donde se esconden las regresiones.
- Borra lo que dejes obsoleto en el mismo PR: funciones, ramas y pruebas.
  El código muerto es lo que de verdad se acumula.
- El código nuevo va, por defecto, en el módulo que ya es dueño de esa zona.
  Si lo nuevo es una entidad propia, con su lógica y su vida aparte, un
  módulo nuevo está bien. Lo que se evita es un archivo por ronda de
  trabajo, ni de código ni de pruebas: el archivo se llama por lo que hace,
  no por cuándo se escribió.
- Comentarios escasos: solo donde quien mantenga esto necesite algo que el
  código no dice. Nada de comentarios que expliquen lo evidente, pero los
  que explican el porqué (una decisión, un invariante, un borde raro) se
  quedan: no los borres al pasar por ahí.
- Textos para el usuario y mensajes de commit en español, como el resto del
  repositorio. La interfaz es bilingüe: texto nuevo, en español e inglés.
- Al publicar versión: sube el número en `package.json` y en
  `public/sw.js` y escribe las notas en `public/novedades.json`. Si tocas
  archivos de `public/`, la caché del service worker tiene que enterarse.
- Nunca subas datos de campaña (`data/`, fotos de jugadores) ni claves.

## Pruebas

- Antes de dar un trabajo por terminado, ejecuta `npm test` entero en
  local y no entregues nada en rojo; di el resultado al entregar. Si una
  prueba falla por tu cambio, arréglalo o dilo, no lo escondas. Si hay CI
  y qué corre lo decide el dueño del repositorio: no lo añadas ni lo
  quites por tu cuenta.
- Las pruebas protegen comportamiento que puede romperse, no datos que no
  cambian. No añadas pruebas que solo comprueben constantes, textos,
  catálogos completos (conjuros, objetos, criaturas) o que un archivo
  existe: si el dato está mal se ve en la mesa, y la prueba solo obliga a
  tocarla cuando el dato cambia a propósito.
- Un arreglo de bug lleva una prueba de regresión, no una por cada variante
  que se te ocurra. Una función nueva lleva, como guía, dos o tres: el caso
  normal y el borde que de verdad puede fallar. No es un tope: en zonas
  delicadas como permisos o sincronización, las que hagan falta para cubrir
  los casos que pueden romperse.
- Amplía el archivo de pruebas que ya existe para esa zona; uno nuevo, solo
  si el código también es un módulo nuevo.
- Si una prueba necesita leer el código fuente como texto para pasar,
  probablemente sobra: prueba el comportamiento o no la escribas.
- Antes de añadir una prueba, pregúntate qué cambio futuro la pondría en
  rojo sin ser un bug. Si la respuesta es "uno normal", no la añadas.
- Borrar pruebas que ya no protegen nada está bien y se agradece en el
  mismo PR que las deja obsoletas, pero hay que demostrar que no se pierde
  cobertura: di en el PR qué cubría cada una y por qué ya no hace falta (el
  comportamiento desapareció, otra prueba lo cubre igual, o solo comprobaba
  un dato).

## Seguridad, invariantes que no se rompen

- La clave del túnel de Cloudflare no sale de la máquina del DM: ni en
  respuestas de la API, ni en registros, ni en exportaciones de campaña.
  Solo se configura desde el propio equipo.
- Los endpoints del DM son solo del DM. Lo que un jugador no debe ver no
  viaja a su aparato, con una excepción conocida: la imagen del mapa viaja
  entera y la niebla de guerra se dibuja en el cliente, así que la niebla
  tapa la vista, no es una barrera. Lo que sí se filtra antes de enviar son
  los muros y las casillas que la party no ha visto ni explorado (salvo que
  el DM enseñe el mapa entero a propósito), y las fichas ajenas completas
  fuera de la pestaña Party.
- Las cabeceras de reenvío (`x-forwarded-for`, `cf-connecting-ip`) solo se
  creen cuando la conexión viene de loopback, es decir, del túnel. Un
  cliente de la red local puede falsificarlas, y de ellas depende el
  límite de intentos del código del DM. Esto vale en cuanto se fusione
  #38, que es quien lo arregla (orden de fusión: #38 primero, este cambio
  después), y a partir de ahí es un invariante que no se rompe.

# Mesa

**Partidas de D&D en la mesa de siempre, con cada jugador en su móvil.**
El DM lleva la partida desde el ordenador, cada jugador ve su ficha, sus
dados y solo el trozo de mapa que su personaje alcanza a ver, y la tele
enseña el tablero y los turnos.

Sin cuentas, sin suscripciones y sin internet: basta el ordenador del DM y el mismo wifi.

**[Instalar Mesa en Windows](#en-windows-con-un-comando)** (solo la necesita el DM)

**[Probarla ahora en el navegador](https://aleexnager.github.io/DnD/)**, sin instalar nada y con una partida de ejemplo.

![El mapa del DM en pleno combate, sobre un acantilado con faro de la forja de mapas](docs/img/mapa-dm.webp)

---

## Índice

- [Qué es](#qué-es)
- [Empezar en dos minutos](#empezar-en-dos-minutos)
- [El launcher y las campañas](#el-launcher-y-las-campañas)
- [Actualizar](#actualizar)
- [Jugar sin estar en la misma casa](#jugar-sin-estar-en-la-misma-casa)
- [Instalar como aplicación](#instalar-como-aplicación)
- [Qué trae](#qué-trae)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Desarrollo](#desarrollo)
- [Manual completo](#manual-completo)
- [Licencia y créditos](#licencia-y-créditos)

---

## Qué es

Mesa tiene tres vistas de la misma partida:

| Vista | Quién | Qué ve |
|---|---|---|
| **DM** | Tú, en el ordenador | Todo: el mapa entero, las fichas, el bestiario, el combate y las herramientas |
| **Jugador** | Cada jugador, en su móvil | Su ficha, sus dados y lo que su personaje ve en el mapa |
| **Pantalla** | La tele o el proyector | El tablero con la niebla de guerra, los turnos y las tiradas |

Lo que ve un jugador en su móvil, su ficha y el mapa:

![La ficha y el mapa en el móvil de un jugador](docs/img/jugador.webp)

Y lo que enseña la tele, con la niebla de guerra tapando lo que nadie ha visto:

![La tele durante un combate: turnos, party, enemigos y mapa](docs/img/tele.webp)

## Empezar en dos minutos

### En Windows, con un comando

Es la forma recomendada: solo ejecuta programas ya firmados por sus autores
(los de Windows, Node, tu navegador y cloudflared), así que vale también con el
**Control inteligente de aplicaciones** (Smart App Control) activado.

1. Abre el menú Inicio, escribe `cmd` y pulsa Intro.
2. Pega esto y pulsa Intro:

   ```bat
   cmd /c "cd /d %USERPROFILE% && if exist MesaDnD\Mesa\server.js (echo Mesa ya esta instalada en MesaDnD) else (mkdir MesaDnD 2>nul & cd MesaDnD && %SystemRoot%\System32\curl.exe -fL -o mesa.zip https://github.com/aleexnager/DnD/releases/latest/download/Mesa-sin-instalador.zip && %SystemRoot%\System32\tar.exe -xf mesa.zip && del mesa.zip && cd Mesa && node\node.exe servidor\acceso.js)"
   ```

3. Mesa se abre sola y deja su icono en el escritorio y en el menú Inicio. Desde entonces, ábrela con él.

El comando se usa una sola vez: las versiones nuevas llegan desde el launcher.
Si Mesa ya está en la carpeta `MesaDnD` de tu usuario, se detiene sin tocar nada.
Las partidas quedan en `MesaDnD\Mesa\data`: si la desinstalaste conservándolas, el
mismo comando la pone otra vez con ellas. Si Windows pregunta por la red,
permítela en redes privadas: es por donde entran tus jugadores.

### En Windows, con el programa

1. Descarga **[Mesa-Instalador.exe](https://github.com/aleexnager/DnD/releases/latest/download/Mesa-Instalador.exe)** y ábrelo. No hace falta instalar nada más.
2. Mesa se abre en su propia ventana y entra como DM. Si ya la usabas, te ofrece **traer tus campañas**.
3. En **Cómo entrar** están la dirección para la wifi y el botón **Abrir por internet**. Tus jugadores la abren en el navegador del móvil.

La primera vez Windows avisa de que no reconoce el programa, porque no lleva
una firma de pago: **Más información** y **Ejecutar de todas formas**. Si pregunta
por la red, permítela en redes privadas: es por donde entran tus jugadores. Con el
Control inteligente de aplicaciones activado no se abre: usa el comando de arriba.

### En Windows, sin instalador

Lo mismo que instala el comando, sin usar la terminal. También vale con el Control
inteligente de aplicaciones activado.

1. Descarga **[Mesa-sin-instalador.zip](https://github.com/aleexnager/DnD/releases/latest/download/Mesa-sin-instalador.zip)**.
2. **Antes de extraerlo**, clic derecho, **Propiedades**, marca **Desbloquear** y acepta.
3. Extráelo donde quieras dejarlo (Documentos, por ejemplo) y abre **Crear icono de Mesa (Windows)**.

Desde entonces, ábrela con el icono del escritorio.

Para quitarla, en el launcher: botón de la rueda, **Desinstalar Mesa**. Te pregunta
si quieres conservar tus campañas, mapas y personajes.

### En Mac, en Linux o con Node.js

1. Instala **[Node.js](https://nodejs.org)** (opción LTS). Es lo único que necesitas.
2. Descarga este repositorio (**Code → Download ZIP**) y descomprímelo.
3. Doble clic en:
   - Windows: `Abrir Mesa (Windows).bat`
   - Mac y Linux: `Abrir Mesa (Mac y Linux).command` (la primera vez: clic derecho → Abrir)

Se abre una ventana con tres datos:

```
Tú (DM)        http://localhost:8080
Tus jugadores  http://192.168.1.34:8080
Código del DM  482193
```

- **Tú** abres la primera dirección, eliges **DM** y escribes el código (solo la primera vez en cada aparato).
- **Tus jugadores** abren la segunda en el móvil (mismo wifi), eligen **Jugador** y se quedan con un personaje o lo crean.
- **La tele** abre la misma dirección y elige **Pantalla**.
- Cuando estéis, pulsas **Empezar partida** y todos entran solos.

Deja esa ventana abierta mientras jugáis: es el servidor. Desde una terminal
es lo mismo con `npm start`.

## El launcher y las campañas

![El launcher: campañas a la izquierda, personajes a la derecha](docs/img/entrada.webp)

- **Campañas a la izquierda, personajes a la derecha.** Cada campaña tiene sus fichas, sus mapas, su emblema y su escena: nueve animadas y once pintadas, estas con música clásica.
- **Varias a la vez.** Prepara las que quieras, cada una en su pestaña si te viene bien, e inicia la que toque. Las demás no las ve nadie.
- **Personajes antes de la sesión.** Los jugadores crean o eligen el suyo días antes, sin esperar al DM.
- **Invitar con un QR.** El botón **Invitar** del DM lo enseña junto a la dirección, y también se puede poner en la tele.
- **Llevar y traer.** La campaña entera, solo los personajes o solo los mapas, en un archivo con sus imágenes dentro.

## Actualizar

Cuando hay una versión nueva en `main`, el DM lo ve en el launcher con las
**notas del parche** y un botón, **Actualizar ahora**. Mesa guarda una copia de
seguridad, comprueba con el código nuevo que tus campañas caben enteras (si algo
se fuera a perder, se para y te dice qué), instala y se reinicia. Si la versión
nueva no arranca, vuelve sola a la anterior.

> **Si vienes de la 2.30 o anterior**, este primer salto es a mano: descarga el
> ZIP, descomprímelo en otra carpeta y copia dentro tu carpeta `data`. Tu
> partida será tu primera campaña.

Más en el [manual](docs/MANUAL.md#actualizar-mesa).

## Jugar sin estar en la misma casa

En el launcher, **Cómo entrar → Abrir por internet**. También puedes arrancar con
**`Jugar por internet`** en lugar de `Abrir Mesa`. Sale una dirección `https://…trycloudflare.com` que funciona desde cualquier sitio,
sin VPN ni tocar el router.

- Tarda unos minutos en estar lista: ábrela un rato antes de jugar.
- La dirección cambia cada vez que la abres: pásala al grupo al empezar. Con un
  [dominio propio](docs/MANUAL.md#una-dirección-fija-con-tu-dominio) es siempre la misma y se abre en segundos.
- Cuando estéis todos, **cierra la mesa** desde el contador de conectados:
  nadie más puede entrar.
- Usa un programa gratuito de Cloudflare (`cloudflared`). El de Windows ya lo trae; con los otros archivos se instala la primera vez.

¿No sale la dirección? [Soluciones en el manual](docs/MANUAL.md#si-no-sale-la-dirección-de-internet).

## Instalar como aplicación

Mesa se instala como aplicación (icono propio, sin barra del navegador):

- **Ordenador del DM con Windows**: el [programa](#en-windows-con-el-programa). En Mac y Linux (Chrome o Edge), botón *Instalar Mesa como aplicación* en la entrada.
- **Android**: menú de los tres puntos → *Instalar aplicación*.
- **iPhone y iPad**: *Compartir* → *Añadir a pantalla de inicio*.

En los móviles hace falta **HTTPS**. Jugando por internet ya lo tienes; en
casa, mira [las tres formas de tenerlo](docs/MANUAL.md#instalar-como-aplicación).

## Qué trae

**Mapa y exploración**
- Dos modos, **Jugar** y **Editar**, con las herramientas en una cinta encima del tablero.
- Niebla de guerra con visión real: muros, puertas, ventanas, luz, oscuridad y visión en la oscuridad.
- Planos propios: Mesa propone la cuadrícula, los muros, las puertas y las ventanas de cualquier imagen; tú los confirmas.
- Muros a mano alzada, salas que la cámara de la tele encuadra, sonido ambiente y accesos entre mapas.

**Forja de mapas**
- 52 escenarios fotográficos con sus muros, puertas y luces: del arrecife al desierto helado, de la plaza del pueblo a la guarida del dragón. El agua, el follaje y el fuego se mueven.
- Más de 240 decorados en 3D por entorno, y los tuyos: sube tus fondos y tus objetos.
- Para dibujar encima o desde cero: texturas fotográficas, muros de piedra, madera o roca, y luz que se para en las paredes.
- **Ambiente en directo**: día, atardecer, noche o bajo tierra; lluvia, tormenta, niebla, nieve, incendio o volcán; mar en calma o en temporal. El agua, el fuego, la lluvia y la niebla se mueven.

![Elegir escenario en la forja de mapas](docs/img/escenarios.webp)

**Personajes y combate**
- Ficha de 2024 completa y creador de personajes paso a paso.
- Combate con iniciativa, ataques que se leen solos y respetan su alcance, estados animados en el mapa (en llamas, envenenado, encantado…) que se quitan solos cuando toca, y concentración.
- Los jugadores apuntan a su objetivo en su turno tocándolo en el mapa.
- Los golpes y conjuros se ven en el tablero: cada tipo de daño tiene su efecto, y los críticos y los fallos, el suyo.
- Bestiario con 397 criaturas, con su retrato. Puedes poner tus fotos y crear las tuyas.
- Conjuros (391) con sus nombres oficiales, plantillas de área, dados 3D, charla y susurros.

**Para la mesa**
- **Arte nuevo**: un interruptor por campaña que cambia las imágenes de 84 criaturas, 9 clases y 8 trasfondos.
- Biblioteca con el SRD 5.2.1 oficial completo en castellano, las reglas, los objetos mágicos y las dotes, libros en PDF y notas. El DM elige qué libros ven los jugadores.
- Voz entre aparatos, tutorial guiado y versión en español e inglés.

Todo explicado en el [manual completo](docs/MANUAL.md).

## Estructura del proyecto

```
├── server.js              servidor: red, disco y reparto a cada aparato
├── servidor/              actualizador, internet, ventana propia de Windows y relevo al reiniciar
├── public/                la aplicación (también es la versión de prueba)
│   ├── index.html
│   ├── js/                la interfaz, las reglas y el motor del mapa
│   ├── css/               estilos
│   ├── tex/               texturas fotográficas de la forja (CC0)
│   ├── forja/             decorados de la forja, en 3D y vistos desde arriba (CC0)
│   ├── escenas/           escenarios de la forja: foto, máscara de movimiento y muros (CC0)
│   ├── bestiario/ caras/  retratos y fotos de las criaturas
│   ├── sonidos/           sonido ambiente y música
│   └── vendor/            librerías de terceros (pdf.js y three.js)
├── Crear icono de Mesa (…) icono en el escritorio y ventana propia, en Windows
├── escritorio/            el programa de Windows y su instalador (Electron)
├── test/                  pruebas automáticas
├── tools/                 guiones para regenerar datos (bestiario, objetos mágicos, sonidos, retratos, texturas y objetos de la forja, y los modelos que leen los planos)
├── docs/                  manual completo e imágenes del README
├── Abrir Mesa (…)         arrancar en casa (Windows / Mac y Linux)
├── Jugar por internet (…) arrancar para jugar a distancia
└── EMPIEZA-AQUI.txt       guía rápida para quien descarga el ZIP
```

Las campañas se guardan en `data/`, junto a `server.js` (con el programa de
Windows, en `%APPDATA%\Mesa\partidas`). La carpeta no se sube al repositorio.

## Desarrollo

Sin dependencias: solo Node.js 18 o más moderno.

```bash
npm start      # arranca el servidor en http://localhost:8080
npm run dev    # igual, y se reinicia solo al cambiar el código
npm test       # pruebas automáticas
```

Opciones útiles: `node server.js --port 3000`, `--pin 123456`,
`--data ./otra-carpeta`, `--internet`, `--sin-novedades` (no pregunta a GitHub
si hay versión nueva).

Al publicar una versión, sube el número en `package.json` y en `public/sw.js` y
escribe sus notas en `public/novedades.json` (en español e inglés, y con lo que
pasa con los datos). Una prueba comprueba que los tres coinciden.

Cada cambio en `public/` que llega a `main` publica la versión de prueba en
GitHub Pages ([`.github/workflows/pages.yml`](.github/workflows/pages.yml)).

## Manual completo

El [manual](docs/MANUAL.md) lo explica todo con detalle. Atajos a lo más consultado:

- [Las tres vistas](docs/MANUAL.md#las-tres-vistas), [El launcher](docs/MANUAL.md#el-launcher), [La mesa](docs/MANUAL.md#la-mesa), [Crear un personaje](docs/MANUAL.md#crear-un-personaje)
- [Combate](docs/MANUAL.md#combate), [Bestiario](docs/MANUAL.md#bestiario), [Conjuros](docs/MANUAL.md#conjuros)
- [Mapa](docs/MANUAL.md#mapa), [Forja de mapas](docs/MANUAL.md#forja-de-mapas), [Lo que se ve en la tele](docs/MANUAL.md#lo-que-se-ve-en-la-tele)
- [Dónde viven los datos](docs/MANUAL.md#dónde-viven-los-datos), [Atajos del DM](docs/MANUAL.md#atajos-del-dm), [Seguridad](docs/MANUAL.md#seguridad-con-nombre-y-apellidos)

## Licencia y créditos

Código bajo licencia [MIT](LICENSE). Las imágenes y la música conservan la suya:

- Reglas, conjuros y criaturas: *System Reference Document* 5.1 y 5.2 de Wizards of the Coast, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/legalcode). No incluye texto de los manuales oficiales.
- **Fotos de criaturas (`public/caras/`), clases, especies y trasfondos (`public/art/creador/fotos/`)**: son de terceros y la MIT no las cubre: no las reutilices. Semielfo y semiorco son la excepción: retratos de Battle for Wesnoth, GPL v2+ ([autoría](public/art/creador/fotos/LEEME.txt)).
- Arte nuevo: retratos de [Battle for Wesnoth](https://www.wesnoth.org) (GPL v2+, CC BY-SA 4.0 y CC0) e imágenes generadas con IA ([detalle](public/art/conjuntos/oleo/LICENCIA.txt)).
- Escenas pintadas del launcher: generadas con IA ([detalle](public/art/LICENCIA.txt)). Su música: grabaciones de [Musopen](https://musopen.org), en dominio público ([obras](public/sonidos/LICENCIA-CLASICA.txt)).
- Iconos del bestiario y del creador: [game-icons.net](https://game-icons.net), CC BY 3.0.
- Texturas y modelos de la forja: [Poly Haven](https://polyhaven.com), CC0 (ver [`public/tex/LEEME.txt`](public/tex/LEEME.txt)).
- Lector de PDF: [pdf.js](https://mozilla.github.io/pdf.js/) de Mozilla, Apache 2.0. Dados 3D: [three.js](https://threejs.org), MIT.

Más detalle en los [créditos del bestiario](docs/MANUAL.md#créditos-del-bestiario) y los [créditos de los libros](docs/MANUAL.md#créditos-de-los-libros).

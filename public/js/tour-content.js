/* El contenido del tutorial: un recorrido por pantalla (DM, jugador, tele y
   entrada), partido en secciones y pasos.

   Cada paso: t, el control que se señala (un selector; si no está a la
   vista, la tarjeta sale en el centro), y el título y el texto en español
   (es) y en inglés (en). En el texto, **negrita**, [[tecla]] y líneas que
   empiezan por «- » para listas.

   scene prepara la pantalla para el paso: cambiar de pestaña, desplegar una
   ficha, abrir una ventana… Devuelve cómo dejarla como estaba. Ninguna toca
   la partida. */

const $ = s => document.querySelector(s);
const click = s => { const n = $(s); if (n) n.click(); return !!n; };
const later = ms => new Promise(r => setTimeout(r, ms));
/* La última ventana abierta (que no sea el índice del tutorial) */
const closeModal = () => {
  const m = [...document.querySelectorAll(".modal-back:not(.tour-host):not(.closing)")].pop();
  const x = m && m.querySelector("[data-close]");
  if (x) x.click();
};
const dmTab = name => { const b = $(`.tabs [data-tab="${name}"]`); if (b && b.getAttribute("aria-selected") !== "true") b.click(); };
/* A otra pestaña y, al salir, de vuelta a la de antes */
const toTab = name => {
  const on = $('.tabs [aria-selected="true"]'), before = on ? on.dataset.tab : "mesa";
  dmTab(name);
  return () => dmTab(before);
};
const toLibrary = () => toTab("biblioteca");
const pTab = name => { const b = $(`.tabbar [data-ptab="${name}"]`); if (b && b.getAttribute("aria-selected") !== "true") b.click(); };
const firstPC = () => [...document.querySelectorAll("#tableView .card")].find(c => !c.querySelector('[data-act="hide"]'));
const firstFoe = () => [...document.querySelectorAll("#tableView .card")].find(c => c.querySelector('[data-act="hide"]'));
/* Desplegar una tarjeta y, al salir, plegarla si estaba plegada */
const unfold = card => {
  if (!card || card.querySelector(".detail")) return null;
  const id = card.dataset.id;
  card.querySelector('[data-act="fold"]').click();
  return () => { const n = $(`#tableView .card[data-id="${id}"]`); if (n && n.querySelector(".detail")) n.querySelector('[data-act="fold"]').click(); };
};
/* Abrir una ventana con un botón y cerrarla al salir */
const opens = (sel, pre) => async () => {
  if (pre) await pre();
  if (!click(sel)) return null;
  await later(120);
  return closeModal;
};
const wide = () => innerWidth > 1080;
/* La forja se carga aparte: esperar a que esté pintada antes de señalar nada */
const forgeReady = async () => {
  for (let i = 0; i < 40 && !$(".forja .fj-side .fj-panel > *"); i++) await later(50);
  await later(120);
};

/* Las fichas de ejemplo (ver tour-example.js): se encienden en la pantalla
   del DM y se apagan al salir del paso. after abre algo sobre ellas. */
const EX_PC = '#tableView .card[data-id="tour-ex-pc"]';
const EX_FOE = '#tableView .card[data-id="tour-ex-foe"]';
const withExample = (opts = {}, after = null) => async () => {
  dmTab("mesa");
  const dm = await import("./dm.js");
  dm.tourExample(true, { open: "", ...opts });
  await later(90);
  let close = null;
  if (after) close = await after();
  return async () => { if (close) await close(); dm.tourExample(false); };
};
const openOn = sel => async () => {
  if (!click(sel)) return null;
  await later(140);
  return closeModal;
};

export const SCENES = {
  /* DM */
  "dm.table": () => { dmTab("mesa"); },
  /* Mejor alguien que lance conjuros: así se ven también sus espacios */
  "dm.card": async () => {
    dmTab("mesa");
    const { store } = await import("./net.js");
    const caster = ((store.doc && store.doc.chars) || []).find(c => c.kind === "pc" && (c.slots || []).some(n => n > 0));
    return unfold((caster && $(`#tableView .card[data-id="${caster.id}"]`)) || firstPC());
  },
  "dm.foe": () => { dmTab("mesa"); return unfold(firstFoe()); },
  "dm.builder": async () => {
    if (!click("#addBtn")) return null;
    await later(150);
    return () => { const x = $(".builder-back [data-close]"); if (x) x.click(); };
  },
  /* La barra de pasos solo sale fuera de la portada */
  "dm.builderSteps": async () => {
    const leave = await SCENES["dm.builder"]();
    click(".builder [data-guided]");
    await later(150);
    return leave;
  },
  "dm.editor": opens("#tableView .card [data-act=edit]", () => dmTab("mesa")),
  "dm.attack": opens("#tableView .card [data-act=attack]", () => dmTab("mesa")),
  "dm.spells": async () => {
    dmTab("mesa");
    const { store } = await import("./net.js");
    const who = ((store.doc && store.doc.chars) || []).find(c => c.kind === "pc" && (c.spellbook || []).length);
    const btn = (who && $(`#tableView .card[data-id="${who.id}"] [data-act=spells]`)) || $("#tableView .card [data-act=spells]");
    if (!btn) return null;
    btn.click();
    await later(120);
    return closeModal;
  },
  "dm.conditions": opens("#tableView .card [data-act=conditions]", () => dmTab("mesa")),
  "dm.bestiary": async () => {
    if ($("#drawer")) return null;
    click("#bestiaryBtn");
    await later(120);
    return () => click('#drawer [data-beast="close"]');
  },
  /* Con las fichas de ejemplo */
  "dm.ex": withExample(),
  "dm.excard": withExample({ open: "pc" }),
  "dm.exfoe": withExample({ open: "foe" }),
  "dm.exeditor": withExample({}, openOn(`${EX_PC} [data-act=edit]`)),
  "dm.exconditions": withExample({}, openOn(`${EX_PC} [data-act=conditions]`)),
  "dm.exattack": withExample({}, openOn(`${EX_PC} [data-act=attack]`)),
  "dm.exspells": withExample({}, openOn(`${EX_PC} [data-act=spells]`)),
  "dm.exrail": withExample({ turn: 0 }),
  "dm.exturn": withExample({ turn: 1 }),
  /* El mapa como lo ve la party */
  "dm.preview": async () => {
    dmTab("mapa");
    await later(150);
    const dm = await import("./dm.js");
    dm.tourPartyPreview(true);
    return () => dm.tourPartyPreview(false);
  },
  /* Combate: solo se abre la lista si no hay uno en marcha (el mismo botón lo terminaría) */
  "dm.roster": withExample({}, async () => {
    const b = $("#combatBtn");
    if (!b || b.classList.contains("on")) return null;
    b.click();
    await later(140);
    return closeModal;
  }),

  "dm.dock": () => {
    const dock = $("#dock");
    if (!dock) return null;
    const toggle = dock.querySelector("[data-toggle]");
    if (wide() && dock.classList.contains("collapsed")) { toggle.click(); return () => { const d = $("#dock"); if (d && !d.classList.contains("collapsed")) d.querySelector("[data-toggle]").click(); }; }
    if (!wide() && !dock.classList.contains("open")) { toggle.click(); return () => { const d = $("#dock"); if (d && d.classList.contains("open")) d.querySelector("[data-toggle]").click(); }; }
    return null;
  },
  "dm.map": () => {
    dmTab("mapa");
    if ($(".map-wrap.rb-folded")) { click(".rb-fold"); return () => { if (!$(".map-wrap.rb-folded")) click(".rb-fold"); }; }
    return null;
  },
  "dm.mapsettings": opens('[data-map="settings"]', async () => { dmTab("mapa"); await later(150); }),
  /* La forja: se abre sobre la pantalla y se cierra al salir. No toca el mapa
     hasta que se pulsa «Usar en este mapa». */
  "dm.forge": async () => {
    dmTab("mapa");
    await later(150);
    if (!$(".forja")) {
      const dm = await import("./dm.js");
      await dm.openMapForge();
    }
    await forgeReady();
    return () => click('.forja [data-fj="close"]');
  },
  "dm.forgeGen": async () => {
    dmTab("mapa");
    await later(150);
    if (!$(".forja")) { const dm = await import("./dm.js"); await dm.openMapForge(); }
    await forgeReady();
    click('.forja [data-fj="generate"]');
    for (let i = 0; i < 40 && !$(".modal-back:not(.tour-host) .modal"); i++) await later(50);
    await later(150);
    return async () => { closeModal(); await later(120); click('.forja [data-fj="close"]'); };
  },
  "dm.rest": opens("#restBtn"),
  "dm.presence": opens("#presence"),
  "dm.menu": opens("#moreBtn"),
  "dm.shelf": () => toLibrary(),
  "dm.party": () => toTab("party"),
  "dm.book": async () => {
    const back = toLibrary();
    if (!click('[data-book="b-conjuros"]')) return back;
    await later(1100);
    return async () => { click('.tome [data-t="close"]'); await later(150); back(); };
  },
  /* Jugador */
  "pl.sheet": () => { pTab("ficha"); },
  "pl.party": () => { pTab("party"); },
  "pl.map": () => { pTab("mapa"); },
  "pl.dice": () => { pTab("dados"); },
  "pl.shelf": () => { pTab("biblioteca"); },
  "pl.attack": opens('.action-grid [data-act="attack"]', () => pTab("ficha")),
  "pl.spells": opens('.action-grid [data-act="spells"]', () => pTab("ficha")),
  /* La ficha de un compañero, en solo lectura */
  "pl.mate": async () => {
    pTab("party");
    await later(120);
    const b = [...document.querySelectorAll("[data-mate]")].find(n => n.title !== "Tu ficha" && n.title !== "Your sheet");
    if (!b) return null;
    b.click();
    await later(150);
    return closeModal;
  },
  /* Entrada */
  "gate.dm": () => {
    const prev = ($("[data-role][aria-checked=true]") || {}).dataset;
    click('[data-role="dm"]');
    return () => prev && click(`[data-role="${prev.role}"]`);
  },
  "gate.player": () => {
    const prev = ($("[data-role][aria-checked=true]") || {}).dataset;
    click('[data-role="player"]');
    return () => prev && click(`[data-role="${prev.role}"]`);
  }
};

const S = (t, es, en, scene) => ({ t, es, en, ...(scene !== undefined ? { scene } : {}) });
const sec = (id, icon, es, en, scene, steps) => ({ id, icon, es, en, scene, steps });

/* ======================================================================
   DM
   ====================================================================== */
const DM = {
  id: "dm", role: "dm", icon: "crown", label: ["DM", "DM"],
  where: ["la pantalla del DM", "the DM screen"],
  intro: ["Todo lo que puedes hacer como DM, pantalla por pantalla: la mesa, las fichas, el combate, el mapa, la biblioteca y cómo llevar a tus jugadores.",
    "Everything you can do as the DM, screen by screen: the table, sheets, combat, the map, the library and how to run your players."],
  invite: ["Un recorrido guiado por cada botón de la pantalla del DM, en secciones. Puedes saltar a la parte que te interese.",
    "A guided tour of every button on the DM screen, in sections. Jump to whichever part you need."],
  sections: [
    sec("inicio", "info", ["Primeros pasos", "La cabecera y cómo usar este tutorial"], ["First steps", "The header and how to use this tutorial"], "dm.table", [
      S(null, ["Bienvenida a Mesa", "Mesa lleva la partida en tres pantallas: la tuya, la del DM; el móvil de cada jugador; y la tele o el proyector de la mesa. Lo que cambias aquí llega al momento a los demás, y cada uno ve solo lo que debe ver.\nEl tutorial va por secciones. **Siguiente** avanza, **Índice** salta a cualquier parte o busca un control, y también valen las flechas [[←]] [[→]]. [[Esc]] lo cierra."],
        ["Welcome to Mesa", "Mesa runs the game on three screens: yours, the DM's; each player's phone; and the table's TV or projector. What you change here reaches everyone instantly, and each person only sees what they should.\nThe tutorial goes in sections. **Next** moves on, **Index** jumps anywhere or finds a control, and the [[←]] [[→]] arrow keys work too. [[Esc]] closes it."]),
      S("#campaign", ["El nombre de la campaña", "Arriba, junto a Mesa. Esa barra es **parda** mientras preparas, con el botón **Empezar partida**, y **verde** con la partida abierta. El nombre sale en la entrada, en los móviles y en la tele. Se cambia en **⋯ → General → Nombre de la campaña**."],
        ["The campaign name", "At the top, next to Mesa. That bar is **brown** while you prepare, with the **Start the game** button, and **green** while the game is open. The name appears on the entrance screen, the phones and the TV. Change it in **⋯ → General → Campaign name**."]),
      S(".topbar .tabs", ["Las pestañas", "**La mesa** reúne las fichas de personajes y enemigos; **Mapa** es el tablero con muros, niebla y fichas; **Party** enseña lo que ven tus jugadores en la tele, y **Biblioteca** guarda los libros. Cambia cuando quieras: no se pierde nada."],
        ["The tabs", "**The table** gathers the character and enemy cards; **Map** is the board with walls, fog and tokens; **Party** shows what your players see on the TV, and **Library** keeps the books. Switch whenever you like: nothing is lost."]),
      S("#presence", ["Invitar", "Al pulsarlo salen el **QR** y la dirección para tus jugadores. El punto verde dice que estás conectado y el número, cuánta gente hay en la mesa. También ves quién lleva cada personaje y puedes liberarlo, expulsar a alguien o cerrar la mesa. Tiene su sección: «Gestionar la mesa»."],
        ["Invite", "Click it for the **QR code** and the address your players need. The green dot says you are online and the number how many people are at the table. You also see who plays each character, free a character, kick someone or lock the table. It has its own section: “Running the table”."]),
      S(".topbar .voice:not(.hidden)", ["Voz", "Abre una llamada de voz con la mesa, de aparato a aparato. Dentro ves quién habla, silencias tu micro o sales. (En la versión de prueba no está.)"],
        ["Voice", "Opens a voice call with the table, device to device. Inside you see who is talking, mute your mic or leave. (Not available in the demo.)"]),
      S("#undoBtn", ["Deshacer", "Deshace el último cambio de la partida; también con [[Ctrl]]+[[Z]]. Se guardan los veinte últimos, así que un daño mal apuntado o un borrado por error se arreglan en un segundo. Lo escrito en la biblioteca no se deshace."],
        ["Undo", "Undoes the last change to the game; also [[Ctrl]]+[[Z]]. The last twenty are kept, so a wrong damage entry or an accidental deletion is fixed in a second. What you write in the library is never undone."]),
      S("#moreBtn", ["Más opciones", "El menú de la partida: la pantalla de la tele, cómo entran tus jugadores, enseñar una imagen, pedir una tirada, guardar y cargar copias, el idioma y salir. Lo verás en «Gestionar la mesa»."],
        ["More options", "The game menu: the TV screen, how your players join, showing a picture, asking for a roll, saving and loading backups, the language and leaving. Covered in “Running the table”."]),
      S(".topbar .tour-btn", ["Este tutorial", "Siempre está aquí. En el índice vuelves a cualquier sección, ves cuáles has terminado y buscas un control por su nombre."],
        ["This tutorial", "It is always here. In the index you go back to any section, see which ones you have finished and search for a control by name."])
    ]),

    sec("personajes", "userPlus", ["Crear personajes", "El creador paso a paso, el azar y la ficha completa"], ["Creating characters", "The step-by-step builder, random characters and the full sheet"], "dm.table", [
      S("#addBtn", ["Añadir personaje", "Abre el **creador**: una portada con retrato, nombre y nivel, y debajo **clase**, **especie** y **trasfondo**, como en D&D Beyond. Desde ahí, **Crear personaje** completa el resto con lo más sensato y **Personalizar paso a paso** abre el creador entero: clase y **nivel inicial** (del 1 al 20), especie, características, trasfondo, conjuros (si los lanza), equipo y resumen. Al terminar, el personaje se sienta en la mesa y en el mapa. Atajo: [[Ctrl]]+[[N]]."],
        ["Add character", "Opens the **builder**: a home page with portrait, name and level, and **class**, **species** and **background** below, like D&D Beyond. From there, **Create character** fills in the rest sensibly and **Customize step by step** opens the full builder: class and **starting level** (1 to 20), species, abilities, background, spells (if a caster), equipment and summary. When done, the character joins the table and the map. Shortcut: [[Ctrl]]+[[N]]."]),
      S(".builder .bd-slots", ["Clase, especie y trasfondo", "Cada hueco abre una rejilla con imágenes y buscador; al tocar una opción ves su ficha (dado de golpe, salvaciones, rasgos) y la eliges con **Elegir**. El DM puede poner la imagen de cada opción desde esa ficha, o dejarlas en la carpeta `public/art/creador/fotos/`."],
        ["Class, species and background", "Each slot opens a grid with images and a search box; tap an option to see its details (hit die, saves, features) and pick it with **Choose**. The DM can set each option's image from that page, or drop them in the `public/art/creador/fotos/` folder."], "dm.builder"),
      S(".builder .bd-steps", ["Los pasos", "Al pulsar **Personalizar paso a paso**, arriba salen los pasos: los ya vistos llevan una marca y puedes volver a cualquiera pulsándolo. Abajo, **Atrás** y **Siguiente**; si falta algo para seguir, se dice al lado del botón."],
        ["The steps", "On pressing **Customize step by step**, the steps appear at the top: those you have seen get a tick and you can go back to any by clicking it. At the bottom, **Back** and **Next**; if something is missing, it is said next to the button."], "dm.builderSteps"),
      S(".builder [data-random]", ["Al azar, dentro del creador", "Rellena todo con un personaje coherente (características según la clase, habilidades, conjuros, equipo y un nombre a juego) y lo enseña en la portada. No se crea hasta que pulsas **Crear personaje**: antes puedes cambiar lo que quieras o volver a tirar."],
        ["Random, inside the builder", "Fills everything with a sensible character (abilities by class, skills, spells, equipment and a fitting name) and shows it on the home page. Nothing is created until you press **Create character**: you can change anything or roll again first."], "dm.builder"),
      S(".builder [data-manual]", ["Rellenar la ficha a mano", "Para un PNJ rápido o un personaje que ya tienes en papel: abre la ficha completa en blanco."],
        ["Fill in the sheet by hand", "For a quick NPC or a character you already have on paper: opens the full blank sheet."], "dm.builder"),
      S("#randomBtn", ["Al azar, en un clic", "Crea un personaje entero de nivel 1 sin preguntar nada y lo coloca en el mapa, en la primera casilla libre junto a la party. Para un PNJ improvisado o un jugador que llega tarde."],
        ["Random, in one click", "Creates a whole level 1 character without asking anything and places it on the map, on the first free square next to the party. For an improvised NPC or a latecomer."]),
      S(`${EX_PC} [data-act=edit]`, ["Editar una ficha", "Para enseñártelo con algo delante, el tutorial pone en tu mesa a **Brisa**, una clériga de ejemplo (y más adelante a un goblin). Solo la ves tú, se va al cerrar el tutorial y nada de lo que hagas con ella cambia la partida.\nEl **lápiz** de cada tarjeta abre su ficha completa. Cada jugador puede editar también la suya desde el móvil."],
        ["Edit a sheet", "To show you with something on screen, the tutorial puts **Brisa**, an example cleric, on your table (and a goblin later on). Only you see her, she leaves when the tutorial closes, and nothing you do with her changes the game.\nThe **pencil** on each card opens its full sheet. Each player can also edit their own from their phone."], "dm.ex"),
      S(".modal .hj-p1", ["Dentro de la ficha", "La ficha de Brisa tiene el formato de la **hoja oficial de 2024**, en dos páginas:\n- **Primera**: nombre, trasfondo, clase, especie y subclase; nivel y PX; **CA**, **puntos de golpe**, dados de golpe y salvaciones contra muerte; las **características** con su salvación y sus habilidades (el círculo marca la competencia y los números se recalculan solos); **armas y trucos de daño** (Brisa lleva una Maza, +3 al ataque, 1d6+1 contundente, y sus conjuros de daño salen ahí también); rasgos de clase, de especie y dotes\n- **Segunda**: aptitud mágica, CD y ataque de conjuros, **espacios de conjuro** con sus rombos de gastados, la tabla de **trucos y conjuros preparados** (se añaden de la biblioteca o se crean aquí mismo), aspecto, historia, idiomas, equipo, sintonización y monedas\nArriba, aparte, lo de la mesa: retrato, color, visión y luz. **Guardar** aplica los cambios; **Cancelar** o cerrar los descarta."],
        ["Inside the sheet", "Brisa's sheet follows the **official 2024 character sheet**, in two pages:\n- **First**: name, background, class, species and subclass; level and XP; **AC**, **hit points**, hit dice and death saves; the **abilities** with their saving throw and skills (the circle marks proficiency and the numbers update themselves); **weapons & damage cantrips** (Brisa carries a Mace, +3 to hit, 1d6+1 bludgeoning, and her damage spells show up there too); class features, species traits and feats\n- **Second**: spellcasting ability, spell save DC and attack, **spell slots** with their spent diamonds, the **cantrips & prepared spells** table (add them from the library or create them right here), appearance, backstory, languages, equipment, attunement and coins\nAbove, apart, the table's own settings: portrait, colour, vision and light. **Save** applies the changes; **Cancel** or closing discards them."], "dm.exeditor")
    ]),

    sec("tarjetas", "users", ["Las tarjetas de la mesa", "Vida, daño, estados y lo que dice cada tarjeta"], ["The table cards", "Hit points, damage, conditions and what each card shows"], "dm.ex", [
      S("#tableView .band", ["El resumen", "Cuántos personajes hay, cuánta vida les queda en pie, cuántos han caído y, si hay enemigos, la **dificultad del encuentro** según las reglas de PX. (Las fichas de ejemplo del tutorial no cuentan aquí.)"],
        ["The summary", "How many characters there are, how many hit points are still standing, how many are down and, with enemies, the **encounter difficulty** by the XP rules. (The tutorial's example sheets do not count here.)"]),
      S(EX_PC, ["Una tarjeta", "Cada personaje tiene la suya. La de Brisa, la clériga de ejemplo, dice:\n- **17 / 24**: puntos de golpe actuales y máximos, y **+4 temporales**\n- **CA 16**, en el escudo de la derecha\n- la **barra de vida**, que cambia de color al bajar\nPara cambiar el orden de los jugadores, **arrastra su tarjeta** a otro sitio (en táctil, mantén el dedo un momento antes de moverla). La etiqueta de arriba solo sale en el ejemplo."],
        ["A card", "Every character has one. Brisa's, the example cleric, says:\n- **17 / 24**: current and maximum hit points, plus **+4 temporary**\n- **AC 16**, on the shield to the right\n- the **health bar**, which changes colour as it drops\nTo change the order of the players, **drag a card** to another spot (on a touch screen, hold for a moment before moving it). The label on top only appears on the example."]),
      S(`${EX_PC} .ac-shield`, ["CA y CA temporal", "El escudo da la **CA total**. Si hay un extra temporal (Escudo +5, Escudo de fe +2, cobertura…), sale aparte en una etiqueta dorada y, al pasar el ratón, se lee «16 de base + 5 temporal». **Pulsa el escudo** para ponerla o quitarla: de uno en uno o con un atajo. Los ataques comparan con la total."],
        ["AC and temporary AC", "The shield shows the **total AC**. A temporary bonus (Shield +5, Shield of Faith +2, cover…) shows apart on a gold tag and, on hover, reads “16 base + 5 temporary”. **Click the shield** to set or clear it: one by one or with a preset. Attacks are compared against the total."]),
      S(`${EX_PC} .acts`, ["Los botones de arriba", "- **Liberar** (el eslabón): a Brisa la lleva un jugador, Lu; liberarla la deja libre para otro\n- **Lápiz**: editar la ficha\n- **Equis**: quitarla de la mesa (pide confirmación)\n- **Flecha**: desplegar la ficha completa\nLos enemigos tienen además el **ojo** (ocultarlo a la party) y **duplicar**."],
        ["The top buttons", "- **Release** (the link): Brisa is played by Lu; releasing frees her for someone else\n- **Pencil**: edit the sheet\n- **Cross**: remove from the table (asks first)\n- **Arrow**: unfold the full sheet\nEnemies also have the **eye** (hide from the party) and **duplicate**."]),
      S(`${EX_PC} .dealer`, ["Daño y curación", "Escribe una cantidad y pulsa **−** para restar vida o **+** para curar; con la casilla vacía van de uno en uno. En la casilla, [[Intro]] aplica daño y [[Mayús]]+[[Intro]] cura. **Temp** da vida temporal.\nEjemplo: Brisa tiene 4 temporales; un golpe de **5** se come primero esos 4 y luego 1 de vida, y se queda en 16. Como está concentrada, salta el aviso de la salvación con la CD ya calculada (10, o la mitad del daño si es mayor)."],
        ["Damage and healing", "Type an amount and press **−** to deal damage or **+** to heal; with the box empty they go one by one. In the box, [[Enter]] deals damage and [[Shift]]+[[Enter]] heals. **Temp** grants temporary hit points.\nExample: Brisa has 4 temporary; a **5** damage hit eats those 4 first and then 1 real point, leaving her at 16. Since she is concentrating, the save prompt appears with the DC worked out (10, or half the damage if higher)."]),
      S(`${EX_PC} [data-act=conditions]`, ["Estados", "Los estados del reglamento (cegado, apresado, envenenado…), el agotamiento y la concentración. Salen como etiqueta en la tarjeta (púlsala para quitarlo) y como marca en su ficha del mapa.\nEjemplo: Brisa está **envenenada 2 rondas** («Envenenado 2r»): al acabar cada turno suyo la cuenta baja y el estado se cae solo."],
        ["Conditions", "The rulebook conditions (blinded, grappled, poisoned…), exhaustion and concentration. They show as a tag on the card (click it to remove) and as a badge on its map token.\nExample: Brisa is **poisoned for 2 rounds** (“Poisoned 2r”): at the end of each of her turns the count drops and the condition ends by itself."]),
      S(".modal .cond-list", ["La ventana de estados", "Marca los estados que tenga y, si duran un tiempo, escribe las **rondas** (en blanco, hasta que se lo quiten). Pasa el ratón por uno para leer qué hace. Abajo, el **agotamiento** (0 a 6) y en qué está **concentrado**. En Brisa: Envenenado con 2 rondas y concentrada en Bendición."],
        ["The conditions window", "Tick the conditions it has and, if they last a while, type the **rounds** (blank means until removed). Hover over one to read what it does. Below, **exhaustion** (0 to 6) and what it is **concentrating** on. For Brisa: Poisoned for 2 rounds and concentrating on Bless."], "dm.exconditions"),
      S(`${EX_PC} [data-act=attack]`, ["Atacar y conjuros", "**Atacar** abre sus ataques con el objetivo, la ventaja y los extras; **Conjuros** abre su lista para lanzarlos. Los dos se ven abiertos, con Brisa, en «Combate»."],
        ["Attack and spells", "**Attack** opens its attacks with the target, advantage and extras; **Spells** opens its list to cast them. Both are shown open, with Brisa, in “Combat”."]),
      S(`${EX_PC} [data-act=target]`, ["Apuntar", "Marca a este personaje como **objetivo**: los ataques que abras después lo traen ya elegido, y en los mapas sale una mira (con flecha desde quien tiene el turno). Ejemplo: apunta al goblin y, al pulsar Atacar en cualquier ficha, ya sale como objetivo. Más rápido: **doble clic** en su tarjeta, o en su ficha del mapa; otro doble clic lo suelta."],
        ["Target", "Marks this character as the **target**: attacks you open next have it preselected, and the maps show a crosshair (with an arrow from whoever has the turn). Example: target the goblin and when you press Attack on any sheet it is already chosen. Faster: **double-click** the card, or the token on the map; double-click again to let go."]),
      S(`${EX_PC} .meta`, ["Etiquetas", "Lo que conviene ver de un vistazo. En Brisa:\n- **Iniciativa 14** y **Velocidad 30**\n- **Concentrado en Bendición · tirar**: púlsala para la salvación de concentración\n- **Envenenado 2r**: el estado y las rondas que le quedan\n- **Inspiración**, quién la lleva (**Lu**, en verde si está conectado) y **En el mapa**"],
        ["Tags", "What is worth seeing at a glance. On Brisa:\n- **Initiative 14** and **Speed 30**\n- **Concentrating on Bless · roll**: click it for the concentration save\n- **Poisoned 2r**: the condition and its remaining rounds\n- **Inspiration**, who plays her (**Lu**, green when online) and **On the map**"]),
      S(`${EX_PC} .st-av`, ["El estilo del personaje", "Cada personaje lleva el **estilo de su clase**: colores, marco, un sello con su motivo y efectos animados. Brisa es clériga: cabecera clara de marfil y oro, un sol que respira y motas de luz; un pícaro sería oscuro, con humo y un destello de daga.\n- la **especie** pone el color del anillo y de la gema del sello y una textura (escamas, piedra, filigrana…)\n- la **subclase** cambia el acento y a veces el ánimo: un paladín de venganza se vuelve oscuro y carmesí\nSale solo de la ficha y se ve igual en el móvil del jugador y en la tele. Todos, en **⋯ → Personajes → Estilos de personaje**."],
        ["The character's style", "Every character wears their **class's style**: colours, frame, a seal with its motif and animated effects. Brisa is a cleric: a light ivory-and-gold header, a breathing sun and motes of light; a rogue would be dark, with smoke and a dagger glint.\n- **species** sets the ring colour, the seal's gem and a texture (scales, stone, filigree…)\n- **subclass** changes the accent and sometimes the mood: an oath of vengeance paladin turns dark and crimson\nIt comes straight from the sheet and looks the same on the player's phone and on the TV. All of them in **⋯ → Characters → Character styles**."])
    ]),

    sec("ficha", "shield", ["La ficha desplegada", "Tiradas, espacios, muerte, pestañas y efectos"], ["The unfolded sheet", "Rolls, slots, death saves, tabs and effects"], "dm.excard", [
      S(`${EX_PC} .detail .abilities`, ["Características", "Al desplegar la tarjeta (la flecha) sale la ficha entera; aquí, la de Brisa. Pulsa una característica para hacer la prueba con su modificador: Brisa tiene **Sabiduría 16**, así que su prueba es 1d20+3. Con el teclado: [[Mayús]] ventaja, [[Ctrl]] desventaja y [[Alt]] en secreto. (Las tiradas del ejemplo solo salen en tu registro, como secretas.)"],
        ["Abilities", "Unfolding the card (the arrow) shows the whole sheet; here, Brisa's. Click an ability to roll the check with its modifier: Brisa has **Wisdom 16**, so her check is 1d20+3. With the keyboard: [[Shift]] advantage, [[Ctrl]] disadvantage and [[Alt]] secret. (Rolls from the example only reach your log, as secret.)"]),
      S(`${EX_PC} .detail > .row`, ["Tiradas rápidas", "- **Iniciativa**: la tira y la apunta en la tarjeta\n- **Salvación…** y **Habilidad…**: eliges cuál, ya con la competencia sumada (Brisa es competente en Sabiduría y Carisma)\n- **Inspiración**: la da o la quita\n- **Dado de golpe (2)**: cura un d8 más la Constitución; le quedan 2 de 3 porque ya gastó uno"],
        ["Quick rolls", "- **Initiative**: rolls it and records it on the card\n- **Save…** and **Skill…**: pick which one, proficiency included (Brisa is proficient in Wisdom and Charisma)\n- **Inspiration**: grants or removes it\n- **Hit die (2)**: heals a d8 plus Constitution; she has 2 of 3 left because she spent one"]),
      S(`${EX_PC} .detail .slots`, ["Espacios y recursos", "Cada cuadradito es un espacio de conjuro: Brisa tiene **4 de nivel 1** (uno ya gastado, en gris) y **2 de nivel 2**. Pulsa uno para gastarlo; al pasar del máximo vuelven todos. Los recursos propios funcionan igual: **Canalizar divinidad 1/1**."],
        ["Slots and resources", "Each little square is a spell slot: Brisa has **4 at level 1** (one already spent, greyed out) and **2 at level 2**. Click one to spend it; past the maximum they all come back. Own resources work the same: **Channel Divinity 1/1**."]),
      S(`${EX_PC} .detail .deaths`, ["Salvaciones de muerte", "Para cuando un personaje cae a 0. Brisa lleva **1 éxito y 1 fallo** (en el ejemplo, para que los veas marcados). Márcalos a mano o pulsa **Tirar salvación de muerte**: con 10 o más es un éxito, un 20 natural la levanta con 1 PV y un 1 cuenta como dos fallos. Tres éxitos, estable; tres fallos, muerta."],
        ["Death saves", "For when a character drops to 0. Brisa has **1 success and 1 failure** (in the example, so you see them ticked). Tick them by hand or press **Roll death save**: 10 or more is a success, a natural 20 brings her back with 1 HP and a 1 counts as two failures. Three successes, stable; three failures, dead."]),
      S(`${EX_PC} .detail .sheet-tabs`, ["Las pestañas de la ficha", "- **Acciones**: sus ataques (en Brisa, la Maza: toca **+3** para el ataque o **1d6+1** para el daño), debajo sus **conjuros** con alcance, golpe o CD y efecto (y **Lanzar**), las acciones de combate con su regla y los efectos\n- **Conjuros**: Llama sagrada, Bendición, Curar heridas…\n- **Equipo**, **Rasgos** (Canalizar divinidad, Visión en la oscuridad) y **Notas**\nCualquier fórmula de un texto sale subrayada y se tira con un clic."],
        ["The sheet tabs", "- **Actions**: its attacks (for Brisa, the Mace: tap **+3** for the attack or **1d6+1** for damage), below them its **spells** with range, hit or DC and effect (and **Cast**), combat actions with their rule, and effects\n- **Spells**: Sacred Flame, Bless, Cure Wounds…\n- **Equipment**, **Features** (Channel Divinity, Darkvision) and **Notes**\nAny formula in a text is underlined and rolls with one click."]),
      S(`${EX_PC} .detail .buffs`, ["Efectos activos", "Brisa tiene **Bendición** encendido: mientras lo esté, sus ataques y sus salvaciones suman 1d4 solos (la tirada lo dice: «· Bendición»). Hay más listos (Perdición, Guía, Furia, Marca del cazador…) y se pueden crear a medida. Un toque los apaga sin borrarlos."],
        ["Active effects", "Brisa has **Bless** switched on: while it is, her attacks and saves add 1d4 by themselves (the roll says so: “· Bless”). More are ready (Bane, Guidance, Rage, Hunter's Mark…) and you can make custom ones. One tap switches them off without deleting them."])
    ]),

    sec("enemigos", "skull", ["Enemigos y bestiario", "Buscar criaturas, meterlas en el encuentro y crear las tuyas"], ["Enemies and bestiary", "Finding creatures, adding them to the encounter and making your own"], "dm.bestiary", [
      S("#bestiaryBtn", ["El bestiario", "Más de cien criaturas del SRD listas para la mesa, y las que crees tú. Atajo: [[Ctrl]]+[[B]]."],
        ["The bestiary", "Over a hundred SRD creatures ready for the table, plus the ones you create. Shortcut: [[Ctrl]]+[[B]]."], "dm.table"),
      S("#drawer .drawer-search", ["Buscar y filtrar", "Busca por nombre (también en inglés: «owlbear» encuentra al oso lechuza) y filtra por **tipo** y por **valor de desafío**, para preparar un encuentro a la medida de la party."],
        ["Search and filter", "Search by name (Spanish or English) and filter by **type** and **challenge rating**, to build an encounter that fits the party."]),
      S("#drawer .beast", ["Cada criatura", "Nombre, tipo, CA, vida y VD con sus PX. **Ficha** despliega el bloque completo, con las fórmulas listas para tirar."],
        ["Each creature", "Name, type, AC, hit points and CR with its XP. **Stat block** unfolds the full block, with formulas ready to roll."]),
      S("#drawer .beast .go", ["Al combate", "Elige **cuántas** y si llevan **PV al azar** (para que dos goblins no aguanten lo mismo) y pulsa **Al combate**: entran en la mesa con nombres correlativos y su iniciativa tirada; luego pulsa una casilla del mapa para colocarlas. El lápiz edita la criatura y la equis devuelve tu versión a la de serie o borra una propia."],
        ["Into combat", "Choose **how many** and whether they get **random HP** (so two goblins don't last the same) and press **Into combat**: they join the table with numbered names and rolled initiative; then click a map square to place them. The pencil edits the creature and the cross restores the stock version or deletes your own."]),
      S('#drawer [data-beast="new"]', ["Crear una criatura", "Tu propio monstruo: retrato, tamaño, VD, CA, vida, características, sentidos, idiomas, resistencias, rasgos y acciones. Escribe los ataques como «+4 al ataque — 1d6+2 cortante» para poder tirarlos."],
        ["Create a creature", "Your own monster: portrait, size, CR, AC, hit points, abilities, senses, languages, resistances, traits and actions. Write attacks like “+4 to hit — 1d6+2 slashing” so they can be rolled."]),
      S(EX_FOE, ["Los enemigos en la mesa", "Salen bajo **Enemigos** (en la **Vista de mesa** esperan tras tu pantalla y pasan al centro mientras la party los ve). Ejemplo: el **Goblin** tiene 4 de 7 PV; desplegado, su ficha de monstruo trae las acciones listas para tirar (Cimitarra, Arco corto). El **ojo** lo oculta a la party (para emboscadas), **duplicar** crea otro igual y **Retirar monstruos** los quita a todos al acabar. La party solo ve lo herido que parece, nunca su vida ni su CA. Los botones de arriba los ordenan: **vivos y derribados**, por **combate** o de la **A a la Z**."],
        ["Enemies at the table", "They wait behind your screen and move to the middle of the table while the party sees them (in card view they are under **Enemies**). Example: the **Goblin** has 4 of 7 HP; unfolded, its stat block has the actions ready to roll (Scimitar, Shortbow). The **eye** hides it from the party (for ambushes), **duplicate** makes another and **Clear monsters** removes them all afterwards. The party only sees how hurt it looks, never its HP or AC. The buttons above sort them: **alive and down**, by **combat** or **A to Z**."], "dm.exfoe")
    ]),

    sec("combate", "swords", ["Combate", "Iniciativa, turnos, ataques y conjuros"], ["Combat", "Initiative, turns, attacks and spells"], "dm.table", [
      S("#combatBtn", ["Iniciar combate", "Abre la lista de **quién entra**. No mete a todo el mapa: entra la party y las criaturas **vivas** y **no ocultas** de este mapa que la party **ve ahora**, que están **en su misma sala** o que ya ha visto y están **cerca sin un muro por medio**. El mismo botón termina el combate. Atajo: [[Ctrl]]+[[K]]."],
        ["Start combat", "Opens the list of **who joins**. It does not take the whole map: in come the party and the **living**, **not hidden** creatures on this map that the party **sees now**, that are **in the same room**, or that it has already seen and are **near with no wall in between**. The same button ends combat. Shortcut: [[Ctrl]]+[[K]]."]),
      S(".modal .pick-list", ["Quién entra", "Cada fila dice **por qué** entra o se queda fuera («a la vista», «en la misma sala», «a 25 pies de Brisa», «oculto a la party», «fuera de combate», «en otro mapa»). **Cerca es a cuántas casillas** cambia el radio (6 de serie) y rehace la lista. Quita o añade a quien quieras y escribe la iniciativa a mano o tírala: **Tirar por todos** o **solo por las criaturas** (en secreto). **Empezar** ordena a todos por iniciativa. Aquí salen también Brisa y el goblin de ejemplo (14 y 12). (Si ya hay un combate en marcha, esta ventana no se abre aquí.)"],
        ["Who joins", "Each row says **why** it is in or out (“in sight”, “in the same room”, “25 ft from Brisa”, “hidden from the party”, “out of the fight”, “on another map”). **How many squares count as near** changes the radius (6 by default) and redoes the list. Remove or add anyone and type initiative by hand or roll it: **Roll for everyone** or **only for creatures** (in secret). **Start** sorts everyone by initiative. Brisa and the example goblin appear here too (14 and 12). (If a combat is already running, this window is not opened here.)"], "dm.roster"),
      S("#rail:not(.hidden)", ["La barra de turnos", "Si no hay un combate en marcha, el tutorial enseña uno de ejemplo (solo lo ves tú). Durante el combate sale arriba:\n- la **ronda** y el **orden**: pulsa a alguien para darle el turno, arrástralo para reordenar y su equis lo saca del combate\n- **Siguiente turno** ([[Espacio]], [[Intro]] o [[Ctrl]]+[[→]]) y el anterior ([[Ctrl]]+[[←]])\n- lo que le queda a quien juega: **acción**, **adicional**, **reacción** y los **pies** de movimiento\n- **Atacar**, **Retrasar**, **Tirar iniciativa** y **Añadir al combate**\nEn el ejemplo: ronda 2, le toca a **Brisa**, que ya ha gastado su **acción** y ha andado 10 de sus 30 pies; después va el goblin."],
        ["The turn bar", "If no combat is running, the tutorial shows an example one (only you see it). During combat it sits at the top:\n- the **round** and the **order**: click someone to give them the turn, drag to reorder, and their cross removes them from combat\n- **Next turn** ([[Space]], [[Enter]] or [[Ctrl]]+[[→]]) and the previous one ([[Ctrl]]+[[←]])\n- what the active creature has left: **action**, **bonus**, **reaction** and **feet** of movement\n- **Attack**, **Delay**, **Roll initiative** and **Add to combat**\nIn the example: round 2, it is **Brisa**'s turn, she has already used her **action** and walked 10 of her 30 feet; the goblin goes next."], "dm.exrail"),
      S("#rail:not(.hidden)", ["Al pasar turno", "Así queda el ejemplo tras pulsar **Siguiente turno**: le toca al **goblin**, con su acción y sus 30 pies enteros, y el veneno de Brisa ha bajado de 2 a **1 ronda** al acabar su turno. En una partida de verdad, además, se salta a los monstruos caídos y al jugador le llega al móvil «Es tu turno»."],
        ["When the turn passes", "This is the example after pressing **Next turn**: it is the **goblin**'s turn, with its action and full 30 feet, and Brisa's poison went down from 2 to **1 round** at the end of her turn. In a real game, fallen monsters are also skipped and the player's phone says “It's your turn”."], "dm.exturn"),
      S(".modal", ["La ventana de ataque", "Los ataques de Brisa. Arriba eliges el **objetivo** (aquí, el **Goblin (ejemplo)**; con la distancia si están en el mapa) y cómo se tira; debajo, «Se suma: **Bendición**», porque lo tiene encendido. Al pulsar la **Maza**, el servidor tira 1d20+3+1d4, lo compara con la CA 15 del goblin y, si impacta, le resta el daño. A un pícaro le sale **Ataque furtivo**, a un paladín **Castigo divino**, y cualquiera puede sumar **daño extra**. (Con el ejemplo no se ataca de verdad.)"],
        ["The attack window", "Brisa's attacks. At the top you pick the **target** (here, the **Goblin (example)**; with the distance if they are on the map) and how to roll; below, “Adds: **Bless**”, since it is on. Pressing the **Mace**, the server rolls 1d20+3+1d4, compares it with the goblin's AC 15 and, on a hit, subtracts the damage. A rogue gets **Sneak Attack**, a paladin **Divine Smite**, and anyone can add **extra damage**. (With the example nothing really attacks.)"], "dm.exattack"),
      S(".modal", ["Lanzar conjuros", "Los conjuros de Brisa, por nivel, con su CD y su ataque de conjuro calculados de su Sabiduría, y los espacios que le quedan. **Lanzar** gasta el espacio y tira el ataque o las salvaciones de los objetivos y el daño: Llama sagrada pide una salvación de Destreza; Curar heridas cura 2d8 más su Sabiduría (reglas de 2024). Las **pastillas** de cada uno dicen de un vistazo su alcance, si es de área, cómo se resuelve, el estado que pone, si invoca algo y si pide concentración; al pasar por encima, la explicación. Los de área se colocan en el mapa como plantilla y dicen a quién cogen. Se añaden más desde la biblioteca del SRD."],
        ["Casting spells", "Brisa's spells, by level, with her DC and spell attack worked out from her Wisdom, and the slots she has left. **Cast** spends the slot and rolls the attack or the targets' saves and the damage: Sacred Flame asks for a Dexterity save; Cure Wounds heals 2d8 plus her Wisdom (2024 rules). Each spell's **tags** show at a glance its range, whether it has an area, how it resolves, the condition it applies, whether it summons something and whether it needs concentration; hover for the explanation. Area spells are placed on the map as a template and say who they catch. More are added from the SRD library."], "dm.exspells"),
      S(".modal", ["Retocar y crear conjuros", "Todo conjuro se puede ajustar como un ataque: el **lápiz** de cada fila cambia nombre, nivel, alcance, cómo se resuelve (ataque, salvación, dardos, cura, sueño o solo efecto), daño y tipo, lo que sube con espacios mayores, el estado que pone, los objetivos y el área. Ese cambio es **solo de esta ficha**. **Crear un conjuro** hace uno nuevo desde cero."],
        ["Editing and creating spells", "Every spell can be tuned like an attack: each row's **pencil** changes name, level, range, how it resolves (attack, save, darts, healing, sleep or effect only), damage and type, what grows with higher slots, the condition it applies, targets and area. That change is **for this sheet only**. **Create a spell** makes a new one from scratch."], "dm.exspells"),
      S(".modal", ["La biblioteca de conjuros es tuya", "**Añadir de la biblioteca** trae los **391 conjuros** del Manual del Jugador de 2024, con filtros por **nivel**, **categoría** (daño, curación, estados, control, defensa, invocación, movimiento, información, utilidad) y **clase**, y búsqueda también por el nombre en inglés. El DM tiene un lápiz en cada conjuro: si uno de serie se ha quedado viejo o lo queréis distinto, retócalo y en esta partida **sustituye** al de serie (sale con la etiqueta **retocado**); puedes aplicarlo también a las fichas que ya lo tienen. **Restaurar el de serie** lo deshace. **Crear en la biblioteca** añade conjuros propios para toda la mesa."],
        ["The spell library is yours", "**Add from library** brings the **391 spells** of the 2024 Player's Handbook, with filters by **level**, **category** (damage, healing, conditions, control, defense, summoning, movement, information, utility) and **class**, and search by English name too. The DM has a pencil on every spell: if a built-in one is outdated or you want it different, edit it and in this game it **replaces** the original (tagged **edited**); you can also apply it to the sheets that already have it. **Restore the original** undoes it. **Create in the library** adds your own spells for the whole table."], "dm.exspells"),
    ]),

    sec("dados", "dice", ["Dados y charla", "Tirar, el registro, hablar y susurrar"], ["Dice and chat", "Rolling, the log, talking and whispering"], "dm.dock", [
      S("#dock .dice-pad", ["Dados rápidos", "Un toque tira ese dado; **2d20** tira dos a la vez."],
        ["Quick dice", "One tap rolls that die; **2d20** rolls two at once."]),
      S("#dock .roll-opts .adv", ["Cómo se tira", "**Desventaja**, **Normal** o **Ventaja** para tus tiradas. Y sin tocar nada, al pulsar cualquier tirada de la app: [[Mayús]] ventaja, [[Ctrl]] desventaja y [[Alt]] en secreto."],
        ["How to roll", "**Disadvantage**, **Normal** or **Advantage** for your rolls. And without touching anything, when you click any roll in the app: [[Shift]] advantage, [[Ctrl]] disadvantage and [[Alt]] secret."]),
      S("#dock [data-secret]", ["Tirada secreta", "Encendida, lo que tiras solo lo ves tú: ni los jugadores ni la tele. Cada tirada **rueda en 3D** por encima de la pantalla, en la tuya y en la tele, y se para en el resultado; las secretas, solo en la tuya."],
        ["Secret roll", "When on, what you roll is seen only by you: not the players, not the TV. Every roll **tumbles in 3D** over the screen, on yours and on the TV, and stops on the result; secret ones, only on yours."]),
      S("#dock [data-quiet]", ["Dados de los jugadores solo en la tele", "Si no quieres que las tiradas de los jugadores te salten en tu pantalla, enciende esto: siguen rodando en la tele y apuntándose en el registro. Las tuyas te salen siempre."],
        ["Players' dice only on the TV", "If you don't want the players' rolls popping up on your screen, switch this on: they still tumble on the TV and go into the log. Yours always show."]),
      S("#dock .dice-form", ["Cualquier fórmula", "Escribe «1d20+5», «2d6+3» o «8d6» y pulsa **Tirar**."],
        ["Any formula", "Type “1d20+5”, “2d6+3” or “8d6” and press **Roll**."]),
      S("#dock .log-tabs", ["El registro", "Todo lo que se tira y se dice queda aquí para todos, salvo lo secreto. Filtra por **Todo**, **Tiradas** o **Charla**; los críticos y las pifias se marcan."],
        ["The log", "Everything rolled and said stays here for everyone, except secrets. Filter by **All**, **Rolls** or **Chat**; criticals and fumbles are marked."]),
      S("#dock .chat-form", ["Hablar y susurrar", "Escribe a toda la mesa. El **bocadillo** abre la lista para **susurrar**: marca a uno o a varios y solo ellos lo leen. Un susurro nunca sale en la tele."],
        ["Talk and whisper", "Write to the whole table. The **speech bubble** opens the list to **whisper**: tick one or several people and only they read it. A whisper never shows on the TV."]),
      S("#dock [data-clear]", ["Vaciar el registro", "Borra las tiradas y la charla para empezar limpio. Pregunta antes."],
        ["Clear the log", "Wipes rolls and chat to start clean. It asks first."]),
      S("#dock [data-toggle]", ["Plegar el panel", "En el ordenador lo pliega en una tira a la derecha y la mesa o el mapa ganan ese ancho; si llega algo nuevo, la tira lo marca con un punto. En pantallas estrechas abre y cierra el panel desde abajo."],
        ["Fold the panel", "On a computer it folds into a strip on the right and the table or map gains that width; new messages light a dot on the strip. On narrow screens it opens and closes the panel from the bottom."])
    ]),

    sec("mapa", "map", ["El mapa: moverse", "Elegir mapa, mover fichas, zoom y la barra"], ["The map: getting around", "Choosing a map, moving tokens, zoom and the toolbar"], "dm.map", [
      S(".ms-mode", ["Jugar y Editar", "El mapa tiene dos partes. **Jugar** trae lo de la partida: mover fichas, medir, abrir puertas, plantillas, dibujo y el tiempo. **Editar** trae lo de prepararlo: muros, terreno, salas, notas y ajustes. Al cambiar de una a otra vuelves a la herramienta de mover."],
        ["Play and Edit", "The map has two parts. **Play** holds what you need during the game: moving tokens, measuring, opening doors, templates, drawing and the weather. **Edit** holds what you need to prepare it: walls, terrain, rooms, notes and settings. Switching goes back to the move tool."]),
      S('[data-panel="fichas"]', ["Las herramientas de Jugar", "En una cinta con pestañas y grupos: **Inicio** (medir, abrir puertas, niebla y añadir gente), **Party** (qué ve y qué puede hacer la party, y su cámara), **Plantillas** (áreas de conjuros), **Dibujo** y **Ambiente** (hora, tiempo y sonido). **Mover** está siempre a la izquierda, en todas."],
        ["The Play tools", "In a ribbon with tabs and groups: **Home** (measure, open doors, fog and adding people), **Party** (what the party sees and can do, and its camera), **Templates** (spell areas), **Drawing** and **Ambience** (time, weather and sound). **Move** is always on the left, in all of them."]),
      S('[data-panel="plano"]', ["Las herramientas de Editar", "Las de preparar el mapa, en el orden en que se hace: **Plano** (mapa nuevo, forja, imagen y cuadrícula), **Muros** (dibujarlos o detectarlos), **Terreno y visión** (casillas, salas y zonas) e **Insertar** (criaturas, notas, accesos y sonido)."],
        ["The Edit tools", "The ones to prepare the map, in the order you do it: **Map** (new map, forge, image and grid), **Walls** (draw or detect them), **Terrain & vision** (squares, rooms and zones) and **Insert** (creatures, notes, passages and sound)."]),
      S("#mapPick", ["El mapa activo", "El que ven todos. Se crean más con **Mapa nuevo** (en Editar, pestaña Plano) o dibujándolos en la **Forja de mapas**."],
        ["The active map", "The one everybody sees. Make more with **New map** (in Edit, Map tab) or by drawing them in the **Map forge**."]),
      S("#board", ["El tablero", "Rueda del ratón para acercar o alejar; botón derecho o central arrastrando para moverte; en el móvil, dos dedos. Arriba a la derecha se ve la casilla que hay bajo el puntero."],
        ["The board", "Mouse wheel to zoom; right or middle button drag to pan; on a phone, two fingers. The top-right corner shows the square under the pointer."]),
      S('[data-tool="token"]', ["Fichas", "La herramienta normal:\n- **arrastra** una ficha para moverla (se pinta su alcance)\n- un **recuadro** elige varias para moverlas juntas\n- **pulsa una ficha** para su globo: arriba, **vida** y **CA temporal**, cada una con − y +, sin cerrarlo; con la vida llena, el + sigue sumando como **vida temporal** (en azul) y el − gasta antes la temporal; en el mapa, la vida temporal es un arco azul y la CA temporal un aro verde con un escudo +N; debajo, apuntarle, atacar, estados, abrir la ficha, ocultarla, centrar la cámara de la party o sacarla del mapa\n- **pulsa una casilla vacía** para colocar a quien falte\n- **doble clic** en una ficha le apunta con los ataques, y otro la suelta\n- [[Alt]]+clic señala un punto a todos"],
        ["Tokens", "The default tool:\n- **drag** a token to move it (its reach is painted)\n- a **box** selects several to move together\n- **click a token** for its bubble: at the top, **hit points** and **temporary AC**, each with − and +, without closing it; at full health, + keeps adding **temporary hit points** (in blue) and − spends the temporary ones first; on the map, temporary HP is a blue arc and temporary AC a green ring with a +N shield; below, target, attack, conditions, open the sheet, hide it, centre the party camera or take it off the map\n- **click an empty square** to place whoever is missing\n- **double-click** a token to target it with attacks, and again to let go\n- [[Alt]]+click pings a spot for everyone"]),
      S('[data-tool="measure"]', ["Regla", "Arrastra de una casilla a otra para medir en pies, con la regla de diagonales del mapa."],
        ["Ruler", "Drag from one square to another to measure in feet, using the map's diagonal rule."]),
      S('[data-map="fit"]', ["Encajar y zoom", "Abajo a la izquierda del tablero. **Encajar** vuelve a ver el mapa entero; **−** y **+** alejan y acercan."],
        ["Fit and zoom", "At the bottom left of the board. **Fit** shows the whole map again; **−** and **+** zoom out and in."]),
      S('[data-map="forge"]', ["Forja de mapas", "Elige un escenario fotográfico, decóralo dentro de Mesa y úsalo aquí con sus muros y puertas ya puestos. Se explica en su propia sección del tutorial."],
        ["Map forge", "Pick a photographic scenario, decorate it inside Mesa and use it here with their walls and doors already set. It has its own tutorial section."]),
      S("#mapPane .ambient-btn", ["Ambiente", "Enciende o apaga en este aparato los sonidos y la música que hayas puesto en el mapa."],
        ["Ambience", "Turns the sounds and music placed on the map on or off on this device."]),
      S('[data-map="resetFog"]', ["Niebla y memoria", "**Restablecer niebla** borra lo explorado y la party vuelve a descubrirlo; **Revelar mapa** se lo enseña entero (pregunta antes) y, apagado, vuelve la niebla; **Olvidar criaturas** borra dónde las vieron. Un error se arregla con **Deshacer**."],
        ["Fog and memory", "**Reset the fog** wipes explored areas so the party discovers them again; **Reveal map** shows it all (it asks first) and, when off, the fog returns; **Forget creatures** wipes where they saw them. **Undo** fixes a mistake."]),
      S("#partySees", ["Qué ve la party", "Interruptores que se aplican **al momento**; encendidos llevan una raya debajo:\n- **Mapa**: enseñarlo en la tele y los móviles\n- **Muros**: el dibujo de muros y puertas (cortan la vista igual)\n- **Vida enemiga**: cómo de heridos están\n- **Apuntado**: a quién se ataca\n- **Alcance**: hasta dónde llega una ficha al arrastrarla"],
        ["What the party sees", "Switches that apply **at once**; when on they are underlined:\n- **Map**: show it on the TV and phones\n- **Walls**: the drawing of walls and doors (they block sight anyway)\n- **Enemy health**: how hurt they are\n- **Targeting**: who is being attacked\n- **Range**: how far a token reaches while dragging it"]),
      S("#partyCan", ["Qué pueden hacer", "Mover su propia ficha, dibujar en el mapa y hacer zoom. En una partida nueva, de serie, los jugadores **no mueven** sus fichas, **no dibujan** y **no ven muros ni puertas**: lo decides tú."],
        ["What they can do", "Move their own token, draw on the map and zoom. In a new game, by default, players **don't move** their tokens, **don't draw** and **don't see walls or doors**: it is your call."]),
      S("#camPick", ["La cámara de la party", "**Todo el mapa** o **centrada en el personaje**. Con **Encuadrar salas**, al entrar en una sala marcada la cámara de la tele y de los móviles encuadra todo lo que pintaste como esa sala, sin revelar lo que aún no han visto; al salir, vuelve a la de antes."],
        ["The party camera", "**Whole map** or **centred on the character**. With **Frame rooms**, on entering a marked room the TV and phone cameras frame everything you painted as that room, without revealing what they have not seen yet; on leaving, they return to the previous view."]),
      S(".rb-fold", ["Plegar la cinta", "La flecha, o un doble clic en una pestaña, pliega la cinta y el tablero gana ese alto. Pulsar una pestaña la vuelve a abrir."],
        ["Fold the ribbon", "The arrow, or a double-click on a tab, folds the ribbon and the board gains that height. Clicking a tab opens it again."])
    ]),

    sec("muros", "wall", ["El mapa: muros y visión", "Muros, puertas, terreno, salas y lo que ve la party"], ["The map: walls and vision", "Walls, doors, terrain, rooms and what the party sees"], "dm.map", [
      S('[data-tool="wall"]', ["Muro", "Arrastra para un muro **recto**: no se tuerce aunque te tiemble el pulso. Dobla con decisión para hacer **esquina**, o ve en **diagonal** para uno a 45°. Se pone al soltar y [[Esc]] lo deja. Los muros cortan la vista y el paso."],
        ["Wall", "Drag for a **straight** wall: it stays straight even if your hand shakes. Turn decisively to make a **corner**, or go **diagonally** for a 45° one. It is placed on release and [[Esc]] drops it. Walls block sight and movement."]),
      S('[data-tool="freewall"]', ["Muro libre", "Una pared a mano alzada, para cuevas y paredes redondas; con [[Mayús]], recta. Si dejas el puntero **quieto sin soltar**, el trazo se convierte en recta, arco, círculo, rectángulo o polígono; muévelo después para ajustar el tamaño."],
        ["Free wall", "A freehand wall, for caves and round walls; hold [[Shift]] for a straight one. Keep the pointer **still without releasing** and the stroke becomes a line, arc, circle, rectangle or polygon; move it afterwards to adjust the size."]),
      S('[data-panel="muros"] [data-tool="door"]', ["Puerta", "Pulsa un borde, el centro de una casilla o un muro libre para poner una puerta. Otra pulsación la abre o la cierra; para quitarla, **Borrar**. En **Jugar**, el botón **Abrir puertas** solo abre y cierra las que ya están."],
        ["Door", "Click an edge, a square's centre or a free wall to add a door. Another click opens or closes it; to remove it, **Erase**. In **Play**, the **Open doors** button only opens and closes existing ones."]),
      S('[data-tool="window"]', ["Ventana", "Pulsa un borde, el centro de una casilla o un muro libre para poner una ventana: se ve a través, pero no se cruza andando. Para quitarla, **Borrar**."],
        ["Window", "Click an edge, a square's centre or a free wall to add a window: you can see through it but not walk through it. To remove it, **Erase**."]),
      S('[data-tool="erase"]', ["Borrar", "Arrastra para quitar muros, diagonales, trozos de muro libre, puertas y ventanas."],
        ["Erase", "Drag to remove walls, diagonals, pieces of free wall, doors and windows."]),
      S("#terrain", ["Terreno", "Pinta casillas:\n- **Bruma**: ver a través cuesta el triple\n- **Oscuridad**: no se ve a través\n- **Luz**: alumbra aunque el mapa esté a oscuras\n- **Difícil**: entrar cuesta el doble de movimiento\n- **Limpiar** lo quita casilla a casilla y **Vaciar terreno**, todo de golpe\n- **A oscuras** apaga el mapa entero: solo se ve con luz o visión en la oscuridad"],
        ["Terrain", "Paint squares:\n- **Mist**: seeing through costs triple\n- **Darkness**: cannot be seen through\n- **Light**: lit even on a dark map\n- **Difficult**: entering costs double movement\n- **Clear** removes it square by square and **Clear terrain**, all at once\n- **In the dark** darkens the whole map: only seen with light or darkvision"]),
      S("#zones", ["Salas y zonas", "- **Sala**: la cámara de la party la encuadra entera al entrar, sin revelar nada (cada pulsación empieza una sala nueva)\n- **Revelar**: la party lo ve siempre\n- **Ocultar**: no lo ve nunca, aunque lo tenga delante\n- la **goma** quita salas y zonas"],
        ["Rooms and zones", "- **Room**: the party camera frames it on entering, without revealing anything (each click starts a new room)\n- **Reveal**: the party always sees it\n- **Hide**: they never see it, even right in front of them\n- the **eraser** removes rooms and zones"]),
      S("#board", ["Cómo ve la party", "Durante este paso ves el mapa **como lo ve la party**: lo negro no lo ven, lo gris es lo ya explorado y lo claro es lo que ven ahora. Cada personaje ve desde su ficha, con el radio de visión del mapa, los muros (una puerta cerrada corta la vista), la luz y su visión en la oscuridad. Lo que no ven no llega a sus pantallas: ni las fichas ni las notas. Si no hay nadie de la party en el mapa, lo ven todo a oscuras; **Revelar mapa**, en Jugar, se lo enseña todo. Al pasar de paso vuelves a tu vista de DM, donde lo que ve la party sale iluminado."],
        ["How the party sees", "During this step you see the map **as the party sees it**: black is what they cannot see, grey is already explored and clear is what they see now. Each character sees from its token, with the map's vision radius, walls (a closed door blocks sight), light and darkvision. What they cannot see never reaches their screens: no tokens, no notes. With nobody from the party on the map they see everything dark; **Reveal map**, in Play, shows them everything. Moving on returns you to your DM view, where what the party sees is highlighted."], "dm.preview")
    ]),

    sec("historia", "note", ["El mapa: contar la historia", "Notas, sonido, accesos, dibujos y plantillas"], ["The map: telling the story", "Notes, sound, passages, drawings and templates"], "dm.map", [
      S('[data-tool="pin"]', ["Notas", "Clava una nota en una casilla: una trampa, un tesoro, una pista. Elige qué es y si la ve la party. Cuando alguien la pisa te avisa y puedes enseñársela en ese momento."],
        ["Notes", "Pin a note to a square: a trap, a treasure, a clue. Choose what it is and whether the party sees it. When someone steps on it you are told and can reveal it on the spot."]),
      S('[data-tool="sound"]', ["Sonido", "Tu propio audio o uno de la **biblioteca de Mesa** (lluvia, taberna, cueva, música de combate…). Suena **desde un punto** con su alcance, **en toda la sala** o **en todo el mapa**, y cada móvil oye lo que oye su personaje."],
        ["Sound", "Your own audio or one from **Mesa's library** (rain, tavern, cave, battle music…). It plays **from a point** with a reach, **in the whole room** or **across the map**, and each phone hears what its character hears."]),
      S('[data-tool="portal"]', ["Accesos", "Escaleras, trampillas o pasadizos a otro mapa o a otro punto de este. Al pisarlo puede preguntar quién cruza (la party entera), cruzar solo quien lo pisa o solo marcarlo."],
        ["Passages", "Stairs, trapdoors or tunnels to another map or another point on this one. When stepped on it can ask who crosses (the whole party), move only whoever stepped on it, or just mark it."]),
      S('[data-tool="draw"]', ["Dibujar", "Trazos a mano alzada: elige el color, si los ve la party, borra un trazo o todos."],
        ["Draw", "Freehand strokes: choose the colour, whether the party sees them, erase one stroke or all."]),
      S("#shapes", ["Plantillas de área", "**Esfera**, **cono**, **línea**, **cubo**, **anillo** (un muro de fuego redondo), **rectángulo** girable y forma **libre** (pulsa los vértices y cierra con doble clic, [[Intro]] o el primer punto; [[Esc]] la deja). Debajo eliges el **tamaño** en pies y, según la forma, el **ancho**, la **abertura** del cono o el **radio de dentro** del anillo, además de un **nombre**, el **color** y si **la ve la party**. Pulsa para colocarla y arrastra para girarla; dice a quién coge. **Quitar** las borra todas."],
        ["Area templates", "**Sphere**, **cone**, **line**, **cube**, **ring** (a round wall of fire), rotatable **rectangle** and **free** shape (click the corners and close with a double-click, [[Enter]] or the first point; [[Esc]] drops it). Below you choose the **size** in feet and, by shape, the **width**, the cone's **opening** or the ring's **inner radius**, plus a **name**, the **colour** and whether **the party sees it**. Click to place it and drag to rotate it; it says who it catches. **Remove** clears them all."]),
    ]),

    sec("forja", "map", ["Forja de mapas", "Dibujar tus propios mapas y usarlos en la partida"], ["Map forge", "Drawing your own maps and using them in the game"], "dm.forge", [
      S(".forja .fj-tools", ["Herramientas", "Como en Dungeon Scrawl, el **suelo** hace las paredes solas:\n- **Sala** (rectángulo, con esquinas redondeadas), **Círculo**, **Polígono**, **Pincel de casillas** y **Cueva** (pincel de bordes irregulares)\n- **Agua**, **Camino o río**, **Muro suelto**, **Muro libre** (a mano), **Puerta** (normal, abierta, doble, secreta, rastrillo, arco o ventana)\n- **Objeto**, **Texto** y **Luz**\n**Sumar / Recortar** ([[X]]) quita suelo con la misma forma. Pasa el ratón por cada una para su atajo de teclado."],
        ["Tools", "As in Dungeon Scrawl, the **floor** makes the walls by itself:\n- **Room** (rectangle, with rounded corners), **Circle**, **Polygon**, **Square brush** and **Cave** (rough-edged brush)\n- **Water**, **Path or river**, **Loose wall**, **Freehand wall**, **Door** (normal, open, double, secret, portcullis, arch or window)\n- **Object**, **Text** and **Light**\n**Add / Cut** ([[X]]) removes floor with the same shape. Hover each one for its keyboard shortcut."]),
      S(".forja .fj-stage", ["El plano", "Dibuja arrastrando. Lo que dibujas se ajusta a la **casilla**, a la **media casilla** o va **suelto** (arriba; [[Alt]] lo suelta al momento). Rueda para acercar, [[Espacio]] o la mano para moverte. Con **Elegir** pulsas o encierras piezas para moverlas, girarlas ([[Q]]/[[W]]), copiarlas, duplicarlas, hacer espejo o borrarlas. [[Ctrl]]+[[Z]] deshace y [[Ctrl]]+[[Y]] rehace sin límite."],
        ["The plan", "Draw by dragging. What you draw snaps to the **square**, the **half square** or stays **free** (at the top; [[Alt]] frees it on the spot). Wheel to zoom, [[Space]] or the hand to pan. With **Select** you click or box pieces to move, rotate ([[Q]]/[[W]]), copy, duplicate, mirror or delete them. [[Ctrl]]+[[Z]] undoes and [[Ctrl]]+[[Y]] redoes without limit."]),
      S('.forja [data-fj="new"]', ["Escenarios", "**52 escenarios fotográficos** por categorías: costa, selva, desierto, nieve, volcán, plaza, castillo, prisión, plano astral… Cada uno trae sus **muros, puertas y luces**, y el agua, el follaje y el fuego se mueven. También puedes empezar en un **terreno liso**."],
        ["Scenarios", "**52 photographic scenarios** by category: coast, jungle, desert, snow, volcano, town square, castle, prison, astral plane… Each comes with its **walls, doors and lights**, and water, foliage and fire move. You can also start on **plain terrain**."]),
      S(".forja .fj-side", ["Los paneles", "- **Decorados**: más de 240 objetos con buscador; púlsalos o arrástralos al mapa, y sube los tuyos\n- **Pieza**: medidas, giro, tamaño y colores de lo elegido\n- **Capas**: verlas, bloquearlas, ordenarlas y desplegar sus piezas\n- **Fondo**: cambiar o importar la foto y ajustar sus colores, y el estilo de lo que dibujes encima\n- **Ambiente**: la hora, el tiempo y el mar"],
        ["The panels", "- **Props**: over 240 objects with a search box; click them or drag them onto the map, and upload your own\n- **Piece**: size, rotation, scale and colours of the selection\n- **Layers**: show, lock, reorder and unfold their pieces\n- **Background**: change or import the photo and adjust its colours, and the style of what you draw on top\n- **Ambience**: time of day, weather and sea"]),
      S(".modal", ["Generar una mazmorra", "Una mazmorra entera con un clic: número y tamaño de salas, forma (cuadradas, redondeadas, variadas o cueva), ancho de pasillo, trazado (equilibrado, con bucles o serpenteante), puertas, escaleras y objetos. La **semilla** la repite igual; **Otra** prueba otra. Se ve al momento y luego se retoca a mano."],
        ["Generate a dungeon", "A whole dungeon in one click: number and size of rooms, shape (square, rounded, mixed or cave), corridor width, layout (balanced, with loops or winding), doors, stairs and objects. The **seed** repeats it exactly; **Other** tries another. It shows at once and can then be edited by hand."], "dm.forgeGen"),
      S('.forja [data-fj="use"]', ["Usar en este mapa", "Convierte el plano en el **fondo del mapa**, con la cuadrícula ya encajada, y pone sus **paredes, puertas y ventanas como muros de Mesa** (las secretas son pared para la party; los arcos, hueco). Las luces del plano pueden alumbrar como casillas de luz. El diseño se guarda con el mapa para retocarlo después."],
        ["Use on this map", "Turns the plan into the **map background**, with the grid already aligned, and places its **walls, doors and windows as Mesa walls** (secret ones are walls to the party; arches are gaps). The plan's lights can shine as lit squares. The design is saved with the map to edit later."]),
      S(".forja .fj-top", ["Guardar y exportar", "**Guardar proyecto** descarga el plano para seguir otro día o en otra partida (**Abrir** lo carga); **Exportar imagen** lo baja en PNG a 50, 70 o 140 píxeles por casilla. Mientras dibujas, el borrador se guarda solo en este navegador. **Cerrar** sale sin tocar el mapa."],
        ["Save and export", "**Save project** downloads the plan to continue another day or in another game (**Open** loads it); **Export image** downloads a PNG at 50, 70 or 140 pixels per square. While you draw, the draft saves itself in this browser. **Close** leaves without touching the map."])
    ]),

    sec("plano", "map", ["El plano: imagen, cuadrícula y muros", "Cargar un plano y dejarlo listo para jugar"], ["The map image: grid and walls", "Loading a map and getting it ready to play"], "dm.map", [
      S('[data-map="newMap"]', ["Mapa nuevo", "Crea otro mapa en la partida, pasa a él y abre sus ajustes."],
        ["New map", "Creates another map in the game, switches to it and opens its settings."]),
      S('[data-map="image"]', ["Imagen de fondo", "Carga tu plano. Mesa propone la **cuadrícula** y después los **muros y puertas**, para que los revises antes de ponerlos."],
        ["Background image", "Loads your map. Mesa proposes the **grid** and then the **walls and doors**, for you to review before adding them."]),
      S('[data-map="fitGrid"]', ["Encajar cuadrícula", "Vuelve a ajustar la cuadrícula al plano cuando quieras."],
        ["Fit grid", "Adjusts the grid to the map again whenever you want."]),
      S('[data-map="fitWalls"]', ["Detectar en el plano", "Busca los muros y las puertas dibujados y te los enseña encima. Al lado, **Cerrar contorno** pone un muro alrededor del mapa y **Vaciar muros** los quita todos (pregunta antes)."],
        ["Detect on the map", "Finds the drawn walls and doors and shows them on top. Next to it, **Close the outline** puts a wall around the map and **Clear walls** removes them all (it asks first)."])
    ]),

    sec("ajustes", "gear", ["Ajustes del mapa", "Lo que se fija una vez: nombre, tamaño, medidas y visión"], ["Map settings", "What you set once: name, size, measures and vision"], "dm.mapsettings", [
      S('.modal [name="cols"]', ["Mapa y cuadrícula", "El nombre, cuántas casillas tiene, cuántos **pies** mide cada una, cómo cuentan las **diagonales** (5 pies cada una o la variante 5-10-5) y si se dibuja la cuadrícula."],
        ["Map and grid", "The name, how many squares it has, how many **feet** each one is, how **diagonals** count (5 feet each or the 5-10-5 variant) and whether the grid is drawn."]),
      S('.modal [name="radius"]', ["Visión y cámara", "Hasta dónde ve cada personaje, cuántas casillas se ven a lo ancho cuando la cámara sigue a alguien, si la party **recuerda lo explorado** y si se anima el plano. Para que se aplique, **Guardar**."],
        ["Vision and camera", "How far each character sees, how many squares fit across when the camera follows someone, whether the party **remembers what it explored** and whether the map is animated. To apply it, **Save**."]),
      S(".modal #dropMap", ["Borrar este mapa", "Lo elimina con todo lo dibujado. Pide confirmación."],
        ["Delete this map", "Removes it with everything drawn on it. It asks first."])
    ]),

    sec("descanso", "moon", ["Descansos", "Corto y largo"], ["Rests", "Short and long"], "dm.rest", [
      S("#restBtn", ["Descansar", "Abre los dos descansos para toda la party."],
        ["Rest", "Opens both rests for the whole party."], "dm.table"),
      S(".modal .choice-list", ["Corto y largo", "**Corto**: una hora; cada jugador gasta sus dados de golpe desde su ficha. **Largo**: ocho horas; vida, espacios y recursos al máximo, todos los dados de golpe y un nivel menos de agotamiento. A los monstruos no les afecta ninguno."],
        ["Short and long", "**Short**: one hour; each player spends hit dice from their sheet. **Long**: eight hours; hit points, slots and resources to full, all hit dice back and one level of exhaustion less. Monsters are not affected."])
    ]),

    sec("gestion", "wifi", ["Gestionar la mesa", "Quién entra, la tele, imágenes, tiradas y copias"], ["Running the table", "Who joins, the TV, pictures, roll requests and backups"], "dm.menu", [
      S(".modal .lock-row", ["Abrir y cerrar la mesa", "Con la mesa **cerrada** no entra nadie nuevo; quien ya está sigue jugando. Ciérrala cuando estéis todos."],
        ["Open and lock the table", "With the table **locked** nobody new can join; whoever is in keeps playing. Lock it once everyone is in."], "dm.presence"),
      S(".modal .people", ["Quién está", "Cada persona conectada con su papel y su personaje. **Liberar** deja el personaje libre para otro; el círculo tachado **expulsa** (su aparato vuelve a la entrada). Debajo, quién se desconectó llevando un personaje."],
        ["Who is here", "Everyone connected with their role and character. **Release** frees the character for someone else; the barred circle **kicks** (their device returns to the entrance). Below, who disconnected while holding a character."], "dm.presence"),
      S('.modal [data-menu="screen"]', ["Pantalla de la party", "Abre la tele o el proyector en una ventana aparte, en el otro monitor o en otra pestaña, y elige qué enseña: el mapa, la vida exacta de la party, lo heridos que están los enemigos o el mapa sin niebla."],
        ["Party screen", "Opens the TV or projector view in a separate window, on the other monitor or in another tab, and chooses what it shows: the map, the party's exact HP, how hurt enemies are, or the map without fog."]),
      S('.modal [data-menu="link"]', ["Cómo entran tus jugadores", "La dirección para la misma wifi y, si arrancaste con «Jugar por internet», la de internet, con botón para copiarla. En el launcher eligen **Jugador**, escriben su nombre y cogen su personaje."],
        ["How your players join", "The address for the same wifi and, if you started with “Play over the internet”, the internet one, with a copy button. On the entrance screen they pick **Player**, type their name and take their character."]),
      S('.modal [data-menu="qr"]', ["El QR para entrar", "Pone un código QR grande en la pantalla de la party. Tus jugadores lo escanean con la cámara del móvil y entran sin escribir nada. Si la partida está abierta por internet, eliges a cuál de las dos direcciones lleva. La barra de arriba lo quita con un clic."],
    ["The QR code to join", "Puts a large QR code on the party screen. Your players scan it with the phone's camera and join without typing anything. If the game is open over the internet, you choose which of the two addresses it leads to. The bar at the top removes it with one click."]),
  S('.modal [data-menu="handout"]', ["Enseñar una imagen", "Un mapa del tesoro, una carta, el retrato del villano: sale a pantalla completa en la tele y en todos los móviles. Una barra arriba te recuerda que la estás enseñando y la guarda con un clic. Los jugadores pueden **cerrarla** para mirar el mapa y **reabrirla** con el botón «Imagen del DM» mientras la sigas enseñando; al guardarla, se les va."],
        ["Show a picture", "A treasure map, a letter, the villain's portrait: it fills the TV and every phone. A bar at the top reminds you it is showing and hides it with one click."]),
      S('.modal [data-menu="ask"]', ["Pedir una tirada", "Qué pides («Percepción»), la fórmula, la dificultad y a quién. A cada jugador le sale un botón en el móvil; al pulsarlo tira y se anuncia si supera la CD."],
        ["Ask for a roll", "What you ask for (“Perception”), the formula, the DC and who. Each player gets a button on their phone; pressing it rolls and announces whether they beat the DC."]),
      S('.modal [data-menu="rename"]', ["Nombre de la campaña", "Cambia el nombre de tu partida. Se actualiza al momento en la cabecera, en los móviles y en la tele."],
        ["Campaign name", "Changes your game's name. It updates instantly in the header, on the phones and on the TV."]),
      S('.modal [data-menu="export"]', ["Copias de la partida", "**Guardar copia** descarga un archivo con toda la partida; **Cargar una copia** la sustituye por la de un archivo. Útil antes de una sesión importante o para llevarla a otro ordenador."],
        ["Game backups", "**Save backup** downloads a file with the whole game; **Load a backup** replaces it with one from a file. Handy before a big session or to move to another computer."]),
      S('.modal [data-menu="charsOut"]', ["Llevar personajes a otra campaña", "**Exportar personajes** guarda en un archivo uno, varios o toda la party, con la ficha entera (conjuros, equipo, ataques, rasgos, notas) y su retrato. **Importar personajes** los mete en otra partida como fichas nuevas, sin colocar y sin pisar a nadie (si se llaman igual, se numeran). Cada jugador puede además exportar la suya y traerla al entrar."],
        ["Taking characters to another campaign", "**Export characters** saves one, several or the whole party to a file, with the full sheet (spells, gear, attacks, features, notes) and portrait. **Import characters** brings them into another game as new sheets, unplaced and overwriting nobody (same names get a number). Each player can also export their own and bring it when joining."]),
      S('.modal [data-menu="stop"], .modal [data-menu="live"]', ["La sesión y el launcher", "**Volver al launcher** te lleva a tus campañas sin cortar nada. **Terminar la sesión** guarda y devuelve a los jugadores a su launcher. En una campaña que solo estás preparando sale **Empezar partida**, y hasta que la pulses nadie la ve."],
        ["The session and the launcher", "**Back to the launcher** takes you to your campaigns without interrupting anything. **End the session** saves and sends players back to their launcher. In a campaign you are only preparing you get **Start the game**, and nobody sees it until you press it."]),
      S('.modal [data-menu="styles"]', ["Estilos de personaje", "La galería con los doce estilos, uno por clase. Elige una especie y una subclase en cada uno para ver cómo cambian. No hay que configurar nada: cada personaje toma el suyo de su ficha."],
        ["Character styles", "The gallery of the twelve styles, one per class. Pick a species and a subclass on each to see how they change. Nothing to set up: every character takes theirs from their sheet."]),
      S(".modal .menu-item.static", ["Idioma y salir", "El idioma cambia solo en este aparato. **Salir de la sesión** te devuelve a la entrada; la partida sigue guardada."],
        ["Language and leaving", "The language changes on this device only. **Leave the session** takes you back to the entrance; the game stays saved."])
    ]),

    sec("party", "tv", ["Lo que ve la party", "La tele en pequeño y qué se enseña en ella"], ["What the party sees", "The TV in miniature and what it shows"], "dm.party", [
      S(".pv-stage", ["La vista de la party", "En la pestaña **Party** ves la pantalla de tus jugadores tal como está ahora mismo, sin abrirla y aunque la campaña siga en preparación. Solo se mira: las fichas se mueven en **Mapa**."],
        ["The party view", "The **Party** tab shows your players' screen exactly as it is right now, without opening it and even while the campaign is still being prepared. It is for looking only: tokens are moved in **Map**."]),
      S('[data-party="open"]', ["Abrir la pantalla", "Abre la pantalla de verdad en su ventana, para la tele o el proyector. Con ella abierta, en el programa de Windows, la trae al frente. En **Opciones** están el otro monitor y las demás formas de abrirla."],
        ["Open the screen", "Opens the real screen in its own window, for the TV or projector. When it is already open, in the Windows app, it brings it to the front. **Options** has the other monitor and the other ways to open it."]),
      S(".pv-see", ["Qué ve", "Cada botón se aplica al pulsarlo, y los encendidos van en dorado: el mapa, quitar la niebla, los muros, la cuadrícula, la vida de la party y de los enemigos, y a quién se apunta."],
        ["What they see", "Each button applies as soon as you press it, and the ones that are on show in gold: the map, no fog, walls, the grid, party and enemy hit points, and who is being targeted."]),
      S('[data-party="fog"]', ["Niebla y luz", "**Restablecer niebla** borra lo explorado, por ejemplo después de probar un mapa. Al lado, si se recuerda lo visto, si el mapa está a oscuras, olvidar criaturas y hasta cuántas casillas se ve."],
        ["Fog and light", "**Reset the fog** clears what was explored, for instance after trying out a map. Next to it: whether what was seen is remembered, whether the map is dark, forgetting creatures and how many squares can be seen."])
    ]),

    sec("biblioteca", "book", ["La biblioteca", "Libros de reglas, conjuros, bestiario y tus documentos"], ["The library", "Rule books, spells, bestiary and your documents"], "dm.shelf", [
      S(".shelf-books", ["Tus libros", "En la pestaña **Biblioteca**. Seis libros de serie (reglas, manual del jugador, conjuros, bestiario, objetos y el SRD oficial completo) y, debajo, los tuyos. Pulsa una tapa para abrirlo."],
        ["Your books", "In the **Library** tab. Six built-in books (rules, player's manual, spells, bestiary, items and the complete official SRD, in Spanish) and your own below. Click a cover to open it."]),
      S(".book-share", ["Qué ven los jugadores", "Cada libro lleva su botón: **Lo ven los jugadores** o **Solo tú**. De entrada solo ven el SRD. Se cambia cuando quieras y les llega al momento; si cierras un libro que alguien está leyendo, se le cierra."],
        ["What players see", "Every book has its button: **Players can see it** or **Only you**. To start with they only see the SRD. Change it whenever you like and it reaches them at once; if you close a book someone is reading, it closes for them."]),
      S(".tome .tome-toc", ["Dentro de un libro", "A la izquierda, el índice por secciones; a la derecha, el texto. Las flechas del pie o [[←]] [[→]] pasan de sección, [[Esc]] lo cierra y cada libro recuerda por dónde ibas."],
        ["Inside a book", "On the left, the index by sections; on the right, the text. The arrows at the foot or [[←]] [[→]] turn sections, [[Esc]] closes it and each book remembers where you were."], "dm.book"),
      S(".tome .tome-search", ["Buscar en el libro", "Sin tildes ni mayúsculas, en todo el libro o solo en la sección abierta. Los resultados llevan a su sitio y marcan lo encontrado."],
        ["Search the book", "Accent and case insensitive, in the whole book or just the open section. Results take you there and highlight the match."], "dm.book"),
      S('[data-shelf="search"]', ["Buscar en toda la biblioteca", "Un conjuro, un monstruo o una regla en todos los libros a la vez."],
        ["Search the whole library", "A spell, a monster or a rule across every book at once."]),
      S('[data-shelf="add"]', ["Añadir documentos", "Un **PDF** (se saca su texto para buscar y su índice hace de secciones), un **texto o Markdown**, una **imagen** para enseñar a la mesa o un **cuaderno** para tus notas. Dentro de cada uno puedes renombrarlo, cambiar la tapa, descargarlo o quitarlo."],
        ["Add documents", "A **PDF** (its text is extracted for searching and its outline becomes sections), a **text or Markdown** file, an **image** to show the table, or a **notebook** for your notes. Inside each one you can rename it, change the cover, download it or remove it."])
    ]),

    sec("atajos", "key", ["Atajos de teclado", "Todo lo que se hace sin ratón"], ["Keyboard shortcuts", "Everything you can do without the mouse"], null, [
      S(null, ["La partida", "- [[Ctrl]]+[[K]]: iniciar o terminar el combate\n- [[Espacio]], [[Intro]] o [[Ctrl]]+[[→]]: siguiente turno\n- [[Ctrl]]+[[←]]: turno anterior\n- [[Ctrl]]+[[B]]: abrir o cerrar el bestiario\n- [[Ctrl]]+[[N]]: personaje nuevo\n- [[Ctrl]]+[[Z]]: deshacer\n(En Mac, [[Cmd]] en lugar de [[Ctrl]].)"],
        ["The game", "- [[Ctrl]]+[[K]]: start or end combat\n- [[Space]], [[Enter]] or [[Ctrl]]+[[→]]: next turn\n- [[Ctrl]]+[[←]]: previous turn\n- [[Ctrl]]+[[B]]: open or close the bestiary\n- [[Ctrl]]+[[N]]: new character\n- [[Ctrl]]+[[Z]]: undo\n(On a Mac, [[Cmd]] instead of [[Ctrl]].)"]),
      S(null, ["Tiradas y fichas", "- al pulsar una tirada: [[Mayús]] ventaja, [[Ctrl]] desventaja, [[Alt]] en secreto\n- en la casilla de vida: [[Intro]] daño, [[Mayús]]+[[Intro]] curación\n- en el mapa: [[Alt]]+clic señala, doble clic en una ficha le apunta (en la mesa, en su tarjeta), [[Esc]] suelta la selección\n- en un libro: [[←]] [[→]] pasan de sección, [[Esc]] lo cierra"],
        ["Rolls and sheets", "- when clicking a roll: [[Shift]] advantage, [[Ctrl]] disadvantage, [[Alt]] secret\n- in the HP box: [[Enter]] damage, [[Shift]]+[[Enter]] heal\n- on the map: [[Alt]]+click pings, double-click on a token targets it (at the table, on its card), [[Esc]] drops the selection\n- in a book: [[←]] [[→]] turn sections, [[Esc]] closes it"])
    ])
  ]
};

/* ======================================================================
   Jugador
   ====================================================================== */
const PLAYER = {
  id: "player", role: "player", icon: "user", label: ["Jugador", "Player"],
  where: ["la pantalla del jugador", "the player screen"],
  intro: ["Todo lo que puede hacer un jugador desde su móvil o su ordenador: la ficha, tirar, atacar, el mapa y la charla.",
    "Everything a player can do from their phone or computer: the sheet, rolling, attacking, the map and the chat."],
  invite: ["Un recorrido guiado por tu ficha, el mapa, los dados y la charla, por secciones. Salta a la parte que quieras.",
    "A guided tour of your sheet, the map, dice and chat, in sections. Jump to whichever part you like."],
  sections: [
    sec("inicio", "info", ["Primeros pasos", "Las pestañas y la cabecera"], ["First steps", "The tabs and the header"], "pl.sheet", [
      S(null, ["Bienvenida", "Esta es tu pantalla de jugador. Lo que haces aquí (curarte, tirar, mover tu ficha) llega al momento al DM y a la tele. **Siguiente** avanza; **Índice** salta a cualquier sección o busca un control; [[Esc]] cierra el tutorial."],
        ["Welcome", "This is your player screen. What you do here (healing, rolling, moving your token) reaches the DM and the TV instantly. **Next** moves on; **Index** jumps to any section or finds a control; [[Esc]] closes the tutorial."]),
      S(".tabbar", ["Las pestañas", "**Mi ficha**, **Party** (tus compañeros y los enemigos a la vista), **Mapa**, **Dados y charla** y **Biblioteca**. Un punto en «Dados y charla» avisa de mensajes sin leer."],
        ["The tabs", "**My sheet**, **Party** (your companions and visible enemies), **Map**, **Dice and chat** and **Library**. A dot on “Dice and chat” flags unread messages."]),
      S(".player-top .who", ["Tu nombre y la conexión", "El punto verde dice que estás conectado. Si se cae la conexión sale un aviso arriba y se reintenta sola."],
        ["Your name and connection", "The green dot says you are online. If the connection drops a notice appears at the top and it retries by itself."]),
      S(".player-top .voice:not(.hidden)", ["Voz", "Únete a la llamada de voz de la mesa; dentro silencias tu micro o sales."],
        ["Voice", "Join the table's voice call; inside you can mute your mic or leave."]),
      S(".player-top .ambient-btn", ["Sonido ambiente", "Enciende o apaga en este aparato los sonidos del mapa: oyes lo que oye tu personaje, más fuerte cuanto más cerca."],
        ["Ambient sound", "Turns the map sounds on or off on this device: you hear what your character hears, louder the closer you are."]),
      S("#plang", ["Idioma", "Cambia el idioma solo en este aparato."], ["Language", "Changes the language on this device only."]),
      S("#leaveBtn", ["Salir", "Vuelves a la entrada. Tu personaje queda guardado y lo recuperas al volver."],
        ["Leave", "Back to the entrance. Your character stays saved and you get it back when you return."]),
      S(".player-top .tour-btn", ["Este tutorial", "Siempre aquí, con el índice de secciones y un buscador."],
        ["This tutorial", "Always here, with the section index and a search box."])
    ]),

    sec("ficha", "shield", ["Tu ficha", "Vida, estados, características y tiradas"], ["Your sheet", "Hit points, conditions, abilities and rolls"], "pl.sheet", [
      S(".sheet-head", ["Quién eres", "Retrato, nombre, clase, especie y nivel. **Editar** abre tu ficha completa, con el formato de la hoja oficial de 2024: características, ataques, conjuros, equipo, rasgos, historia y monedas."],
        ["Who you are", "Portrait, name, class, species and level. **Edit** opens your full sheet, laid out like the official 2024 character sheet: abilities, attacks, spells, equipment, features, backstory and coins."]),
      S('.sheet-head [data-act="exportMe"]', ["Llevarte la ficha", "Guarda tu ficha entera en un archivo, con retrato, conjuros y equipo. En otra campaña, al entrar sin personaje, **Traer mi ficha de otra partida** la mete tal cual."],
        ["Take your sheet with you", "Saves your full sheet to a file, with portrait, spells and gear. In another campaign, joining without a character, **Bring my sheet from another game** brings it in as is."]),
      S(".quick-stats", ["Lo básico", "Competencia, **iniciativa** (púlsala para tirarla y apuntarla), clase de armadura y velocidad. El escudo de la CA da la **total**; un extra temporal (Escudo, cobertura…) sale aparte en dorado. Púlsalo para ponerte o quitarte la CA temporal."],
        ["The basics", "Proficiency, **initiative** (tap it to roll and record it), armour class and speed. The AC shield shows the **total**; a temporary bonus (Shield, cover…) shows apart in gold. Tap it to set or clear your temporary AC."]),
      S(".hp-box", ["Puntos de golpe", "Escribe una cantidad y pulsa **Daño** o **Curar**, o usa −1, −5, +1 y +5. La vida temporal se gasta primero. Si caes a 0, aquí aparecen las salvaciones de muerte."],
        ["Hit points", "Type an amount and press **Damage** or **Heal**, or use −1, −5, +1 and +5. Temporary HP is spent first. If you drop to 0, death saves appear here."]),
      S(".cond-box", ["Estados", "Tus estados, agotamiento, concentración e inspiración. **Estados** abre la lista para ponerte o quitarte alguno; pasa el dedo o el ratón por uno para leer qué hace."],
        ["Conditions", "Your conditions, exhaustion, concentration and inspiration. **Conditions** opens the list to add or remove one; hover over one to read what it does."]),
      S(".sheet .abilities", ["Características", "Toca una para la prueba. Con teclado: [[Mayús]] ventaja, [[Ctrl]] desventaja y [[Alt]] una tirada que **solo ve el DM**."],
        ["Abilities", "Tap one to roll the check. With a keyboard: [[Shift]] advantage, [[Ctrl]] disadvantage and [[Alt]] a roll **only the DM sees**."]),
      S(".action-grid", ["Atacar, conjuros y más", "**Atacar** abre tus ataques; **Conjuros**, tu lista; **Dado de golpe** cura en un descanso corto; y si estás concentrado, la salvación de concentración."],
        ["Attack, spells and more", "**Attack** opens your attacks; **Spells**, your list; **Hit die** heals during a short rest; and if you are concentrating, the concentration save."]),
      S(".sheet .slots", ["Espacios y recursos", "Toca un espacio de conjuro o un recurso (furia, ki…) para gastarlo."],
        ["Slots and resources", "Tap a spell slot or a resource (rage, ki…) to spend it."]),
      S(".roll-box", ["Salvaciones y habilidades", "Toca una fila para tirarla con su modificador. El punto dorado dice que tienes competencia."],
        ["Saves and skills", "Tap a row to roll it with its modifier. The golden dot means you are proficient."]),
      S(".notes-box", ["Acciones, conjuros, equipo, rasgos y notas", "Las pestañas de abajo: tus ataques (toca el bonificador o el daño para tirar) y, debajo, tus **conjuros** con alcance, golpe o CD y efecto (y **Lanzar**), las acciones de combate con su regla y tus **Efectos** activos (Bendición, Furia…), que se suman solos. Cualquier fórmula subrayada se tira con un toque."],
        ["Actions, spells, equipment, features and notes", "The tabs at the bottom: your attacks (tap the bonus or damage to roll) and, below them, your **spells** with range, hit or DC and effect (and **Cast**), combat actions with their rule and your active **Effects** (Bless, Rage…), which add themselves. Any underlined formula rolls with a tap."])
    ]),

    sec("atacar", "sword", ["Atacar y lanzar conjuros", "La ventana de ataque y tus conjuros"], ["Attacking and casting", "The attack window and your spells"], "pl.attack", [
      S(".modal", ["La ventana de ataque", "Elige el objetivo, cómo tiras y el ataque. El servidor tira por ti, compara con la CA del objetivo (que tú no ves) y aplica el daño. Si eres pícaro o paladín salen **Ataque furtivo** y **Castigo divino**, y puedes sumar un daño extra. Lo que no llega al objetivo sale apagado, con su alcance. En tu turno también puedes **tocar a un enemigo en el mapa** para apuntarle y pulsar **Atacar**."],
        ["The attack window", "Choose the target, how you roll and the attack. The server rolls for you, compares with the target's AC (which you cannot see) and applies the damage. Rogues and paladins get **Sneak Attack** and **Divine Smite**, and you can add extra damage. Anything that can't reach the target is greyed out, with its range. On your turn you can also **tap an enemy on the map** to target it and press **Attack**."]),
      S(".modal", ["Tus conjuros", "Lanza un conjuro: se gasta el espacio y se tiran el ataque o las salvaciones y el daño. Los de área se colocan en el mapa."],
        ["Your spells", "Cast a spell: the slot is spent and the attack or saves and damage are rolled. Area spells are placed on the map."], "pl.spells"),
      S(".modal", ["Ajustar tus conjuros", "El **lápiz** de cada conjuro lo retoca solo en tu ficha (daño, alcance, cómo se resuelve…), por si tu mesa usa otra versión. **Crear un conjuro** añade uno a tu medida."],
        ["Tuning your spells", "Each spell's **pencil** edits it on your sheet only (damage, range, how it resolves…), in case your table uses another version. **Create a spell** adds a custom one."], "pl.spells"),
    ]),

    sec("turno", "hourglass", ["Tu turno y lo que pide el DM", "Avisos de turno, tiradas pedidas e imágenes"], ["Your turn and DM requests", "Turn alerts, requested rolls and pictures"], "pl.sheet", [
      S("#turnFlash:not(.hidden)", ["Cuando te toca", "En combate, arriba se ve de quién es el turno y quién va después. Cuando es el tuyo se enciende «Es tu turno» y el móvil vibra."],
        ["When it's your turn", "In combat, the top shows whose turn it is and who is next. When it is yours, “It's your turn” lights up and the phone vibrates."]),
      S("#asks button", ["Tiradas que pide el DM", "Si el DM pide una tirada a la party sale un botón grande: «El DM te pide: Percepción · CD 13». Púlsalo para tirar; todos verán si la superas."],
        ["Rolls the DM asks for", "When the DM asks the party for a roll, a big button appears: “The DM asks you: Perception · DC 13”. Press it to roll; everyone sees whether you beat it."]),
      S(null, ["Imágenes del DM", "Cuando el DM enseña una imagen (un mapa, una carta), te sale en grande. **Cerrar** la quita para mirar el mapa o tu ficha, y el botón **Imagen del DM** de arriba la vuelve a abrir mientras el DM la siga enseñando. Cuando deja de enseñarla, desaparecen la imagen y el botón."],
        ["DM pictures", "When the DM shows a picture (a map, a letter), it opens big. **Close** puts it away so you can look at the map or your sheet, and the **DM's image** button at the top opens it again while the DM keeps showing it. When the DM stops, both the picture and the button go away."]),
    ]),

    sec("party", "users", ["La party", "Tus compañeros y los enemigos a la vista"], ["The party", "Your companions and visible enemies"], "pl.party", [
      S(".party-strip", ["Tus compañeros", "Su vida, su CA (con el extra temporal aparte) y quién los lleva. **Pulsa a un compañero** para ver su ficha completa y su ficha detallada, con sus pestañas, en **solo lectura**: miras, pero no cambias nada."],
        ["Your companions", "Their hit points, AC (with the temporary bonus apart) and who plays them. **Tap a companion** to see their full sheet and detailed sheet, with its tabs, **read only**: you look but change nothing."]),
      S(".modal .mate-sheet", ["La ficha de un compañero", "Igual que la tuya, con la etiqueta **Solo lectura**: sin botones de vida, ni dados, ni editar. Las pestañas sí cambian, para mirar sus ataques, conjuros, equipo, rasgos y notas."],
        ["A companion's sheet", "Same as yours, tagged **Read only**: no hit point buttons, no dice, no edit. The tabs do switch, to look at their attacks, spells, gear, features and notes."], "pl.mate"),
      S(".party-strip ~ .section-title", ["Los enemigos", "**A la vista**: los que tu party ve ahora, con lo heridos que parecen y el daño que les habéis hecho. **Vistos antes**: donde los visteis por última vez. Su vida exacta y su CA solo las sabe el DM."],
        ["The enemies", "**In sight**: those your party can see now, how hurt they look and the damage you have dealt. **Seen before**: where you last saw them. Their exact HP and AC are known only to the DM."])
    ]),

    sec("mapa", "map", ["El mapa", "Mover, medir, señalar, dibujar y ver áreas"], ["The map", "Move, measure, ping, draw and preview areas"], "pl.map", [
      S('[data-ptool="token"]', ["Mover", "Arrastra tu ficha y se pinta hasta dónde llegas. Si el DM no deja moverse a los jugadores, pídeselo a él. Lo que tu personaje no ve está a oscuras; lo explorado se queda en gris."],
        ["Move", "Drag your token and your reach is painted. If the DM does not let players move, ask them. What your character cannot see is dark; explored areas stay grey."]),
      S('[data-ptool="measure"]', ["Medir", "Arrastra de una casilla a otra para medir la distancia en pies."],
        ["Measure", "Drag from one square to another to measure the distance in feet."]),
      S('[data-ptool="ping"]', ["Señalar", "Pulsa un punto y toda la mesa lo ve parpadear: «¡ahí!»."],
        ["Ping", "Tap a spot and the whole table sees it flash: “there!”."]),
      S('[data-ptool="draw"]', ["Dibujar", "Trazos sobre el plano que ve toda la mesa, si el DM lo permite. La goma de al lado borra uno de tus trazos."],
        ["Draw", "Strokes on the map that the whole table sees, if the DM allows it. The eraser next to it removes one of your strokes."]),
      S("#areaBtn", ["Mis áreas", "Elige uno de tus conjuros de área y colócalo para ver a quién cogería. Solo lo ves tú y no gasta nada; para lanzarlo, **Atacar**. **Quitar áreas** lo borra."],
        ["My areas", "Pick one of your area spells and place it to see who it would catch. Only you see it and nothing is spent; to cast it, **Attack**. **Clear areas** removes it."]),
      S(".map-float", ["La vista", "Los botones que flotan sobre el plano: **+** y **−** acercan y alejan, el marco enseña el mapa entero (si el DM deja hacer zoom; con dos dedos también), **Mi personaje** fija la cámara en ti y el último pone el mapa a pantalla completa."],
        ["The view", "The buttons floating over the map: **+** and **−** zoom in and out, the frame shows the whole map (if the DM allows zooming; two fingers work too), **My character** keeps the camera on you and the last one makes the map full screen."]),
      S('[data-pmap="followMe"]', ["Seguir a mi personaje", "Encendido, la cámara se queda centrada en **tu** personaje (con las casillas a lo ancho que marque el DM) aunque el DM mueva la acción a otro sitio. Apagado, sigue la acción como la tele, y encuadra las salas al entrar. Se recuerda en este aparato."],
        ["Follow my character", "On, the camera stays centred on **your** character (with as many squares across as the DM set) even if the DM moves the action elsewhere. Off, it follows the action like the TV, framing rooms as you enter. It is remembered on this device."]),
      S(null, ["Accesos y notas", "Al pisar una escalera o un pasadizo puedes pasar a otro mapa, a veces con toda la party. Si pisas una nota del DM, puede que te salga lo que pone."],
        ["Passages and notes", "Stepping on stairs or a tunnel can take you to another map, sometimes with the whole party. Step on one of the DM's notes and you may get to read it."])
    ]),

    sec("dados", "dice", ["Dados y charla", "Tirar, el registro, hablar y susurrar"], ["Dice and chat", "Rolling, the log, talking and whispering"], "pl.dice", [
      S(".dice-pad", ["Dados rápidos", "Un toque tira ese dado; **2d20** tira dos."], ["Quick dice", "One tap rolls that die; **2d20** rolls two."]),
      S(".roll-opts .adv", ["Cómo se tira", "**Desventaja**, **Normal** o **Ventaja**. Con teclado: [[Mayús]] ventaja, [[Ctrl]] desventaja y [[Alt]] solo para el DM."],
        ["How to roll", "**Disadvantage**, **Normal** or **Advantage**. With a keyboard: [[Shift]] advantage, [[Ctrl]] disadvantage and [[Alt]] DM only."]),
      S(".dice-form", ["Cualquier fórmula", "Escribe «1d20+5» o «2d6+3» y pulsa **Tirar**."], ["Any formula", "Type “1d20+5” or “2d6+3” and press **Roll**."]),
      S(".log-tabs", ["El registro", "Todas las tiradas y mensajes de la mesa, filtrados por **Todo**, **Tiradas** o **Charla**."],
        ["The log", "Every roll and message at the table, filtered by **All**, **Rolls** or **Chat**."]),
      S(".chat-form", ["Hablar y susurrar", "Escribe a toda la mesa, o usa el **bocadillo** para susurrar al DM o a otro jugador: solo lo leen ellos y nunca sale en la tele."],
        ["Talk and whisper", "Write to the whole table, or use the **speech bubble** to whisper to the DM or another player: only they read it and it never shows on the TV."])
    ]),

    sec("biblioteca", "book", ["La biblioteca", "Los libros que te abre el DM"], ["The library", "The books the DM opens to you"], "pl.shelf", [
      S(".shelf-books", ["Los libros", "El **SRD** (las reglas oficiales de 2024, en castellano) y los que el DM te abra. Pulsa una tapa para leerlo: índice, buscador y fórmulas que se tiran con un toque."],
        ["The books", "The **SRD** (the official 2024 rules, in Spanish) and any others the DM opens to you. Tap a cover to read it: index, search and formulas you roll with a tap."])
    ]),

    sec("personaje", "userPlus", ["Sin personaje", "Elegir uno o crear el tuyo"], ["No character yet", "Pick one or create your own"], null, [
      S(".picker", ["Elegir o crear", "Si entras sin personaje, eliges uno libre de la mesa (los que lleva otra persona salen ocupados), pulsas **Crear mi personaje** (el creador paso a paso o uno al azar) o **Traer mi ficha de otra partida**, desde el archivo que exportaste allí."],
        ["Pick or create", "If you join without a character, pick a free one from the table (those held by someone else show as taken) or press **Create my character**: the step-by-step builder or a random one, or **Bring my sheet from another game**, from the file you exported there."]),
      S(null, ["Si el DM te libera", "Si el DM libera tu personaje se te avisa y vuelves a elegir. Desde otro aparato puedes recuperar el tuyo entrando con tu nombre."],
        ["If the DM releases you", "If the DM releases your character you are told and pick again. From another device you can take yours back by joining with your name."])
    ])
  ]
};

/* ======================================================================
   La tele
   ====================================================================== */
const SCREEN = {
  id: "screen", role: "screen", icon: "tv", label: ["Pantalla de la mesa", "Table screen"],
  where: ["la pantalla de la mesa", "the table screen"],
  intro: ["La tele o el proyector que ve toda la mesa: qué enseña y cómo se maneja.", "The TV or projector the whole table watches: what it shows and how to handle it."],
  invite: ["Un recorrido corto por lo que enseña la pantalla de la mesa.", "A short tour of what the table screen shows."],
  sections: [
    sec("tele", "tv", ["La pantalla", "Qué es y sus pocos botones"], ["The screen", "What it is and its few buttons"], null, [
      S(null, ["Qué es", "La pantalla que ve toda la mesa: una tele, un proyector o un monitor. No tiene controles que se puedan tocar por error; lo que enseña lo decide el DM desde **⋯ → Pantalla y jugadores → Pantalla de la party**."],
        ["What it is", "The screen the whole table watches: a TV, a projector or a monitor. It has no controls to bump by accident; what it shows is decided by the DM from **⋯ → Screen and players → Party screen**."]),
      S(".screen-tools", ["Arriba", "El punto de conexión, el nombre de la campaña, el idioma, el **sonido ambiente** (para que la tele sea el altavoz de la mesa), **pantalla completa** (también con doble clic) y salir."],
        ["At the top", "The connection dot, the campaign name, the language, **ambient sound** (so the TV is the table's speaker), **full screen** (also double-click) and leave."])
    ]),
    sec("enseña", "eye", ["Lo que enseña", "La party, el mapa, los enemigos, los turnos y las tiradas"], ["What it shows", "The party, the map, enemies, turns and rolls"], null, [
      S(".side.heroes", ["La party", "Cada personaje con su vida (exacta o por colores, según el DM), su CA y sus estados."],
        ["The party", "Each character with their hit points (exact or as colours, as the DM chooses), AC and conditions."]),
      S(".board-wrap", ["El mapa", "Con la vista de la party: solo lo que ven. La cámara puede seguir a un personaje o encuadrar la sala en la que entran."],
        ["The map", "From the party's point of view: only what they see. The camera can follow a character or frame the room they enter."]),
      S(".side.foes", ["Enemigos", "Los que la party ve, agrupados, con lo heridos que están si el DM lo permite."],
        ["Enemies", "Those the party can see, grouped, with how hurt they are if the DM allows it."]),
      S("#turnbar:not(.hidden)", ["En combate", "Una franja con quien tiene el turno: su vida, lo que le queda de acción y movimiento, sus estados y quién va después; y la tira de iniciativa."],
        ["In combat", "A band with whoever has the turn: hit points, what is left of action and movement, conditions and who is next; plus the initiative strip."]),
      S("#roll", ["La última tirada", "Cada tirada pública sale en grande unos segundos. Las secretas y los susurros no salen nunca."],
        ["The last roll", "Every public roll shows large for a few seconds. Secret rolls and whispers never appear."]),
      S(null, ["Imágenes", "Lo que el DM enseña con «Enseñar una imagen» ocupa la pantalla entera hasta que lo guarda."],
        ["Pictures", "Whatever the DM shows with “Show a picture” fills the screen until they put it away."])
    ])
  ]
};

/* ======================================================================
   La entrada
   ====================================================================== */
const GATE = {
  id: "gate", role: "gate", icon: "key", label: ["Launcher", "Launcher"],
  where: ["el launcher", "the launcher"],
  intro: ["Tus campañas a la izquierda, sus personajes a la derecha, y en medio el botón de jugar, las notas del parche y las actualizaciones.",
    "Your campaigns on the left, their characters on the right, and in between the play button, the patch notes and the updates."],
  invite: ["Un recorrido corto por el launcher.", "A short tour of the launcher."],
  sections: [
    sec("entrar", "key", ["Entrar a la partida", "Campaña, papel y personaje"], ["Joining the game", "Campaign, role and character"], null, [
      S(null, ["Bienvenida", "Mesa es una mesa de D&D en red: el DM lleva la partida en su ordenador, cada jugador su personaje en el móvil y la tele enseña el mapa a todos. Desde aquí se prepara todo antes de empezar."],
        ["Welcome", "Mesa is a networked D&D table: the DM runs the game on a computer, each player their character on a phone and the TV shows the map to everyone. Everything is prepared here before you start."]),
      S(".lz-rail", ["Las campañas", "Cada una con sus personajes, sus mapas y su escena. El punto que late es la que está en directo; las demás esperan a que el DM las inicie."],
        ["The campaigns", "Each with its characters, maps and scene. The pulsing dot marks the live one; the rest wait for the DM to start them."]),
      S(".lz-roles", ["Cómo entras", "**DM**: llevas la partida. **Jugador**: llevas un personaje. **Pantalla**: la tele o el proyector de la mesa."],
        ["How you join", "**DM**: you run the game. **Player**: you play a character. **Screen**: the table's TV or projector."]),
      S("#name", ["Tu nombre", "Como te llaman en la mesa. Se recuerda en este aparato."],
        ["Your name", "What the table calls you. It is remembered on this device."]),
      S("#picker", ["Los personajes", "Los de la campaña elegida. Pulsa uno para verlo en grande y quedártelo; los que lleva otra persona salen con su nombre. Tu elección se guarda aunque la sesión no haya empezado."],
        ["The characters", "Those of the chosen campaign. Press one to see it large and take it; those someone else holds show their name. Your choice is kept even if the session hasn't started."], "gate.player"),
      S(".lz-create", ["Crear personaje", "Abre el creador paso a paso. Puedes hacerlo días antes: cuando el DM empiece, el personaje ya estará en la campaña."],
        ["Create a character", "Opens the step-by-step creator. You can do it days ahead: when the DM starts, the character will already be in the campaign."], "gate.player"),
      S("#go", ["El botón grande", "Hace lo que toca: **Jugar**, **Empezar partida**, **Continuar**. Si la sesión aún no ha empezado, espera, y cuando el DM la inicia una cuenta atrás te mete dentro."],
        ["The big button", "Does what fits the moment: **Play**, **Start the game**, **Continue**. If the session hasn't started it waits, and when the DM starts it a countdown takes you in."]),
      S("#gateLang", ["Idioma", "Español o inglés, en este aparato."], ["Language", "Spanish or English, on this device."]),
      S("#install:not(.hidden)", ["Instalar como aplicación", "Mesa se puede instalar en el móvil o el ordenador y abrir como una app."],
        ["Install as an app", "Mesa can be installed on a phone or computer and opened like an app."]),
      S(".demo-note", ["Versión de prueba", "Todo corre en este navegador. Entra como DM aquí y abre la Pantalla en otra pestaña: juegan la misma partida. Para los móviles de tus jugadores hace falta descargar Mesa."],
        ["Demo version", "Everything runs in this browser. Join as DM here and open the Screen in another tab: both play the same game. Your players' phones need the downloaded Mesa."])
    ]),
    sec("campanas", "crown", ["Campañas y actualizaciones", "Lo que hace el DM desde el launcher"], ["Campaigns and updates", "What the DM does from the launcher"], null, [
      S("#pinField", ["El código del DM", "La primera vez en cada aparato hace falta el código de seis cifras que sale en la ventana donde arrancaste Mesa. El programa de Windows lo pone solo. Después se recuerda. Tras cinco fallos, ese aparato espera diez minutos."],
        ["The DM code", "The first time on each device you need the six-digit code shown in the window where you started Mesa. The Windows program fills it in by itself. Then it is remembered. After five failures that device waits ten minutes."], "gate.dm"),
      S('[data-act="app"]', ["El programa", "La carpeta de tus partidas y la de fotos, **traer partidas** de otra carpeta de Mesa, la pantalla completa y el registro del servidor."],
        ["The program", "Your games folder and the pictures folder, **bringing games** from another Mesa folder, full screen and the server log."], "gate.dm"),
      S('[data-tab="entrar"]', ["Cómo entran tus jugadores", "La dirección de la wifi y el botón **Abrir por internet**, para quien juega desde su casa. Se abre y se cierra cuando quieras, sin reiniciar."],
        ["How your players join", "The wifi address and the **Open over the internet** button, for anyone playing from home. Open and close it whenever you like, without restarting."], "gate.dm"),
      S('[data-act="new"]', ["Nueva campaña", "Ponle nombre, escena y emblema, o tráela de un archivo exportado. Se preparan varias a la vez, cada una en su pestaña del navegador si quieres, y solo una está en directo."],
        ["New campaign", "Give it a name, a scene and an emblem, or import it from an exported file. You can prepare several at once, each in its own browser tab if you like, and only one is live."], "gate.dm"),
      S('[data-tab="campana"]', ["La campaña por dentro", "Su frase, su escena, si la ven los jugadores, y **exportar** la campaña entera, sus personajes o sus mapas para llevarlos a otra versión o a otro ordenador."],
        ["Inside the campaign", "Its tagline, its scene, whether players see it, and **exporting** the whole campaign, its characters or its maps to take them to another version or computer."], "gate.dm"),
      S('[data-tab="novedades"]', ["Notas del parche y actualizar", "Cada versión con sus novedades, mejoras y arreglos, y qué pasa con tus datos. Cuando hay una versión nueva sale el botón **Actualizar ahora**: guarda una copia, comprueba que tus campañas caben y se reinicia sola."],
        ["Patch notes and updating", "Each version with what is new, improved and fixed, and what happens to your data. When there is a new version the **Update now** button shows: it saves a backup, checks that your campaigns fit and restarts by itself."])
    ])
  ]
};

export const TOURS = [DM, PLAYER, SCREEN, GATE];

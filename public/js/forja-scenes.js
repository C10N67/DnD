/* La forja de mapas: la biblioteca de escenarios.

   Cada escenario es una foto cenital de una escena en tres dimensiones, hecha
   con tools/forja/escenas.py, en public/escenas/:

     id.webp    la foto, con su luz        id-p.webp  la miniatura
     id-m.webp  lo que se mueve en ella    id.json    casillas, muros, puertas,
                                                      ventanas y luces

   Aquí están los nombres y cómo se convierte uno en un plano que se puede
   editar: la foto de fondo y sus muros, puertas y luces como piezas. */

import { newDesign, normalizeDesign, uidF } from "./forja-core.js";

export const SCENES = [
  ["Costa y mar", [
    ["costa", "Costa", "Playa, prado y rocas donde rompe el mar"], ["acantilado", "Acantilado y faro", "Una torre al borde del mar"], ["islas", "Archipiélago", "Islotes con palmeras en agua clara"],
    ["puerto", "Puerto", "Muelles, barcas y almacenes"], ["mar", "Alta mar", "Un barco con todo el trapo"], ["tormenta", "Mar en tormenta", "Olas y espuma, de noche"],
    ["cubierta", "Cubierta del barco", "Tablas, mástiles y cañones, para el abordaje"], ["arrecife", "Arrecife", "Corales y un pecio bajo el agua"], ["abisal", "Ruinas abisales", "Un templo hundido"]
  ]],
  ["Campo y bosque", [
    ["pradera", "Pradera", "Hierba, flores y un camino"], ["rio", "Río", "Vado, orillas y arboleda"], ["bosque", "Bosque", "Abetos, claros y troncos caídos"], ["mediterraneo", "Bosque mediterráneo", "Olivos, matorral y piedra seca"],
    ["jungla", "Jungla", "Espesura y un ídolo olvidado"], ["cienaga", "Ciénaga", "Agua turbia, raíces y pasarelas"], ["feerico", "Bosque feérico", "Setas gigantes y luces de hada"], ["campamento", "Campamento", "Tiendas alrededor del fuego"]
  ]],
  ["Árido", [
    ["sabana", "Sabana", "Acacias, hierba alta y charca"], ["desierto", "Desierto", "Dunas y huesos enormes"], ["oasis", "Oasis", "Agua y palmeras entre la arena"], ["canon", "Cañón", "Paredes de roca roja y un paso estrecho"]
  ]],
  ["Montaña y frío", [
    ["pedriza", "Pedriza", "Bolos de granito y jara"], ["montana", "Montaña", "Riscos, sendero y pinos"], ["nieve", "Bosque nevado", "Abetos cargados de nieve"], ["hielo", "Desierto helado", "Grietas, bloques y púas de hielo"], ["cuevahielo", "Cueva de hielo", "Galerías azules"]
  ]],
  ["Pueblos y fortalezas", [
    ["plaza", "Plaza del pueblo", "Fuente, puestos y soportales"], ["aldea", "Aldea", "Casas, huertos y corrales"], ["calle", "Calle de noche", "Farolas y callejones"], ["castillo", "Castillo", "Murallas, torres y patio"],
    ["arena", "Arena de combate", "Foso y gradas"], ["cementerio", "Cementerio", "Lápidas, verja y cripta"], ["ruinas", "Ruinas", "Columnas caídas entre la hierba"]
  ]],
  ["Interiores", [
    ["taberna", "Taberna", "Salón, cocina, bodega y cuartos"], ["casa", "Casa", "Cocina, alcobas y salón"], ["trono", "Salón del trono", "Alfombra, columnas y estandartes"], ["templo", "Templo", "Nave, bancos y altar"],
    ["biblioteca", "Biblioteca", "Estanterías, mesas y una sala secreta"], ["torre", "Torre del mago", "Laboratorio y círculo de invocación"], ["bodega", "Bodega del barco", "Carga, hamacas y crujías"]
  ]],
  ["Bajo tierra", [
    ["mazmorra", "Mazmorra", "Salas, pasillos y trampas"], ["prision", "Prisión", "Celdas y sala de tortura"], ["cripta", "Cripta", "Sarcófagos y velas"], ["alcantarillas", "Alcantarillas", "Canales y pasos de ladrillo"],
    ["mina", "Mina", "Raíles, vagonetas y vetas"], ["cueva", "Cueva", "Cristales y un lago subterráneo"], ["infraoscuridad", "Infraoscuridad", "Río negro, setas y obeliscos"]
  ]],
  ["Fuego y otros planos", [
    ["volcan", "Volcán", "Coladas de lava y basalto"], ["infierno", "Infierno", "Lava, huesos y un trono"], ["dragon", "Guarida del dragón", "Una montaña de oro"], ["abismo", "Abismo", "Puentes sobre el vacío"], ["astral", "Plano astral", "Islas de roca en el vacío"]
  ]]
];
export const sceneName = id => { for (const [, list] of SCENES) for (const [k, n] of list) if (k === id) return n; return ""; };
export const sceneThumb = id => new URL(`../escenas/${id}-p.webp`, import.meta.url).href;
export async function loadScene(id) {
  const r = await fetch(new URL(`../escenas/${id}.json`, import.meta.url));
  if (!r.ok) throw new Error("No se pudo cargar el escenario");
  return r.json();
}

const pairs = flat => Array.from({ length: Math.floor(flat.length / 2) }, (_, i) => [flat[2 * i], flat[2 * i + 1]]);
const layer = (name, items, extra = {}) => ({ id: uidF(), name, visible: true, locked: false, opacity: 1, items, ...extra });

/* Lo que trae el escenario, como piezas: sus muros, puertas, ventanas y luces.
   Van en una capa con candado, para no moverlas sin querer al decorar. */
export function sceneItems(data, { flipX = false, flipY = false } = {}) {
  const P = ([x, y]) => [flipX ? data.cols - x : x, flipY ? data.rows - y : y];
  const wall = kind => flat => ({ type: "wall", kind, ghost: true, points: pairs(flat).map(P) });
  return [
    ...(data.walls || []).map(wall("wall")), ...(data.windows || []).map(wall("window")),
    ...(data.doors || []).map(([a, b, c, d, kind]) => { const [x1, y1] = P([a, b]), [x2, y2] = P([c, d]); return { type: "door", kind: kind || "door", ghost: true, x1, y1, x2, y2 }; }),
    ...(data.lights || []).map(([a, b, radius, color, fx]) => { const [x, y] = P([a, b]); return { type: "light", ghost: true, x, y, radius, color, anim: { flicker: "fire", pulse: "pulse" }[fx] || "steady" }; })
  ];
}
export function sceneDesign(data, flips = {}) {
  const { flipX = false, flipY = false } = flips, sun = data.sun || null;
  const d = newDesign({ cols: data.cols, rows: data.rows, scene: data.id });
  return normalizeDesign({
    ...d, style: { preset: "mazmorra", custom: { grid: "none" } },
    base: { scene: data.id, x: 0, y: 0, w: data.cols, h: data.rows, flipX, flipY, sun: sun && [flipX ? -sun[0] : sun[0], flipY ? -sun[1] : sun[1], sun[2]] },
    layers: [layer("Muros y luces de la foto", sceneItems(data, flips), { locked: true }), layer("Suelo y paredes", []), layer("Objetos", []), layer("Textos", [])]
  });
}

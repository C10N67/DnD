/* Inglés del combate: alcance, efectos con su duración, apuntado y orden de
   los enemigos. Aparte de i18n.js para que no siga creciendo. */

export const COMBAT_EN = {
  "Vivos y derribados": "Alive and down", "Combate": "Combat", "A a Z": "A to Z",
  "Con vida": "Alive", "Derribados": "Down", "En combate": "In combat",
  "Vistos, fuera del combate": "Seen, not in combat", "Aún no los han visto": "Not seen yet",
  "Ordenar los enemigos": "Sort the enemies",
  "Vista de mesa": "Table view", "Vista de tarjetas": "Card view",
  "Volver a las tarjetas en cuadrícula": "Back to the card grid",
  "Ver a los jugadores sentados a la mesa y a los enemigos tras tu pantalla": "See the players sitting at the table and the enemies behind your screen",
  "Tras la pantalla": "Behind the screen", "Tu lado de la pantalla": "Your side of the screen",
  "Libros de Mesa": "Mesa's books", "Tus documentos": "Your documents", "Un PDF, un texto, una imagen o un cuaderno": "A PDF, a text, an image or a notebook",
  "Enemigos a la vista de la party": "Enemies in the party's sight",
  "Enemigos que la party ve ahora mismo": "Enemies the party can see right now",
  "La party ve a todos tus monstruos.": "The party can see all your monsters.",
  "Aquí esperan tus monstruos. Sácalos del bestiario.": "Your monsters wait here. Bring them in from the bestiary.",
  "Toca a un enemigo para apuntarle": "Tap an enemy to target it", "Dejar de apuntar": "Stop targeting",
  "Saltarse el alcance": "Ignore range", "Podrás apuntar en tu turno": "You can target on your turn",
  "No ves a ese objetivo": "You can't see that target",
  "Efecto, espacio de conjuro y área": "Effect, spell slot and area",
  "Al impactar queda": "On a hit, becomes", "Sin efecto": "No effect", "Turnos": "Turns",
  "Turnos del objetivo que dura. En blanco, hasta que se lo quiten": "How many of the target's turns it lasts. Blank: until removed",
  "Si falla la salvación": "If it fails the save", "Si la supera, no le hace efecto": "On a success it has no effect",
  "Repite la salvación al acabar su turno": "Repeats the save at the end of its turn", "Se va si recibe daño": "Ends if it takes damage",
  "Si recibe daño, repite la salvación.": "If it takes damage, it repeats the save.",
  "Se va si recibe daño.": "Ends if it takes damage.",
  "Se va si le hace daño quien lo puso o los suyos.": "Ends if whoever caused it, or their allies, deals it damage.",
  "Dura lo que la concentración de quien lo lanzó.": "Lasts as long as the caster's concentration.",
  "a distancia larga, con desventaja": "at long range, with disadvantage",
  "1 turno": "1 turn", "hasta el turno de quien lo puso": "until its source's turn", "hasta que acabe el turno de quien lo puso": "until the end of its source's turn"
};

const AB = { Fuerza: "Strength", Destreza: "Dexterity", "Constitución": "Constitution", Inteligencia: "Intelligence", "Sabiduría": "Wisdom", Carisma: "Charisma" };

/* word: una palabra del diccionario; nm: el nombre de una criatura; one: una frase */
export const combatPatterns = ({ word, nm, one }) => {
  const list = s => s.split(", ").map(word).join(", ");
  const last = t => COMBAT_EN[t] || t.replace(/^(\d+) turnos$/, "$1 turns");
  const conds = s => s.split(/ y (?=[a-záéíóú]+(?: |$))/).map(p => {
    const m = p.match(/^(.+?)(?: \((.+)\))?$/);
    return word(m[1]) + (m[2] ? ` (${last(m[2])})` : "");
  }).join(" and ");
  return [
    /* La ayuda de un estado, línea a línea */
    [/^[^\n]+\n[^]+$/, s => s.split("\n").map(l => one(l) ?? l).join("\n")],
    [/^Por (.+)\.$/, (m, w) => `From ${word(w)}.`],
    [/^Le queda: (.+)\.$/, (m, t) => `Time left: ${last(t)}.`],
    [/^Al acabar su turno repite la salvación de (\S+) CD (\d+)\.$/, (m, a, dc) => `At the end of its turn it repeats the DC ${dc} ${AB[a] || a} save.`],
    [/^Al empezar su turno recibe (\S+) (\S+)\.$/, (m, d, t) => `At the start of its turn it takes ${d} ${word(t)}.`],
    [/^Puede dejarlo ([^()]+)(?: \((.+)\))?$/, (m, c, t) => `Can leave it ${word(c)}${t ? ` (${last(t)})` : ""}`],
    /* Alcance */
    [/^(.+) no llega a (.+): está a (\d+) pies y alcanza (\d+)$/, (m, a, t, f, n) => `${word(a)} can't reach ${nm(t)}: it is ${f} feet away and the range is ${n}`],
    [/^Está a (\d+) pies$/, "$1 feet away"],
    [/^No llega: alcanza (\d+) pies$/, "Out of range: reaches $1 feet"],
    [/^Con desventaja: a más de (\d+) pies$/, "With disadvantage: beyond $1 feet"],
    [/^(personaje|criatura), a (\d+) pies$/, (m, k, n) => `${word(k)}, ${n} feet away`],
    [/^a (\d+) pies, no llega$/, "$1 feet away, out of range"],
    /* Registro */
    [/^(.+?) recibe daño y deja de estar (.+)$/, (m, w, c) => `${nm(w)} takes damage and is no longer ${list(c)}`],
    [/^(.+?) queda (\S+(?: \S+)?) y pierde la concentración en (.+)$/, (m, w, c, sp) => `${nm(w)} is ${word(c)} and loses concentration on ${word(sp)}`],
    [/^(.+?) sufre (\d+) de (\S+) por estar (.+?)( y cae)?$/, (m, w, n, t, c, d) => `${nm(w)} takes ${n} ${word(t)} damage from being ${word(c)}${d ? " and goes down" : ""}`],
    [/^(.+?): salvación de (Fuerza|Destreza|Constitución|Inteligencia|Sabiduría|Carisma) (\d+) · (la supera|falla)(?: y (deja de estar|sigue|queda) (.+)| \((\d) a favor, (\d) en contra\))?$/,
      (m, w, a, n, r, v, c, ok, ko) => `${nm(w)}: ${AB[a]} save ${n} · ${r === "falla" ? "fails" : "succeeds"}${v ? ` and is ${{ "deja de estar": "no longer", sigue: "still", queda: "now" }[v]} ${list(c)}` : ok ? ` (${ok} for, ${ko} against)` : ""}`],
    [/^((?:(?! · ).)+?) deja de estar (.+)$/, (m, w, c) => `${nm(w)} is no longer ${list(c)}`],
    [/^(.+?): salvación (\d+) \((la supera|falla)\) · ((?:recibe \d+ de daño(?: y cae)?|es |queda |sin |salvación ).*)$/,
      (m, w, n, r, rest) => `${nm(w)}: save ${n} (${r === "falla" ? "fails" : "succeeds"}) · ${rest.split(" · ").map(p => one(p) ?? p).join(" · ")}`],
    [/^((?:(?! contra )[^:·])+): ((?:queda |es inmune a |es demasiado |sin \d+ pies |salvación de [A-Z]\S+ \d).*)$/, (m, w, rest) => `${nm(w)}: ${rest.split(" · ").map(p => one(p) ?? p).join(" · ")}`],
    [/^recibe (\d+) de daño( y cae)?$/, (m, n, d) => `takes ${n} damage${d ? " and goes down" : ""}`],
    [/^salvación de (Fuerza|Destreza|Constitución|Inteligencia|Sabiduría|Carisma) (\d+)$/, (m, a, n) => `${AB[a]} save ${n}`],
    [/^es inmune a (.+)$/, (m, c) => `is immune to ${word(c)}`],
    [/^es demasiado grande para quedar (.+)$/, (m, c) => `is too big to be ${word(c)}`],
    [/^sin (\d+) pies de carrerilla no queda (.+)$/, (m, n, c) => `without a ${n}-foot run-up it isn't ${word(c)}`],
    [/^queda ([a-záéíóú ]+(?: \([^)]+\))?(?: y [a-záéíóú ]+(?: \([^)]+\))?)*)$/, (m, c) => `now ${conds(c)}`]
  ];
};

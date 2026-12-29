/* Datos del creador de personajes. Las reglas (dados de golpe, salvaciones,
   habilidades, equipo inicial) salen del System Reference Document 5.1 y 5.2 de Wizards of the Coast, publicado bajo
   CC-BY 4.0; los textos están redactados para Mesa. Sin material de fuera del SRD.

   Habilidades: los ids de SKILLS en schema.js. Conjuros: ids de SPELL_LIBRARY. */

import { modOf, normalizeSpell, uid, profForLevel } from "./schema.js";
import { SPELL_LIBRARY, SPELL_CLASSES } from "./spells.js";
import { CLASS_PROGRESSION } from "./libros/jugador.js";

/* Armadura: base, si suma DES y hasta cuánto (null = toda) */
const ARMOR = {
  ninguna: { name: "", base: 10, dex: null },
  cuero: { name: "Armadura de cuero", base: 11, dex: null, weight: 10 },
  tachonado: { name: "Cuero tachonado", base: 12, dex: null, weight: 13 },
  camisa: { name: "Camisa de malla", base: 13, dex: 2, weight: 20 },
  malla: { name: "Cota de malla", base: 16, dex: 0, weight: 55 }
};
export { ARMOR };

/* Armas del equipo inicial: daño, tipo, alcance, con qué se ataca y su
   propiedad de maestría */
const W = (name, damage, type, range, ability, weight, mastery) => ({ name, damage, type, range, ability, weight, mastery });
const WEAPONS = {
  granHacha: W("Gran hacha", "1d12", "cortante", "5 pies", "str", 7, "Hender"),
  hachaMano: W("Hacha de mano", "1d6", "cortante", "20/60 pies", "str", 2, "Molestar"),
  jabalina: W("Jabalina", "1d6", "perforante", "30/120 pies", "str", 2, "Ralentizar"),
  daga: W("Daga", "1d4", "perforante", "20/60 pies", "finesse", 1, "Mellar"),
  maza: W("Maza", "1d6", "contundente", "5 pies", "str", 4, "Debilitar"),
  hoz: W("Hoz", "1d4", "cortante", "5 pies", "str", 2, "Mellar"),
  lanza: W("Lanza", "1d6", "perforante", "20/60 pies", "str", 3, "Debilitar"),
  baston: W("Bastón", "1d6", "contundente", "5 pies", "str", 4, "Derribar"),
  cimitarra: W("Cimitarra", "1d6", "cortante", "5 pies", "finesse", 3, "Mellar"),
  espadaCorta: W("Espada corta", "1d6", "perforante", "5 pies", "finesse", 2, "Molestar"),
  espadaLarga: W("Espada larga", "1d8", "cortante", "5 pies", "str", 3, "Debilitar"),
  espadon: W("Espadón", "2d6", "cortante", "5 pies", "str", 6, "Rozar"),
  mangual: W("Mangual", "1d8", "contundente", "5 pies", "str", 2, "Debilitar"),
  arcoLargo: W("Arco largo", "1d8", "perforante", "150/600 pies", "dex", 2, "Ralentizar"),
  arcoCorto: W("Arco corto", "1d6", "perforante", "80/320 pies", "dex", 2, "Molestar")
};
const isRanged = w => w.ability === "dex";

const ALL_SKILLS = ["acrobacias", "arcanos", "atletismo", "enganio", "historia", "interpretacion", "intimidacion", "investigacion",
  "juego_de_manos", "medicina", "naturaleza", "percepcion", "perspicacia", "persuasion", "religion", "sigilo", "supervivencia", "trato_con_animales"];

/* Las doce clases del SRD. tone: el color de su tarjeta. Los rasgos de cada
   nivel y las elecciones, en libros/jugador.js (CLASS_PROGRESSION).
   kit: lo que llevan al empezar, con su oro (el de la clase más las 50 po del
   trasfondo); «kits», si hay dos lotes para elegir. unarmored: característica
   que suma a la CA sin armadura. train: con qué armaduras está entrenada.
   moreSkills: [nivel, cuántas más, solo con la subclase del SRD]. expertise:
   Pericia, [nivel, total]…; expertiseFrom, si solo vale para algunas.
   mastery: maestría con armas, [nivel, cuántas]… spells: los recomendados. */
const PACK = { explorador: ["Paquete de explorador", 59], artista: ["Paquete de artista", 38], sacerdote: ["Paquete de sacerdote", 24],
  mazmorreo: ["Paquete de mazmorreo", 61], ladron: ["Paquete de ladrón", 44], erudito: ["Paquete de erudito", 10] };
const ARROWS = [["Flechas", 0.05, 20], ["Aljaba", 1]];
export const CLASSES = [
  { id: "barbaro", name: "Bárbaro", tone: "#c0533c", die: 12, primary: ["str"], saves: ["str", "con"],
    pitch: "Una furia primordial que convierte cada golpe en una avalancha.",
    choose: 2, from: ["trato_con_animales", "atletismo", "intimidacion", "naturaleza", "percepcion", "supervivencia"], moreSkills: [3, 1],
    armor: "Ligeras, intermedias y escudos", train: ["light", "medium", "shields"], weapons: "Sencillas y marciales", unarmored: "con",
    mastery: [[1, 2], [4, 3], [10, 4]],
    kit: { armor: "ninguna", weapons: ["granHacha", "hachaMano", "hachaMano", "hachaMano", "hachaMano"], items: [PACK.explorador], gold: 65 } },
  { id: "bardo", name: "Bardo", tone: "#b05aa6", die: 8, primary: ["cha"], saves: ["dex", "cha"],
    pitch: "Magia tejida con palabras y música para inspirar o confundir.",
    choose: 3, from: ALL_SKILLS, moreSkills: [3, 3, true], expertise: [[2, 2], [9, 4]],
    armor: "Ligeras", train: ["light"], weapons: "Sencillas", tool: "Tres instrumentos musicales", caster: "cha",
    spells: ["luces-danzantes", "burla-danina", "hechizar-persona", "susurros-disonantes", "palabra-curativa", "rociada-de-color"],
    kit: { armor: "cuero", weapons: ["daga", "daga"], items: [["Instrumento musical", 2], PACK.artista], gold: 69 } },
  { id: "clerigo", name: "Clérigo", tone: "#d6b25a", die: 8, primary: ["wis"], saves: ["wis", "cha"],
    pitch: "La voluntad de un dios hecha luz, curación y castigo.",
    choose: 2, from: ["historia", "perspicacia", "medicina", "persuasion", "religion"],
    armor: "Ligeras, intermedias y escudos", train: ["light", "medium", "shields"], weapons: "Sencillas", caster: "wis",
    spells: ["orientacion", "llama-sagrada", "taumaturgia", "bendecir", "curar-heridas", "saeta-guia", "escudo-de-fe"],
    kit: { armor: "camisa", weapons: ["maza"], items: [["Escudo", 6, 1, true], ["Símbolo sagrado", 1, 1, true], PACK.sacerdote], gold: 57 } },
  { id: "druida", name: "Druida", tone: "#5f9a55", die: 8, primary: ["wis"], saves: ["int", "wis"],
    pitch: "Guardián de lo salvaje que habla con la tierra y cambia de forma.",
    choose: 2, from: ["arcanos", "trato_con_animales", "perspicacia", "medicina", "naturaleza", "percepcion", "religion", "supervivencia"],
    armor: "Ligeras y escudos", train: ["light", "shields"], weapons: "Sencillas", tool: "Útiles de herborista", languages: "Druídico", caster: "wis",
    spells: ["druidismo", "crear-llama", "amistad-con-los-animales", "curar-heridas", "fuego-feerico", "ola-atronadora"],
    kit: { armor: "cuero", weapons: ["hoz", "baston"], items: [["Escudo", 6, 1, true], PACK.explorador, ["Útiles de herborista", 3]], gold: 59 } },
  { id: "guerrero", name: "Guerrero", tone: "#8a6f4a", die: 10, primary: ["str", "dex"], saves: ["str", "con"],
    pitch: "Maestro de las armas y de la armadura, el muro de la party.",
    choose: 2, from: ["acrobacias", "trato_con_animales", "atletismo", "historia", "perspicacia", "intimidacion", "percepcion", "persuasion", "supervivencia"],
    armor: "Todas y escudos", train: ["light", "medium", "heavy", "shields"], weapons: "Sencillas y marciales", mastery: [[1, 3], [4, 4], [10, 5], [16, 6]],
    kits: [
      { id: "pesado", name: "Cota de malla y espadón", use: "str", armor: "malla", weapons: ["espadon", "mangual", ...Array(8).fill("jabalina")], items: [PACK.mazmorreo], gold: 54 },
      { id: "ligero", name: "Cuero tachonado y arco largo", use: "dex", armor: "tachonado", weapons: ["arcoLargo", "cimitarra", "espadaCorta"], items: [...ARROWS, PACK.mazmorreo], gold: 61 }] },
  { id: "monje", name: "Monje", tone: "#3f8f8a", die: 8, primary: ["dex", "wis"], saves: ["str", "dex"],
    pitch: "Cuerpo y espíritu afilados hasta convertir los puños en armas.",
    choose: 2, from: ["acrobacias", "atletismo", "historia", "perspicacia", "religion", "sigilo"],
    armor: "Ninguna", train: [], weapons: "Sencillas y marciales con la propiedad ligera", tool: "Un instrumento o herramientas de artesano", unarmored: "wis",
    kit: { armor: "ninguna", weapons: ["lanza", "daga", "daga", "daga", "daga", "daga"], items: [PACK.explorador], gold: 61 } },
  { id: "paladin", name: "Paladín", tone: "#c8a24a", die: 10, primary: ["str", "cha"], saves: ["wis", "cha"],
    pitch: "Un juramento sagrado que se defiende con acero y fe.",
    choose: 2, from: ["atletismo", "perspicacia", "intimidacion", "medicina", "persuasion", "religion"],
    armor: "Todas y escudos", train: ["light", "medium", "heavy", "shields"], weapons: "Sencillas y marciales", mastery: [[1, 2]], caster: "cha",
    spells: ["heroismo", "castigo-abrasador"],
    kit: { armor: "malla", weapons: ["espadaLarga", ...Array(6).fill("jabalina")], items: [["Escudo", 6, 1, true], ["Símbolo sagrado", 1, 1, true], PACK.sacerdote], gold: 59 } },
  { id: "explorador", name: "Explorador", tone: "#4f7f4a", die: 10, primary: ["dex", "wis"], saves: ["str", "dex"],
    pitch: "Rastreador incansable de la frontera, letal a distancia.",
    choose: 3, from: ["trato_con_animales", "atletismo", "perspicacia", "investigacion", "naturaleza", "percepcion", "sigilo", "supervivencia"], expertise: [[2, 1], [9, 3]],
    armor: "Ligeras, intermedias y escudos", train: ["light", "medium", "shields"], weapons: "Sencillas y marciales", mastery: [[1, 2]], caster: "wis",
    spells: ["curar-heridas", "golpe-atrapador"],
    kit: { armor: "tachonado", weapons: ["arcoLargo", "cimitarra", "espadaCorta"], items: [...ARROWS, ["Canalizador druídico", 0], PACK.explorador], gold: 57 } },
  { id: "picaro", name: "Pícaro", tone: "#5a6478", die: 8, primary: ["dex"], saves: ["dex", "int"],
    pitch: "Sigilo, ingenio y un golpe certero donde más duele.",
    choose: 4, from: ["acrobacias", "atletismo", "enganio", "perspicacia", "intimidacion", "investigacion", "percepcion", "persuasion", "juego_de_manos", "sigilo"], expertise: [[1, 2], [6, 4]],
    armor: "Ligeras", train: ["light"], weapons: "Sencillas y marciales con las propiedades sutil o ligera", tool: "Herramientas de ladrón", languages: "Jerga de ladrones", mastery: [[1, 2]],
    kit: { armor: "cuero", weapons: ["espadaCorta", "arcoCorto", "daga", "daga"], items: [...ARROWS, ["Herramientas de ladrón", 1], PACK.ladron], gold: 58 } },
  { id: "hechicero", name: "Hechicero", tone: "#c4642e", die: 6, primary: ["cha"], saves: ["con", "cha"],
    pitch: "Magia en la sangre, desatada a fuerza de voluntad.",
    choose: 2, from: ["arcanos", "enganio", "perspicacia", "intimidacion", "persuasion", "religion"],
    armor: "Ninguna", train: [], weapons: "Sencillas", caster: "cha",
    spells: ["luz", "prestidigitacion", "agarre-electrizante", "estallido-de-hechiceria", "manos-ardientes", "detectar-magia"],
    kit: { armor: "ninguna", weapons: ["lanza", "daga", "daga"], items: [["Canalizador arcano", 1], PACK.mazmorreo], gold: 78 } },
  { id: "brujo", name: "Brujo", tone: "#7a4fb0", die: 8, primary: ["cha"], saves: ["wis", "cha"],
    pitch: "Un pacto con un ser de otro mundo a cambio de poder prohibido.",
    choose: 2, from: ["arcanos", "enganio", "historia", "intimidacion", "investigacion", "naturaleza", "religion"],
    armor: "Ligeras", train: ["light"], weapons: "Sencillas", caster: "cha",
    spells: ["descarga-sobrenatural", "prestidigitacion", "hechizar-persona", "maleficio"],
    kit: { armor: "cuero", weapons: ["hoz", "daga", "daga"], items: [["Canalizador arcano", 3], ["Libro de saber oculto", 5], PACK.erudito], gold: 65 } },
  { id: "mago", name: "Mago", tone: "#4a6fc0", die: 6, primary: ["int"], saves: ["int", "wis"],
    pitch: "El estudio paciente de lo arcano convertido en poder.",
    choose: 2, from: ["arcanos", "historia", "perspicacia", "investigacion", "medicina", "naturaleza", "religion"],
    expertise: [[2, 1]], expertiseFrom: ["arcanos", "historia", "investigacion", "medicina", "naturaleza", "religion"],
    armor: "Ninguna", train: [], weapons: "Sencillas", caster: "int",
    spells: ["luz", "mano-de-mago", "rayo-de-escarcha", "armadura-de-mago", "proyectil-magico", "dormir", "ola-atronadora"],
    kit: { armor: "ninguna", weapons: ["daga", "daga", "baston"], items: [["Libro de conjuros", 3], ["Túnica", 4], PACK.erudito], gold: 55 } }
];

/* Las especies del SRD 5.2.1, más el semielfo y el semiorco del 5.1. Las
   mejoras de característica las da el trasfondo. traits: [nombre, texto,
   nivel en que llega]. options: como las de las clases; al final de cada una,
   lo que cambia en la ficha (resistencia, velocidad, visión). uses: [nombre,
   veces («prof», tu competencia), nivel]. */
export const SPECIES = [
  { id: "humano", name: "Humano", tone: "#b08a5a", speed: 30, size: "Mediano", vision: 0,
    pitch: "Ambiciosos y adaptables: no hay rincón al que no lleguen.", extraSkills: 1, extraFeat: "Habilidoso",
    traits: [["Diestro", "Competencia en una habilidad a tu elección."],
      ["Ingenioso", "Ganas inspiración heroica cada vez que terminas un descanso largo."],
      ["Versátil", "Ganas una dote de origen a tu elección."]] },
  { id: "elfo", name: "Elfo", tone: "#5f9a8a", speed: 30, size: "Mediano", vision: 12,
    pitch: "Gracia y longevidad, con un pie en el mundo feérico.", extraSkills: 1, skillFrom: ["percepcion", "perspicacia", "supervivencia"],
    traits: [["Visión en la oscuridad", "Ves en la oscuridad a 60 pies como si hubiera penumbra."],
      ["Linaje élfico", "Eliges un linaje: drow, alto elfo o elfo de los bosques."],
      ["Linaje feérico", "Ventaja en las salvaciones para evitar o terminar el estado de encantado."],
      ["Sentidos agudos", "Competencia en Percepción, Perspicacia o Supervivencia."],
      ["Trance", "No necesitas dormir y la magia no puede dormirte. Cuatro horas de meditación te valen como descanso largo."]],
    options: [{ id: "linaje-elfico", level: 1, feature: "Linaje élfico", def: ["alto"], list: [
      ["alto", "Alto elfo", "Conoces Prestidigitación (tras un descanso largo puedes cambiarlo por otro truco de mago), Detectar magia a nivel 3 y Paso brumoso a nivel 5. Los conjuros de nivel 1 o más los lanzas una vez por descanso largo sin espacio (y también con tus espacios), con Inteligencia, Sabiduría o Carisma.", 1, [[1, ["prestidigitacion"]], [3, ["detectar-magia"]], [5, ["paso-brumoso"]]]],
      ["drow", "Drow", "Tu visión en la oscuridad llega a 120 pies. Conoces Luces danzantes, Fuego feérico a nivel 3 y Oscuridad a nivel 5. Los conjuros de nivel 1 o más los lanzas una vez por descanso largo sin espacio (y también con tus espacios), con Inteligencia, Sabiduría o Carisma.", 1, [[1, ["luces-danzantes"]], [3, ["fuego-feerico"]], [5, ["oscuridad"]]], { vision: 24 }],
      ["bosques", "Elfo de los bosques", "Tu velocidad es de 35 pies. Conoces Saber druídico, Zancada prodigiosa a nivel 3 y Pasar sin rastro a nivel 5. Los conjuros de nivel 1 o más los lanzas una vez por descanso largo sin espacio (y también con tus espacios), con Inteligencia, Sabiduría o Carisma.", 1, [[1, ["druidismo"]], [3, ["zancada-prodigiosa"]], [5, ["pasar-sin-rastro"]]], { speed: 35 }]] }] },
  { id: "enano", name: "Enano", tone: "#9a7650", speed: 30, size: "Mediano", vision: 24,
    pitch: "Tozudos como la piedra de las montañas que los vieron nacer.", hpPerLevel: 1, resist: "veneno", uses: [["Afinidad con la piedra", "prof"]],
    traits: [["Visión en la oscuridad", "Ves en la oscuridad a 120 pies como si hubiera penumbra."],
      ["Resistencia enana", "Resistes el daño de veneno y tienes ventaja en las salvaciones para evitar o terminar el estado de envenenado."],
      ["Aguante enano", "Un punto de golpe máximo más por nivel (ya está sumado)."],
      ["Afinidad con la piedra", "Acción adicional: sentido de la vibración de 60 pies durante 10 minutos sobre una superficie de piedra. Tantas veces como tu competencia por descanso largo."]] },
  { id: "mediano", name: "Mediano", tone: "#a8884a", speed: 30, size: "Pequeño", vision: 0,
    pitch: "Pequeños, valientes y con una suerte que roza lo increíble.",
    traits: [["Valiente", "Ventaja en las salvaciones para evitar o terminar el estado de asustado."],
      ["Agilidad de mediano", "Puedes atravesar el espacio de cualquier criatura de un tamaño mayor que el tuyo, pero no pararte en él."],
      ["Fortuna", "Cuando sacas un 1 en el d20 de una prueba con d20, lo repites y te quedas con el nuevo resultado."],
      ["Sigiloso por naturaleza", "Puedes esconderte aunque solo te tape una criatura al menos un tamaño mayor que tú."]] },
  { id: "draconido", name: "Dracónido", tone: "#b04a3a", speed: 30, size: "Mediano", vision: 12,
    pitch: "Sangre de dragón y un aliento que arrasa a los enemigos.", uses: [["Ataque de aliento", "prof"], ["Vuelo dracónico", 1, 5]],
    traits: [["Linaje dracónico", "Eliges el dragón del que desciendes: decide el daño de tu aliento y tu resistencia."],
      ["Ataque de aliento", "En lugar de uno de tus ataques, exhalas en un cono de 15 pies o una línea de 30 × 5: salvación de Destreza (CD 8 + Constitución + competencia) o 1d10 del daño de tu linaje, mitad si la superan (2d10 a nivel 5, 3d10 a nivel 11 y 4d10 a nivel 17). Tantas veces como tu competencia por descanso largo."],
      ["Resistencia al daño", "Resistes el tipo de daño de tu linaje dracónico."],
      ["Visión en la oscuridad", "Ves en la oscuridad a 60 pies como si hubiera penumbra."],
      ["Vuelo dracónico", "Acción adicional: durante 10 minutos te salen alas espectrales y vuelas a tu velocidad. Una vez por descanso largo.", 5]],
    options: [{ id: "linaje-draconico", level: 1, feature: "Linaje dracónico", def: ["rojo"], list: [
      ["azul", "Azul", "Tu Ataque de aliento hace daño de relámpago y resistes ese daño.", 1, [], { resist: "relámpago" }],
      ["blanco", "Blanco", "Tu Ataque de aliento hace daño de frío y resistes ese daño.", 1, [], { resist: "frío" }],
      ["bronce", "Bronce", "Tu Ataque de aliento hace daño de relámpago y resistes ese daño.", 1, [], { resist: "relámpago" }],
      ["cobre", "Cobre", "Tu Ataque de aliento hace daño de ácido y resistes ese daño.", 1, [], { resist: "ácido" }],
      ["negro", "Negro", "Tu Ataque de aliento hace daño de ácido y resistes ese daño.", 1, [], { resist: "ácido" }],
      ["oro", "Oro", "Tu Ataque de aliento hace daño de fuego y resistes ese daño.", 1, [], { resist: "fuego" }],
      ["oropel", "Oropel", "Tu Ataque de aliento hace daño de fuego y resistes ese daño.", 1, [], { resist: "fuego" }],
      ["plata", "Plata", "Tu Ataque de aliento hace daño de frío y resistes ese daño.", 1, [], { resist: "frío" }],
      ["rojo", "Rojo", "Tu Ataque de aliento hace daño de fuego y resistes ese daño.", 1, [], { resist: "fuego" }],
      ["verde", "Verde", "Tu Ataque de aliento hace daño de veneno y resistes ese daño.", 1, [], { resist: "veneno" }]] }] },
  { id: "gnomo", name: "Gnomo", tone: "#6a8ac0", speed: 30, size: "Pequeño", vision: 12,
    pitch: "Curiosos inventores con una mente difícil de embrujar.",
    traits: [["Visión en la oscuridad", "Ves en la oscuridad a 60 pies como si hubiera penumbra."],
      ["Astucia gnoma", "Ventaja en las salvaciones de Inteligencia, Sabiduría y Carisma."],
      ["Linaje gnomo", "Eliges un linaje: gnomo de las rocas o de los bosques."]],
    options: [{ id: "linaje-gnomo", level: 1, feature: "Linaje gnomo", def: ["rocas"], list: [
      ["rocas", "Gnomo de las rocas", "Conoces Prestidigitación y Reparar. En 10 minutos creas con Prestidigitación un ingenio diminuto (CA 5, 1 PG) que produce uno de sus efectos; dura 8 horas y puedes tener tres.", 1, [[1, ["prestidigitacion", "reparar"]]]],
      ["bosques", "Gnomo de los bosques", "Conoces Ilusión menor y tienes siempre preparado Hablar con los animales, que lanzas sin espacio tantas veces como tu competencia por descanso largo.", 1, [[1, ["ilusion-menor", "hablar-con-los-animales"]]]]] }] },
  { id: "semielfo", name: "Semielfo", tone: "#7a8a6a", speed: 30, size: "Mediano", vision: 12,
    pitch: "Entre dos mundos, con lo mejor de cada uno.", extraSkills: 2,
    traits: [["Visión en la oscuridad", "Ves en la oscuridad a 60 pies como si hubiera penumbra."],
      ["Linaje feérico", "Ventaja en las salvaciones para evitar o terminar el estado de encantado."],
      ["Versatilidad", "Competencia en dos habilidades a tu elección."]] },
  { id: "semiorco", name: "Semiorco", tone: "#5a7a4a", speed: 30, size: "Mediano", vision: 12,
    pitch: "Fuerza feroz y una resistencia que no se rinde.", skills: ["intimidacion"], uses: [["Aguante incansable", 1]],
    traits: [["Visión en la oscuridad", "Ves en la oscuridad a 60 pies como si hubiera penumbra."],
      ["Aguante incansable", "Cuando caes a 0 puntos de golpe sin morir al instante, puedes quedarte a 1. Una vez por descanso largo."],
      ["Ataques salvajes", "En un crítico cuerpo a cuerpo con un arma, tiras un dado de daño del arma más."]] },
  { id: "goliat", name: "Goliat", tone: "#7d8a9a", speed: 35, size: "Mediano", vision: 0,
    pitch: "Hijos de los gigantes, hechos para las cumbres y las hazañas.", uses: [["Linaje gigante", "prof"], ["Forma grande", 1, 5]],
    traits: [["Linaje gigante", "Eliges un don de los gigantes; lo usas tantas veces como tu competencia por descanso largo."],
      ["Forma grande", "Acción adicional: durante 10 minutos tu tamaño es grande, tienes ventaja en las pruebas de Fuerza y +10 pies de velocidad. Una vez por descanso largo.", 5],
      ["Constitución poderosa", "Ventaja en las pruebas para librarte de un agarre, y cuentas como un tamaño mayor para cargar peso."]],
    options: [{ id: "linaje-gigante", level: 1, feature: "Linaje gigante", def: ["piedra"], list: [
      ["nubes", "Excursión de las nubes", "Acción adicional: te teletransportas hasta 30 pies a un espacio libre que veas."],
      ["fuego", "Abrasión del fuego", "Al acertar un ataque y hacer daño, 1d10 de fuego adicional."],
      ["escarcha", "Frío de la escarcha", "Al acertar un ataque y hacer daño, 1d6 de frío adicional y la velocidad del objetivo baja 10 pies hasta el principio de tu siguiente turno."],
      ["colinas", "Caída de las colinas", "Al acertar un ataque y hacer daño a una criatura grande o menor, puedes derribarla."],
      ["piedra", "Resistencia de la piedra", "Al recibir daño, usas tu reacción para reducirlo en 1d12 + tu modificador de Constitución."],
      ["tormenta", "Trueno de la tormenta", "Cuando una criatura a 60 pies te hace daño, usas tu reacción para hacerle 1d8 de trueno."]] }] },
  { id: "orco", name: "Orco", tone: "#5f7a46", speed: 30, size: "Mediano", vision: 24,
    pitch: "Incansables y feroces, con la fuerza de su dios Gruumsh.", uses: [["Descarga de adrenalina", "prof"], ["Aguante incansable", 1]],
    traits: [["Descarga de adrenalina", "Corres con una acción adicional y ganas tantos puntos de golpe temporales como tu competencia. Tantas veces como tu competencia por descanso corto o largo."],
      ["Visión en la oscuridad", "Ves en la oscuridad a 120 pies como si hubiera penumbra."],
      ["Aguante incansable", "Cuando caes a 0 puntos de golpe sin morir al instante, puedes quedarte a 1. Una vez por descanso largo."]] },
  { id: "tiefling", name: "Tiefling", tone: "#a0405a", speed: 30, size: "Mediano", vision: 12,
    pitch: "Herederos de un pacto infernal que llevan con orgullo.", spells: [[1, ["taumaturgia"]]],
    traits: [["Visión en la oscuridad", "Ves en la oscuridad a 60 pies como si hubiera penumbra."],
      ["Legado infernal", "Eliges un legado: abisal, ctónico o infernal."],
      ["Presencia sobrenatural", "Conoces el truco Taumaturgia."]],
    options: [{ id: "legado-infernal", level: 1, feature: "Legado infernal", def: ["infernal"], list: [
      ["abisal", "abisal", "Resistes el daño de veneno. Conoces Rociada venenosa, Rayo nauseabundo a nivel 3 e Inmovilizar persona a nivel 5. Los conjuros de nivel 1 o más los lanzas una vez por descanso largo sin espacio (y también con tus espacios), con Inteligencia, Sabiduría o Carisma.", 1, [[1, ["rociada-venenosa"]], [3, ["rayo-nauseabundo"]], [5, ["inmovilizar-persona"]]], { resist: "veneno" }],
      ["ctonico", "ctónico", "Resistes el daño necrótico. Conoces Toque helado, Falsa vida a nivel 3 y Rayo debilitador a nivel 5. Los conjuros de nivel 1 o más los lanzas una vez por descanso largo sin espacio (y también con tus espacios), con Inteligencia, Sabiduría o Carisma.", 1, [[1, ["toque-helado"]], [3, ["falsa-vida"]], [5, ["rayo-de-debilitamiento"]]], { resist: "necrótico" }],
      ["infernal", "infernal", "Resistes el daño de fuego. Conoces Descarga de fuego, Reprensión infernal a nivel 3 y Oscuridad a nivel 5. Los conjuros de nivel 1 o más los lanzas una vez por descanso largo sin espacio (y también con tus espacios), con Inteligencia, Sabiduría o Carisma.", 1, [[1, ["rayo-de-fuego"]], [3, ["reprension-infernal"]], [5, ["oscuridad"]]], { resist: "fuego" }]] }] }
];

/* Las dotes de origen que dan los trasfondos de 2024, en corto */
export const ORIGIN_FEATS = {
  "Iniciado en la magia (clérigo)": "Aprendes dos trucos y un conjuro de nivel 1 de la lista del clérigo; ese conjuro lo lanzas una vez por descanso largo sin gastar espacio.",
  "Iniciado en la magia (druida)": "Aprendes dos trucos y un conjuro de nivel 1 de la lista del druida; ese conjuro lo lanzas una vez por descanso largo sin gastar espacio.",
  "Iniciado en la magia (mago)": "Aprendes dos trucos y un conjuro de nivel 1 de la lista del mago; ese conjuro lo lanzas una vez por descanso largo sin gastar espacio.",
  "Artesano": "Competencia con tres herramientas de artesano, un 20 % de descuento en objetos no mágicos y fabricas deprisa durante un descanso largo.",
  "Habilidoso": "Competencia en tres habilidades o herramientas a tu elección.",
  "Alerta": "Sumas tu competencia a la iniciativa y, al tirarla, puedes cambiarla con un aliado dispuesto.",
  "Músico": "Competencia con tres instrumentos; al terminar un descanso, das inspiración heroica a tantos aliados como tu competencia.",
  "Duro": "Tu vida máxima sube 2 por cada nivel (ya está sumada).",
  "Sanador": "Con un botiquín, curas a alguien con uno de sus dados de golpe más tu competencia; al curar, repites los 1.",
  "Afortunado": "Tantos puntos de suerte como tu competencia por descanso largo: ventaja en una tirada tuya o desventaja a quien te ataca.",
  "Peleón de taberna": "Puñetazo de 1d4 + FUE, repites los 1 de daño desarmado, sabes usar armas improvisadas y empujas 5 pies una vez por turno.",
  "Atacante salvaje": "Una vez por turno, tiras dos veces el daño de un arma y te quedas con el mayor."
};

/* Las dotes del SRD 5.2.1 (CC BY 4.0), traducidas enteras. «cat»: origen,
   general, estilo de combate o don épico. Las que dan +1 a una característica
   dicen a cuáles («abil»; vacío = a cualquiera) y hasta dónde («max»). Las
   generales y los dones se eligen en el creador en lugar de una mejora de
   característica; los estilos de combate los dan las clases. */
export const SRD_FEATS = [
  { id: "mejora-caracteristica", name: "Mejora de característica", en: "Ability Score Improvement", cat: "general", level: 4,
    text: "Aumenta en 2 una característica a tu elección, o en 1 dos características a tu elección. Ninguna puede pasar de 20. Se puede elegir más de una vez." },
  { id: "alerta", name: "Alerta", en: "Alert", cat: "origen",
    text: "Competencia en iniciativa: al tirar la iniciativa, sumas tu bonificador por competencia. Intercambio de iniciativa: justo después de tirarla, puedes cambiar tu iniciativa por la de un aliado dispuesto del mismo combate, salvo que alguno de los dos esté incapacitado." },
  { id: "iniciado-magia", name: "Iniciado en la magia", en: "Magic Initiate", cat: "origen",
    text: "Dos trucos: aprendes dos trucos de la lista del clérigo, del druida o del mago; Inteligencia, Sabiduría o Carisma es tu característica para lanzarlos (la eliges al tomar la dote). Conjuro de nivel 1: eliges uno de la misma lista; lo tienes siempre preparado y puedes lanzarlo una vez sin gastar espacio (lo recuperas al terminar un descanso largo), además de con tus espacios. Cambio de conjuros: al subir de nivel puedes cambiar uno por otro del mismo nivel y la misma lista. Se puede elegir más de una vez, con una lista distinta cada vez." },
  { id: "atacante-salvaje", name: "Atacante salvaje", en: "Savage Attacker", cat: "origen",
    text: "Una vez por turno, cuando impactas a un objetivo con un arma, puedes tirar dos veces los dados de daño del arma y quedarte con la tirada que prefieras." },
  { id: "habilidoso", name: "Habilidoso", en: "Skilled", cat: "origen",
    text: "Ganas competencia en cualquier combinación de tres habilidades o herramientas a tu elección. Se puede elegir más de una vez." },
  { id: "agarrador", name: "Agarrador", en: "Grappler", cat: "general", level: 4, abil: ["str", "dex"], max: 20, req: "Fuerza o Destreza 13+",
    text: "Mejora de característica: +1 a Fuerza o Destreza, hasta 20. Golpear y agarrar: cuando impactas con un golpe sin armas como parte de la acción de Atacar en tu turno, puedes usar a la vez la opción de daño y la de agarrar, una vez por turno. Ventaja al atacar: tienes ventaja en las tiradas de ataque contra una criatura que tengas agarrada. Luchador rápido: no gastas movimiento adicional al arrastrar a una criatura agarrada de tu tamaño o menor." },
  { id: "tiro-con-arco", name: "Tiro con arco", en: "Archery", cat: "estilo",
    text: "+2 a las tiradas de ataque con armas a distancia." },
  { id: "defensa", name: "Defensa", en: "Defense", cat: "estilo",
    text: "+1 a la clase de armadura mientras llevas armadura ligera, media o pesada." },
  { id: "armas-grandes", name: "Combate con armas grandes", en: "Great Weapon Fighting", cat: "estilo",
    text: "Al tirar el daño de un ataque con un arma cuerpo a cuerpo que empuñas con las dos manos, cualquier 1 o 2 en un dado de daño cuenta como 3. El arma tiene que ser a dos manos o versátil." },
  { id: "dos-armas", name: "Combate con dos armas", en: "Two-Weapon Fighting", cat: "estilo",
    text: "Cuando haces el ataque adicional por usar un arma ligera, puedes sumar tu modificador de característica a su daño si no lo sumabas ya." },
  { id: "don-proeza", name: "Don de la proeza en combate", en: "Boon of Combat Prowess", cat: "don", level: 19, abil: [], max: 30,
    text: "Mejora de característica: +1 a una característica, hasta 30. Puntería sin igual: cuando fallas una tirada de ataque, puedes acertar en su lugar. No puedes volver a usarlo hasta el principio de tu siguiente turno." },
  { id: "don-viaje-dimensional", name: "Don del viaje dimensional", en: "Boon of Dimensional Travel", cat: "don", level: 19, abil: [], max: 30,
    text: "Mejora de característica: +1 a una característica, hasta 30. Pasos parpadeantes: justo después de hacer la acción de Atacar o la de Magia, puedes teletransportarte hasta 30 pies a un espacio libre que veas." },
  { id: "don-destino", name: "Don del destino", en: "Boon of Fate", cat: "don", level: 19, abil: [], max: 30,
    text: "Mejora de característica: +1 a una característica, hasta 30. Mejorar el destino: cuando tú u otra criatura a 60 pies superáis o falláis una prueba de d20, puedes tirar 2d4 y sumar o restar el total a la tirada. No puedes volver a usarlo hasta que tires iniciativa o termines un descanso corto o largo." },
  { id: "don-ofensiva", name: "Don de la ofensiva irresistible", en: "Boon of Irresistible Offense", cat: "don", level: 19, abil: ["str", "dex"], max: 30,
    text: "Mejora de característica: +1 a Fuerza o Destreza, hasta 30. Superar defensas: el daño contundente, perforante y cortante que haces siempre ignora la resistencia. Golpe abrumador: cuando sacas un 20 en el d20 de una tirada de ataque, haces daño adicional igual a la puntuación de la característica que subió esta dote, del mismo tipo que el del ataque." },
  { id: "don-recuperar-conjuros", name: "Don de recuperar conjuros", en: "Boon of Spell Recall", cat: "don", level: 19, abil: ["int", "wis", "cha"], max: 30, req: "Rasgo de lanzamiento de conjuros",
    text: "Mejora de característica: +1 a Inteligencia, Sabiduría o Carisma, hasta 30. Lanzamiento libre: cuando lanzas un conjuro con un espacio de nivel 1 a 4, tira 1d4; si sale el mismo número que el nivel del espacio, no lo gastas." },
  { id: "don-espiritu-nocturno", name: "Don del espíritu nocturno", en: "Boon of the Night Spirit", cat: "don", level: 19, abil: [], max: 30,
    text: "Mejora de característica: +1 a una característica, hasta 30. Fundirse con las sombras: en penumbra u oscuridad, con una acción adicional te vuelves invisible; deja de serlo en cuanto haces una acción, una acción adicional o una reacción. Forma sombría: en penumbra u oscuridad tienes resistencia a todo el daño salvo el psíquico y el radiante." },
  { id: "don-vision-verdadera", name: "Don de la visión verdadera", en: "Boon of Truesight", cat: "don", level: 19, abil: [], max: 30,
    text: "Mejora de característica: +1 a una característica, hasta 30. Visión verdadera: tienes visión verdadera de 60 pies." }
];
/* Las que se pueden elegir en vez de una mejora de característica de ese nivel */
export const featsAtLevel = L => SRD_FEATS.filter(f => (f.cat === "general" || f.cat === "don") && f.id !== "mejora-caracteristica" && L >= (f.level || 1));
const featOf = v => typeof v === "string" && v.startsWith("feat:") ? SRD_FEATS.find(f => f.id === v.slice(5)) || null : null;
export { featOf };

/* Los trasfondos del Manual del jugador de 2024 (abil: a qué características
   puede dar +2 y +1, o +1 a las tres; habilidades, dote de origen y
   herramienta), más uno a medida */
export const BACKGROUNDS = [
  { id: "acolito", name: "Acólito", abil: ["int", "wis", "cha"], skills: ["perspicacia", "religion"], feat: "Iniciado en la magia (clérigo)", tool: "Útiles de calígrafo", pitch: "Creciste al servicio de un templo." },
  { id: "artesano", name: "Artesano", abil: ["str", "dex", "int"], skills: ["investigacion", "persuasion"], feat: "Artesano", tool: "Herramientas de artesano", pitch: "Aprendiste un oficio en el taller de un maestro." },
  { id: "charlatan", name: "Charlatán", abil: ["dex", "con", "cha"], skills: ["enganio", "juego_de_manos"], feat: "Habilidoso", free: 3, tool: "Útiles de falsificador", pitch: "Vivías de vender humo con una sonrisa." },
  { id: "criminal", name: "Criminal", abil: ["dex", "con", "int"], skills: ["juego_de_manos", "sigilo"], feat: "Alerta", tool: "Herramientas de ladrón", pitch: "Sobreviviste al margen de la ley." },
  { id: "animador", name: "Animador", abil: ["str", "dex", "cha"], skills: ["acrobacias", "interpretacion"], feat: "Músico", tool: "Instrumento musical", pitch: "Te ganabas el pan sobre un escenario." },
  { id: "granjero", name: "Granjero", abil: ["str", "con", "wis"], skills: ["trato_con_animales", "naturaleza"], feat: "Duro", tool: "Herramientas de carpintero", pitch: "Creciste entre surcos, animales y cosechas." },
  { id: "guardia", name: "Guardia", abil: ["str", "int", "wis"], skills: ["atletismo", "percepcion"], feat: "Alerta", tool: "Un juego de mesa", pitch: "Vigilaste murallas y puertas de una ciudad." },
  { id: "guia", name: "Guía de caminos", abil: ["dex", "con", "wis"], skills: ["sigilo", "supervivencia"], feat: "Iniciado en la magia (druida)", tool: "Útiles de cartógrafo", pitch: "Abrías camino a otros por tierras salvajes." },
  { id: "ermitano", name: "Ermitaño", abil: ["con", "wis", "cha"], skills: ["medicina", "religion"], feat: "Sanador", tool: "Útiles de herborista", pitch: "Viviste apartado, buscando respuestas en la soledad." },
  { id: "mercader", name: "Mercader", abil: ["con", "int", "cha"], skills: ["trato_con_animales", "persuasion"], feat: "Afortunado", tool: "Instrumentos de navegante", pitch: "Compraste, vendiste y regateaste en mil mercados." },
  { id: "noble", name: "Noble", abil: ["str", "int", "cha"], skills: ["historia", "persuasion"], feat: "Habilidoso", free: 3, tool: "Un juego de mesa", pitch: "Naciste entre privilegios y deberes de linaje." },
  { id: "sabio", name: "Sabio", abil: ["con", "int", "wis"], skills: ["arcanos", "historia"], feat: "Iniciado en la magia (mago)", tool: "Útiles de calígrafo", pitch: "Pasaste años entre libros y maestros." },
  { id: "marinero", name: "Marinero", abil: ["str", "dex", "wis"], skills: ["acrobacias", "percepcion"], feat: "Peleón de taberna", tool: "Instrumentos de navegante", pitch: "Tu hogar fue la cubierta de un barco." },
  { id: "escriba", name: "Escriba", abil: ["dex", "int", "wis"], skills: ["investigacion", "percepcion"], feat: "Habilidoso", free: 3, tool: "Útiles de calígrafo", pitch: "Copiabas y archivabas textos con mano firme." },
  { id: "soldado", name: "Soldado", abil: ["str", "dex", "con"], skills: ["atletismo", "intimidacion"], feat: "Atacante salvaje", tool: "Un juego de mesa", pitch: "Serviste en un ejército o una mesnada." },
  { id: "vagabundo", name: "Vagabundo", abil: ["dex", "wis", "cha"], skills: ["perspicacia", "sigilo"], feat: "Afortunado", tool: "Herramientas de ladrón", pitch: "Creciste en la calle, sin más techo que el cielo." },
  { id: "propio", name: "A tu medida", abil: ["str", "dex", "con", "int", "wis", "cha"], skills: [], free: 2, pitch: "Inventas tu pasado y eliges dos habilidades." }
];

export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];
/* Compra de puntos: lo que cuesta cada puntuación, de 8 a 15, con 27 puntos */
export const POINT_COST = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
export const POINTS = 27;
export const ALIGNMENTS = ["Legal bueno", "Neutral bueno", "Caótico bueno", "Legal neutral", "Neutral", "Caótico neutral", "Legal malvado", "Neutral malvado", "Caótico malvado"];

/* ---------- Subir de nivel ----------
   Lo que gana cada clase del nivel 1 al 20 sale de la progresión del manual
   del jugador (libros/jugador.js): rasgos, elecciones y la subclase del SRD.
   Los espacios de conjuro, de las tablas de 2024. */
export const MAX_LEVEL = 20;
const FULL_SLOTS = [[2], [3], [4, 2], [4, 3], [4, 3, 2], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 2], [4, 3, 3, 3, 1], [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1, 1], [4, 3, 3, 3, 3, 1, 1, 1, 1], [4, 3, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 3, 2, 2, 1, 1]];
const HALF_SLOTS = [[2], [2], [3], [3], [4, 2], [4, 2], [4, 3], [4, 3], [4, 3, 2], [4, 3, 2], [4, 3, 3], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 1],
  [4, 3, 3, 2], [4, 3, 3, 2], [4, 3, 3, 3, 1], [4, 3, 3, 3, 1], [4, 3, 3, 3, 2], [4, 3, 3, 3, 2]];
/* Brujo: [cuántos espacios, de qué nivel] */
const PACT = [[1, 1], [2, 1], [2, 2], [2, 2], [2, 3], [2, 3], [2, 4], [2, 4], [2, 5], [2, 5], [3, 5], [3, 5], [3, 5], [3, 5], [3, 5], [3, 5], [4, 5], [4, 5], [4, 5], [4, 5]];
const HALF = ["paladin", "explorador"], PACT_CASTER = "brujo";
/* Trucos y conjuros preparados de cada nivel (2024) */
const CANTRIPS = { bardo: [2, 4, 10], clerigo: [3, 4, 10], druida: [2, 4, 10], hechicero: [4, 4, 10], brujo: [2, 4, 10], mago: [3, 4, 10] };
const PREPARED = {
  full: [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22],
  hechicero: [2, 4, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22],
  brujo: [2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15],
  half: [2, 3, 4, 5, 6, 6, 7, 7, 9, 9, 10, 10, 11, 11, 12, 12, 14, 14, 15, 15]
};
const lvIdx = lv => Math.max(1, Math.min(MAX_LEVEL, Math.trunc(+lv || 1))) - 1;

export function slotsFor(cls, level) {
  const out = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  if (!cls.caster) return out;
  const i = lvIdx(level);
  if (cls.id === PACT_CASTER) { const [n, lv] = PACT[i]; out[lv - 1] = n; return out; }
  (HALF.includes(cls.id) ? HALF_SLOTS : FULL_SLOTS)[i].forEach((n, k) => { out[k] = n; });
  return out;
}
export const maxSpellLevel = (cls, level) => { const sl = slotsFor(cls, level); return sl.reduce((m, n, i) => n ? i + 1 : m, 0); };

const PACT_ARCANA = [11, 13, 15, 17];
const atLevel = (table, level) => (table || []).reduce((n, [lv, v]) => level >= lv ? v : n, 0);

/* ---------- Elecciones ----------
   Orden divina, estilo de combate, invocaciones, linaje de la especie…:
   «options» en la clase (libros/jugador.js) y en la especie. Lo que no se
   elija a mano (opts: { idDeOpción: [ids] }) lo pone la recomendación. */
export function pickedOptions(owner, level, opts = {}, sub = false) {
  return (owner && owner.options || []).filter(o => level >= o.level && (sub || !o.sub)).map(o => {
    const n = o.pick ? (o.also && !sub ? o.pick[0][1] : atLevel(o.pick, level)) : 1;
    const list = o.list.filter(x => level >= (x[3] || 1));
    const find = ids => ids.map(id => list.find(x => x[0] === id)).filter(Boolean);
    /* Las de una en una nunca se quedan vacías; en las múltiples se respeta lo quitado */
    const own = opts[o.id] ? find(opts[o.id]) : null;
    const picks = [...new Set(own && o.multi ? own : [...(own || []), ...find(o.def)])].slice(0, n);
    return { ...o, list, n, picks };
  });
}
/* Rasgos [nivel, nombre, texto] con lo elegido puesto: una elección sola ocupa
   el sitio de su rasgo («Orden divina: Protector»); si son varias, van detrás */
function withPicks(rows, options) {
  const out = [];
  for (const [level, name, text] of rows) {
    if (!text) continue;
    const o = options.find(x => x.feature === name || x.also === name);
    if (o && !o.multi) {
      const p = o.picks[o.also === name ? 1 : 0];
      out.push(p ? { name: `${name}: ${p[1]}`, text: p[2], level } : { name, text, level });
      continue;
    }
    out.push({ name, text, level });
    if (o) out.push(...o.picks.map(p => ({ name: `${o.prefix || name}: ${p[1]}`, text: p[2], level: Math.max(level, p[3] || 1) })));
  }
  return out;
}

const progOf = cls => CLASS_PROGRESSION[cls.id];
/* Los niveles con mejora de característica (el guerrero y el pícaro tienen
   más); la del 19 es el don épico */
export const asiLevels = (cls, level) => progOf(cls).asi.filter(n => n <= level);
/* La subclase del SRD, con el nivel en que llega */
export function subclassOf(cls) {
  const { sub } = progOf(cls);
  return { name: sub.name, level: Math.min(...sub.features.map(f => f[0])), features: sub.features };
}
/* ¿Lleva la subclase del SRD, con sus rasgos? Una escrita a mano va sin ellos */
const hasSub = (cls, level, subclass) => { const sub = subclassOf(cls); return level >= sub.level && (!subclass || subclass === sub.name); };

/* Lo que elige la clase a ese nivel, con lo elegido (o recomendado) en «picks» */
export const classOptions = (cls, level, { subclass = "", opts = {} } = {}) => pickedOptions(progOf(cls), level, opts, hasSub(cls, level, subclass));

export function classFeaturesUpTo(cls, level, { subclass = "", opts = {} } = {}) {
  const prog = progOf(cls), sub = hasSub(cls, level, subclass);
  const rows = [...prog.features, ...(sub ? prog.sub.features : [])].filter(f => f[0] <= level).sort((a, b) => a[0] - b[0]);
  return withPicks(rows, classOptions(cls, level, { subclass, opts })).map(f => ({ ...f, source: "Clase" }));
}
export const speciesTraits = (sp, level = 1, opts = {}) =>
  withPicks(sp.traits.filter(t => level >= (t[2] || 1)).map(([n, t, lv = 1]) => [lv, n, t]), pickedOptions(sp, level, opts)).map(f => ({ ...f, source: "Especie" }));

/* Conjuros que se tienen siempre preparados, además de los que se eligen: de
   la clase, la subclase, lo elegido en ella y la especie */
export function fixedSpells(cls, sp, level, { subclass = "", opts = {}, feats = [], magic = {} } = {}) {
  const prog = progOf(cls), sub = hasSub(cls, level, subclass);
  const from = [prog.spells, sub && prog.sub.spells, sp && sp.spells,
    ...[...classOptions(cls, level, { subclass, opts }), ...pickedOptions(sp, level, opts)].flatMap(o => o.picks.map(p => p[4]))];
  return [...new Set([...from.flatMap(rows => rows || []).filter(([lv]) => level >= lv).flatMap(([, ids]) => ids), ...feats.flatMap(f => featSpells(f, magic))])];
}

/* Iniciado en la magia: dos trucos y un conjuro de nivel 1 de la lista de su
   clase. «magic» guarda lo elegido por dote; lo que falte o no valga, lo
   recomendado. Cualquier otra dote de origen no da conjuros */
const INITIATE = {
  "Iniciado en la magia (clérigo)": ["clerigo", ["orientacion", "llama-sagrada", "curar-heridas"]],
  "Iniciado en la magia (druida)": ["druida", ["druidismo", "garrote", "bayas-buenas"]],
  "Iniciado en la magia (mago)": ["mago", ["mano-de-mago", "rayo-de-fuego", "armadura-de-mago"]]
};
export const featSpellOptions = (feat, slot) => {
  const row = INITIATE[feat];
  return row ? SPELL_LIBRARY.filter(s => s.level === (slot < 2 ? 0 : 1) && ofClass(s, [row[0]])).sort((a, b) => a.name.localeCompare(b.name, "es")) : [];
};
export function featSpells(feat, magic = {}) {
  if (!INITIATE[feat]) return [];
  const out = [];
  INITIATE[feat][1].forEach((id, slot) => {
    const ok = x => x && !out.includes(x) && featSpellOptions(feat, slot).some(s => s.id === x);
    out.push([(magic[feat] || [])[slot], id, ...INITIATE[feat][1]].find(ok));
  });
  return out;
}

/* Trucos de más por una elección: cuántos y de la lista de quién */
const MORE_CANTRIPS = { taumaturgo: [1, "clerigo"], naturalista: [1, "druida"], bendito: [2, "clerigo"], druidico: [2, "druida"] };
const moreCantrips = (cls, level, opts) => classOptions(cls, level, { opts }).flatMap(o => o.picks).map(p => MORE_CANTRIPS[p[0]]).find(Boolean) || [0, ""];
/* Los tres cupos: trucos, preparados y, el brujo, un arcanum místico por cada
   nivel de conjuro del 6 al 9 */
function spellCaps(cls, level, opts) {
  if (!cls.caster) return { cantrips: 0, prepared: 0, arcana: 0 };
  const i = lvIdx(level), L = i + 1, t = CANTRIPS[cls.id];
  return {
    cantrips: (t ? t[0] + (L >= t[1] ? 1 : 0) + (L >= t[2] ? 1 : 0) : 0) + moreCantrips(cls, level, opts)[0],
    prepared: (PREPARED[cls.id] || PREPARED[HALF.includes(cls.id) ? "half" : "full"])[i],
    arcana: cls.id === PACT_CASTER ? PACT_ARCANA.filter(n => L >= n).length : 0
  };
}
/* Cuántos conjuros elige al crearlo */
export function spellPicks(cls, level, opts = {}) {
  const c = spellCaps(cls, level, opts);
  return c.cantrips + c.prepared + c.arcana;
}
/* ¿Cabe uno más, con los que ya hay elegidos? */
export function spellFits(cls, level, chosen, spell, opts = {}) {
  const caps = spellCaps(cls, level, opts), have = chosen.map(id => SPELL_LIBRARY.find(s => s.id === id)).filter(Boolean);
  if (spell.level === 0) return have.filter(s => s.level === 0).length < caps.cantrips;
  const arcanum = lv => cls.id === PACT_CASTER && lv > 5;
  if (arcanum(spell.level)) return !have.some(s => s.level === spell.level);
  return have.filter(s => s.level > 0 && !arcanum(s.level)).length < caps.prepared;
}

/* Los conjuros que puede elegir: los de su clase en la biblioteca (según el
   compendio), hasta el nivel de espacio que alcanza */
const CLASS_NAME = { bardo: "Bardo", brujo: "Brujo", clerigo: "Clérigo", druida: "Druida", explorador: "Explorador", hechicero: "Hechicero", mago: "Mago", paladin: "Paladín" };
const ofClass = (s, ids) => (SPELL_CLASSES.get(s.id) || []).some(c => ids.some(id => CLASS_NAME[id] === c));
export function spellOptions(cls, level, opts = {}) {
  if (!cls.caster) return [];
  const top = Math.max(maxSpellLevel(cls, level), cls.id === PACT_CASTER ? 5 + spellCaps(cls, level, opts).arcana : 0);
  /* Secretos mágicos: el bardo de nivel 10 prepara también de otras tres listas */
  const lists = cls.id === "bardo" && level >= 10 ? ["bardo", "clerigo", "druida", "mago"] : [cls.id];
  const lent = moreCantrips(cls, level, opts)[1];
  return SPELL_LIBRARY.filter(s => s.level ? s.level <= top && ofClass(s, lists) : CANTRIPS[cls.id] && ofClass(s, [cls.id]) || ofClass(s, [lent]))
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name, "es"));
}
/* Completa la lista hasta llenar los cupos: primero lo ya elegido, luego los
   recomendados de la clase y luego los demás, en el orden de «rest» (si no se
   dice, uno de cada nivel, de los más altos a los más bajos) */
const mixed = list => {
  const nth = s => list.filter(x => x.level === s.level).indexOf(s);
  return [...list].sort((a, b) => nth(a) - nth(b) || b.level - a.level);
};
export function fillSpells(cls, level, { opts = {}, keep = [], fixed = [], rest = mixed } = {}) {
  const list = spellOptions(cls, level, opts), out = [];
  for (const id of [...keep, ...(cls.spells || []), ...rest(list).map(s => s.id)]) {
    const sp = list.find(s => s.id === id);
    if (sp && !out.includes(id) && !fixed.includes(id) && spellFits(cls, level, out, sp, opts)) out.push(id);
  }
  return out;
}

/* Los conjuros elegidos, al pasar de un nivel a otro: los que ya no caben se
   quitan, y si estaban todos elegidos, los huecos nuevos se llenan con los
   recomendados. «fixed(nivel)»: los que se tienen siempre a ese nivel */
export function relevelSpells(cls, spells, from, to, { opts = {}, fixed = () => [] } = {}) {
  if (!cls.caster) return [];
  const fill = level => fillSpells(cls, level, { opts, keep: spells, fixed: fixed(level) });
  const full = spells.length > 0 && fill(from).length === spells.length;
  return full ? fill(to) : fill(to).filter(id => spells.includes(id));
}

/* Habilidades de clase a elegir, y en cuáles tiene Pericia */
export const skillPicks = (cls, level, subclass = "") =>
  cls.choose + (cls.moreSkills && level >= cls.moreSkills[0] && (!cls.moreSkills[2] || hasSub(cls, level, subclass)) ? cls.moreSkills[1] : 0);
export function expertiseOf(cls, level, skills, own) {
  const n = atLevel(cls.expertise, level);
  const can = skills.filter(k => !cls.expertiseFrom || cls.expertiseFrom.includes(k));
  return { n, can, picks: (own || can).filter(k => can.includes(k)).slice(0, n) };
}

/* La dote de origen de más del humano, y las habilidades que elige la especie
   (con las tres de Habilidoso, si es la suya) */
export const speciesFeat = (sp, feat) => sp.extraFeat ? feat || sp.extraFeat : "";
/* Las dotes de origen que lleva: la del trasfondo y la de más de la especie */
export const originFeatsOf = (sp, bg, feat) => [...new Set([bg && bg.feat, sp && speciesFeat(sp, feat)].filter(Boolean))];
export const speciesSkillPicks = (sp, feat) => (sp.extraSkills || 0) + (speciesFeat(sp, feat) === "Habilidoso" ? 3 : 0);

/* Recursos que crecen con el nivel */
const RAGE = [[1, 2], [3, 3], [6, 4], [12, 5], [17, 6]];
function resourcesFor(cls, sp, level, mod, feats) {
  const prof = profForLevel(level), once = n => level >= n ? 1 : 0;
  const rows = {
    barbaro: [["Furia", atLevel(RAGE, level)]],
    bardo: [["Inspiración bárdica", Math.max(1, mod("cha"))]],
    brujo: [["Astucia mágica", once(2)], ["Arcanum místico", PACT_ARCANA.filter(n => level >= n).length]],
    clerigo: [["Canalizar divinidad", atLevel([[2, 2], [6, 3], [18, 4]], level)], ["Intercesión divina", once(10)]],
    druida: [["Forma salvaje", atLevel([[2, 2], [6, 3], [17, 4]], level)]],
    explorador: [["Marca del cazador", atLevel([[1, 2], [5, 3], [9, 4], [13, 5], [17, 6]], level)]],
    guerrero: [["Tomar aliento", atLevel([[1, 2], [4, 3], [10, 4]], level)], ["Acción súbita", atLevel([[2, 1], [17, 2]], level)], ["Indómito", atLevel([[9, 1], [13, 2], [17, 3]], level)]],
    hechicero: [["Hechicería innata", 2], ["Puntos de hechicería", level > 1 ? level : 0]],
    mago: [["Recuperación arcana", 1]],
    monje: [["Puntos de concentración", level > 1 ? level : 0], ["Metabolismo asombroso", once(2)]],
    paladin: [["Imponer las manos", 5 * level], ["Castigo divino gratis", once(2)], ["Canalizar divinidad", atLevel([[3, 2], [11, 3]], level)]],
    picaro: [["Golpe de suerte", once(20)]]
  }[cls.id];
  return [...rows, ...(sp.uses || []).map(([name, n, lv = 1]) => [name, level < lv ? 0 : n === "prof" ? prof : n]), ...feats.filter(f => INITIATE[f]).map(f => [f, 1])]
    .filter(([, max]) => max > 0).map(([name, max]) => ({ name, uses: 0, max }));
}

/* ---------- De las elecciones a la ficha ----------
   choice: { name, classId, speciesId, bgId, level, base: { str…cha }, boost: [abil…]
             (lo que sube el trasfondo; repetida, +2), skills: [ids elegidos], expertise: [ids],
             opts: { opción: [ids] }, spells: [ids], magic: { dote: [truco, truco, conjuro] }, asi, subclass, kit, feat, alignment, color, avatarId, player } */

export const ABIL_KEYS = ["str", "dex", "con", "int", "wis", "cha"];
const ABIL_NAME = { str: "Fuerza", dex: "Destreza", con: "Constitución", int: "Inteligencia", wis: "Sabiduría", cha: "Carisma" };
const sign = n => (n >= 0 ? "+" : "") + n;
const byId = (list, id) => list.find(x => x.id === id);

/* Las mejoras del trasfondo que más le sirven a la clase: +2 y +1 */
export function bestBoost(cls, bg) {
  const order = [...new Set([...(cls ? cls.primary : []), "con", "dex", "wis", ...ABIL_KEYS])].filter(k => bg.abil.includes(k));
  return [order[0], order[0], order[1]];
}

/* Las clases que rompen el techo de 20 en el nivel 20 */
const CAPSTONE = { barbaro: ["str", "con"], monje: ["dex", "wis"] };
export function finalScores(choice) {
  const cls = byId(CLASSES, choice.classId), bg = byId(BACKGROUNDS, choice.bgId);
  const out = {};
  for (const k of ABIL_KEYS) out[k] = Number(choice.base && choice.base[k]) || 10;
  const raise = (k, max) => { if (ABIL_KEYS.includes(k) && out[k] < max) out[k] += 1; };
  for (const k of choice.boost || (bg ? bestBoost(cls, bg) : [])) raise(k, 20);
  /* Mejoras de característica: +1 y +1 (o +2 si se repite), hasta 20. Si en
     su lugar se eligió una dote («feat:agarrador», «str»), su +1 a la
     característica que permita, hasta su máximo (20, o 30 los dones). */
  for (const pair of choice.asi || []) {
    const feat = featOf((pair || [])[0]);
    if (!feat) for (const k of pair || []) raise(k, 20);
    else if (feat.max && (!feat.abil || !feat.abil.length || feat.abil.includes(pair[1]))) raise(pair[1], feat.max);
  }
  if (cls && choice.level >= 20) for (const k of CAPSTONE[cls.id] || []) out[k] = Math.max(out[k], Math.min(25, out[k] + 4));
  return out;
}

/* El lote de equipo: el elegido o, si no, el que va con su mejor característica */
export function kitOf(cls, choice, scores = finalScores(choice)) {
  if (!cls.kits) return cls.kit;
  return byId(cls.kits, choice.kit) || cls.kits.find(k => scores[k.use] >= Math.max(...cls.kits.map(x => scores[x.use])));
}

/* La CA y de qué se compone, para enseñarlo en el paso de equipo */
export function armorClass(choice) {
  const cls = byId(CLASSES, choice.classId), scores = finalScores(choice), kit = kitOf(cls, choice, scores);
  const level = lvIdx(choice.level) + 1, dex = modOf(scores.dex);
  const parts = [];
  let ac;
  if (kit.armor === "ninguna") {
    const plus = cls.unarmored || (cls.id === "hechicero" && hasSub(cls, level, choice.subclass) ? "cha" : "");
    ac = 10 + dex + (plus ? modOf(scores[plus]) : 0);
    parts.push("Sin armadura", "10 + DES" + ({ con: " + CON", wis: " + SAB", cha: " + CAR" }[plus] || ""));
  } else {
    const armor = ARMOR[kit.armor];
    ac = armor.base + (armor.dex === null ? dex : Math.min(dex, armor.dex));
    parts.push(armor.name, String(armor.base), ...(armor.dex === 0 ? [] : [armor.dex ? "+ DES (máx. 2)" : "+ DES"]));
    if (hasPick(cls, level, choice, "defensa")) { ac += 1; parts.push("+ 1 por Defensa"); }
  }
  if (kit.items.some(([n, , , eq]) => eq && n === "Escudo")) { ac += 2; parts.push("+ 2 del escudo"); }
  return { ac, parts };
}
const hasPick = (cls, level, choice, id) =>
  classOptions(cls, level, choice).some(o => o.picks.some(p => p[0] === id));

/* Velocidad que suma la clase sin armadura (monje) o sin armadura pesada */
const CLASS_SPEED = { barbaro: [[5, 10]], explorador: [[6, 10]], monje: [[2, 10], [6, 15], [10, 20], [14, 25], [18, 30]] };
/* Salvaciones que se ganan al subir */
const MORE_SAVES = { monje: [14, ABIL_KEYS], picaro: [15, ["wis", "cha"]] };
const MARTIAL_DIE = [[1, 6], [5, 8], [11, 10], [17, 12]];

export function buildCharacter(choice) {
  const cls = byId(CLASSES, choice.classId);
  const sp = byId(SPECIES, choice.speciesId);
  const bg = byId(BACKGROUNDS, choice.bgId) || BACKGROUNDS[BACKGROUNDS.length - 1];
  if (!cls || !sp) throw new Error("Falta la clase o la especie");
  const level = lvIdx(choice.level) + 1;
  const scores = finalScores(choice);
  const prof = profForLevel(level);
  const mod = k => modOf(scores[k]);
  const opts = choice.opts || {}, sub = hasSub(cls, level, choice.subclass);
  const has = id => hasPick(cls, level, choice, id);
  const lineage = Object.assign({}, ...pickedOptions(sp, level, opts).flatMap(o => o.picks.map(p => p[5] || {})));
  const affinity = classOptions(cls, level, choice).filter(o => o.id === "afinidad").map(o => o.picks[0][1].toLowerCase());

  /* Las dotes: la del trasfondo, la de más de la especie y las que se eligen
     en lugar de una mejora de característica */
  const originFeats = originFeatsOf(sp, bg, choice.feat);

  /* Nivel 1: el dado entero; cada nivel más, la media redondeada hacia arriba.
     El hechicero dracónico suma 1 por nivel (también los de antes de tenerlo) */
  const perLevel = mod("con") + (sp.hpPerLevel || 0) + (originFeats.includes("Duro") ? 2 : 0) + (cls.id === "hechicero" && sub ? 1 : 0);
  const hp = Math.max(1, cls.die + perLevel + (level - 1) * (Math.floor(cls.die / 2) + 1 + perLevel));
  const skills = [...new Set([...(choice.skills || []), ...bg.skills, ...(sp.skills || [])])];

  /* Armas: una entrada de ataque por arma distinta; en el equipo, agrupadas */
  const kit = kitOf(cls, choice, scores);
  const counts = new Map();
  for (const w of kit.weapons) counts.set(w, (counts.get(w) || 0) + 1);
  const monk = cls.id === "monje" && "1d" + atLevel(MARTIAL_DIE, level);
  const best = Math.max(mod("str"), mod("dex"));
  const attack = (w, damage, m, atk = m + prof) => ({ name: w.name, atk, damage: damage + (m ? sign(m) : ""), type: w.type, range: w.range });
  const attacks = [...counts.keys()].map(key => {
    const w = WEAPONS[key];
    /* Las armas de monje usan su dado si es mayor, y Destreza */
    if (monk) return attack(w, Number(monk.slice(2)) > Number(w.damage.slice(2)) ? monk : w.damage, best);
    const m = w.ability === "finesse" ? best : mod(w.ability);
    return attack(w, w.damage, m, m + prof + (isRanged(w) && has("tiro") ? 2 : 0));
  });
  if (monk) attacks.unshift(attack({ name: "Golpe sin armas", type: "contundente", range: "5 pies" }, monk, best));
  const armor = ARMOR[kit.armor], mastered = atLevel(cls.mastery, level);
  const items = [
    ...[...counts].map(([key, n], i) => ({ name: WEAPONS[key].name, qty: n, weight: WEAPONS[key].weight, equipped: i === 0,
      note: i < mastered ? `Maestría: ${WEAPONS[key].mastery}` : "" })),
    ...(armor.name ? [{ name: armor.name, qty: 1, weight: armor.weight, equipped: true }] : []),
    ...kit.items.map(([name, weight, qty = 1, equipped = false]) => ({ name, weight, qty, equipped }))
  ];

  const features = [
    ...classFeaturesUpTo(cls, level, { subclass: choice.subclass, opts }),
    ...speciesTraits(sp, level, opts),
    { name: bg.name, text: bg.pitch + (bg.tool ? ` Herramienta: ${bg.tool}.` : ""), source: "Trasfondo" },
    ...originFeats.map(name => ({ name, text: ORIGIN_FEATS[name], source: "Dote" })),
    ...asiLevels(cls, level).map((L, i) => {
      const pair = (choice.asi || [])[i] || [];
      const feat = featOf(pair[0]);
      if (feat) return { name: `${feat.name} (nivel ${L})`, text: feat.text + (feat.max && ABIL_NAME[pair[1]] ? ` Elegida: +1 a ${ABIL_NAME[pair[1]]}.` : ""), source: "Dote" };
      const txt = pair[0] && pair[0] === pair[1] ? `+2 a ${ABIL_NAME[pair[0]]}` : pair.filter(Boolean).map(k => `+1 a ${ABIL_NAME[k]}`).join(" y ");
      return { name: `Mejora de característica (nivel ${L})`, text: txt || "Sin repartir todavía.", source: "Dote" };
    })
  ].map(({ name, text, source }) => ({ name, text, source }));

  /* Los de la especie o la dote los puede llevar quien no lanza conjuros: con la mejor
     de Inteligencia, Sabiduría y Carisma */
  const spellIds = [...new Set([...(choice.spells || []), ...fixedSpells(cls, sp, level, { subclass: choice.subclass, opts, feats: originFeats, magic: choice.magic })])];
  const spellbook = spellIds.map(id => byId(SPELL_LIBRARY, id)).filter(Boolean).map(s => normalizeSpell({ ...s, id: uid() }));
  const [moreAt, moreSaves] = MORE_SAVES[cls.id] || [99, []];

  return {
    kind: "pc", name: (choice.name || "").trim() || "Sin nombre",
    className: cls.name, race: sp.name, background: bg.name, level,
    subclass: level >= subclassOf(cls).level ? (choice.subclass || subclassOf(cls).name) : "",
    alignment: choice.alignment || "", player: choice.player || "",
    toolProf: [...new Set([bg.tool, cls.tool].filter(Boolean))].join(", "),
    color: choice.color || cls.tone, avatarId: choice.avatarId || "",
    ...scores, proficiency: prof,
    hp, maxHp: hp, tempHp: 0, ac: armorClass(choice).ac, speed: (lineage.speed || sp.speed) + atLevel(CLASS_SPEED[cls.id], level),
    size: sp.size, vision: lineage.vision || sp.vision,
    init: originFeats.includes("Alerta") ? mod("dex") + prof : null,
    hitDice: level + "d" + cls.die, saves: level >= moreAt ? [...new Set([...cls.saves, ...moreSaves])] : cls.saves.slice(), skills,
    expertise: expertiseOf(cls, level, skills, choice.expertise).picks,
    armorTraining: [...cls.train, ...(has("protector") ? ["heavy"] : []), ...(has("guardian") ? ["medium"] : [])],
    weaponProf: has("protector") || has("guardian") ? "Sencillas y marciales" : cls.weapons,
    languages: ["Común", cls.languages].filter(Boolean).join(", "),
    resistances: [...new Set([sp.resist, lineage.resist, ...affinity].filter(Boolean))].join(", "),
    shieldOn: items.some(i => i.equipped && i.name === "Escudo"),
    attacks, items, features, resources: resourcesFor(cls, sp, level, mod, originFeats), spellbook, coins: { gp: kit.gold },
    castAbility: cls.caster || (spellbook.length ? ["int", "wis", "cha"].reduce((a, k) => scores[k] > scores[a] ? k : a, "int") : ""),
    slots: slotsFor(cls, level)
  };
}

/* ---------- Al azar ----------
   Un personaje entero en un clic: clase, especie, trasfondo, características
   repartidas con cabeza (lo que más necesita su clase primero, luego la
   Constitución), habilidades sin repetir, conjuros y un nombre que suena a
   su especie. Las sílabas son nuestras: ningún nombre sale de un libro. */
const SYLLABLES = {
  humano: { m: [["Al", "Ber", "Ro", "Gon", "Ma", "Se", "Lo", "Fer", "Tris", "Ed", "Os"], ["dric", "nal", "drigo", "zalo", "rtín", "bas", "renzo", "nando", "tán", "mund", "valdo"]],
    f: [["El", "Ji", "Ur", "Bea", "Ma", "Al", "Le", "Ro", "Ca", "Is", "Ma"], ["vira", "mena", "raca", "triz", "falda", "dara", "onor", "sana", "talina", "olda", "tilde"]],
    s: ["de Valdorn", "Pedrafría", "Hojarasca", "del Molino", "Altozano", "Cuervoalto", "Manoabierta", "Robledo"] },
  elfo: { m: [["Ae", "Thal", "Syl", "Lae", "Ery", "Fae", "Ilm", "Var"], ["lar", "ion", "van", "ris", "dan", "lith", "aril", "endor"]],
    f: [["Ae", "Lia", "Syl", "Nae", "Ili", "Eli", "Shan", "Thia"], ["lyn", "rel", "via", "riel", "wen", "lara", "dra", "nis"]],
    s: ["Hojaluna", "Brisaplata", "Rocío Estelar", "Ramaserena", "Velasombra"] },
  enano: { m: [["Thor", "Bar", "Dur", "Grim", "Bal", "Ror", "Kil", "Dain"], ["in", "rik", "gan", "nar", "dur", "gar", "bek", "ok"]],
    f: [["Hil", "Dis", "Bru", "Gun", "Ama", "Vis", "Tor", "Eld"], ["da", "ra", "nhild", "loda", "ber", "tra", "gret", "ja"]],
    s: ["Yunquehondo", "Barbadehierro", "Martillogrís", "Piedraforja", "Hachaferrea"] },
  mediano: { m: [["Mi", "Pe", "Ro", "Wel", "Cor", "Mer", "Fin", "Os"], ["lo", "rrin", "sco", "by", "rin", "ric", "nan", "bert"]],
    f: [["Ro", "Li", "Ver", "Ca", "Ma", "Pe", "Bel", "Ki"], ["sie", "dda", "na", "llie", "rigold", "onia", "la", "ra"]],
    s: ["Buenbarril", "Colinaverde", "Pieligero", "Tejadilla", "Altosauce"] },
  draconido: { m: [["Ar", "Kri", "Ba", "Ghe", "Med", "Na", "Tor", "Dor"], ["jhan", "v", "lasar", "sh", "rash", "dar", "inn", "nax"]],
    f: [["Ak", "Bi", "Da", "Far", "Ha", "Kava", "Sora", "Thav"], ["ra", "ri", "ar", "ideh", "vilar", "rith", "na", "a"]],
    s: ["del Clan Escamarroja", "Alarrota", "Hijo del Volcán", "Garra de Bronce"] },
  gnomo: { m: [["Fiz", "Bim", "Nim", "Tock", "Wiz", "Gim", "Bod", "Zook"], ["ble", "wick", "pip", "ket", "zel", "ble", "dyn", "o"]],
    f: [["Bree", "Nis", "Ella", "Lilli", "Roy", "Tana", "Zan", "Ori"], ["na", "sa", "wyn", "pip", "ana", "bel", "na", "ka"]],
    s: ["Engranaje", "Chispatuerca", "Muelleloco", "Relojerillo"] },
  semiorco: { m: [["Grul", "Dench", "Hen", "Kru", "Shum", "Thok", "Ush", "Mok"], ["sh", "", "k", "sk", "p", "ar", "dra", "gar"]],
    f: [["Baga", "Emen", "Engo", "Myev", "Ovak", "Sutha", "Volen", "Yev"], ["", "", "ng", "", "", "", "", "elda"]],
    s: ["Rompehuesos", "Colmillo Roto", "el Paciente", "Puñohondo"] },
  tiefling: { m: [["Ak", "Dam", "Ek", "Kai", "Le", "Mor", "Ska", "Za"], ["menos", "akos", "emon", "ron", "ucis", "thos", "mos", "ruel"]],
    f: [["Ak", "Bry", "Kal", "Ne", "Or", "Ri", "Ma", "Ve"], ["ta", "seis", "lista", "mia", "ianna", "eta", "kara", "xa"]],
    s: ["Esperanza", "Ruina", "Ceniza", "Canción", "Penitencia", "Promesa"] }
};
SYLLABLES.goliat = { m: [["Au", "Ea", "Gae", "Ka", "Lo", "Pa", "Tha", "Vau"], ["kan", "glath", "ane", "vak", "kath", "al", "lai", "nan"]],
  f: [["Gau", "Il", "Ke", "Ma", "Na", "Or", "Pa", "Vau"], ["thak", "ikan", "thra", "liga", "lla", "ilka", "aavi", "nea"]],
  s: ["Escalacumbres", "Piedrafirme", "Lanzarrocas", "Hijo del Trueno", "Pasolargo"] };
SYLLABLES.orco = { m: SYLLABLES.semiorco.m, f: SYLLABLES.semiorco.f, s: [...SYLLABLES.semiorco.s, "Hachasangre", "Ojoferoz"] };
SYLLABLES.semielfo = { m: [SYLLABLES.humano.m[0], SYLLABLES.elfo.m[1]], f: [SYLLABLES.elfo.f[0], SYLLABLES.humano.f[1]], s: [...SYLLABLES.humano.s, ...SYLLABLES.elfo.s] };

const pickOne = (R, list) => list[Math.floor(R() * list.length)];
function sample(R, list, n) {
  const pool = [...list], out = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(R() * pool.length), 1)[0]);
  return out;
}

export function randomName(speciesId, R = Math.random) {
  const t = SYLLABLES[speciesId] || SYLLABLES.humano;
  const g = R() < 0.5 ? t.m : t.f;
  const first = pickOne(R, g[0]) + pickOne(R, g[1]);
  return R() < 0.6 ? `${first} ${pickOne(R, t.s)}` : first;
}

/* Devuelve lo mismo que elegiría alguien en el creador, paso por paso. Con
   «fixed» se respeta lo ya elegido (clase, especie, trasfondo o nivel) y se
   completa el resto: así crea el botón rápido de la portada del creador */
export function randomChoice(R = Math.random, fixed = {}) {
  const cls = byId(CLASSES, fixed.classId) || pickOne(R, CLASSES);
  const sp = byId(SPECIES, fixed.speciesId) || pickOne(R, SPECIES);
  const level = lvIdx(fixed.level) + 1;
  const spSkills = sp.skills || [];
  /* La especie primero: si solo puede entre unas pocas, que la clase no se las quite */
  const extraSkills = sample(R, (sp.skillFrom || ALL_SKILLS).filter(k => !spSkills.includes(k)), speciesSkillPicks(sp));
  const classSkills = sample(R, cls.from.filter(k => !spSkills.includes(k) && !extraSkills.includes(k)), skillPicks(cls, level));
  /* Primero lo que pide la clase, luego aguantar, luego el resto al azar */
  const order = [...new Set([...cls.primary, "con", ...sample(R, ABIL_KEYS, ABIL_KEYS.length)])];
  const assign = Object.fromEntries(order.map((k, i) => [k, i]));
  const base = Object.fromEntries(ABIL_KEYS.map(k => [k, STANDARD_ARRAY[assign[k]]]));
  const bg = byId(BACKGROUNDS, fixed.bgId) || (R() < 0.85 ? pickOne(R, BACKGROUNDS.filter(b => b.id !== "propio")) : byId(BACKGROUNDS, "propio"));
  const owned = [...classSkills, ...extraSkills, ...spSkills];
  const repeats = bg.skills.filter(k => owned.includes(k)).length;
  const bgSkills = sample(R, ALL_SKILLS.filter(k => !owned.includes(k) && !bg.skills.includes(k)), (bg.free || 0) + repeats);
  /* Los linajes, a suertes; las elecciones de clase, las recomendadas */
  const opts = Object.fromEntries((sp.options || []).map(o => [o.id, [pickOne(R, o.list)[0]]]));
  const spells = fillSpells(cls, level, { opts, fixed: fixedSpells(cls, sp, level, { opts, feats: originFeatsOf(sp, bg) }), rest: l => sample(R, l, l.length) });
  const name = randomName(sp.id, R);
  const alignment = pickOne(R, ALIGNMENTS);
  const same = { classId: cls.id, speciesId: sp.id, bgId: bg.id, level, opts, spells, name, alignment, color: cls.tone };
  return {
    choice: { ...same, base, skills: [...classSkills, ...bgSkills, ...extraSkills], avatarId: "", player: "" },
    state: { ...same, classSkills, extraSkills, method: "estandar", assign, bgSkills, spellsFor: cls.id }
  };
}

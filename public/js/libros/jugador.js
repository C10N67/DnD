/* Manual del jugador: una sección por clase (rasgos básicos, progresión del 1
   al 20, cada rasgo explicado y su subclase del SRD), más especies y
   trasfondos. Reglas del System Reference Document 5.1 y 5.2 de Wizards of
   the Coast (CC-BY 4.0), resumidas para Mesa. Las subclases que no están en
   el SRD solo se nombran: su texto está en el manual de cada mesa. */

const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const table = (head, rows) => `<table class="tome-table"><thead><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
const PROF = n => "+" + (Math.ceil(n / 4) + 1);

/* Cada rasgo: [nivel, nombre, texto]. Sin texto, es uno anterior que mejora o
   se repite: sale en la progresión y no se vuelve a explicar. «options»: las
   elecciones de la clase. «pick», cuántas a cada nivel ([[nivel, total]…];
   una, si falta); «def», las recomendadas por orden; «list», [id, nombre,
   texto, nivel mínimo, conjuros]. «spells»: siempre preparados, [nivel, ids]. */
function klass({ id, name, intro, die, primary, saves, armor, weapons, tools = "Ninguna", skills, equipment, asi = [4, 8, 12, 16, 19], features, options = [], spells = [], sub, others }) {
  const hp = Math.floor(die / 2) + 1;
  const gains = lv => [...features, ...sub.features].filter(f => f[0] === lv).map(f => f[1])
    .concat(asi.includes(lv) ? [lv === 19 ? "Don épico" : "Mejora de característica"] : []);
  const list = o => o.list.map(([, n, txt, min]) => `<h4>${esc(o.prefix || o.feature)}: ${esc(n)}${min ? ` <small>(nivel ${min})</small>` : ""}</h4><p>${txt}</p>`).join("");
  const choices = n => options.filter(o => o.feature === n).map(list).join("");
  const entries = [
    { id: id + "-base", title: "Rasgos básicos", html: table(["", ""], [
      ["Dado de golpe", `d${die} por nivel`], ["Puntos de golpe a nivel 1", `${die} + modificador de Constitución`],
      ["En niveles siguientes", `1d${die} (o ${hp}) + modificador de Constitución`], ["Característica principal", primary],
      ["Salvaciones", saves], ["Armaduras", armor], ["Armas", weapons], ["Herramientas", tools], ["Habilidades", skills], ["Equipo inicial", equipment]]) },
    { id: id + "-niveles", title: "Progresión", html: table(["Nivel", "Comp.", "Rasgos"],
      Array.from({ length: 20 }, (_, i) => [String(i + 1), PROF(i + 1), gains(i + 1).map(n => `<span>${n}</span>`).join(", ") || "—"])) },
    ...features.filter(f => f[2]).map(([lv, n, txt], i) => ({ id: `${id}-f${i}`, title: n, html: `<p><small>Nivel ${lv}</small></p><p>${txt}</p>${choices(n)}` })),
    { id: id + "-sub", title: `Subclase del SRD: ${sub.name}`, html: `<p>${sub.intro}</p>` + sub.features.map(([lv, n, txt]) => `<h4>${esc(n)} <small>(nivel ${lv})</small></h4><p>${txt}</p>${choices(n)}`).join("") },
    { id: id + "-otras", title: "Otras subclases", html: `<p>Los manuales oficiales traen más caminos; sus reglas no son de libre uso y no se reproducen aquí, pero sirven de guía para elegir:</p><ul>${others.map(([n, d]) => `<li><b>${esc(n)}</b>: ${d}</li>`).join("")}</ul>` }
  ];
  /* raw: los datos tal cual, para que el creador sepa qué gana cada nivel */
  return { id, title: name, intro: `<p>${intro}</p>`, entries, raw: { id, die, asi, features, options, spells, sub, others } };
}

/* Los estilos de combate del SRD: los eligen el guerrero, el paladín y el explorador */
const ESTILOS = [
  ["defensa", "Defensa", "+1 a la CA mientras llevas armadura ligera, media o pesada (ya está sumado)."],
  ["tiro", "Tiro con arco", "+2 a las tiradas de ataque con armas a distancia (ya está sumado)."],
  ["armas-grandes", "Combate con armas grandes", "Al tirar el daño de un arma cuerpo a cuerpo que empuñas con las dos manos (a dos manos o versátil), cada 1 o 2 cuenta como un 3."],
  ["dos-armas", "Combate con dos armas", "Sumas tu modificador de característica al daño del ataque adicional que haces con un arma ligera."]
];

const BARBARO = klass({ id: "barbaro", name: "Bárbaro", die: 12, primary: "Fuerza", saves: "Fuerza y Constitución",
  intro: "Un guerrero feroz de tierras salvajes que entra en furia para combatir: aguanta castigo como nadie y golpea con todo.",
  armor: "Ligeras, intermedias y escudos", weapons: "Sencillas y marciales", skills: "Dos entre Atletismo, Intimidación, Naturaleza, Percepción, Supervivencia y Trato con animales",
  equipment: "Gran hacha, cuatro hachas de mano, paquete de explorador y 15 po; o 75 po",
  features: [
    [1, "Furia", "Acción adicional, sin armadura pesada: resistencia al daño contundente, cortante y perforante, ventaja en pruebas y salvaciones de Fuerza y daño extra en los ataques con Fuerza (+2; +3 a nivel 9 y +4 a nivel 16). No puedes lanzar conjuros ni concentrarte. Dura hasta el final de tu siguiente turno y se alarga cada turno si atacas a un enemigo, le obligas a hacer una salvación o gastas una acción adicional; como mucho, 10 minutos. Recuperas un uso con un descanso corto y todos con uno largo."],
    [1, "Defensa sin armadura", "Sin armadura, tu CA es 10 + Destreza + Constitución. Puedes llevar escudo."],
    [1, "Maestría con armas", "Usas la propiedad de maestría de dos tipos de armas cuerpo a cuerpo sencillas o marciales (tres a nivel 4 y cuatro a nivel 10). Tras un descanso largo puedes cambiar uno."],
    [2, "Sentir el peligro", "Ventaja en las salvaciones de Destreza, salvo que estés incapacitado."],
    [2, "Ataque temerario", "En tu primera tirada de ataque del turno puedes atacar sin pensar en tu defensa: ventaja en los ataques con Fuerza hasta el principio de tu siguiente turno, pero los ataques contra ti también la tienen."],
    [3, "Conocimiento primigenio", "Ganas competencia en otra habilidad de la lista del bárbaro. En furia, puedes hacer con Fuerza las pruebas de Acrobacias, Intimidación, Percepción, Sigilo y Supervivencia."],
    [5, "Ataque adicional", "Atacas dos veces en lugar de una cuando haces la acción de Atacar en tu turno."],
    [5, "Movimiento rápido", "+10 pies de velocidad mientras no lleves armadura pesada (ya está sumado)."],
    [7, "Instinto salvaje", "Ventaja en las tiradas de iniciativa."],
    [7, "Salto instintivo", "Como parte de la acción adicional de entrar en furia, te mueves hasta la mitad de tu velocidad."],
    [9, "Golpe brutal", "Si usas Ataque temerario, puedes renunciar a la ventaja en un ataque con Fuerza que no tenga desventaja: si acierta, 1d10 de daño adicional (2d10 a nivel 17) y un efecto. Golpe enérgico: lo empujas 15 pies y puedes moverte hacia él hasta la mitad de tu velocidad sin ataques de oportunidad. Golpe ralentizador: su velocidad baja 15 pies hasta el principio de tu siguiente turno."],
    [11, "Furia implacable", "Si caes a 0 puntos de golpe en furia y no mueres, haz una salvación de Constitución CD 10: si la superas, te quedas con el doble de tu nivel de bárbaro. La CD sube 5 cada vez y vuelve a 10 con un descanso corto o largo."],
    [13, "Golpe brutal mejorado", "Dos efectos más para Golpe brutal. Golpe abrumador: desventaja en su siguiente salvación y no puede hacer ataques de oportunidad hasta el principio de tu siguiente turno. Golpe desgarrador: el siguiente ataque de otra criatura contra el objetivo antes de tu siguiente turno tiene +5. A nivel 17, el daño adicional es 2d10 y aplicas dos efectos distintos a la vez."],
    [15, "Furia persistente", "Al tirar iniciativa puedes recuperar todos los usos de Furia (una vez por descanso largo). Tu furia dura 10 minutos sin tener que alargarla; solo acaba antes si quedas inconsciente o te pones armadura pesada."],
    [17, "Golpe brutal mejorado"],
    [18, "Poderío indómito", "Si el total de una prueba o salvación de Fuerza es menor que tu puntuación de Fuerza, usas la puntuación."],
    [20, "Campeón primordial", "Tu Fuerza y tu Constitución suben 4, hasta un máximo de 25 (ya está sumado)."]
  ],
  sub: { name: "Senda del berserker", intro: "La furia como fuerza ciega que arrasa con todo.", features: [
    [3, "Frenesí", "Si usas Ataque temerario en furia, el primer objetivo al que aciertes en tu turno con un ataque de Fuerza recibe tantos d6 de daño adicional como tu bonificador de daño por Furia."],
    [6, "Furia irracional", "En furia eres inmune a quedar encantado o asustado; si ya lo estabas al entrar en furia, el estado termina."],
    [10, "Represalia", "Cuando una criatura a 5 pies te hace daño, puedes usar tu reacción para hacerle un ataque cuerpo a cuerpo."],
    [14, "Presencia intimidante", "Acción adicional: las criaturas que elijas a 30 pies hacen una salvación de Sabiduría (CD 8 + Fuerza + competencia) o quedan asustadas 1 minuto; repiten al final de cada turno. Una vez por descanso largo, o gastando un uso de Furia."]] },
  others: [["Senda del guerrero totémico", "espíritus animales que dan resistencia, velocidad o percepción"], ["Senda del heraldo de la tormenta", "un aura de tormenta, desierto o tundra"], ["Senda del celota", "furia sagrada que no deja morir"], ["Senda del corazón salvaje", "la versión 2024 del guerrero totémico"], ["Senda del árbol del mundo", "raíces que mueven a aliados y enemigos (2024)"]] });

const BARDO = klass({ id: "bardo", name: "Bardo", die: 8, primary: "Carisma", saves: "Destreza y Carisma",
  intro: "Un artista cuya música y palabras tienen magia: inspira a sus aliados, confunde a sus enemigos y sabe un poco de todo.",
  armor: "Ligeras", weapons: "Sencillas", tools: "Tres instrumentos musicales", skills: "Tres cualesquiera",
  equipment: "Armadura de cuero, dos dagas, un instrumento musical, paquete de artista y 19 po; o 90 po",
  features: [
    [1, "Inspiración bárdica", "Acción adicional: una criatura a 60 pies que te vea u oiga gana tu dado de inspiración (d6; d8 a nivel 5, d10 a nivel 10 y d12 a nivel 15). Durante la siguiente hora, cuando falle una prueba con d20 puede tirarlo y sumarlo. Tantos usos como tu modificador de Carisma (mínimo uno); vuelven con un descanso largo."],
    [1, "Lanzamiento de conjuros", "Usas el Carisma. Preparas conjuros de la lista del bardo y puedes cambiar uno cada vez que subes de nivel; un instrumento musical te sirve de canalizador."],
    [2, "Aprendiz de mucho", "Sumas la mitad de tu competencia (redondeando hacia abajo) a las pruebas con habilidades en las que no eres competente."],
    [2, "Pericia", "Doble competencia en dos habilidades en las que seas competente, y en otras dos a nivel 9."],
    [5, "Fuente de inspiración", "Recuperas todos los usos de Inspiración bárdica con un descanso corto o largo, y puedes gastar un espacio de conjuro (sin acción) para recuperar uno."],
    [7, "Contraencantamiento", "Cuando tú o una criatura a 30 pies falláis una salvación contra quedar encantado o asustado, puedes usar tu reacción para que se repita con ventaja."],
    [9, "Pericia"],
    [10, "Secretos mágicos", "Cada vez que prepares conjuros nuevos al subir de nivel, o cambies uno, puedes elegirlos de las listas de bardo, clérigo, druida y mago; cuentan como conjuros de bardo."],
    [18, "Inspiración superior", "Al tirar iniciativa, si tienes menos de dos usos de Inspiración bárdica, recuperas hasta tener dos."],
    [20, "Palabras de creación", "Tienes siempre preparados Palabra de poder: curar y Palabra de poder: matar. Al lanzar uno, puedes elegir una segunda criatura a 10 pies de la primera."]
  ],
  sub: { name: "Colegio del conocimiento", intro: "Bardos eruditos que coleccionan saberes y desmontan a sus rivales con palabras.", features: [
    [3, "Competencias adicionales", "Competencia en tres habilidades más a tu elección."],
    [3, "Palabras cortantes", "Cuando una criatura a 60 pies tira daño o supera una prueba de característica o un ataque, puedes usar tu reacción y un uso de Inspiración bárdica para restar el dado a su tirada."],
    [6, "Descubrimientos mágicos", "Aprendes dos conjuros de las listas de clérigo, druida o mago (trucos o de un nivel del que tengas espacios). Los tienes siempre preparados y puedes cambiar uno al subir de nivel."],
    [14, "Habilidad sin parangón", "Cuando fallas una prueba de característica o un ataque, puedes gastar un uso de Inspiración bárdica y sumar el dado. Si aun así fallas, el uso no se gasta."]] },
  others: [["Colegio del valor", "bardos que combaten en primera fila"], ["Colegio del glamour", "magia feérica que hechiza al público"], ["Colegio de las espadas", "acróbatas que florean con el arma"], ["Colegio de los susurros", "espías que siembran el miedo"], ["Colegio de la danza", "bardos que pelean bailando (2024)"]] });

const CLERIGO = klass({ id: "clerigo", name: "Clérigo", die: 8, primary: "Sabiduría", saves: "Sabiduría y Carisma",
  intro: "Intermediario entre los dioses y el mundo: cura, protege y castiga con el poder de su fe.",
  armor: "Ligeras, intermedias y escudos", weapons: "Sencillas", skills: "Dos entre Historia, Medicina, Perspicacia, Persuasión y Religión",
  equipment: "Camisa de malla, escudo, maza, símbolo sagrado, paquete de sacerdote y 7 po; o 110 po",
  features: [
    [1, "Lanzamiento de conjuros", "Usas la Sabiduría. Preparas conjuros de la lista del clérigo y puedes cambiarlos tras cada descanso largo; tu símbolo sagrado te sirve de canalizador."],
    [1, "Orden divina", "Eliges una función sagrada: Protector (armas marciales y armaduras pesadas) o Taumaturgo (un truco más y un bonificador en Arcanos y Religión)."],
    [2, "Canalizar divinidad", "Chispa divina: acción de magia, 1d8 + Sabiduría a una criatura a 30 pies (2d8 a nivel 7, 3d8 a nivel 13 y 4d8 a nivel 18): la cura, o le hace ese daño necrótico o radiante (salvación de Constitución, mitad). Expulsar muertos vivientes: acción de magia, los que elijas a 30 pies hacen una salvación de Sabiduría o quedan asustados e incapacitados 1 minuto y huyen; acaba si reciben daño. Recuperas un uso con un descanso corto y todos con uno largo."],
    [5, "Abrasar muertos vivientes", "Al expulsar muertos vivientes, los que fallan la salvación reciben además tantos d8 de daño radiante como tu modificador de Sabiduría (mínimo uno). Ese daño no corta el efecto."],
    [7, "Golpes benditos", "Eliges una opción: Golpe divino (daño extra con tus armas) o Lanzamiento potente (más daño con tus trucos)."],
    [10, "Intercesión divina", "Acción de magia, una vez por descanso largo: lanzas cualquier conjuro de clérigo de nivel 5 o menos que no sea una reacción, sin gastar espacio ni materiales."],
    [14, "Golpes benditos mejorados", "Tu opción mejora. Golpe divino: el daño adicional pasa a 2d8. Lanzamiento potente: cuando un truco de clérigo hace daño, tú u otra criatura a 60 pies ganáis el doble de tu modificador de Sabiduría en puntos de golpe temporales."],
    [20, "Intercesión divina mayor", "Con Intercesión divina puedes elegir Deseo; si lo haces, no puedes volver a usarla hasta terminar 2d4 descansos largos."]
  ],
  options: [
    { id: "orden", level: 1, feature: "Orden divina", def: ["protector"], list: [
      ["protector", "Protector", "Competencia con armas marciales y entrenamiento con armaduras pesadas."],
      ["taumaturgo", "Taumaturgo", "Un truco de clérigo más, y sumas tu modificador de Sabiduría (mínimo +1) a las pruebas de Arcanos y Religión."]] },
    { id: "golpes", level: 7, feature: "Golpes benditos", def: ["golpe"], list: [
      ["golpe", "Golpe divino", "Una vez en cada uno de tus turnos, cuando aciertas con un arma, 1d8 de daño necrótico o radiante adicional (2d8 a nivel 14)."],
      ["potente", "Lanzamiento potente", "Sumas tu modificador de Sabiduría al daño de tus trucos de clérigo."]] }
  ],
  sub: { name: "Dominio de la vida", intro: "El dios de la vida y la sanación: el clérigo curandero por excelencia.", spells: [[3, ["ayuda", "bendecir", "curar-heridas", "restablecimiento-menor"]], [5, ["palabra-curativa-en-masa", "revivificar"]], [7, ["aura-de-vida", "custodia-contra-la-muerte"]], [9, ["restablecimiento-mayor", "curar-heridas-en-masa"]]], features: [
    [3, "Discípulo de la vida", "Cuando un conjuro que lanzas con un espacio cura a una criatura, esta recupera además 2 + el nivel del espacio."],
    [3, "Conjuros del dominio de la vida", "Siempre preparados. Nivel 3: Auxilio, Bendición, Curar heridas y Restablecimiento menor. Nivel 5: Palabra de curación en masa y Revivir. Nivel 7: Aura de vida y Guarda contra la muerte. Nivel 9: Curar heridas en masa y Restablecimiento mayor."],
    [3, "Preservar vida", "Canalizar divinidad, acción de magia: repartes cinco veces tu nivel de clérigo en puntos de golpe entre criaturas ensangrentadas a 30 pies (tú incluido), sin pasar de la mitad de su máximo."],
    [6, "Sanador bendito", "Cuando curas a otra criatura con un conjuro lanzado con un espacio, tú recuperas 2 + el nivel del espacio."],
    [17, "Sanación suprema", "Al curar con un conjuro o con Canalizar divinidad, no tiras los dados: usas el máximo de cada uno."]] },
  others: [["Dominio de la guerra", "el clérigo combatiente"], ["Dominio de la luz", "fuego y luz contra la oscuridad"], ["Dominio del engaño", "ilusiones y duplicados"], ["Dominio del saber", "conocimiento y lectura de mentes"], ["Dominio de la naturaleza", "plantas y bestias"], ["Dominio de la tempestad", "trueno y relámpago"]] });

const DRUIDA = klass({ id: "druida", name: "Druida", die: 8, primary: "Sabiduría", saves: "Inteligencia y Sabiduría",
  intro: "Sacerdote de la naturaleza que cambia de forma, habla con las bestias y desata el poder de la tormenta y la tierra.",
  armor: "Ligeras y escudos", weapons: "Sencillas", tools: "Útiles de herborista", skills: "Dos entre Arcanos, Medicina, Naturaleza, Percepción, Perspicacia, Religión, Supervivencia y Trato con animales",
  equipment: "Armadura de cuero, escudo, hoz, canalizador druídico (bastón), paquete de explorador, útiles de herborista y 9 po; o 50 po",
  features: [
    [1, "Druídico", "Conoces el idioma secreto de los druidas, con el que dejas mensajes ocultos, y tienes siempre preparado Hablar con los animales."],
    [1, "Lanzamiento de conjuros", "Usas la Sabiduría. Preparas conjuros de la lista del druida y puedes cambiarlos tras cada descanso largo; un canalizador druídico te sirve de foco."],
    [1, "Orden primigenia", "Eliges una función sagrada: Guardián (armas marciales y armaduras intermedias) o Naturalista (un truco más y un bonificador en Arcanos y Naturaleza)."],
    [2, "Compañero salvaje", "Con una acción de magia gastas un espacio de conjuro o un uso de Forma salvaje para lanzar Encontrar familiar sin materiales; el familiar es feérico y desaparece tras un descanso largo."],
    [2, "Forma salvaje", "Acción adicional: te transformas en una bestia que conozcas durante la mitad de tu nivel en horas y ganas tu nivel de druida en puntos de golpe temporales; conservas tus puntos de golpe, tu mente y tus competencias. Conoces 4 formas de VD 1/4 sin volar; a nivel 4, 6 de VD 1/2; a nivel 8, 8 de VD 1 y ya pueden volar. Recuperas un uso con un descanso corto y todos con uno largo."],
    [5, "Resurgimiento salvaje", "Una vez por turno, si no te quedan usos de Forma salvaje, puedes gastar un espacio de conjuro para recuperar uno. También puedes gastar un uso para ganar un espacio de nivel 1, una vez por descanso largo."],
    [7, "Furia elemental", "Eliges una opción: Golpe primordial (daño elemental extra al atacar) o Lanzamiento potente (más daño con tus trucos)."],
    [15, "Furia elemental mejorada", "Tu opción mejora. Golpe primordial: el daño adicional pasa a 2d8. Lanzamiento potente: tus trucos de druida con alcance de 10 pies o más llegan 300 pies más lejos."],
    [18, "Conjurar como bestia", "Puedes lanzar conjuros en Forma salvaje, salvo los que tengan un material con coste o que se consuma."],
    [20, "Archidruida", "Al tirar iniciativa sin usos de Forma salvaje, recuperas uno. Una vez por descanso largo, conviertes usos en un solo espacio de conjuro (cada uno aporta 2 niveles). Y envejeces un año por cada diez."]
  ],
  options: [
    { id: "orden", level: 1, feature: "Orden primigenia", def: ["naturalista"], list: [
      ["naturalista", "Naturalista", "Un truco de druida más, y sumas tu modificador de Sabiduría (mínimo +1) a las pruebas de Arcanos y Naturaleza."],
      ["guardian", "Guardián", "Competencia con armas marciales y entrenamiento con armaduras intermedias."]] },
    { id: "furia", level: 7, feature: "Furia elemental", def: ["potente"], list: [
      ["potente", "Lanzamiento potente", "Sumas tu modificador de Sabiduría al daño de tus trucos de druida."],
      ["golpe", "Golpe primordial", "Una vez en cada uno de tus turnos, cuando aciertas con un arma o con un ataque de Forma salvaje, 1d8 de daño de frío, fuego, relámpago o trueno adicional (2d8 a nivel 15)."]] },
    { id: "terreno", level: 3, feature: "Conjuros del círculo de la tierra", sub: true, def: ["templado"], list: [
      ["arido", "Terreno árido", "Siempre preparados. Nivel 3: Contorno borroso, Descarga de fuego y Manos ardientes. Nivel 5: Bola de fuego. Nivel 7: Marchitar. Nivel 9: Muro de piedra. Puedes cambiar de terreno tras un descanso largo.", 3, [[3, ["desenfocar", "rayo-de-fuego", "manos-ardientes"]], [5, ["bola-de-fuego"]], [7, ["marchitar"]], [9, ["muro-de-piedra"]]]],
      ["polar", "Terreno polar", "Siempre preparados. Nivel 3: Inmovilizar persona, Nube de oscurecimiento y Rayo de escarcha. Nivel 5: Tormenta de aguanieve. Nivel 7: Tormenta de hielo. Nivel 9: Cono de frío. Puedes cambiar de terreno tras un descanso largo.", 3, [[3, ["nube-de-niebla", "inmovilizar-persona", "rayo-de-escarcha"]], [5, ["tormenta-de-aguanieve"]], [7, ["tormenta-de-hielo"]], [9, ["cono-de-frio"]]]],
      ["templado", "Terreno templado", "Siempre preparados. Nivel 3: Agarre electrizante, Dormir y Paso brumoso. Nivel 5: Relámpago. Nivel 7: Libertad de movimiento. Nivel 9: Paso arbóreo. Puedes cambiar de terreno tras un descanso largo.", 3, [[3, ["paso-brumoso", "agarre-electrizante", "dormir"]], [5, ["relampago"]], [7, ["libertad-de-movimiento"]], [9, ["zancada-arborea"]]]],
      ["tropical", "Terreno tropical", "Siempre preparados. Nivel 3: Rayo nauseabundo, Salpicadura ácida y Telaraña. Nivel 5: Nube apestosa. Nivel 7: Polimorfar. Nivel 9: Plaga de insectos. Puedes cambiar de terreno tras un descanso largo.", 3, [[3, ["salpicadura-acida", "rayo-nauseabundo", "telarana"]], [5, ["nube-apestosa"]], [7, ["polimorfar"]], [9, ["plaga-de-insectos"]]]]] }
  ],
  spells: [[1, ["hablar-con-los-animales"]]],
  sub: { name: "Círculo de la tierra", intro: "Guardianes del saber antiguo ligados a un tipo de terreno.", features: [
    [3, "Ayuda de la tierra", "Acción de magia, gastas un uso de Forma salvaje: en una esfera de 10 pies de radio a 60 pies, las criaturas que elijas hacen una salvación de Constitución (2d6 necrótico, mitad si la superan) y una que elijas recupera 2d6. Pasa a 3d6 a nivel 10 y a 4d6 a nivel 14."],
    [3, "Conjuros del círculo de la tierra", "Tras un descanso largo eliges un terreno (árido, polar, templado o tropical) y tienes siempre preparados sus conjuros."],
    [6, "Recuperación natural", "Una vez por descanso largo lanzas sin espacio un conjuro de tu círculo. Y también una vez, tras un descanso corto, recuperas espacios que sumen hasta la mitad de tu nivel (redondeando hacia arriba), ninguno de nivel 6 o más."],
    [10, "Protección de la naturaleza", "Eres inmune a quedar envenenado y resistes un daño según tu terreno: fuego (árido), frío (polar), relámpago (templado) o veneno (tropical)."],
    [14, "Santuario de la naturaleza", "Acción de magia, gastas un uso de Forma salvaje: un cubo de 15 pies de árboles espectrales a 120 pies durante 1 minuto. Tú y tus aliados tenéis cobertura media dentro, y ellos tu resistencia de Protección de la naturaleza. Lo mueves 60 pies con una acción adicional."]] },
  others: [["Círculo de la luna", "druidas que combaten transformados"], ["Círculo de las estrellas", "constelaciones que guían su magia"], ["Círculo de las esporas", "hongos y muerte"], ["Círculo del mar", "olas y tormentas (2024)"]] });

const GUERRERO = klass({ id: "guerrero", name: "Guerrero", die: 10, primary: "Fuerza o Destreza", saves: "Fuerza y Constitución", asi: [4, 6, 8, 12, 14, 16, 19],
  intro: "Maestro de todas las armas y armaduras: aguanta, golpea más veces que nadie y nunca se rinde.",
  armor: "Todas y escudos", weapons: "Sencillas y marciales", skills: "Dos entre Acrobacias, Atletismo, Historia, Intimidación, Percepción, Perspicacia, Persuasión, Supervivencia y Trato con animales",
  equipment: "Cota de malla, espadón, mangual, ocho jabalinas, paquete de mazmorreo y 4 po; o cuero tachonado, cimitarra, espada corta, arco largo, 20 flechas, aljaba, paquete de mazmorreo y 11 po; o 155 po",
  features: [
    [1, "Estilo de combate", "Eliges una dote de estilo de combate. Al subir de nivel puedes cambiarla por otra."],
    [1, "Tomar aliento", "Acción adicional: recuperas 1d10 + tu nivel de guerrero. Dos usos (tres a nivel 4 y cuatro a nivel 10); vuelve uno con un descanso corto y todos con uno largo."],
    [1, "Maestría con armas", "Usas la propiedad de maestría de tres tipos de armas sencillas o marciales (cuatro a nivel 4, cinco a nivel 10 y seis a nivel 16). Tras un descanso largo puedes cambiar uno."],
    [2, "Acción súbita", "En tu turno haces una acción más, salvo la de Magia. Una vez por descanso corto o largo; a nivel 17, dos veces, pero solo una por turno."],
    [2, "Mente táctica", "Cuando fallas una prueba de característica, puedes gastar un uso de Tomar aliento para sumarle 1d10. Si aun así fallas, el uso no se gasta."],
    [5, "Ataque adicional", "Atacas dos veces en lugar de una cuando haces la acción de Atacar en tu turno."],
    [5, "Desplazamiento táctico", "Al usar Tomar aliento con una acción adicional, te mueves hasta la mitad de tu velocidad sin provocar ataques de oportunidad."],
    [9, "Indómito", "Repites una salvación fallada sumando tu nivel de guerrero, y te quedas con el nuevo resultado. Una vez por descanso largo (dos a nivel 13 y tres a nivel 17)."],
    [9, "Maestro táctico", "Al atacar con un arma cuya maestría puedas usar, puedes cambiar su propiedad por Empujar, Debilitar o Ralentizar en ese ataque."],
    [11, "Dos ataques adicionales", "Atacas tres veces cuando haces la acción de Atacar en tu turno."],
    [13, "Ataques estudiados", "Si fallas un ataque contra una criatura, tienes ventaja en tu siguiente ataque contra ella antes del final de tu siguiente turno."],
    [20, "Tres ataques adicionales", "Atacas cuatro veces cuando haces la acción de Atacar en tu turno."]
  ],
  options: [
    { id: "estilo", level: 1, feature: "Estilo de combate", pick: [[1, 1], [7, 2]], def: ["defensa", "armas-grandes"], also: "Estilo de combate adicional", list: ESTILOS }
  ],
  sub: { name: "Campeón", intro: "Perfección física sin trucos: golpea más fuerte y más a menudo.", features: [
    [3, "Atleta sobresaliente", "Ventaja en iniciativa y en las pruebas de Atletismo. Tras un crítico, te mueves hasta la mitad de tu velocidad sin provocar ataques de oportunidad."],
    [3, "Crítico mejorado", "Tus ataques con armas y sin armas son críticos con un 19 o un 20."],
    [7, "Estilo de combate adicional", "Eliges otra dote de estilo de combate."],
    [10, "Guerrero heroico", "En combate, si empiezas tu turno sin inspiración heroica, puedes dártela."],
    [15, "Crítico superior", "Tus ataques con armas y sin armas son críticos con un 18, 19 o 20."],
    [18, "Superviviente", "Ventaja en las salvaciones contra muerte, y un 18 o más cuenta como un 20. Al empezar tu turno ensangrentado y con al menos 1 punto de golpe, recuperas 5 + tu modificador de Constitución."]] },
  others: [["Maestro de batalla", "maniobras con dados de superioridad"], ["Caballero arcano", "conjuros de abjuración y evocación"], ["Caballero eldritch", "nombre alternativo del anterior en algunas ediciones en castellano"], ["Guerrero psiónico", "poderes mentales (2024)"], ["Samurái", "voluntad indomable"]] });

const MONJE = klass({ id: "monje", name: "Monje", die: 8, primary: "Destreza y Sabiduría", saves: "Fuerza y Destreza",
  intro: "Disciplina del cuerpo y del espíritu: puños veloces, saltos imposibles y una energía interior que dobla la realidad.",
  armor: "Ninguna", weapons: "Sencillas y marciales con la propiedad ligera", tools: "Un instrumento o herramientas de artesano", skills: "Dos entre Acrobacias, Atletismo, Historia, Perspicacia, Religión y Sigilo",
  equipment: "Lanza, cinco dagas, la herramienta o el instrumento elegidos, paquete de explorador y 11 po; o 50 po",
  features: [
    [1, "Artes marciales", "Sin armadura ni escudo, y sin armas o con armas de monje (cuerpo a cuerpo sencillas, o marciales ligeras): haces un golpe sin armas con una acción adicional, usas Destreza en vez de Fuerza para atacar y dañar, y tu dado de daño es d6 (d8 a nivel 5, d10 a nivel 11 y d12 a nivel 17)."],
    [1, "Defensa sin armadura", "Sin armadura ni escudo, tu CA es 10 + Destreza + Sabiduría."],
    [2, "Concentración de monje", "Tienes tantos puntos de concentración como tu nivel; vuelven con un descanso corto o largo. Ráfaga de golpes: 1 punto, dos golpes sin armas como acción adicional. Defensa paciente: destrabarte como acción adicional, o por 1 punto también esquivar. Paso del viento: correr como acción adicional, o por 1 punto también destrabarte y saltar el doble. La CD de tus rasgos es 8 + Sabiduría + competencia."],
    [2, "Metabolismo asombroso", "Al tirar iniciativa puedes recuperar todos tus puntos de concentración y, además, tu nivel de monje más un dado de artes marciales en puntos de golpe. Una vez por descanso largo."],
    [2, "Movimiento sin armadura", "Sin armadura ni escudo, +10 pies de velocidad (+15 a nivel 6, +20 a nivel 10, +25 a nivel 14 y +30 a nivel 18; ya está sumado)."],
    [3, "Desviar ataques", "Cuando te aciertan con daño contundente, cortante o perforante, usas tu reacción para reducirlo en 1d10 + Destreza + tu nivel. Si lo dejas en 0, puedes gastar 1 punto de concentración para devolverlo a una criatura a 5 pies (60 si fue a distancia): salvación de Destreza o dos dados de artes marciales + Destreza."],
    [4, "Caída lenta", "Con tu reacción reduces el daño de una caída en cinco veces tu nivel de monje."],
    [5, "Ataque adicional", "Atacas dos veces en lugar de una cuando haces la acción de Atacar en tu turno."],
    [5, "Golpe aturdidor", "Una vez por turno, al acertar con un arma de monje o sin armas, gastas 1 punto de concentración: salvación de Constitución o queda aturdido hasta el principio de tu siguiente turno. Si la supera, su velocidad se reduce a la mitad y el siguiente ataque contra él tiene ventaja."],
    [6, "Golpes potenciados", "El daño de tus golpes sin armas puede ser de fuerza o del tipo normal, a tu elección."],
    [7, "Evasión", "Cuando una salvación de Destreza reduce el daño a la mitad, no recibes nada si la superas y solo la mitad si la fallas. No funciona incapacitado."],
    [9, "Movimiento acrobático", "Sin armadura ni escudo, en tu turno te mueves por paredes y sobre líquidos sin caer."],
    [10, "Autorrestablecimiento", "Al final de cada uno de tus turnos te quitas uno de estos estados: asustado, encantado o envenenado. No comer ni beber no te agota."],
    [10, "Concentración agudizada", "Ráfaga de golpes: tres golpes en vez de dos. Defensa paciente (con el punto): ganas dos dados de artes marciales en puntos de golpe temporales. Paso del viento (con el punto): llevas contigo a una criatura voluntaria a 5 pies, de tamaño grande o menor, sin ataques de oportunidad."],
    [13, "Desviar energía", "Desviar ataques funciona contra cualquier tipo de daño."],
    [14, "Superviviente disciplinado", "Competencia en todas las salvaciones. Al fallar una, puedes gastar 1 punto de concentración para repetirla."],
    [15, "Concentración perfecta", "Al tirar iniciativa sin usar Metabolismo asombroso, si tienes 3 puntos de concentración o menos, recuperas hasta tener 4."],
    [18, "Defensa superior", "Al empezar tu turno puedes gastar 3 puntos de concentración: durante 1 minuto resistes todo el daño salvo el de fuerza."],
    [20, "Cuerpo y mente", "Tu Destreza y tu Sabiduría suben 4, hasta un máximo de 25 (ya está sumado)."]
  ],
  sub: { name: "Guerrero de la mano abierta", intro: "Maestros del combate sin armas que manipulan el equilibrio y la energía del rival.", features: [
    [3, "Técnica de la mano abierta", "Al acertar con un golpe de Ráfaga de golpes, eliges un efecto. Desconcertar: no puede hacer ataques de oportunidad hasta el principio de su siguiente turno. Derribar: salvación de Destreza o queda derribado. Empujar: salvación de Fuerza o lo empujas 15 pies."],
    [6, "Plenitud de cuerpo", "Acción adicional: recuperas un dado de artes marciales + Sabiduría. Tantas veces como tu modificador de Sabiduría (mínimo una) por descanso largo."],
    [11, "Paso veloz", "Tras una acción adicional que no sea Paso del viento, puedes usar también Paso del viento."],
    [17, "Palma estremecedora", "Al acertar con un golpe sin armas, gastas 4 puntos de concentración y dejas vibraciones que duran tantos días como tu nivel. Con una acción (o en lugar de un ataque) las terminas: salvación de Constitución, 10d12 de fuerza o la mitad si la supera. Solo una criatura a la vez."]] },
  others: [["Camino de la sombra", "sigilo y teletransporte por las sombras"], ["Camino de los cuatro elementos", "ki convertido en fuego, agua, tierra y aire"], ["Camino del alma solar", "rayos de luz"], ["Camino de la misericordia", "curar y dañar con las manos"]] });

const PALADIN = klass({ id: "paladin", name: "Paladín", die: 10, primary: "Fuerza y Carisma", saves: "Sabiduría y Carisma",
  intro: "Un guerrero sagrado unido por un juramento: castiga a sus enemigos con luz divina y protege a los suyos con auras.",
  armor: "Todas y escudos", weapons: "Sencillas y marciales", skills: "Dos entre Atletismo, Intimidación, Medicina, Persuasión, Perspicacia y Religión",
  equipment: "Cota de malla, escudo, espada larga, seis jabalinas, símbolo sagrado, paquete de sacerdote y 9 po; o 150 po",
  features: [
    [1, "Imponer las manos", "Una reserva de cinco puntos de golpe por nivel que vuelve con un descanso largo. Con una acción adicional tocas a una criatura (o a ti) y le devuelves los que quieras; por 5 puntos le quitas el envenenamiento."],
    [1, "Lanzamiento de conjuros", "Usas el Carisma. Preparas conjuros de la lista del paladín y puedes cambiar uno tras cada descanso largo; tu símbolo sagrado te sirve de canalizador."],
    [1, "Maestría con armas", "Usas la propiedad de maestría de dos tipos de armas con las que seas competente. Tras un descanso largo puedes cambiarlos."],
    [2, "Castigo de paladín", "Tienes siempre preparado Castigo divino y puedes lanzarlo una vez por descanso largo sin gastar espacio."],
    [2, "Estilo de combate", "Eliges una dote de estilo de combate o la opción Guerrero bendito."],
    [3, "Canalizar divinidad", "Sentido divino: con una acción adicional, durante 10 minutos sabes dónde hay celestiales, infernales y muertos vivientes a 60 pies, y si un lugar u objeto está consagrado o profanado. Tu subclase añade más usos. Dos veces (tres a nivel 11); recuperas uno con un descanso corto y todos con uno largo."],
    [5, "Ataque adicional", "Atacas dos veces en lugar de una cuando haces la acción de Atacar en tu turno."],
    [5, "Corcel fiel", "Tienes siempre preparado Hallar corcel y puedes lanzarlo una vez por descanso largo sin gastar espacio."],
    [6, "Aura de protección", "Tú y tus aliados a 10 pies (30 a nivel 18) sumáis tu modificador de Carisma (mínimo +1) a las salvaciones. No funciona si estás incapacitado."],
    [9, "Abjurar de los enemigos", "Canalizar divinidad, acción de magia: tantas criaturas a 60 pies como tu modificador de Carisma hacen una salvación de Sabiduría o quedan asustadas 1 minuto o hasta recibir daño. Mientras tanto, en su turno solo pueden moverse, hacer una acción o una acción adicional."],
    [10, "Aura de coraje", "Tú y tus aliados sois inmunes a quedar asustados dentro de tu Aura de protección."],
    [11, "Golpes radiantes", "Tus ataques con armas cuerpo a cuerpo y sin armas hacen 1d8 de daño radiante adicional."],
    [14, "Toque reparador", "Al imponer las manos puedes quitar también, por 5 puntos cada uno, estos estados: asustado, aturdido, cegado, encantado, ensordecido o paralizado."],
    [18, "Expansión de aura", "Tu Aura de protección llega a 30 pies."]
  ],
  options: [
    { id: "estilo", level: 2, feature: "Estilo de combate", def: ["defensa"], list: [...ESTILOS,
      ["bendito", "Guerrero bendito", "Aprendes dos trucos de clérigo; los lanzas con Carisma y cuentan como conjuros de paladín."]] }
  ],
  spells: [[2, ["castigo-divino"]], [5, ["encontrar-montura"]]],
  sub: { name: "Juramento de entrega", intro: "El ideal del caballero: honestidad, valor, compasión, honor y deber.", spells: [[3, ["proteccion-contra-el-bien-y-el-mal", "escudo-de-fe"]], [5, ["ayuda", "zona-de-verdad"]], [9, ["faro-de-esperanza", "disipar-magia"]], [13, ["libertad-de-movimiento", "guardian-de-la-fe"]], [17, ["comunion", "golpe-flamigero"]]], features: [
    [3, "Arma sagrada", "Al hacer la acción de Atacar gastas un uso de Canalizar divinidad: durante 10 minutos sumas tu modificador de Carisma (mínimo +1) a los ataques con un arma cuerpo a cuerpo, su daño puede ser radiante y da luz brillante en 20 pies y tenue 20 más."],
    [3, "Conjuros del juramento de entrega", "Siempre preparados. Nivel 3: Escudo de fe y Protección contra el bien y el mal. Nivel 5: Auxilio y Zona de la verdad. Nivel 9: Disipar magia y Señal de esperanza. Nivel 13: Guardián de la fe y Libertad de movimiento. Nivel 17: Comunión y Golpe flamígero."],
    [7, "Aura de entrega", "Tú y tus aliados sois inmunes a quedar encantados dentro de tu Aura de protección."],
    [15, "Castigo protector", "Al lanzar Castigo divino, tú y tus aliados tenéis cobertura media dentro de tu Aura de protección hasta el principio de tu siguiente turno."],
    [20, "Halo sagrado", "Acción adicional, 10 minutos: tienes ventaja en las salvaciones que te obliguen a hacer infernales y muertos vivientes, tu aura es luz solar y cada enemigo que empiece su turno en ella recibe Carisma + competencia de daño radiante. Una vez por descanso largo, o gastando un espacio de nivel 5."]] },
  others: [["Juramento de los antiguos", "proteger la luz y la vida"], ["Juramento de venganza", "perseguir a los grandes malvados"], ["Juramento de gloria", "hazañas heroicas"], ["Juramento de los vigilantes", "guardianes contra lo de otros planos"]] });

const EXPLORADOR = klass({ id: "explorador", name: "Explorador", die: 10, primary: "Destreza y Sabiduría", saves: "Fuerza y Destreza",
  intro: "Cazador de las tierras salvajes: rastrea, sobrevive y abate a su presa con arco o espada y algo de magia natural.",
  armor: "Ligeras, intermedias y escudos", weapons: "Sencillas y marciales", skills: "Tres entre Atletismo, Investigación, Naturaleza, Percepción, Perspicacia, Sigilo, Supervivencia y Trato con animales",
  equipment: "Cuero tachonado, cimitarra, espada corta, arco largo, 20 flechas, aljaba, canalizador druídico, paquete de explorador y 7 po; o 150 po",
  features: [
    [1, "Enemigo predilecto", "Tienes siempre preparado Marca del cazador y puedes lanzarlo dos veces por descanso largo sin gastar espacio (tres a nivel 5, cuatro a nivel 9, cinco a nivel 13 y seis a nivel 17)."],
    [1, "Lanzamiento de conjuros", "Usas la Sabiduría. Preparas conjuros de la lista del explorador y puedes cambiar uno tras cada descanso largo; un canalizador druídico te sirve de foco."],
    [1, "Maestría con armas", "Usas la propiedad de maestría de dos tipos de armas con las que seas competente. Tras un descanso largo puedes cambiarlos."],
    [2, "Estilo de combate", "Eliges una dote de estilo de combate o la opción Guerrero druídico."],
    [2, "Explorador hábil", "Pericia (doble competencia) en una habilidad en la que seas competente, y dos idiomas más."],
    [5, "Ataque adicional", "Atacas dos veces en lugar de una cuando haces la acción de Atacar en tu turno."],
    [6, "Errante", "+10 pies de velocidad sin armadura pesada (ya está sumado), y trepas y nadas a tu velocidad."],
    [9, "Pericia", "Doble competencia en otras dos habilidades en las que seas competente."],
    [10, "Infatigable", "Acción de magia: 1d8 + Sabiduría en puntos de golpe temporales, tantas veces como tu modificador de Sabiduría (mínimo una) por descanso largo. Y cada descanso corto te quita un nivel de agotamiento."],
    [13, "Cazador persistente", "Recibir daño no rompe tu concentración en Marca del cazador."],
    [14, "Velo de la naturaleza", "Acción adicional: te vuelves invisible hasta el final de tu siguiente turno. Tantas veces como tu modificador de Sabiduría (mínimo una) por descanso largo."],
    [17, "Cazador preciso", "Ventaja en los ataques contra la criatura que tenga tu Marca del cazador."],
    [18, "Sentidos salvajes", "Tienes visión ciega de 30 pies."],
    [20, "Azote de enemigos", "El dado de daño de tu Marca del cazador pasa a ser un d10."]
  ],
  options: [
    { id: "estilo", level: 2, feature: "Estilo de combate", def: ["tiro"], list: [...ESTILOS,
      ["druidico", "Guerrero druídico", "Aprendes dos trucos de druida; los lanzas con Sabiduría y cuentan como conjuros de explorador."]] },
    { id: "presa", level: 3, feature: "El cazador y la presa", sub: true, def: ["colosos"], list: [
      ["colosos", "Azote de colosos", "Una vez por turno, al acertar con un arma a una criatura a la que le falten puntos de golpe, 1d8 de daño adicional. Puedes cambiar de opción tras un descanso corto o largo."],
      ["hordas", "Destructor de hordas", "Una vez en cada uno de tus turnos, al atacar con un arma puedes hacer otro ataque con ella contra otra criatura a 5 pies del primer objetivo. Puedes cambiar de opción tras un descanso corto o largo."]] },
    { id: "tacticas", level: 7, feature: "Tácticas defensivas", sub: true, def: ["multiples"], list: [
      ["multiples", "Defensa contra ataques múltiples", "Cuando una criatura te acierta, tiene desventaja en los demás ataques contra ti ese turno. Puedes cambiar de opción tras un descanso corto o largo."],
      ["horda", "Escapar de la horda", "Los ataques de oportunidad contra ti tienen desventaja. Puedes cambiar de opción tras un descanso corto o largo."]] }
  ],
  spells: [[1, ["marca-del-cazador"]]],
  sub: { name: "Cazador", intro: "Protector de los pueblos de la frontera frente a las grandes bestias.", features: [
    [3, "El cazador y la presa", "Eliges Azote de colosos o Destructor de hordas; puedes cambiar tras un descanso corto o largo."],
    [3, "Sabiduría del cazador", "Mientras una criatura tenga tu Marca del cazador, sabes si tiene inmunidades, resistencias o vulnerabilidades, y cuáles."],
    [7, "Tácticas defensivas", "Eliges Defensa contra ataques múltiples o Escapar de la horda; puedes cambiar tras un descanso corto o largo."],
    [11, "El cazador experto y la presa", "Una vez por turno, al dañar a la criatura con tu Marca del cazador, haces también el daño adicional del conjuro a otra que veas a 30 pies de ella."],
    [15, "Defensa de cazador experto", "Al recibir daño, usas tu reacción para resistir ese daño y todo el del mismo tipo hasta el final del turno."]] },
  others: [["Señor de las bestias", "un compañero animal"], ["Acechador sombrío", "cazador de la Infraoscuridad"], ["Errante feérico", "magia de los bosques encantados"], ["Guardián del enjambre", "un enjambre de espíritus"]] });

const PICARO = klass({ id: "picaro", name: "Pícaro", die: 8, primary: "Destreza", saves: "Destreza e Inteligencia", asi: [4, 8, 10, 12, 16, 19],
  intro: "Sigilo, ingenio y un golpe certero donde más duele: el experto en habilidades y el rey del daño de un solo ataque.",
  armor: "Ligeras", weapons: "Sencillas y marciales con las propiedades sutil o ligera", tools: "Herramientas de ladrón", skills: "Cuatro entre Acrobacias, Atletismo, Engaño, Intimidación, Investigación, Juego de manos, Percepción, Perspicacia, Persuasión y Sigilo",
  equipment: "Armadura de cuero, dos dagas, espada corta, arco corto, 20 flechas, aljaba, herramientas de ladrón, paquete de ladrón y 8 po; o 100 po",
  features: [
    [1, "Ataque furtivo", "Una vez por turno, al acertar con un arma sutil o a distancia, 1d6 de daño adicional (1d6 más en cada nivel impar) si tienes ventaja, o si un aliado que no esté incapacitado está a 5 pies del objetivo y tú no tienes desventaja."],
    [1, "Jerga de ladrones", "Conoces la jerga de ladrones y un idioma más."],
    [1, "Maestría con armas", "Usas la propiedad de maestría de dos tipos de armas con las que seas competente. Tras un descanso largo puedes cambiarlos."],
    [1, "Pericia", "Doble competencia en dos habilidades en las que seas competente, y en otras dos a nivel 6."],
    [2, "Acción astuta", "En tu turno puedes correr, destrabarte o esconderte con una acción adicional."],
    [3, "Puntería certera", "Acción adicional, si no te has movido este turno: ventaja en tu siguiente ataque del turno. Después tu velocidad es 0 hasta que acabe."],
    [5, "Esquiva asombrosa", "Cuando te acierta un atacante que ves, usas tu reacción para reducir ese daño a la mitad."],
    [5, "Golpe astuto", "Al hacer daño de Ataque furtivo puedes renunciar a dados para añadir un efecto (CD 8 + Destreza + competencia). Derribar (1d6): salvación de Destreza o queda derribado, si es grande o menor. Envenenar (1d6): con útiles de envenenador, salvación de Constitución o queda envenenado 1 minuto. Retirarse (1d6): te mueves la mitad de tu velocidad sin ataques de oportunidad."],
    [6, "Pericia"],
    [7, "Evasión", "Cuando una salvación de Destreza reduce el daño a la mitad, no recibes nada si la superas y solo la mitad si la fallas. No funciona incapacitado."],
    [7, "Talentos fiables", "En las pruebas con una habilidad o herramienta en la que seas competente, un 9 o menos en el d20 cuenta como un 10."],
    [11, "Golpe astuto mejorado", "Puedes usar hasta dos efectos de Golpe astuto a la vez, pagando el coste de cada uno."],
    [14, "Golpes taimados", "Más efectos de Golpe astuto. Confundir (2d6): salvación de Constitución o en su próximo turno solo puede moverse, hacer una acción o una acción adicional. Noquear (6d6): salvación de Constitución o queda inconsciente 1 minuto o hasta recibir daño. Ofuscar (3d6): salvación de Destreza o queda cegado hasta el final de su siguiente turno."],
    [15, "Mente escurridiza", "Competencia en las salvaciones de Sabiduría y Carisma."],
    [18, "Elusivo", "Ningún ataque contra ti tiene ventaja, salvo que estés incapacitado."],
    [20, "Golpe de suerte", "Si fallas una prueba con d20, puedes convertirla en un 20. Una vez por descanso corto o largo."]
  ],
  sub: { name: "Ladrón", intro: "El oportunista clásico: manos rápidas, tejados y objetos que no deberían ser suyos.", features: [
    [3, "Balconero", "Trepas a tu velocidad y puedes calcular tus saltos con Destreza en vez de Fuerza."],
    [3, "Manos rápidas", "Acción adicional: una prueba de Juego de manos para robar, abrir una cerradura o desarmar una trampa; o la acción de Utilizar, o la de Magia para usar un objeto mágico que la pida."],
    [9, "Sigilo supremo", "Nueva opción de Golpe astuto. Ataque sigiloso (1d6): si estás invisible por haberte escondido, atacar no te descubre si acabas el turno tras cobertura de tres cuartos o completa."],
    [13, "Usar objetos mágicos", "Te sintonizas con hasta cuatro objetos mágicos. Al gastar cargas, un 6 en 1d6 te las ahorra. Puedes usar cualquier pergamino de conjuro con Inteligencia; los de nivel 2 o más piden una prueba de Arcanos CD 10 + el nivel, y si fallas se desintegran."],
    [17, "Reflejos de ladrón", "En el primer asalto de cada combate tienes dos turnos: uno en tu iniciativa y otro en tu iniciativa menos 10."]] },
  others: [["Asesino", "ventaja y críticos contra quien no ha actuado"], ["Embaucador arcano", "ilusiones y encantamientos"], ["Espadachín", "duelos con elegancia"], ["Explorador (scout)", "movimiento y supervivencia"], ["Alma afilada", "cuchillas psíquicas (2024)"]] });

const HECHICERO = klass({ id: "hechicero", name: "Hechicero", die: 6, primary: "Carisma", saves: "Constitución y Carisma",
  intro: "La magia le corre por la sangre: no la estudia, la lleva dentro, y la retuerce con la metamagia.",
  armor: "Ninguna", weapons: "Sencillas", skills: "Dos entre Arcanos, Engaño, Intimidación, Perspicacia, Persuasión y Religión",
  equipment: "Lanza, dos dagas, canalizador arcano (cristal), paquete de mazmorreo y 28 po; o 50 po",
  features: [
    [1, "Hechicería innata", "Acción adicional, 1 minuto: la CD de tus conjuros de hechicero sube 1 y tienes ventaja en sus ataques. Dos veces por descanso largo."],
    [1, "Lanzamiento de conjuros", "Usas el Carisma. Preparas conjuros de la lista del hechicero y puedes cambiar uno cada vez que subes de nivel; un canalizador arcano te sirve de foco."],
    [2, "Fuente de magia", "Tienes tantos puntos de hechicería como tu nivel; vuelven con un descanso largo. Un espacio de conjuro da tantos puntos como su nivel (sin acción). Con una acción adicional creas un espacio: 2 puntos el de nivel 1, 3 el de nivel 2, 5 el de nivel 3, 6 el de nivel 4 y 7 el de nivel 5; desaparece con un descanso largo."],
    [2, "Metamagia", "Conoces dos opciones que modifican tus conjuros a cambio de puntos de hechicería (cuatro a nivel 10 y seis a nivel 17). Solo una por conjuro, salvo que diga otra cosa; al subir de nivel puedes cambiar una."],
    [5, "Recuperación mágica", "Tras un descanso corto recuperas hasta la mitad de tu nivel (redondeando hacia abajo) en puntos de hechicería. Una vez por descanso largo."],
    [7, "Encarnación mágica", "Sin usos de Hechicería innata, puedes activarla por 2 puntos de hechicería. Mientras está activa, usas hasta dos opciones de Metamagia en cada conjuro."],
    [20, "Apoteosis arcana", "Con Hechicería innata activa, en cada uno de tus turnos usas una opción de Metamagia sin gastar puntos."]
  ],
  options: [
    { id: "metamagia", level: 2, feature: "Metamagia", multi: true, pick: [[2, 2], [10, 4], [17, 6]], def: ["acelerado", "potenciado", "cuidadoso", "intensificado", "sutil", "gemelo"], list: [
      ["acelerado", "Conjuro acelerado", "2 puntos: un conjuro de una acción se lanza con una acción adicional. No puedes lanzar otro conjuro de nivel 1 o más ese turno."],
      ["buscador", "Conjuro buscador", "1 punto: si fallas un ataque de conjuro, repites el d20. Se puede combinar con otra opción."],
      ["cuidadoso", "Conjuro cuidadoso", "1 punto: tantas criaturas como tu modificador de Carisma (mínimo una) superan solas la salvación y no reciben daño si lo normal era la mitad."],
      ["distante", "Conjuro distante", "1 punto: doblas el alcance de un conjuro, o uno de toque pasa a 30 pies."],
      ["extendido", "Conjuro extendido", "1 punto: doblas la duración de un conjuro de 1 minuto o más, hasta 24 horas, con ventaja en las salvaciones para mantener la concentración."],
      ["gemelo", "Conjuro gemelo", "1 punto: un conjuro que a más nivel elige a otra criatura cuenta como lanzado un nivel por encima."],
      ["intensificado", "Conjuro intensificado", "2 puntos: un objetivo del conjuro tiene desventaja en las salvaciones contra él."],
      ["potenciado", "Conjuro potenciado", "1 punto: repites tantos dados de daño como tu modificador de Carisma (mínimo uno). Se puede combinar con otra opción."],
      ["sutil", "Conjuro sutil", "1 punto: lanzas el conjuro sin componentes verbales, somáticos ni materiales, salvo los que se consuman o tengan coste."],
      ["transmutado", "Conjuro transmutado", "1 punto: cambias el tipo de daño entre ácido, frío, fuego, relámpago, trueno y veneno."]] },
    { id: "afinidad", level: 6, feature: "Afinidad elemental", sub: true, def: ["fuego"], list: [
      ["acido", "ácido", "Resistes el daño de ácido y sumas tu modificador de Carisma a una tirada de daño de tus conjuros de ácido."],
      ["frio", "frío", "Resistes el daño de frío y sumas tu modificador de Carisma a una tirada de daño de tus conjuros de frío."],
      ["fuego", "fuego", "Resistes el daño de fuego y sumas tu modificador de Carisma a una tirada de daño de tus conjuros de fuego."],
      ["relampago", "relámpago", "Resistes el daño de relámpago y sumas tu modificador de Carisma a una tirada de daño de tus conjuros de relámpago."],
      ["veneno", "veneno", "Resistes el daño de veneno y sumas tu modificador de Carisma a una tirada de daño de tus conjuros de veneno."]] }
  ],
  sub: { name: "Hechicería dracónica", intro: "Sangre de dragón: más resistencia y afinidad con un elemento.", spells: [[3, ["alterar-el-propio-aspecto", "orbe-cromatico", "orden-imperiosa", "aliento-de-dragon"]], [5, ["miedo", "volar"]], [7, ["ojo-arcano", "hechizar-monstruo"]], [9, ["conocimiento-legendario", "invocar-dragon"]]], features: [
    [3, "Resistencia dracónica", "Un punto de golpe máximo más por nivel de hechicero y, sin armadura, tu CA es 10 + Destreza + Carisma (ya está sumado)."],
    [3, "Conjuros dracónicos", "Siempre preparados. Nivel 3: Aliento de dragón, Alterar el propio aspecto, Orbe cromático y Orden imperiosa. Nivel 5: Terror y Volar. Nivel 7: Hechizar monstruo y Ojo arcano. Nivel 9: Conocer las leyendas e Invocar dragón."],
    [6, "Afinidad elemental", "Eliges un daño dracónico (ácido, frío, fuego, relámpago o veneno): lo resistes y sumas tu Carisma a una tirada de daño de tus conjuros de ese tipo."],
    [14, "Alas de dragón", "Acción adicional: durante 1 hora te salen alas y vuelas a 60 pies. Una vez por descanso largo, o gastando 3 puntos de hechicería."],
    [18, "Compañero dragón", "Lanzas Invocar dragón sin material, y una vez por descanso largo sin espacio. Puedes lanzarlo sin concentración; entonces dura 1 minuto."]] },
  others: [["Magia salvaje", "oleadas de magia caótica"], ["Alma divina", "la chispa de un dios"], ["Mente aberrante", "telepatía extraña"], ["Alma de relojería", "orden absoluto"], ["Hechicería de tormenta", "viento y relámpago"]] });

const BRUJO = klass({ id: "brujo", name: "Brujo", die: 8, primary: "Carisma", saves: "Sabiduría y Carisma",
  intro: "Su poder viene de un pacto con un ser de otro mundo: pocos espacios que vuelven pronto e invocaciones únicas.",
  armor: "Ligeras", weapons: "Sencillas", skills: "Dos entre Arcanos, Engaño, Historia, Intimidación, Investigación, Naturaleza y Religión",
  equipment: "Armadura de cuero, hoz, dos dagas, canalizador arcano (orbe), libro de saber oculto, paquete de erudito y 15 po; o 100 po",
  features: [
    [1, "Invocaciones sobrenaturales", "Fragmentos de saber prohibido: una a nivel 1, tres a nivel 2, cinco a nivel 5, seis a nivel 7, siete a nivel 9, ocho a nivel 12, nueve a nivel 15 y diez a nivel 18. Al subir de nivel puedes cambiar una."],
    [1, "Magia del pacto", "Usas el Carisma. Tienes pocos espacios de conjuro, todos del mismo nivel (hasta el 5), que vuelven con un descanso corto o largo. Al subir de nivel puedes cambiar un conjuro; un canalizador arcano te sirve de foco."],
    [2, "Astucia mágica", "Con un rito de 1 minuto recuperas hasta la mitad de tus espacios de Magia del pacto (redondeando hacia arriba). Una vez por descanso largo."],
    [9, "Contactar patrón", "Tienes siempre preparado Contactar con otro plano. Una vez por descanso largo lo lanzas sin espacio para hablar con tu patrón, y superas sola la salvación."],
    [11, "Arcanum místico", "Eliges un conjuro de brujo de nivel 6 que lanzas una vez por descanso largo sin espacio; otro de nivel 7 a nivel 13, de nivel 8 a nivel 15 y de nivel 9 a nivel 17. Al subir de nivel puedes cambiar uno."],
    [13, "Arcanum místico"],
    [15, "Arcanum místico"],
    [17, "Arcanum místico"],
    [20, "Maestro sobrenatural", "Astucia mágica te devuelve todos los espacios de Magia del pacto."]
  ],
  options: [
    { id: "invocaciones", level: 1, feature: "Invocaciones sobrenaturales", multi: true, prefix: "Invocación", pick: [[1, 1], [2, 3], [5, 5], [7, 6], [9, 7], [12, 8], [15, 9], [18, 10]], def: ["grimorio", "agonica", "vista", "ahuyentadora", "sombras-uno", "susurros", "reinos", "mente", "bruja", "formas"], list: [
      ["armadura", "Armadura de sombras", "Lanzas Armadura de mago sobre ti sin gastar espacio."],
      ["mente", "Mente sobrenatural", "Ventaja en las salvaciones de Constitución para mantener la concentración."],
      ["cadena", "Pacto de la cadena", "Aprendes Encontrar familiar y lo lanzas sin espacio con una acción de magia; tu familiar puede tener formas especiales (diablillo, pseudodragón, quasit, esqueleto, esfinge de las maravillas, duende o serpiente venenosa). Al atacar, puedes ceder uno de tus ataques para que ataque él con su reacción."],
      ["filo", "Pacto del filo", "Acción adicional: invocas un arma de pacto cuerpo a cuerpo, sencilla o marcial, o te vinculas a un arma mágica que toques. Eres competente con ella, te sirve de foco, puedes atacar y dañar con Carisma y su daño puede ser necrótico, psíquico o radiante."],
      ["grimorio", "Pacto del grimorio", "Tras un descanso corto o largo invocas un Libro de las sombras: eliges tres trucos y dos conjuros de nivel 1 con la etiqueta ritual, de cualquier clase; los tienes preparados mientras lo lleves y te sirve de foco."],
      ["agonica", "Descarga agónica", "Sumas tu modificador de Carisma al daño de un truco de brujo que elijas, como Descarga sobrenatural.", 2],
      ["ahuyentadora", "Descarga ahuyentadora", "Cuando aciertas a una criatura grande o menor con un truco de brujo que elijas, puedes empujarla 10 pies.", 2],
      ["lanza", "Lanza sobrenatural", "Un truco de brujo que elijas, con daño y alcance de 10 pies o más, llega 30 pies más lejos por cada nivel de brujo.", 2],
      ["lecciones", "Lecciones de los primeros", "Ganas una dote de origen a tu elección.", 2],
      ["mascara", "Máscara de los mil rostros", "Lanzas Disfrazarse sin gastar espacio.", 2],
      ["salto", "Salto sobrenatural", "Lanzas Salto sobre ti sin gastar espacio.", 2],
      ["vigor", "Vigor infernal", "Lanzas Falsa vida sobre ti sin gastar espacio, con el máximo del dado.", 2],
      ["brumosas", "Visiones brumosas", "Lanzas Imagen silenciosa sin gastar espacio.", 2],
      ["vista", "Vista del diablo", "Ves con normalidad en la penumbra y la oscuridad, también la mágica, a 120 pies.", 2],
      ["castigo", "Castigo arcano", "Con el Pacto del filo, una vez por turno al acertar con tu arma de pacto: gastas un espacio para hacer 1d8 de fuerza más 1d8 por nivel del espacio, y puedes derribar al objetivo si es enorme o menor.", 5],
      ["profundidades", "Don de las profundidades", "Respiras bajo el agua, nadas a tu velocidad y una vez por descanso largo lanzas Respirar bajo el agua sin espacio.", 5],
      ["sediento", "Filo sediento", "Con el Pacto del filo, atacas dos veces con tu arma de pacto al hacer la acción de Atacar.", 5],
      ["amo", "Inversión del amo de las cadenas", "Con el Pacto de la cadena, tu familiar vuela o nada a 40 pies, ataca con tu acción adicional, usa tu CD, su daño puede ser necrótico o radiante y con tu reacción resiste un daño.", 5],
      ["formas", "Maestro de las formas innumerables", "Lanzas Alterar el propio aspecto sin gastar espacio.", 5],
      ["mirada", "Mirada de las dos mentes", "Acción adicional: tocas a una criatura voluntaria y percibes por sus sentidos hasta el final de tu siguiente turno; puedes alargarlo con otra. Si está a 60 pies, lanzas conjuros como si estuvieras en su sitio.", 5],
      ["paso", "Paso ascendente", "Lanzas Levitar sobre ti sin gastar espacio.", 5],
      ["sombras-uno", "Uno con las sombras", "En penumbra u oscuridad, lanzas Invisibilidad sobre ti sin gastar espacio.", 5],
      ["susurros", "Susurros del sepulcro", "Lanzas Hablar con los muertos sin gastar espacio.", 7],
      ["devorador", "Devorador de vida", "Con el Pacto del filo, una vez por turno al acertar con tu arma de pacto: 1d6 necrótico, psíquico o radiante adicional, y puedes gastar un dado de golpe para recuperar su tirada + Constitución.", 9],
      ["protectores", "Don de los protectores", "Con el Pacto del grimorio, tantas criaturas como tu modificador de Carisma (mínimo una) escriben su nombre en tu libro: si una cae a 0 puntos de golpe, se queda a 1. Una vez por descanso largo.", 9],
      ["reinos", "Visiones de reinos remotos", "Lanzas Ojo arcano sin gastar espacio.", 9],
      ["hoja", "Hoja devoradora", "Con Filo sediento, atacas tres veces con tu arma de pacto en vez de dos.", 12],
      ["bruja", "Visión bruja", "Tienes visión verdadera de 30 pies.", 15]] }
  ],
  spells: [[9, ["contactar-con-otro-plano"]]],
  sub: { name: "Patrón infernal", intro: "Un pacto con un señor de los Nueve Infiernos o del Abismo.", spells: [[3, ["manos-ardientes", "orden-imperiosa", "rayo-abrasador", "sugestion"]], [5, ["bola-de-fuego", "nube-apestosa"]], [7, ["escudo-de-fuego", "muro-de-fuego"]], [9, ["geas", "plaga-de-insectos"]]], features: [
    [3, "Bendición del oscuro", "Cuando reduces a un enemigo a 0 puntos de golpe, o alguien lo hace a 10 pies de ti, ganas Carisma + tu nivel de brujo en puntos de golpe temporales."],
    [3, "Conjuros del infernal", "Siempre preparados. Nivel 3: Manos ardientes, Orden imperiosa, Rayo abrasador y Sugestión. Nivel 5: Bola de fuego y Nube apestosa. Nivel 7: Escudo de fuego y Muro de fuego. Nivel 9: Geas y Plaga de insectos."],
    [6, "La suerte del oscuro", "Sumas 1d10 a una prueba de característica o una salvación tras ver el resultado. Tantas veces como tu modificador de Carisma (mínimo una) por descanso largo, una por tirada."],
    [10, "Resistencia infernal", "Tras un descanso corto o largo eliges un tipo de daño, menos el de fuerza: lo resistes hasta que elijas otro."],
    [14, "Arrastrar por el infierno", "Una vez por turno, al acertar un ataque: salvación de Carisma o el objetivo desaparece hasta el final de tu siguiente turno, incapacitado, y recibe 8d10 psíquico si no es infernal. Una vez por descanso largo, o gastando un espacio de Magia del pacto."]] },
  others: [["El Archifeérico", "un señor de las hadas"], ["El Primigenio", "una entidad del Reino Lejano"], ["El Celestial", "un ser de luz"], ["El Filo maldito (Hexblade)", "un arma consciente"], ["El Insondable", "las profundidades del mar"]] });

const MAGO = klass({ id: "mago", name: "Mago", die: 6, primary: "Inteligencia", saves: "Inteligencia y Sabiduría",
  intro: "El estudioso de lo arcano: el libro de conjuros más grande, la magia más versátil y la menor resistencia física.",
  armor: "Ninguna", weapons: "Sencillas", skills: "Dos entre Arcanos, Historia, Investigación, Medicina, Naturaleza, Perspicacia y Religión",
  equipment: "Dos dagas, canalizador arcano (bastón), libro de conjuros, túnica, paquete de erudito y 5 po; o 55 po",
  features: [
    [1, "Lanzamiento de conjuros", "Usas la Inteligencia. Tu libro empieza con seis conjuros de nivel 1 y suma dos por nivel, más los que copies; tras un descanso largo preparas los que quieras de él. El libro o un canalizador arcano te sirven de foco."],
    [1, "Adepto en rituales", "Lanzas como ritual los conjuros rituales de tu libro sin tenerlos preparados, leyéndolos."],
    [1, "Recuperación arcana", "Tras un descanso corto recuperas espacios de conjuro que sumen hasta la mitad de tu nivel (redondeando hacia arriba), ninguno de nivel 6 o más. Una vez por descanso largo."],
    [2, "Académico", "Pericia (doble competencia) en Arcanos, Historia, Investigación, Medicina, Naturaleza o Religión, si eres competente."],
    [5, "Memorizar conjuro", "Tras un descanso corto puedes cambiar un conjuro preparado de nivel 1 o más por otro de tu libro."],
    [18, "Maestría sobre conjuros", "Eliges un conjuro de nivel 1 y otro de nivel 2 de tu libro que se lancen con una acción: los tienes siempre preparados y los lanzas a voluntad a su nivel más bajo. Tras un descanso largo puedes cambiar uno."],
    [20, "Conjuros característicos", "Eliges dos conjuros de nivel 3 de tu libro: los tienes siempre preparados y lanzas cada uno una vez sin espacio por descanso corto o largo."]
  ],
  sub: { name: "Evocador", intro: "Magos de la energía pura: fuego, frío, rayos y trueno.", features: [
    [3, "Experto en evocación", "Añades gratis a tu libro dos conjuros de evocación de nivel 2 o menos, y uno más cada vez que accedes a un nuevo nivel de espacios."],
    [3, "Truco potente", "Si fallas el ataque de un truco, o el objetivo supera su salvación, recibe la mitad del daño, sin más efectos."],
    [6, "Esculpir conjuros", "Al lanzar una evocación, eliges hasta 1 + el nivel del conjuro criaturas que ves: superan solas la salvación y no reciben daño si lo normal era la mitad."],
    [10, "Evocación potenciada", "Sumas tu modificador de Inteligencia a una tirada de daño de tus conjuros de evocación de mago."],
    [14, "Sobrecanalizar", "Un conjuro de mago lanzado con un espacio de nivel 1 a 5 hace el máximo de daño. La primera vez es gratis; si repites antes de un descanso largo, recibes 2d12 necrótico por nivel del espacio, y 1d12 más por nivel cada vez."]] },
  others: [["Abjuración", "barreras y protecciones"], ["Adivinación", "presagios con dados"], ["Conjuración", "invocar y teletransportar"], ["Encantamiento", "dominar mentes"], ["Ilusión", "engaños que se vuelven reales"], ["Nigromancia", "muertos vivientes y energía negativa"], ["Transmutación", "cambiar la materia"], ["Canto de la hoja", "magia y espada"]] });

/* ---------- Especies y trasfondos ---------- */
const ESPECIES = { id: "especies", title: "Especies", intro: "<p>Las gentes que pueblan los mundos de D&amp;D. Las mejoras de característica las da el trasfondo.</p>", entries: [
  ["Humano", "Mediano, 30 pies. Una habilidad más, una dote de origen e inspiración heroica tras cada descanso largo."],
  ["Elfo", "Mediano, 30 pies, visión en la oscuridad de 60 pies. Sentidos agudos (una habilidad entre Percepción, Perspicacia y Supervivencia), ventaja contra quedar encantado y trance de 4 horas. Linajes: alto elfo, drow (visión a 120 pies) y elfo de los bosques (35 pies de velocidad), cada uno con un truco y dos conjuros más a niveles 3 y 5."],
  ["Enano", "Mediano, 30 pies, visión en la oscuridad de 120 pies. Resiste el veneno, un punto de golpe más por nivel y sentido de la vibración sobre la piedra."],
  ["Mediano", "Pequeño, 30 pies. Repite los 1 del d20, ventaja contra quedar asustado, atraviesa el espacio de criaturas mayores y se esconde tras ellas."],
  ["Dracónido", "Mediano, 30 pies, visión en la oscuridad de 60 pies. Ataque de aliento y resistencia según su linaje (ácido, frío, fuego, relámpago o veneno) y, a nivel 5, vuelo dracónico."],
  ["Gnomo", "Pequeño, 30 pies, visión en la oscuridad de 60 pies. Ventaja en las salvaciones de Inteligencia, Sabiduría y Carisma. Linajes: de las rocas (Prestidigitación, Reparar y pequeños ingenios) y de los bosques (Ilusión menor y Hablar con los animales)."],
  ["Goliat", "Mediano, 35 pies. Un don de los gigantes a elegir entre seis, ventaja para librarse de un agarre y, a nivel 5, forma grande."],
  ["Orco", "Mediano, 30 pies, visión en la oscuridad de 120 pies. Corre como acción adicional con puntos de golpe temporales y, una vez por descanso largo, se queda a 1 punto de golpe en lugar de a 0."],
  ["Tiefling", "Mediano, 30 pies, visión en la oscuridad de 60 pies. Taumaturgia y un legado (abisal, ctónico o infernal) que da una resistencia, un truco y dos conjuros más a niveles 3 y 5."],
  ["Semielfo", "Mediano, 30 pies, visión en la oscuridad de 60 pies. Ventaja contra quedar encantado y dos habilidades más. Es de las reglas de 2014: en 2024 se juega como humano o elfo."],
  ["Semiorco", "Mediano, 30 pies, visión en la oscuridad de 60 pies. Intimidación, aguante incansable y un dado de daño más en los críticos. Es de las reglas de 2014: en 2024 lo sustituye el orco."]
].map(([n, d], i) => ({ id: "esp" + i, title: n, html: `<p>${d}</p>` })) };

const TRASFONDOS = { id: "trasfondos", title: "Trasfondos", intro: "<p>De dónde viene el personaje. Cada trasfondo da +2 y +1 (o +1 a las tres) entre sus tres características, dos habilidades, una herramienta y una dote de origen.</p>", entries: [
  ["Acólito", "Criado al servicio de un templo. Perspicacia y Religión, útiles de calígrafo, dote Iniciado en la magia (clérigo). Características: Inteligencia, Sabiduría, Carisma."],
  ["Artesano", "Aprendiz de un gremio. Investigación y Persuasión, herramientas de artesano, dote Artesano. Características: Fuerza, Destreza, Inteligencia."],
  ["Charlatán", "Vive del engaño. Engaño y Juego de manos, útiles de falsificador, dote Habilidoso. Características: Destreza, Constitución, Carisma."],
  ["Criminal", "Al margen de la ley. Juego de manos y Sigilo, herramientas de ladrón, dote Alerta. Características: Destreza, Constitución, Inteligencia."],
  ["Animador", "Artista ambulante. Acrobacias e Interpretación, un instrumento musical, dote Músico. Características: Fuerza, Destreza, Carisma."],
  ["Granjero", "Trabajador de la tierra. Trato con animales y Naturaleza, herramientas de carpintero, dote Duro. Características: Fuerza, Constitución, Sabiduría."],
  ["Guardia", "Vigilante de murallas. Atletismo y Percepción, un juego de mesa, dote Alerta. Características: Fuerza, Inteligencia, Sabiduría."],
  ["Guía de caminos", "Explorador de caminos. Sigilo y Supervivencia, útiles de cartógrafo, dote Iniciado en la magia (druida). Características: Destreza, Constitución, Sabiduría."],
  ["Ermitaño", "Vivió apartado. Medicina y Religión, útiles de herborista, dote Sanador. Características: Constitución, Sabiduría, Carisma."],
  ["Mercader", "Comerciante. Trato con animales y Persuasión, instrumentos de navegante, dote Afortunado. Características: Constitución, Inteligencia, Carisma."],
  ["Noble", "De alta cuna. Historia y Persuasión, un juego de mesa, dote Habilidoso. Características: Fuerza, Inteligencia, Carisma."],
  ["Sabio", "Años entre libros. Arcanos y Historia, útiles de calígrafo, dote Iniciado en la magia (mago). Características: Constitución, Inteligencia, Sabiduría."],
  ["Marinero", "Vida en el mar. Acrobacias y Percepción, instrumentos de navegante, dote Peleón de taberna. Características: Fuerza, Destreza, Sabiduría."],
  ["Escriba", "Copista y archivero. Investigación y Percepción, útiles de calígrafo, dote Habilidoso. Características: Destreza, Inteligencia, Sabiduría."],
  ["Soldado", "Sirvió en un ejército. Atletismo e Intimidación, un juego de mesa, dote Atacante salvaje. Características: Fuerza, Destreza, Constitución."],
  ["Vagabundo", "Creció en la calle. Perspicacia y Sigilo, herramientas de ladrón, dote Afortunado. Características: Destreza, Sabiduría, Carisma."]
].map(([n, d], i) => ({ id: "tr" + i, title: n, html: `<p>${d}</p>` })) };

/* Por clase: el dado, los rasgos de cada nivel (1 a 20), su explicación y la
   subclase del SRD con sus rasgos por nivel. Lo usa el creador de personajes. */
export const CLASS_PROGRESSION = Object.fromEntries([BARBARO, BARDO, BRUJO, CLERIGO, DRUIDA, EXPLORADOR, GUERRERO, HECHICERO, MAGO, MONJE, PALADIN, PICARO]
  .map(k => [k.id, k.raw]));

export const JUGADOR = { sections: [BARBARO, BARDO, BRUJO, CLERIGO, DRUIDA, EXPLORADOR, GUERRERO, HECHICERO, MAGO, MONJE, PALADIN, PICARO, ESPECIES, TRASFONDOS,
  { id: "creditos", title: "Créditos", entries: [{ id: "cr", title: "", html: "<p>Las reglas de este manual salen del <i>System Reference Document</i> 5.1 y 5.2 de Wizards of the Coast LLC, publicados con licencia Creative Commons Attribution 4.0, resumidas y redactadas para Mesa. Las subclases fuera del SRD solo se nombran. Dungeons &amp; Dragons es marca de Wizards of the Coast.</p>" }] }] };

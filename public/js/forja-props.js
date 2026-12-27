/* La forja de mapas: el catálogo de decorados realistas que van por entorno.

   Cada uno es una imagen de public/forja/ horneada con tools/forja/. De cada
   grupo: clave: [nombre, versiones, tamaño de serie en casillas, lo que
   levanta del suelo (en casillas a tamaño 1: de ahí sale la sombra)]. */
export const DECOR = {
  "Árboles y plantas": {
    oak: ["Roble grande", 1, 6.5, 0.4], fir: ["Abeto", 3, 3, 0.7], firSmall: ["Abeto joven", 3, 1.2, 0.6], pineSmall: ["Pino joven", 2, 1.2, 0.6], windTree: ["Árbol del viento", 1, 3.2, 0.5],
    acacia: ["Acacia", 3, 2.8, 0.45], shrubLow: ["Arbusto bajo", 3, 1, 0.25], shrubBloom: ["Arbusto en flor", 3, 0.9, 0.25], sorrel: ["Acederas", 2, 0.8, 0.1], nettle: ["Ortigas", 2, 0.8, 0.2],
    stump: ["Tocón", 1, 1.1, 0.15], stumpOld: ["Tocón viejo", 1, 1.2, 0.2], roots: ["Raíces", 1, 2.2, 0.15], rootsFlat: ["Raíces a ras", 1, 1.6, 0.08], branches: ["Ramas caídas", 1, 1.4, 0.06], barkDebris: ["Cortezas y astillas", 1, 1.2, 0.03]
  },
  "Jungla y ciénaga": {
    junglePalm: ["Palmera de selva", 3, 4, 0.5], bigLeaves: ["Hojas gigantes", 3, 1.8, 0.25], tropicalPlant: ["Planta tropical", 3, 1, 0.25], anthurium: ["Anturio", 3, 0.9, 0.25], pachira: ["Pachira", 2, 1.5, 0.4],
    idol: ["Ídolo de piedra", 1, 2, 0.4], giantMushroom: ["Seta gigante", 3, 2.6, 0.4], glowShrooms: ["Setas luminosas", 2, 1.3, 0.12]
  },
  "Sabana y desierto": {
    saguaro: ["Saguaro", 3, 1.5, 0.7], barrelCactus: ["Cactus de barril", 2, 0.7, 0.3], agave: ["Agave", 2, 1, 0.2], quiverTree: ["Árbol del carcaj", 1, 1.8, 0.6], quiverSmall: ["Árbol del carcaj joven", 1, 1.1, 0.5],
    succulent: ["Suculenta", 3, 0.7, 0.12], iceplant: ["Uña de gato", 2, 0.8, 0.06], shrubDry: ["Matojo seco", 2, 1.2, 0.25], obelisk: ["Obelisco", 1, 1.4, 0.9], giantSkeleton: ["Esqueleto gigante", 1, 6, 0.12], giantSkull: ["Calavera gigante", 1, 2.6, 0.3]
  },
  "Roca y montaña": {
    rockCoast: ["Peñasco de costa", 1, 1.8, 0.3], rockSlab: ["Losa de roca", 1, 4, 0.15], rockLedge: ["Repisa de roca", 1, 4.5, 0.2], rockMossy: ["Roca con musgo", 4, 1.4, 0.3], rockMoon: ["Roca lisa", 1, 1, 0.3], rockTall: ["Aguja de roca", 1, 1.3, 0.7],
    cliffPiece: ["Trozo de acantilado", 1, 4, 0.4], pebbles: ["Guijarros", 1, 1, 0.04], menhir: ["Menhir", 2, 1.4, 0.7], runestone: ["Piedra rúnica", 3, 1.3, 0.6], nest: ["Nido gigante", 1, 1.6, 0.15]
  },
  "Hielo y nieve": { iceSpikes: ["Púas de hielo", 2, 1.6, 0.5], iceBlock: ["Bloque de hielo", 2, 2.4, 0.3], crystals: ["Cristales", 3, 1.4, 0.45] },
  "Fuego y abismo": { lavaRock: ["Roca de lava", 3, 1.8, 0.25], basalt: ["Columnas de basalto", 2, 2, 0.4], skullPile: ["Montón de calaveras", 2, 1.4, 0.2], oreVein: ["Veta de mineral", 2, 1.4, 0.3] },
  "Arrecife y mar": {
    coral: ["Coral", 4, 1.4, 0.3], brainCoral: ["Coral cerebro", 2, 1.2, 0.3], tableCoral: ["Coral de mesa", 2, 1.6, 0.25], anemone: ["Anémona", 2, 1, 0.2], tubeSponge: ["Esponja de tubo", 2, 1.2, 0.4], kelp: ["Kelp", 2, 1.6, 0.4],
    starfish: ["Estrella de mar", 2, 0.5, 0.05], giantClam: ["Almeja gigante", 1, 1, 0.25], seashell: ["Caracola", 1, 0.6, 0.2], driftwood: ["Madera a la deriva", 1, 1.8, 0.1]
  },
  "Puerto y barcos": {
    pier: ["Embarcadero", 2, 3, 0.12], wreck: ["Barca hundida", 1, 3, 0.15], anchor: ["Ancla", 1, 1.4, 0.08], fishNet: ["Red de pesca", 1, 1.4, 0.04], crabTrap: ["Nasa", 1, 1, 0.25], shipPinnace: ["Pinaza", 1, 16, 0.12], shipDutch: ["Navío", 1, 12, 0.12]
  },
  "Aldea y mercado": {
    marketStall: ["Puesto de mercado", 4, 2.2, 0.5], tent: ["Tienda de campaña", 3, 2.6, 0.35], pavilion: ["Pabellón", 3, 3.4, 0.45], coveredWagon: ["Carromato", 1, 2.8, 0.4], signpost: ["Poste indicador", 1, 0.9, 0.7], streetLamp: ["Farola", 1, 1.2, 0.8],
    fence: ["Valla", 2, 2, 0.2], dryWall: ["Muro de piedra seca", 2, 2, 0.2], hedge: ["Seto", 2, 2.2, 0.25], crops: ["Cultivo", 3, 3, 0.06], scarecrow: ["Espantapájaros", 1, 1, 0.6], trough: ["Abrevadero", 1, 1.4, 0.2],
    pillory: ["Cepo", 1, 1.4, 0.4], gallows: ["Cadalso", 1, 2.4, 0.4], woodBridge: ["Puente de madera", 2, 3, 0.15], stoneBridge: ["Puente de piedra", 1, 3.2, 0.2]
  },
  "Muebles nobles": {
    tableLong: ["Mesa larga", 1, 1.6, 0.25], tableOak: ["Mesa de roble", 1, 1.3, 0.3], tableRustic: ["Mesa rústica", 1, 1.2, 0.3], gothicTable: ["Mesa gótica", 1, 0.9, 0.4], teaTable: ["Mesa de té", 1, 0.9, 0.2], armchair: ["Sillón", 1, 0.75, 0.4], rockingChair: ["Mecedora", 1, 0.75, 0.4],
    chineseChair: ["Silla lacada", 1, 0.5, 0.5], barStool: ["Taburete alto", 1, 0.34, 0.9], gothicCommode: ["Cómoda gótica", 1, 0.95, 0.5], nightstand: ["Mesilla", 1, 0.45, 0.6], chineseCabinet: ["Armario lacado", 1, 0.9, 0.7], dresser: ["Tocador", 1, 0.8, 0.6], wardrobe: ["Ropero", 1, 0.95, 0.8],
    shelfOld: ["Estantería vieja", 1, 1, 0.7], screen: ["Biombo", 1, 1.3, 0.6], clock: ["Reloj de péndulo", 1, 0.75, 0.9], mirror: ["Espejo", 1, 0.7, 0.7], easel: ["Caballete", 1, 0.7, 0.7], stove: ["Estufa", 1, 0.9, 0.5], bathtub: ["Bañera", 1, 1.5, 0.25], pew: ["Banco de iglesia", 1, 1.6, 0.25]
  },
  "Menaje y adornos": {
    chest2: ["Cofre del tesoro", 1, 0.8, 0.4], plantPot: ["Maceta", 1, 0.8, 0.5], plantPot2: ["Maceta frondosa", 1, 0.8, 0.5], plantPot4: ["Maceta baja", 1, 0.7, 0.4], planter: ["Jardinera", 1, 0.9, 0.3], vase: ["Jarrón", 1, 0.35, 0.8], amphora: ["Ánfora", 1, 0.45, 0.9], vaseBrass: ["Jarrón de latón", 1, 0.32, 0.8],
    clayPot: ["Vasija de barro", 1, 0.4, 0.6], wickerBox: ["Cesta de mimbre", 1, 0.55, 0.4], wateringCan: ["Regadera", 1, 0.45, 0.4], teaSet: ["Juego de té", 1, 0.6, 0.1], goblets: ["Copas", 1, 0.5, 0.2], wine: ["Botellas de vino", 1, 0.5, 0.3], cake: ["Pastel", 1, 0.4, 0.2], apples: ["Manzanas", 1, 0.3, 0.2],
    woodPlate: ["Plato de madera", 1, 0.45, 0.05], cuttingBoard: ["Tabla de cortar", 1, 0.5, 0.04], chess: ["Ajedrez", 1, 0.55, 0.1], encyclopedia: ["Tomos antiguos", 1, 0.55, 0.3], lute: ["Laúd", 1, 0.7, 0.12], compass: ["Brújula", 1, 0.4, 0.06], horseStatue: ["Estatua de caballo", 1, 0.9, 0.6],
    lionHead: ["Cabeza de león", 1, 0.7, 0.4], bullHead: ["Cabeza de toro", 1, 0.7, 0.4], horseHead: ["Cabeza de caballo", 1, 0.6, 0.6], elephant: ["Elefante tallado", 1, 0.5, 0.5], catStatue: ["Estatua de gato", 1, 0.5, 0.6], rayStatue: ["Estatua de raya", 1, 0.7, 0.3], sharkStatue: ["Estatua de tiburón", 1, 0.8, 0.3]
  },
  "Luces": { candles: ["Velas", 2, 1, 0.12], candlestick: ["Palmatoria", 1, 0.35, 0.5], diyaLantern: ["Farolillo", 1, 0.35, 0.6], oilLamp: ["Lámpara de aceite", 1, 0.35, 0.5], ironChandelier: ["Araña de hierro", 1, 1.1, 0.7] },
  "Armas y herramientas": {
    sword: ["Espada", 1, 0.9, 0.03], katanas: ["Katanas", 1, 0.8, 0.15], saber: ["Sable", 1, 0.8, 0.04], dagger: ["Daga", 1, 0.5, 0.04], mace: ["Maza", 1, 0.7, 0.06], warHammer: ["Martillo de guerra", 1, 0.8, 0.06], axe: ["Hacha", 1, 0.7, 0.05],
    pickaxe: ["Pico", 1, 0.8, 0.05], spade: ["Pala", 1, 0.8, 0.04], sledgehammer: ["Mazo", 1, 0.7, 0.06], saw: ["Sierra", 1, 0.6, 0.04], forge: ["Fragua", 1, 2, 0.4], grindstone: ["Piedra de afilar", 1, 1, 0.4], loom: ["Telar", 1, 1.3, 0.5]
  },
  "Mazmorra y prisión": {
    portcullis: ["Rastrillo de hierro", 1, 2, 0.3], ironGate: ["Verja de hierro", 1, 3.2, 0.35], castleDoor: ["Portón de castillo", 1, 2.6, 0.4], shackles: ["Grilletes", 1, 1, 0.08], rack: ["Potro de tortura", 1, 2, 0.25], ironMaiden: ["Doncella de hierro", 1, 1, 0.8], spikeTrap: ["Trampa de pinchos", 1, 1, 0.12],
    lever: ["Palanca", 1, 0.5, 0.4], pressurePlate: ["Losa trampa", 1, 1, 0.03], woodenLadder: ["Escalera de mano", 1, 1.6, 0.06], brokenColumn: ["Columna rota", 2, 1, 0.5], fallenColumn: ["Columna caída", 1, 2, 0.18], goldPile: ["Montón de oro", 2, 1.6, 0.2],
    rails: ["Raíles", 1, 2, 0.03], railsCurve: ["Raíles en curva", 1, 2, 0.03], mineCart: ["Vagoneta", 2, 1.2, 0.4], mineBeam: ["Entibado de mina", 1, 2.4, 0.45]
  },
  "Magia y ritual": {
    magicCircle: ["Círculo mágico", 3, 3, 0], portal: ["Portal", 2, 2, 0.4], crystalBall: ["Bola de cristal", 1, 0.8, 0.4], orrery: ["Planetario", 1, 1.3, 0.5], alchemyTable: ["Mesa de alquimia", 1, 1.3, 0.35], lectern: ["Atril", 1, 0.8, 0.6], gong: ["Gong", 1, 1.2, 0.6]
  }
};

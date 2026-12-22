/* El ambiente de la escena: la hora, el tiempo y el mar.

   Un ambiente es { time, weather, sea, intensity, wind }:
     time      amanecer, día, atardecer, noche o subterráneo (sin cielo: solo
               alumbran las antorchas)
     weather   despejado, nublado, lluvia, tormenta, niebla leve o espesa,
               nieve, ventisca, incendio o volcán
     sea       el mar: en calma, marejada o temporal ("auto" lo saca del tiempo)
     intensity cuánto llueve, nieva o arde (0 a 1)
     wind      de dónde sopla el viento, en grados (0 = hacia la derecha)

   Aquí solo se deja en forma y se traduce a números (luz ambiente, color,
   cantidad de lluvia, de niebla, de oleaje...) para el que lo pinta
   (atmos.js). Es solo para la vista: no cambia lo que ve cada ficha. Nada
   del navegador: lo usan el servidor y las pruebas. */

export const TIMES = {
  day: "Día", dawn: "Amanecer", dusk: "Atardecer", night: "Noche", underground: "Bajo tierra (sin cielo)"
};
export const WEATHERS = {
  clear: "Despejado", cloudy: "Nublado", rain: "Lluvia", storm: "Tormenta", fog: "Niebla leve", fogThick: "Niebla espesa",
  snow: "Nieve", blizzard: "Ventisca", wildfire: "Incendio", volcano: "Volcán (ceniza y lava)"
};
export const SEAS = { auto: "Según el tiempo", calm: "En calma", choppy: "Marejada", storm: "Temporal" };

export const DEFAULT_ATMOS = { time: "day", weather: "clear", sea: "auto", intensity: 0.7, wind: 30 };

const num = (v, d) => (Number.isFinite(+v) ? +v : d);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function normalizeAtmos(raw) {
  const a = raw && typeof raw === "object" ? raw : {};
  return {
    time: TIMES[a.time] ? a.time : DEFAULT_ATMOS.time,
    weather: WEATHERS[a.weather] ? a.weather : DEFAULT_ATMOS.weather,
    sea: SEAS[a.sea] ? a.sea : DEFAULT_ATMOS.sea,
    intensity: Math.round(clamp(num(a.intensity, DEFAULT_ATMOS.intensity), 0, 1) * 100) / 100,
    wind: Math.round(((num(a.wind, DEFAULT_ATMOS.wind) % 360) + 360) % 360)
  };
}
/* ¿Cambia algo respecto a un día despejado? (para no encender el motor en balde) */
export const isPlain = a => { const n = normalizeAtmos(a); return n.time === "day" && n.weather === "clear"; };

/* La luz de cada hora: color ambiente (lo que multiplica al plano), cuánto
   cuentan las antorchas y faroles, la dirección y fuerza del sol (o de la
   luna) para los brillos del agua, y el color del cielo que refleja */
const TIME_LIGHT = {
  day: { amb: [1, 1, 1], sat: 1, lights: 0.28, sun: [-0.55, -0.7], sunAmt: 1, sky: [0.62, 0.76, 0.9], glow: 0.35 },
  dawn: { amb: [0.94, 0.87, 0.82], sat: 0.92, lights: 0.5, sun: [-0.95, -0.2], sunAmt: 0.75, sky: [0.9, 0.76, 0.7], glow: 0.6 },
  dusk: { amb: [0.9, 0.75, 0.62], sat: 0.9, lights: 0.65, sun: [0.95, -0.25], sunAmt: 0.65, sky: [0.88, 0.62, 0.5], glow: 0.75 },
  night: { amb: [0.17, 0.21, 0.36], sat: 0.55, lights: 1, sun: [0.4, -0.8], sunAmt: 0.22, sky: [0.12, 0.17, 0.3], glow: 1 },
  underground: { amb: [0.2, 0.19, 0.18], sat: 0.7, lights: 1.15, sun: [0, -1], sunAmt: 0, sky: [0.08, 0.08, 0.08], glow: 1 }
};

/* Los números que necesita el sombreador. k es la intensidad. */
export function atmosParams(raw) {
  const a = normalizeAtmos(raw);
  const T = TIME_LIGHT[a.time], k = a.intensity, sky = a.time !== "underground";
  const p = {
    amb: T.amb.slice(), sat: T.sat, lights: T.lights, sun: T.sun.slice(), sunAmt: T.sunAmt, sky: T.sky.slice(), glow: T.glow,
    rain: 0, wet: 0, wind: 0.25, lightning: 0, fog: 0, fogColor: a.time === "night" || a.time === "underground" ? [0.3, 0.34, 0.42] : [0.86, 0.88, 0.9],
    snow: 0, ash: 0, embers: 0, fire: 0, smoke: 0, sea: 0.15, lava: 1, flicker: 1
  };
  const dim = (f, tint = [1, 1, 1]) => { p.amb = p.amb.map((v, i) => v * f * tint[i]); };
  switch (a.weather) {
    case "cloudy": dim(0.86); p.sat *= 0.85; p.sunAmt *= 0.35; p.sky = mix(p.sky, [0.6, 0.62, 0.66], 0.6); break;
    case "rain": dim(1 - 0.25 * k, [0.95, 0.98, 1.03]); p.sat *= 0.78; p.sunAmt *= 0.25; p.rain = 0.35 + 0.5 * k; p.wet = 0.45 + 0.5 * k; p.wind = 0.35; p.sky = mix(p.sky, [0.5, 0.54, 0.6], 0.7); p.fog = 0.08; break;
    case "storm": dim(1 - 0.42 * k, [0.9, 0.95, 1.05]); p.sat *= 0.65; p.sunAmt *= 0.1; p.rain = 0.7 + 0.3 * k; p.wet = 1; p.wind = 0.85; p.lightning = 0.5 + 0.5 * k; p.sky = mix(p.sky, [0.32, 0.36, 0.42], 0.8); p.fog = 0.12; break;
    case "fog": p.fog = 0.3 + 0.25 * k; p.sat *= 0.85; p.sunAmt *= 0.4; p.wind = 0.15; dim(0.95); break;
    case "fogThick": p.fog = 0.6 + 0.3 * k; p.sat *= 0.65; p.sunAmt *= 0.1; p.wind = 0.1; dim(0.88); break;
    case "snow": p.snow = 0.35 + 0.5 * k; p.wind = 0.25; dim(1, [0.96, 0.99, 1.06]); p.sat *= 0.8; p.fog = 0.08; p.sky = mix(p.sky, [0.8, 0.84, 0.9], 0.5); break;
    case "blizzard": p.snow = 0.8 + 0.2 * k; p.wind = 1; p.fog = 0.35 + 0.2 * k; dim(0.78, [0.94, 0.98, 1.08]); p.sat *= 0.6; p.sunAmt *= 0.1; break;
    case "wildfire": p.fire = 0.55 + 0.45 * k; p.smoke = 0.35 + 0.45 * k; p.embers = 0.6 + 0.4 * k; p.wind = 0.6;
      p.amb = mix(p.amb, [0.95, 0.55, 0.35], 0.45).map(v => v * (a.time === "night" ? 1.6 : 0.95)); p.sat *= 0.9; p.lights = Math.max(p.lights, 0.6); p.fogColor = [0.35, 0.3, 0.28]; break;
    case "volcano": p.ash = 0.45 + 0.5 * k; p.embers = 0.3 + 0.4 * k; p.smoke = 0.25 + 0.3 * k; p.lava = 1.4; p.wind = 0.45;
      p.amb = mix(p.amb, [0.72, 0.42, 0.34], 0.55).map(v => v * (a.time === "night" ? 1.4 : 0.85)); p.sat *= 0.75; p.lights = Math.max(p.lights, 0.75); p.fogColor = [0.4, 0.33, 0.3]; p.fog = 0.12; break;
  }
  if (!sky) { p.rain = 0; p.snow = 0; p.lightning = 0; p.wet = 0; p.ash *= 0.3; }
  const sea = a.sea !== "auto" ? a.sea : a.weather === "storm" || a.weather === "blizzard" ? "storm" : a.weather === "rain" || a.weather === "wildfire" ? "choppy" : "calm";
  p.sea = { calm: 0.15, choppy: 0.55, storm: 1 }[sea];
  const rad = a.wind * Math.PI / 180;
  p.windDir = [Math.cos(rad), Math.sin(rad)];
  return p;
}
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/* Interpolar entre dos juegos de números (al cambiar el tiempo, la escena
   pasa de uno a otro en un par de segundos en vez de saltar) */
export function lerpParams(a, b, t) {
  if (t >= 1) return { ...b };
  const out = {};
  for (const k of Object.keys(b)) {
    const x = a[k], y = b[k];
    out[k] = Array.isArray(y) ? y.map((v, i) => (Array.isArray(x) ? x[i] : v) + (v - (Array.isArray(x) ? x[i] : v)) * t)
      : typeof y === "number" ? (typeof x === "number" ? x : y) + (y - (typeof x === "number" ? x : y)) * t : y;
  }
  return out;
}

/* El ambiente de partida de cada escenario de la forja */
export const SCENE_ATMOS = {
  casa: { time: "day" }, taberna: { time: "dusk" }, mazmorra: { time: "underground" }, cueva: { time: "underground", weather: "fog", intensity: 0.3 },
  castillo: { time: "day", weather: "cloudy" }, barco: { time: "day", weather: "clear", sea: "choppy" }, mar: { time: "day" },
  costa: { time: "dusk" }, pradera: { time: "day" }, bosque: { time: "day", weather: "fog", intensity: 0.25 }, pantano: { time: "dusk", weather: "fog", intensity: 0.6 },
  volcan: { time: "dusk", weather: "volcano", intensity: 0.7 }
};

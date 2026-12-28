/* Iconos. Trazo simple, todos sobre la misma rejilla de 24, heredando el color
   del texto: así se leen igual en la barra del DM, en un botón pequeño del
   móvil y en la tele de la mesa. Los emojis dependían de la fuente del
   sistema y salían distintos (y más infantiles) en cada aparato. */

const P = {
  eye: '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="2.8"/>',
  eyeOff: '<path d="M2.5 8.5c2 4 5.3 6.3 9.5 6.3s7.5-2.3 9.5-6.3"/><path d="M12 14.8v4M6.7 13.4l-2 3.4M17.3 13.4l2 3.4"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 5.5H6a1.5 1.5 0 0 0-1.5 1.5v9"/>',
  pencil: '<path d="M4 20l1-4.2L16.3 4.5a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.2 19Z"/><path d="M14 6.8l3.2 3.2"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  volume: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9.5a3.5 3.5 0 0 1 0 5M18 7a7 7 0 0 1 0 10"/>',
  volumeOff: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 10l4 4M20 10l-4 4"/>',
  music: '<path d="M9 18V6l10-2v12"/><path d="M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z"/>',
  up: '<path d="M6 14l6-6 6 6"/>',
  down: '<path d="M6 10l6 6 6-6"/>',
  trash: '<path d="M4 7h16"/><path d="M9 7V5h6v2"/><path d="M6.5 7l.8 12.1A1.5 1.5 0 0 0 8.8 20.5h6.4a1.5 1.5 0 0 0 1.5-1.4L17.5 7"/>',
  dice: '<path d="M12 2.8 20 7.4v9.2l-8 4.6-8-4.6V7.4Z"/><path d="M12 7.3 16.9 15.5H7.1Z"/><path d="M12 2.8v4.5M20 16.6l-3.1-1.1M4 16.6l3.1-1.1"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M2.8 19.5a6.3 6.3 0 0 1 12.4 0"/><path d="M16 5.4a3.2 3.2 0 0 1 0 6.2"/><path d="M17.4 14.2a6.3 6.3 0 0 1 3.8 5.3"/>',
  map: '<path d="M9 4.5 3.5 6.7v12.8L9 17.3l6 2.2 5.5-2.2V4.5L15 6.7 9 4.5Z"/><path d="M9 4.5v12.8M15 6.7v12.8"/>',
  shield: '<path d="M12 3 4.6 5.8v5.6c0 4.5 3.1 7.7 7.4 9.6 4.3-1.9 7.4-5.1 7.4-9.6V5.8Z"/>',
  whisper: '<path d="M20 12.5A6.5 6.5 0 0 1 13.5 19H9l-4.5 2.5.9-3.4A6.5 6.5 0 0 1 9 6h4.5a6.5 6.5 0 0 1 6.5 6.5Z"/><path d="M9 12.5h6"/>',
  undo: '<path d="M4 9h9.5A5.5 5.5 0 0 1 13.5 20H8"/><path d="M7.5 5 4 9l3.5 4"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 0 1 4.9.6c0 1.7-2.5 2.2-2.5 3.8"/><circle cx="12" cy="16.9" r=".9" fill="currentColor" stroke="none"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5.5 5.5"/>',
  target: '<circle cx="12" cy="12" r="7.3"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><path d="M12 2.2v4.6M12 17.2v4.6M2.2 12h4.6M17.2 12h4.6"/>',
  ruler: '<path d="M15.6 3.2 20.8 8.4 8.4 20.8 3.2 15.6Z"/><path d="M12.7 6.1l1.9 1.9M9.4 9.4l2.7 2.7M6.1 12.7 8 14.6"/>',
  wall: '<path d="M3 5h18v14H3Z"/><path d="M3 9.7h18M3 14.3h18"/><path d="M12 5v4.7M7.5 9.7v4.6M16.5 9.7v4.6M12 14.3V19"/>',
  window: '<rect x="5" y="4" width="14" height="16" rx="1.5"/><path d="M12 4v16M5 12h14"/>',
  door: '<path d="M6 20V4.8L15.5 3v18L6 20Z"/><circle cx="12.8" cy="12" r=".9" fill="currentColor" stroke="none"/><path d="M15.5 20.4H19V3.6h-3.5"/>',
  eraser: '<path d="M20.5 20.5H9l-5-5a1.9 1.9 0 0 1 0-2.7L12.6 4a1.9 1.9 0 0 1 2.7 0l4.9 4.9a1.9 1.9 0 0 1 0 2.7l-8.7 8.9"/><path d="M8.2 8.4l7.6 7.7"/>',
  note: '<path d="M6 3.5h8.5L19 8v12.5H6V3.5Z"/><path d="M14 3.5V8h5"/><path d="M9 12h7M9 16h5"/>',
  stairs: '<path d="M3 20h4.5v-4.5H12V11h4.5V6.5H21"/>',
  brush: '<path d="M10 13.4 18 4.4a1.75 1.75 0 0 1 2.5 2.5l-9 8"/><path d="M7.7 14.2a3.4 3.4 0 0 1 3.4 3.4c0 2.1-1.8 3.4-4.1 3.4-1.7 0-3.2-.5-4-1.3 1.5-.3 1.6-1 1.6-2.2a3.2 3.2 0 0 1 3.1-3.3Z"/>',
  circle: '<circle cx="12" cy="12" r="8.2"/>',
  cone: '<path d="M12 3.2 20 17.2c-2.2 2.2-5 3.3-8 3.3s-5.8-1.1-8-3.3Z"/>',
  line: '<rect x="3" y="10" width="18" height="4" rx="1.2"/>',
  square: '<rect x="4.5" y="4.5" width="15" height="15" rx="1.5"/>',
  ping: '<circle cx="12" cy="12" r="2.5"/><path d="M6.7 6.7a7.5 7.5 0 0 0 0 10.6M17.3 17.3a7.5 7.5 0 0 0 0-10.6"/>',
  move: '<path d="M12 3v18M3 12h18"/><path d="m9 6 3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
  image: '<rect x="3.2" y="4.8" width="17.6" height="14.4" rx="2"/><circle cx="8.6" cy="10" r="1.6"/><path d="m4.5 17.5 4.8-4.6 3.4 3.2 2.7-2.4 4.1 3.8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  fit: '<rect x="4" y="6" width="16" height="12" rx="1.5"/><path d="M8 10l-2 2 2 2M16 10l2 2-2 2"/>',
  minus: '<path d="M5 12h14"/>',
  gear: '<path d="M10.45 5.28L10.61 2.7A9.4 9.4 0 0 1 13.39 2.7L13.55 5.28A6.9 6.9 0 0 1 15.66 6.15L17.59 4.44A9.4 9.4 0 0 1 19.56 6.41L17.85 8.34A6.9 6.9 0 0 1 18.72 10.45L21.3 10.61A9.4 9.4 0 0 1 21.3 13.39L18.72 13.55A6.9 6.9 0 0 1 17.85 15.66L19.56 17.59A9.4 9.4 0 0 1 17.59 19.56L15.66 17.85A6.9 6.9 0 0 1 13.55 18.72L13.39 21.3A9.4 9.4 0 0 1 10.61 21.3L10.45 18.72A6.9 6.9 0 0 1 8.34 17.85L6.41 19.56A9.4 9.4 0 0 1 4.44 17.59L6.15 15.66A6.9 6.9 0 0 1 5.28 13.55L2.7 13.39A9.4 9.4 0 0 1 2.7 10.61L5.28 10.45A6.9 6.9 0 0 1 6.15 8.34L4.44 6.41A9.4 9.4 0 0 1 6.41 4.44L8.34 6.15A6.9 6.9 0 0 1 10.45 5.28Z"/><circle cx="12" cy="12" r="2.8"/>',
  more: '<circle cx="5.5" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
  exit: '<path d="M10 4.5H6A1.5 1.5 0 0 0 4.5 6v12A1.5 1.5 0 0 0 6 19.5h4"/><path d="M9.5 12h11"/><path d="m16.5 8 4 4-4 4"/>',
  screen: '<rect x="2.8" y="4.5" width="18.4" height="12" rx="2"/><path d="M8 20h8M12 16.5V20"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  compress: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
  flag: '<path d="M6 21V4"/><path d="M6 4.6h11l-2.2 3.7L17 12H6"/>',
  book: '<path d="M12 6.5C10 5 7.2 4.3 3 4.3v13.9c4.2 0 7 .7 9 2.3 2-1.6 4.8-2.3 9-2.3V4.3c-4.2 0-7 .7-9 2.2Z"/><path d="M12 6.5v14"/>',
  /* Espadas: hoja maciza, porque perfilada se emborrona a 16 px; todo sobre la misma diagonal */
  sword: '<path d="M2.6 2.6L6.9 4.7L15.9 13.7L13.7 15.9L4.7 6.9Z" fill="currentColor" stroke="none"/><path d="M18 11.6L11.6 18M14.8 14.8L19.8 19.8"/><circle cx="19.8" cy="19.8" r="1.45" fill="currentColor" stroke="none"/>',
  heart: '<path d="M12 20.3C6.5 16.6 3.2 13.4 3.2 9.3A4.8 4.8 0 0 1 12 6.6a4.8 4.8 0 0 1 8.8 2.7c0 4.1-3.3 7.3-8.8 11Z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
  lang: '<path d="M3 5.5h10M8 3v2.5"/><path d="M11 5.5c-.7 4-3.2 6.8-7.2 8.4"/><path d="M5.2 8.6c.8 2 2.2 3.6 4.2 4.8"/><path d="M12 21l4.5-10.5L21 21M13.6 17.4h5.8"/>',

  /* Añadidos para que cada acción tenga su marca */
  swords: '<path d="M2.4 2.4L6.05 4.35L16.95 15.25L15.25 16.95L4.35 6.05Z" fill="currentColor" stroke="none"/><path d="M18.5 13.7L13.7 18.5M16.1 16.1L20.2 20.2"/><circle cx="20.2" cy="20.2" r="1.35" fill="currentColor" stroke="none"/><path d="M21.6 2.4L17.95 4.35L12.95 9.35L14.65 11.05L19.65 6.05ZM9.35 12.95L7.05 15.25L8.75 16.95L11.05 14.65Z" fill="currentColor" stroke="none"/><path d="M5.5 13.7L10.3 18.5M7.9 16.1L3.8 20.2"/><circle cx="3.8" cy="20.2" r="1.35" fill="currentColor" stroke="none"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/>',
  fire: '<path d="M12 21.2c-4.1 0-7-2.8-7-6.6 0-4.3 3.6-6 3.9-11.6 3.2 1.4 4.6 3.7 4.7 6.4 1-.6 1.6-1.5 1.8-2.9 2.2 2 3.6 4.9 3.6 8.1 0 3.8-2.9 6.6-7 6.6Z"/><path d="M12 21.2c-1.9 0-3.1-1.3-3.1-3 0-1.9 1.6-2.7 2.2-4.6 2.3 1.2 4 2.7 4 4.6 0 1.7-1.2 3-3.1 3Z"/>',
  userPlus: '<circle cx="9.5" cy="8" r="3.5"/><path d="M3 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M19 8v6M16 11h6"/>',
  user: '<circle cx="12" cy="8" r="3.8"/><path d="M4.5 20.5c0-4 3.3-6.5 7.5-6.5s7.5 2.5 7.5 6.5"/>',
  crown: '<path d="M3.4 7.4 7.6 11 12 4.4l4.4 6.6 4.2-3.6-1.7 9H5.1Z"/><path d="M5.1 20h13.8"/>',
  qr: '<rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1"/><rect x="14" y="3.5" width="6.5" height="6.5" rx="1"/><rect x="3.5" y="14" width="6.5" height="6.5" rx="1"/><path d="M14 14h2.8v2.8M20.5 14v.01M14 20.5v-.01M17.2 20.5h3.3v-3.3"/>',
  tv: '<rect x="2.5" y="4.5" width="19" height="13" rx="2"/><path d="M8 21h8"/><path d="M12 17.5V21"/>',
  sparkle: '<path d="M12 3c.6 4.2 2.8 6.4 7 7-4.2.6-6.4 2.8-7 7-.6-4.2-2.8-6.4-7-7 4.2-.6 6.4-2.8 7-7Z"/><path d="M19 16.5c.2 1.4.9 2.1 2.3 2.3-1.4.2-2.1.9-2.3 2.3-.2-1.4-.9-2.1-2.3-2.3 1.4-.2 2.1-.9 2.3-2.3Z"/>',
  heartPlus: '<path d="M12 20.3C6.5 16.6 3.2 13.4 3.2 9.3A4.8 4.8 0 0 1 12 6.6a4.8 4.8 0 0 1 8.8 2.7c0 4.1-3.3 7.3-8.8 11Z"/><path d="M12 9.2v5.6M9.2 12h5.6"/>',
  shieldPlus: '<path d="M12 3 4.6 5.8v5.6c0 4.5 3.1 7.7 7.4 9.6 4.3-1.9 7.4-5.1 7.4-9.6V5.8Z"/><path d="M12 8.7v6M9 11.7h6"/>',
  prev: '<path d="m15 6-6 6 6 6"/>',
  next: '<path d="m9 6 6 6-6 6"/>',
  skip: '<path d="m6 6 7 6-7 6V6Z"/><path d="M18 6v12"/>',
  hourglass: '<path d="M6.5 3h11M6.5 21h11"/><path d="M7.5 3v3.2a4.5 4.5 0 0 0 2 3.7L12 12l2.5-2.1a4.5 4.5 0 0 0 2-3.7V3"/><path d="M7.5 21v-3.2a4.5 4.5 0 0 1 2-3.7L12 12l2.5 2.1a4.5 4.5 0 0 1 2 3.7V21"/>',
  download: '<path d="M12 4v11"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/><path d="M4.5 19.5h15"/>',
  upload: '<path d="M12 15V4"/><path d="m7.5 8.5 4.5-4.5 4.5 4.5"/><path d="M4.5 19.5h15"/>',
  link: '<path d="M9.5 7.5h-2a4.5 4.5 0 0 0 0 9h2M14.5 7.5h2a4.5 4.5 0 0 1 0 9h-2"/><path d="M8.5 12h7"/>',
  unlink: '<path d="M8.5 7.5h-1a4.5 4.5 0 0 0 0 9h1M15.5 7.5h1a4.5 4.5 0 0 1 0 9h-1"/><path d="M10.4 4.8 9.6 2.6M13.6 4.8l.8-2.2M10.4 19.2l-.8 2.2M13.6 19.2l.8 2.2"/>',
  wifi: '<path d="M2.5 9a14 14 0 0 1 19 0"/><path d="M5.5 12.3a9.5 9.5 0 0 1 13 0"/><path d="M8.7 15.6a5 5 0 0 1 6.6 0"/><circle cx="12" cy="19" r="1" fill="currentColor" stroke="none"/>',
  key: '<circle cx="7.6" cy="16.4" r="4.2"/><path d="M10.6 13.4 20 4M16.4 7.6l3 3M13.3 10.7l2 2"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><circle cx="12" cy="7.6" r=".9" fill="currentColor" stroke="none"/>',
  send: '<path d="M4 12 20 4l-4 16-4-6.5L4 12Z"/><path d="m12 13.5 8-9.5"/>',
  scroll: '<path d="M3.5 7.8V6a2.5 2.5 0 0 1 5 0v12a2.5 2.5 0 0 0 5 0v-1.7h7V18a2.5 2.5 0 0 1-2.5 2.5h-7"/><path d="M3.5 7.8h5M6 3.5h9A2.5 2.5 0 0 1 17.5 6v10.3"/><path d="M11.7 8h2.6M11.7 11.8h2.6"/>',
  star: '<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9L12 3.5Z"/>',
  skull: '<path d="M12 3a8 8 0 0 0-8 8c0 2.7 1.3 4.7 3.2 5.9V19A1.8 1.8 0 0 0 9 20.8h6a1.8 1.8 0 0 0 1.8-1.8v-2.1c1.9-1.2 3.2-3.2 3.2-5.9a8 8 0 0 0-8-8Z"/><path d="M10.3 18v2.8M13.7 18v2.8"/><circle cx="8.8" cy="11.4" r="1.7" fill="currentColor" stroke="none"/><circle cx="15.2" cy="11.4" r="1.7" fill="currentColor" stroke="none"/>',
  boot: '<path d="M7 3.5h6.5v6.6a2.5 2.5 0 0 0 1.6 2.3l3.3 1.3a3.4 3.4 0 0 1 2.1 3.1v3.7H5V14c1.3-1 2-2.4 2-4Z"/><path d="M5 17h15.5"/>',
  zap: '<path d="M13 2.5 4.5 13.5H11l-1 8 8.5-11H12l1-8Z"/>',
  play: '<path d="M7 4.5v15l12-7.5-12-7.5Z"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><circle cx="12" cy="15.5" r="1.2" fill="currentColor" stroke="none"/>',
  unlock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 7.6-1.7"/><circle cx="12" cy="15.5" r="1.2" fill="currentColor" stroke="none"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z"/>',
  ban: '<circle cx="12" cy="12" r="8.5"/><path d="m6 6 12 12"/>',
  room: '<rect x="3.5" y="3.5" width="17" height="17" rx="1.5"/><path d="M3.5 13h5M13 13h7.5M13 13V3.5"/>',
  scribble: '<path d="M3 17c2.5-3.5 4.5-6 6.5-4.5S9 18 12 18s4-5.5 8.5-10"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0"/><path d="M12 17.5V21"/>',
  micOff: '<path d="M9 5.8A3 3 0 0 1 15 6v5.3"/><path d="M5.5 11a6.5 6.5 0 0 0 8.34 6.24M17.63 14.24A6.5 6.5 0 0 0 18.5 11"/><path d="M12 17.5V21"/><path d="M4 4l16 16"/>',
  headset: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/>',
  wand: '<path d="M3.5 20.5 12 12"/><path d="M16.5 2.9c.5 2.9 1.7 4.1 4.6 4.6-2.9.5-4.1 1.7-4.6 4.6-.5-2.9-1.7-4.1-4.6-4.6 2.9-.5 4.1-1.7 4.6-4.6Z"/><path d="M19 15.3v3.4M17.3 17h3.4M7 3.3v3.4M5.3 5h3.4"/>',
  pointer: '<path d="M5 3.5 18.5 11l-6 1.5-2.5 6Z"/>',
  hand: '<path d="M8 11.5V6a1.5 1.5 0 0 1 3 0v5M11 10V4.5a1.5 1.5 0 0 1 3 0V10M14 10V5.5a1.5 1.5 0 0 1 3 0v8a6.5 6.5 0 0 1-6.5 6.5h-.6a6 6 0 0 1-4.8-2.4L3.4 14a1.6 1.6 0 0 1 2.5-2L8 14"/>',
  polygon: '<path d="M12 3.5 20 9l-3 10H7L4 9Z"/>',
  drop: '<path d="M12 3.5s6 6.6 6 10.6a6 6 0 0 1-12 0C6 10.1 12 3.5 12 3.5Z"/>',
  type: '<path d="M5 6.5V4.5h14v2M12 4.5v15M9 19.5h6"/>',
  bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.8.6 1.1 1.4 1.1 2.2h5c0-.8.4-1.6 1.1-2.2A6 6 0 0 0 12 3Z"/>',
  route: '<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h7.5a3.5 3.5 0 0 0 0-7h-7a3.5 3.5 0 0 1 0-7H16"/>',
  layers: '<path d="m12 3.5 9 5-9 5-9-5Z"/><path d="m3 13 9 5 9-5"/>',
  redo: '<path d="M20 9h-9.5A5.5 5.5 0 0 0 10.5 20H16"/><path d="M16.5 5 20 9l-3.5 4"/>',
  scissors: '<circle cx="6" cy="6.5" r="2.5"/><circle cx="6" cy="17.5" r="2.5"/><path d="M8.2 7.8 20 18M8.2 16.2 20 6"/>',
  leaf: '<path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14Z"/><path d="M5 19c3-4 6-7 9-9"/>',
  cloud: '<path d="M7 18h10a4 4 0 0 0 .6-8 5.5 5.5 0 0 0-10.7 1A3.5 3.5 0 0 0 7 18Z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  cave: '<path d="M2.8 19.5 5 12.6l2.6-2 1.6-4.4 3.6-1.7 3.4 2.2 1.2 4.1 2.6 2.4 1.2 6.3Z"/><path d="M8.8 19.5v-3a3.2 3.2 0 0 1 6.4 0v3"/>',
  grid: '<rect x="3.5" y="3.5" width="17" height="17" rx="1.5"/><path d="M3.5 9.2h17M3.5 14.8h17M9.2 3.5v17M14.8 3.5v17"/>',
  roomShape: '<rect x="4" y="5" width="16" height="14" rx="1"/>',
  ellipse: '<ellipse cx="12" cy="12" rx="8.5" ry="6.5"/>',
  mirror: '<path d="M12 3v18"/><path d="M9 7 4 12l5 5Z"/><path d="m15 7 5 5-5 5Z"/>',
  layerUp: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  save: '<path d="M5 4h11l3 3v13H5Z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
  /* Los indicadores de ataques y conjuros */
  arrow: '<path d="M7.2 16.8 20 4M14 4h6v6"/><path d="M7.2 16.8H3.6L6.4 14M7.2 16.8v3.6L10 17.6"/>',
  spiral: '<path d="M12 12.4a1.2 1.2 0 1 0-1.2-1.2 3 3 0 0 0 3 3 4.4 4.4 0 0 0 4.4-4.4 6 6 0 0 0-6-6 7.6 7.6 0 0 0-7.6 7.6 9 9 0 0 0 9 9"/>',
  summon: '<path d="M20.5 17.6c0 1.7-3.8 3.1-8.5 3.1s-8.5-1.4-8.5-3.1 3.8-3.1 8.5-3.1 8.5 1.4 8.5 3.1Z"/><path d="M12 2.6c.5 3 1.7 4.2 4.7 4.7-3 .5-4.2 1.7-4.7 4.7-.5-3-1.7-4.2-4.7-4.7 3-.5 4.2-1.7 4.7-4.7Z"/>',
  conc: '<path d="M12 2.8 21.2 12 12 21.2 2.8 12Z"/><path d="M14.3 9.7a3.3 3.3 0 1 0 0 4.6"/>',
  aura: '<circle cx="12" cy="12" r="3.4"/><path d="M7.5 4.21A9 9 0 0 1 16.5 4.21M19.79 7.5A9 9 0 0 1 19.79 16.5M16.5 19.79A9 9 0 0 1 7.5 19.79M4.21 16.5A9 9 0 0 1 4.21 7.5"/>',
};

/* Botón con icono y texto: el texto se puede esconder en pantallas estrechas
   (clase «lbl») y sigue sirviendo de nombre accesible. */
export const withIcon = (name, label, size = 17) => `${icon(name, size)}<span class="lbl">${label}</span>`;

export function icon(name, size = 18) {
  const body = P[name];
  if (!body) return "";
  return `<svg class="ico" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none"
    stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"
    aria-hidden="true" focusable="false">${body}</svg>`;
}

/* Los mismos trazos, dibujados a mano en el lienzo del mapa */
export function drawGlyph(ctx, name, cx, cy, size, color) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(size / 24, size / 24);
  ctx.translate(-12, -12);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.9;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (P[name]) {
    const num = (tag, k) => Number((tag.match(new RegExp(` ${k}="([\\d.]+)"`)) || [0, 0])[1]);
    for (const [tag] of P[name].matchAll(/<(path|rect|circle)[^>]*>/g)) {
      const solid = tag.includes('fill="currentColor"');
      if (tag.startsWith("<path")) ctx[solid ? "fill" : "stroke"](new Path2D(tag.match(/ d="([^"]+)"/)[1]));
      else if (tag.startsWith("<rect")) {
        ctx.beginPath();
        ctx.roundRect(num(tag, "x"), num(tag, "y"), num(tag, "width"), num(tag, "height"), num(tag, "rx"));
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(num(tag, "cx"), num(tag, "cy"), num(tag, "r"), 0, Math.PI * 2);
        solid ? ctx.fill() : ctx.stroke();
      }
    }
  }
  ctx.restore();
}

// Every drawing in the game: the vegetable villagers, their houses, role signs and the hills.
const INK = '#2a1d47';

// Each villager: roof colour for their house, where the face sits, and the body.
const FOLK = {
  turnip: { roof: '#a04fb5', x: 50, y: 62, body: `
    <path d="M50 30C46 18 34 12 26 14c4 8 12 14 22 17M50 30c0-14 6-22 12-26 4 10 0 20-10 27M52 31c6-10 16-14 26-12-4 9-14 14-25 14" fill="#5aa35a"/>
    <path d="M50 30c26-4 38 12 36 30-2 18-20 26-31 32-2 2-3 5-5 7-2-2-3-5-5-7-11-6-29-14-31-32-2-18 10-34 36-30z" fill="#fbf1f6"/>
    <path d="M50 30c26-4 38 12 36 28-10-7-22-4-36-6-14 2-26-1-36 6-2-16 10-32 36-28z" fill="#c569cf"/>` },
  pumpkin: { roof: '#e06a1f', x: 50, y: 62, body: `
    <path d="M46 34c0-10-2-16-8-20l10-4c6 6 8 14 7 24z" fill="#4f8a4a"/>
    <path d="M50 34c10-8 40-4 40 28 0 22-14 32-26 32-6 0-9-3-14-3s-8 3-14 3C24 94 10 84 10 62c0-32 30-36 40-28z" fill="#f58a2d"/>
    <path d="M32 36c-8 14-8 40 0 55M68 36c8 14 8 40 0 55" fill="none" stroke="#d96c16" stroke-width="3" stroke-linecap="round"/>` },
  mushroom: { roof: '#c83e3e', x: 50, y: 70, body: `
    <path d="M32 52h36c0 14 6 24 6 34 0 8-10 10-24 10s-24-2-24-10c0-10 6-20 6-34z" fill="#fdf0dd"/>
    <path d="M6 52C8 24 28 10 50 10s42 14 44 42c0 6-20 6-44 6S6 58 6 52z" fill="#dd4a4a"/>
    <g fill="#fff1e4"><ellipse cx="30" cy="32" rx="8" ry="6"/><ellipse cx="58" cy="22" rx="7" ry="5"/><ellipse cx="76" cy="40" rx="7" ry="6"/><ellipse cx="50" cy="44" rx="5" ry="4"/></g>` },
  onion: { roof: '#d9a016', x: 50, y: 66, body: `
    <path d="M50 38c-4-12-12-18-10-30 6 4 8 8 10 14 2-8 6-12 12-16 0 14-8 20-12 32z" fill="#8db356"/>
    <path d="M50 32c6 12 38 14 38 38 0 16-18 24-38 24S12 86 12 70c0-24 32-26 38-38z" fill="#edc04b"/>
    <path d="M44 42C30 50 24 58 24 72c0 8 3 13 7 17M56 42c14 8 20 16 20 30 0 8-3 13-7 17" fill="none" stroke="#c99422" stroke-width="2.5" stroke-linecap="round"/>` },
  carrot: { roof: '#ee7a3c', x: 50, y: 50, body: `
    <path d="M50 28C40 22 32 14 32 6c8 0 14 6 17 14C48 12 50 4 56 0c4 8 2 16-3 22 5-6 12-8 18-7-2 8-10 13-21 13z" fill="#55a04f"/>
    <path d="M50 24c18-2 30 6 30 18 0 20-16 44-30 57C36 86 20 62 20 42c0-12 12-20 30-18z" fill="#fb8b45"/>
    <path d="M24 60h12M64 72h10M38 82h9" stroke="#de6a22" stroke-width="3" stroke-linecap="round"/>` },
  beet: { roof: '#8f2150', x: 50, y: 62, body: `
    <path d="M48 34C36 28 24 24 22 10c14 0 22 8 27 18 0-12 2-20 10-26 6 10 2 20-6 28 6-8 14-12 24-10-2 10-12 16-25 15z" fill="#4c8f4a"/>
    <path d="M47 34 28 14M51 32l7-24M53 34l20-12" stroke="#c4376f" stroke-width="2.5" stroke-linecap="round"/>
    <path d="M50 32c24 0 36 14 34 32-2 17-18 25-28 28-3 2-4 5-6 8-2-3-3-6-6-8-10-3-26-11-28-28-2-18 10-32 34-32z" fill="#b52d63"/>` },
  garlic: { roof: '#8d93c9', x: 50, y: 66, body: `
    <path d="M44 32c2-8 0-16-2-26h15c-2 10-2 18 0 26z" fill="#e8dcc0"/>
    <path d="M50 26c8 16 38 18 38 44 0 16-14 24-24 24-6 0-10-3-14-3s-8 3-14 3c-10 0-24-8-24-24 0-26 30-28 38-44z" fill="#f7f3fb"/>
    <path d="M42 40C30 52 28 74 34 92M58 40c12 12 14 34 8 52" fill="none" stroke="#c9b4dd" stroke-width="3" stroke-linecap="round"/>` },
  aubergine: { roof: '#4d2f8f', x: 50, y: 62, body: `
    <path d="M50 18c18 0 22 16 26 32 6 24 0 48-26 48S18 74 24 50c4-16 8-32 26-32z" fill="#6a3fb0"/>
    <path d="M47 16c0-6-2-10-6-13l10-3c5 5 6 10 5 16 10 2 18 8 20 18-8 0-13-2-17-5-2 5-5 8-9 11-4-3-7-6-9-11-4 3-9 5-17 5 2-10 11-17 23-18z" fill="#4f9a55"/>
    <path d="M30 56c-3 12-1 22 4 29" fill="none" stroke="#9671d6" stroke-width="4" stroke-linecap="round"/>` },
  pepper: { roof: '#2f8a4e', x: 50, y: 58, body: `
    <path d="M46 28c1-9-2-14-8-18l10-5c7 6 9 14 8 23z" fill="#2f6e3b"/>
    <path d="M50 30c10-10 38-8 38 18 0 24-8 44-20 46-7 1-10-4-18-4s-11 5-18 4C20 92 12 72 12 48c0-26 28-28 38-18z" fill="#4db865"/>
    <path d="M50 32c-3 5-3 8 0 12 3-4 3-7 0-12z" fill="#2f8a4e"/>
    <path d="M22 44c-1 12 1 22 5 32" fill="none" stroke="#97e09f" stroke-width="4" stroke-linecap="round"/>` },
  corn: { roof: '#e9b400', x: 50, y: 46, body: `
    <path d="M50 4c18 0 26 18 26 42S66 92 50 92 24 70 24 46 32 4 50 4z" fill="#ffd84a"/>
    <path d="M36 10v24M50 4v24M64 10v24M27 24h46M25 14" stroke="#eab422" stroke-width="2.5" stroke-linecap="round"/>
    <path d="M50 99C28 98 12 82 12 52c12 6 20 14 24 24 4 6 9 10 14 12 5-2 10-6 14-12 4-10 12-18 24-24 0 30-16 46-38 47z" fill="#6bb657"/>
    <path d="M50 98c-8-4-12-12-14-22M50 98c8-4 12-12 14-22" fill="none" stroke="#4a9140" stroke-width="2.5"/>` },
  broccoli: { roof: '#1f7a6a', x: 50, y: 70, body: `
    <path d="M34 50h32c0 14 4 28 6 40 0 6-10 8-22 8s-22-2-22-8c2-12 6-26 6-40z" fill="#b7dc86"/>
    <path d="M12 46c-6-12 2-24 14-24C28 10 40 4 50 10c10-6 22 0 24 12 12 0 20 12 14 24-4 10-14 12-20 8-4 6-14 6-18 2-4 4-14 4-18-2-6 4-16 2-20-8z" fill="#3f9e58"/>
    <g fill="none" stroke="#6cc47c" stroke-width="3" stroke-linecap="round"><path d="M22 34c2-4 5-5 9-5M42 22c3-4 7-5 11-4M66 32c4-2 8-1 11 2M40 42c3-3 7-3 10-1"/></g>` },
  potato: { roof: '#96683a', x: 50, y: 56, body: `
    <path d="M42 10c22-6 40 8 42 32 2 26-6 52-32 54-26 2-38-16-36-42C17 32 24 15 42 10z" fill="#d2a066"/>
    <g fill="#a9763f"><ellipse cx="32" cy="28" rx="4" ry="2.5" transform="rotate(-30 32 28)"/><ellipse cx="66" cy="26" rx="3.5" ry="2.2"/><ellipse cx="74" cy="72" rx="3.5" ry="2.4" transform="rotate(40 74 72)"/><ellipse cx="30" cy="78" rx="3" ry="2"/></g>
    <path d="M54 10c0-6 4-9 9-9-1 6-4 9-9 9z" fill="#7bb661"/>` },
};

export const roofOf = (veg) => FOLK[veg]?.roof ?? '#777';

const eye = (cx, cy, dx, dy) => `<ellipse cx="${cx}" cy="${cy}" rx="7" ry="8.5" fill="#fff"/>
  <circle cx="${cx + dx}" cy="${cy + dy}" r="3.9" fill="${INK}"/>`;
const line = (d) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;

function face(mood, x, y) {
  const l = x - 11;
  const r = x + 11;
  if (mood === 'sleep') return line(`M${l - 6} ${y}q6 5 12 0M${r - 6} ${y}q6 5 12 0M${x - 3} ${y + 14}h6`);
  if (mood === 'dead') {
    const cross = (c) => `M${c - 5} ${y - 5}l10 10M${c + 5} ${y - 5}l-10 10`;
    return line(`${cross(l)}${cross(r)}M${x - 6} ${y + 16}q6-6 12 0`);
  }
  if (mood === 'hush') return eye(l, y, 0, 0) + eye(r, y, 0, 0)
    + `<rect x="${x - 12}" y="${y + 9}" width="24" height="10" rx="2" fill="#fff" stroke="${INK}" stroke-width="2.5"/>`
    + line(`M${x - 7} ${y + 14}h14`);
  if (mood === 'sly') return eye(l, y, 3, 1) + eye(r, y, 3, 1)
    + line(`M${l - 8} ${y - 11}l14 5M${r + 8} ${y - 11}l-14 5M${x - 9} ${y + 13}q10 8 18-2`);
  if (mood === 'wild') return `<circle cx="${l}" cy="${y}" r="9" fill="#fff"/><circle cx="${r}" cy="${y}" r="6.5" fill="#fff"/>
    <circle cx="${l}" cy="${y}" r="2.6" fill="${INK}"/><circle cx="${r + 1}" cy="${y - 1}" r="3.6" fill="${INK}"/>`
    + line(`M${x - 10} ${y + 14}q3-4 6 0t6 0 6 0`);
  return eye(l, y, 1.5, 1) + eye(r, y, 1.5, 1) + line(`M${x - 6} ${y + 13}q6 6 12 0`);
}

export function villager(veg, mood = 'awake') {
  const f = FOLK[veg] ?? FOLK.potato;
  return `<g class="folk">${f.body}<g class="face">${face(mood, f.x, f.y)}</g></g>`;
}
export const portrait = (veg, mood) => `<svg viewBox="0 0 100 100" aria-hidden="true">${villager(veg, mood)}</svg>`;

const ROOFS = [
  'M4 50 28 12q2-3 6-3l54 2q4 0 6 3l22 36q2 6-4 6H8q-6 0-4-6z',
  'M4 50Q30 44 56 6q4-5 8 0 26 38 52 44 2 6-4 6H8q-6 0-4-6z',
  'M4 50 22 24 40 26 62 4l18 20 16-4 20 30q2 6-4 6H8q-6 0-4-6z',
];
const WALLS = ['#f3dfee', '#dfe6f7', '#f7e3cf', '#dcefe3', '#e9defa'];

/**
 * A house with somebody at the window.
 * lit: the light is on. mood: the villager's face. shape: any number, picks a roof and a wall.
 */
export function house({ veg, mood = 'awake', lit = true, shape = 0, dead = false, empty = false }) {
  const roof = empty ? '#9d97bd' : roofOf(veg);
  const wall = empty ? '#c9c5df' : WALLS[shape % WALLS.length];
  const w = `w${Math.random().toString(36).slice(2, 8)}`;
  const glass = dead || empty ? '#3a2f63' : lit ? 'var(--lit, #ffd86b)' : '#4b3f7c';
  return `<svg viewBox="0 0 120 134" aria-hidden="true">
    <rect x="${shape % 2 ? 84 : 24}" y="6" width="13" height="30" rx="2" fill="#7a5a78"/>
    <path d="M12 50h96l-3 78q0 6-6 6H21q-6 0-6-6z" fill="${wall}"/>
    <path d="M12 50h96l-.4 12q-48 9-95.200 0z" fill="${INK}" opacity=".18"/>
    <path d="${ROOFS[shape % 3]}" fill="${roof}"/>
    <path d="${ROOFS[shape % 3]}" fill="none" stroke="${INK}" stroke-opacity=".16" stroke-width="3"/>
    <clipPath id="${w}"><rect x="25" y="60" width="70" height="62" rx="9"/></clipPath>
    <rect class="glass" x="25" y="60" width="70" height="62" rx="9" fill="${glass}"/>
    ${empty ? '' : `<g clip-path="url(#${w})" ${!lit && !dead ? 'opacity=".62"' : ''}>
      <g transform="translate(28 ${mood === 'dead' ? 63 : 60}) scale(.64)">${villager(veg, mood)}</g></g>`}
    <rect x="25" y="60" width="70" height="62" rx="9" fill="none" stroke="#fff" stroke-width="5"/>
    <rect x="19" y="119" width="82" height="8" rx="3" fill="#fff"/>
    ${dead ? `<g fill="#a5764a" stroke="${INK}" stroke-opacity=".35" stroke-width="2">
      <rect x="14" y="72" width="92" height="13" rx="2" transform="rotate(13 60 79)"/>
      <rect x="14" y="98" width="92" height="13" rx="2" transform="rotate(-9 60 104)"/></g>` : ''}
  </svg>`;
}

// One sign per role, drawn on a 64 grid.
const SIGNS = {
  villager: '<path d="M10 34 32 14l22 20v20H10z" fill="#8fb7e8"/><rect x="26" y="38" width="12" height="16" fill="#2a1d47"/>',
  doctor: '<rect x="8" y="20" width="48" height="34" rx="6" fill="#fff"/><path d="M22 20v-6h20v6" fill="none" stroke="#fff" stroke-width="5"/><path d="M28 26h8v7h7v8h-7v7h-8v-7h-7v-8h7z" fill="#e2445c"/>',
  police: '<path d="m32 6 8 7 11-1 1 11 7 9-7 9-1 11-11-1-8 7-8-7-11 1-1-11-7-9 7-9 1-11 11 1z" fill="#ffc83d"/><path d="m32 20 4 8 9 1-7 6 2 9-8-5-8 5 2-9-7-6 9-1z" fill="#2a1d47"/>',
  investigator: '<circle cx="27" cy="27" r="16" fill="#cfe9ff" stroke="#fff" stroke-width="6"/><path d="m39 39 15 15" stroke="#ffb03d" stroke-width="9" stroke-linecap="round"/>',
  lookout: '<path d="M4 32q28-34 56 0-28 34-56 0z" fill="#fff"/><circle cx="32" cy="32" r="12" fill="#3fae8a"/><circle cx="32" cy="32" r="5.500" fill="#2a1d47"/>',
  trapper: '<path d="M8 44q24 18 48 0" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round"/><path d="m8 40 6-16 6 14 6-18 6 18 6-18 6 18 6-14 6 16" fill="none" stroke="#c9d3e6" stroke-width="5" stroke-linejoin="round"/>',
  insane: '<path d="M32 32c4-4 9 1 6 6-4 7-15 5-17-3-3-11 9-20 20-16 14 5 17 22 8 32-11 12-31 9-38-5" fill="none" stroke="#ff9be0" stroke-width="6" stroke-linecap="round"/>',
  impostor: '<path d="M32 6c14 14 18 24 16 34-2 12-10 18-16 18s-14-6-16-18C14 30 18 20 32 6z" fill="#e8315b"/><path d="m20 32 10 4M44 32l-10 4" stroke="#fff" stroke-width="5" stroke-linecap="round"/><path d="M24 46q8 5 16 0" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>',
  silencer: '<path d="M10 14h44q4 0 4 4v22q0 4-4 4H32L20 56V44H10q-4 0-4-4V18q0-4 4-4z" fill="#fff"/><path d="m22 21 20 17M42 21 22 38" stroke="#e8315b" stroke-width="6" stroke-linecap="round"/>',
  fool: '<path d="M10 46C4 30 8 16 20 16c4 8 8 12 12 14 4-2 8-6 12-14 12 0 16 14 10 30z" fill="#a55be0"/><path d="M32 30c4-2 8-6 12-14 12 0 16 14 10 30H32z" fill="#ffc83d"/><circle cx="20" cy="15" r="5" fill="#fff"/><circle cx="44" cy="15" r="5" fill="#fff"/><rect x="9" y="45" width="46" height="9" rx="4" fill="#fff"/>',
};
export const sign = (role) => `<svg viewBox="0 0 64 64" aria-hidden="true">${SIGNS[role] ?? ''}</svg>`;

const ICONS = {
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4"/>',
  micoff: '<path d="M9 5a3 3 0 0 1 6 0v6M9 9v2a3 3 0 0 0 4.500 2.600M5 11a7 7 0 0 0 11 5.700M19 11a7 7 0 0 1-.6 2.800M12 18v4M3 3l18 18"/>',
  chat: '<path d="M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-8l-5 4v-4H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z"/>',
  help: '<path d="M8.500 9a3.500 3.500 0 1 1 5 3.200c-1 .6-1.500 1.200-1.500 2.300M12 18.500v.1"/>',
  exit: '<path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  bell: '<path d="M4 9v6h4l5 4V5L8 9zM16 9q2 3 0 6M19 6q4 6 0 12"/>',
  belloff: '<path d="M4 9v6h4l5 4V5L8 9zM16.500 9.500l5 5M21.500 9.500l-5 5"/>',
};
export const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

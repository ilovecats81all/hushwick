// The drawings: twelve cut-paper portraits, the role symbols and the interface icons.
import { SYMBOLS } from './symbols.js';
import { readCard } from './roles.js';

/** A face in profile, looking right. n: nose, l: lips, c: chin, b: brow. Then the neck and shoulders. */
const profile = ({ n = 0, l = 0, c = 0, b = 0, neck = 0, dress = 0 } = {}) => `
  M${70 + b} 40 C${71 + b} 44 ${70 + b} 46 ${71 + b * 0.6} 48 C${74 + n * 0.5} 52 ${77 + n} 56 ${79 + n} 59.5
  C${80 + n} 62 ${77 + n * 0.7} 63.5 74 63.8 C73.6 65.5 ${76 + l} 66.5 ${76 + l} 68.6 C${76 + l} 70 74.5 70.6 73.5 71
  C75 71.8 ${75.5 + l * 0.8} 73 ${75 + l * 0.7} 74.4 C74.5 76 73 76.4 73 78 C${75 + c} 80 ${75.5 + c} 83 ${73.5 + c} 85.5
  C71 88.5 66 88.5 ${60 - neck} 88 C${57 - neck} 90 ${56.5 - neck} 94 ${58 - neck} 97.5
  ${dress ? 'C66 101 76 106 79 122 L14 122 C15 108 22 102 32 98' : 'C70 100 86 104 90 122 L8 122 C10 106 20 101 33 97'}
  C36 92 36 86 33 80 C24 72 20 60 22 46 C24 28 36 20 50 20 C62 20 69 28 ${70 + b} 40 Z`;
const ink = (d) => `<path d="${d}"/>`;
const cut = (d, w = 1.6) => `<path d="${d}" class="cut" style="stroke-width:${w}"/>`;

const PEOPLE = [
  // The gentleman: top hat, high collar
  ink(profile({ n: 1, c: 1 })) + ink('M20 34 C30 28 62 26 79 33 C81 34 81 37 78 37 C62 33 36 34 22 39 C18 39 17 36 20 34 Z M29 32 L25 -2 C38 -7 58 -7 70 -3 L68 31 C56 27 40 28 29 32 Z')
    + cut('M28.5 24 C41 19.5 57 19.5 68.5 23', 2.4) + cut('M37 97 C43 90 52 92 60 99 M60 99 L68 94 L70 104 L60 99 L52 108') + ink('M66 63 C62 66 58 74 60 82 L52 80 L50 58 Z'),
  // The lady of the house: hair pinned high, earring, necklace
  ink(profile({ n: -2, l: 1, c: -1, neck: 3, dress: 1 })) + ink('M70 38 C66 26 52 16 38 20 C24 24 16 38 20 54 C22 64 30 70 38 68 C50 62 46 48 58 44 C64 42 69 42 70 38 Z M22 34 C6 32 4 14 16 8 C28 2 44 6 46 18 C46 28 34 36 22 34 Z')
    + cut('M14 16 C22 10 34 12 38 20 M12 24 C20 18 30 20 34 28 M30 40 C38 32 52 30 62 36 M27 50 C36 42 46 42 54 42') + '<circle cx="47" cy="70" r="2.4" class="dot"/>' + cut('M30 101 C40 110 54 110 63 102', 2),
  // The docker: flat cap, stubble, scarf
  ink(profile({ n: 3, l: -1, c: 3, b: 1 })) + ink('M18 44 C14 24 34 10 56 14 C66 16 74 24 76 32 L92 38 C94 40 92 43 88 42 L70 39 C54 34 36 36 24 47 Z')
    + cut('M24 40 C38 30 58 29 73 34') + cut('M50 12 C52 18 58 22 66 24') + cut('M30 98 C40 92 52 94 62 100 M28 104 C42 97 56 99 70 106 M52 100 L56 122 M44 98 L44 122'),
  // The widow: bonnet tied under the chin
  ink(profile({ n: 0, l: 0, c: 0, neck: 2, dress: 1 })) + ink('M82 30 C76 12 54 4 36 10 C14 18 6 42 16 62 C22 74 34 80 46 78 C52 72 50 62 56 54 C62 46 78 44 82 30 Z M46 76 C52 84 58 88 64 88 L62 92 C54 92 46 86 42 78 Z')
    + cut('M76 28 C64 20 46 26 42 44 C40 56 44 66 48 74', 2) + cut('M30 16 C20 28 18 46 28 62 M22 24 C14 36 14 48 20 58') + ink('M58 88 C64 92 72 90 72 96 C70 100 62 98 59 94 L62 108 L56 107 L54 92 Z'),
  // The banker: bowler and moustache
  ink(profile({ n: 2, l: 0, c: 0 })) + ink('M16 37 C20 32 26 33 30 34 C28 14 40 6 50 6 C62 6 70 16 69 32 C74 31 80 30 84 33 C85 36 80 38 74 38 C56 35 38 37 22 41 C17 41 14 40 16 37 Z')
    + cut('M30 29 C42 25 57 24.5 69 27', 2.4) + ink('M71 62 C80 62 84 66 90 63 C88 71 78 72 72 69 Z') + cut('M56 98 L66 95 L66 104 L56 99 M56 99 L50 122'),
  // The old captain: bald, full beard, pipe
  ink(profile({ n: 4, b: 2 })) + ink('M50 62 C48 56 42 58 42 66 C40 84 46 104 62 112 C76 108 84 94 80 80 C80 74 78 70 74 69 L68 68 C62 70 54 70 50 62 Z')
    + cut('M52 76 C52 90 56 100 63 106 M60 78 C60 90 63 98 68 102 M68 78 C69 88 71 92 74 94') + ink('M73 70 L94 76 L95 68 L104 69 C105 78 103 84 98 84 C94 84 92 82 91 79 L73 73 Z') + cut('M42 56 C46 53 48 58 45 62'),
  // The rider: long braid, ribbon
  ink(profile({ n: -1, l: 1, c: 0, neck: 2 })) + ink('M71 40 C68 24 54 14 38 18 C22 22 14 38 18 54 C14 62 6 66 6 78 C6 92 14 98 10 112 C20 106 24 94 20 84 C18 76 26 72 30 66 C36 60 44 58 48 48 C56 44 66 44 71 40 Z')
    + cut('M28 34 C40 24 56 26 66 36 M24 46 C34 36 46 36 56 42') + cut('M8 70 L22 76 M7 82 L21 82 M10 94 L22 90', 2) + ink('M18 56 L4 48 L8 60 L2 68 L18 62 Z') + cut('M52 100 L58 112 L68 102'),
  // The parson: wide flat hat, bands at the collar
  ink(profile({ n: 0, c: -1, b: -1 })) + ink('M4 36 C24 28 72 26 98 34 C100 36 98 39 94 39 C70 34 32 35 10 41 C4 42 1 38 4 36 Z M28 33 C28 18 38 12 50 12 C62 12 70 18 70 31 C56 28 40 29 28 33 Z')
    + cut('M29 28 C42 24 58 23.5 70 26', 2) + cut('M46 98 L62 99 M55 99 L52 116 L60 116 L61 100') + ink('M34 60 C30 74 30 84 36 90 L44 88 L46 60 Z'),
  // The stranger: hood
  ink(profile({ n: 1, l: 0, c: 1 })) + ink('M76 34 C70 14 52 2 34 8 C12 16 4 44 12 70 C14 82 10 94 4 104 L2 122 L94 122 C90 108 76 100 62 98 C52 92 50 80 54 68 C56 54 70 48 76 34 Z')
    + cut('M70 32 C58 32 46 44 46 62 C44 78 48 92 58 98', 2.2) + cut('M58 98 C56 106 58 114 62 122 M20 40 C14 58 18 78 14 98 M32 24 C24 38 24 58 28 76'),
  // The singer: short curls, high collar
  ink(profile({ n: -1, l: 2, c: -1, neck: 3, dress: 1 })) + ink('M70 34 C76 28 72 18 64 18 C62 8 48 6 44 12 C36 4 22 10 24 20 C12 20 8 34 16 40 C6 46 8 60 18 62 C16 72 28 80 36 74 C46 76 52 66 46 58 C56 58 58 48 54 44 C62 46 70 42 70 34 Z')
    + cut('M58 26 C62 24 66 26 65 31 M40 20 C46 16 52 20 50 26 M24 30 C28 26 34 28 34 34 M20 50 C26 46 32 50 30 56 M36 44 C42 40 47 44 45 50 M32 66 C36 62 42 64 41 69') + '<circle cx="51" cy="70" r="3" class="dot"/>' + cut('M31 96 C42 102 52 102 58 96 M30 101 C42 107 54 107 62 101', 1.8),
  // The constable: tall helmet
  ink(profile({ n: 0, c: 2 })) + ink('M18 40 C22 12 38 -4 50 -4 C64 -2 72 16 74 33 L84 40 C84 43 80 44 76 42 C58 36 38 38 24 46 C18 47 16 44 18 40 Z M46 -10 L54 -10 L54 0 L46 0 Z')
    + cut('M23 34 C38 28 58 27 73 32', 2.2) + '<path d="M59 10 l3 5 5 .6 -4 4 1 5.5 -5 -2.6 -5 2.6 1 -5.5 -4 -4 5 -.6z" class="dot"/>' + cut('M56 45 C57 60 60 78 64 88') + cut('M50 97 L58 97 M60 104 L60 122'),
  // The cook: headscarf knotted at the back
  ink(profile({ n: 1, l: 1, c: 0, neck: 1, dress: 1 })) + ink('M73 35 C68 18 52 12 38 16 C22 20 14 36 18 54 L4 60 L10 66 L2 76 L20 68 C28 66 34 60 40 54 C50 46 64 44 73 41 Z')
    + cut('M70 36 C56 34 38 40 24 56', 2.2) + ink('M40 54 C36 62 38 70 44 72 L50 60 Z') + cut('M36 100 L34 122 M56 100 L60 122 M36 108 L58 108'),
];

export const TINTS = ['#b8cad1', '#d9b7a6', '#c3c49a', '#b9b5cf', '#dcc58d', '#a9c4b3', '#d3a9ab', '#c9c3b4', '#9fb4c9', '#e0b98c', '#aab7a0', '#ccb0c2'];

/** An oval portrait. flip: looking left. */
export const portrait = (face, { flip = false } = {}) => `<svg viewBox="0 0 100 122" class="portrait" style="--tint:${TINTS[face % 12]}" aria-hidden="true">
  <ellipse cx="50" cy="61" rx="49.5" ry="60.5" class="mat"/>
  <g clip-path="inset(0 round 50%)"><g transform="${flip ? 'translate(88 27) scale(-.78 .78)' : 'translate(12 27) scale(.78)'}">${PEOPLE[face % 12]}</g></g></svg>`;

/** The symbol of a role on the colour of its side. c is a card, or null for "nobody can tell". */
export function sign(c) {
  if (!c) return '<span class="sign unknown" aria-hidden="true">?</span>';
  const { side, role } = readCard(c);
  return `<svg viewBox="-60 -60 632 632" class="sign ${side}" aria-hidden="true">${SYMBOLS[role]}</svg>`;
}

const ICONS = {
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4"/>',
  micoff: '<path d="M9 5a3 3 0 0 1 6 0v6M9 9v2a3 3 0 0 0 4.5 2.6M5 11a7 7 0 0 0 11 5.7M19 11a7 7 0 0 1-.6 2.8M12 18v4M3 3l18 18"/>',
  chat: '<path d="M3 4h18v13h-9l-5 4v-4H3z"/>',
  help: '<path d="M8.5 9a3.5 3.5 0 1 1 5 3.2c-1 .6-1.5 1.2-1.5 2.3M12 18.5v.1"/>',
  exit: '<path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  bell: '<path d="M4 9v6h4l5 4V5L8 9zM16 9q2 3 0 6M19 6q4 6 0 12"/>',
  belloff: '<path d="M4 9v6h4l5 4V5L8 9zM16.5 9.5l5 5M21.5 9.5l-5 5"/>',
};
export const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true">${ICONS[name]}</svg>`;

// 30 house vaults made from the three campaign buildings.
const remap = (v, at, heading) => ({
  ...v,
  tiles: v.tiles.map((_, i) => { const [c, r] = at(i % v.cols, Math.floor(i / v.cols), v); return v.tiles[r * v.cols + c]; }),
  guards: v.guards.map((g) => ({...g, initialHeading: heading(g.initialHeading),
    waypoints: g.waypoints.map((w) => { const [col, row] = at(w.col, w.row, v); return {col, row}; })})),
});
const flips = [
  (v) => v,
  (v) => remap(v, (c, r) => [v.cols - 1 - c, r], (h) => -h),
  (v) => remap(v, (c, r) => [c, v.rows - 1 - r], (h) => Math.PI - h),
  (v) => remap(v, (c, r) => [v.cols - 1 - c, v.rows - 1 - r], (h) => h + Math.PI),
];

// Moves the loot to other floor tiles that can be walked to without touching a trap.
function moveLoot(v, seed) {
  const trap = (i) => /laser|tripwire/.test(String(v.tiles[i]));
  const near = (i) => [i - 1, i + 1, i - v.cols, i + v.cols].filter((n) => n >= 0 && n < v.tiles.length);
  const safe = (i) => v.tiles[i] !== 'wall' && !trap(i) && !near(i).some(trap);
  const seen = [v.tiles.indexOf('start')];
  for (const i of seen) for (const n of near(i)) if (!seen.includes(n) && v.tiles[n] !== 'wall' && !trap(n)) seen.push(n);
  const free = seen.filter((i) => v.tiles[i] === 'floor' && safe(i));
  const count = v.tiles.filter((t) => t === 'loot').length;
  if (free.length < count) return v;
  const tiles = v.tiles.map((t) => (t === 'loot' ? 'floor' : t));
  for (let n = 0; n < count; n++) {
    seed = (seed * 48271) % 2147483647;
    tiles[free.splice(seed % free.length, 1)[0]] = 'loot';
  }
  return {...v, tiles};
}

const NAMES = ['Night Shift', 'Glass Eye', 'Iron Bank', 'Back Door', 'Cold Gallery', 'The Bunker',
  'Silent Ledger', 'Red Curtain', 'Deep Lock', 'Paper Trail', 'Marble Ghost', 'Last Watch',
  'Copper Crown', 'Blind Corner', 'Zero Hour', 'Velvet Trap', 'Black Archive', 'Sleeping Giant',
  'Midnight Mint', 'Hollow Hall', 'Steel Lullaby', 'Foxglove', 'The Long Con', 'Glass Jaw',
  'Quiet Storm', 'Gold Fever', 'Dead Drop', 'Ivory Cage', 'Final Toll', 'Crown Jewels'];

export function houseLayouts(base) {
  // The first six keep their old order, so vaults already open are not doubled.
  const shapes = flips.flatMap((flip) => base.map(flip));
  return NAMES.map((name, i) => {
    const shape = shapes[i % shapes.length];
    return {name, pot: [5, 10, 20, 10, 15, 25][i % 6], vault: i < shapes.length ? shape : moveLoot(shape, i * 7919)};
  });
}

// Twelve original rooms: four styles, each at three difficulties.
const W = 17;
const H = 15;
const STYLES = [
  {names: ['Lobby Grid', 'Pillar Court', 'Pillar Fortress'], theme: 'museum',
    wall: (c, r) => c % 3 === 0 && r % 3 === 0},
  {names: ['Stack Room', 'Long Aisles', 'The Catacombs'], theme: 'bunker',
    wall: (c, r) => c % 3 === 0 && r !== 1 && r !== 7 && r !== 13},
  {names: ['Ring Office', 'Twin Rings', 'The Citadel'], theme: 'bank',
    wall: (c, r) => [2, 5].includes(Math.min(c, r, W - 1 - c, H - 1 - r)) && c !== 8 && r !== 7},
  {names: ['Corner Suite', 'Penthouse Maze', 'Sky Labyrinth'], theme: 'tower',
    wall: (c, r) => (r % 4 === 0 && (c + r) % 7 > 1) || (c % 4 === 0 && (c * 3 + r) % 6 === 0)},
];
const LEVELS = [{stars: '★', guards: 2, traps: 2, loot: 2, pot: 5}, {stars: '★★', guards: 4, traps: 5, loot: 3, pot: 15},
  {stars: '★★★', guards: 6, traps: 9, loot: 4, pot: 40}];

function room(style, level, seed) {
  const rand = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const at = (c, r) => r * W + c;
  const tiles = Array.from({length: W * H}, (_, i) => {
    const c = i % W, r = Math.floor(i / W);
    return c === 0 || r === 0 || c === W - 1 || r === H - 1 || style.wall(c, r) ? 'wall' : 'floor';
  });
  const start = at(1, H - 2);
  tiles[start] = 'start';
  const near = (i) => [i - 1, i + 1, i - W, i + W];
  const reach = [start];
  for (const i of reach) for (const n of near(i)) if (tiles[n] && tiles[n] !== 'wall' && !reach.includes(n)) reach.push(n);
  const dist = (a, b) => Math.abs((a % W) - (b % W)) + Math.abs(Math.floor(a / W) - Math.floor(b / W));
  const used = [start];
  const pick = (ok, gap) => {
    const free = reach.filter((i) => tiles[i] === 'floor' && used.every((u) => dist(i, u) >= gap) && ok(i));
    if (!free.length) return null;
    const i = free[rand(free.length)];
    used.push(i);
    return i;
  };
  const exit = pick((i) => dist(i, start) > 18, 1) ?? reach[reach.length - 1];
  tiles[exit] = 'exit';
  for (let n = 0; n < level.loot; n++) { const i = pick(() => true, 4); if (i !== null) tiles[i] = 'loot'; }
  const ammo = pick(() => true, 3);
  if (ammo !== null) tiles[ammo] = 'ammo';
  // Traps sit in narrow passages, turned to cross the way you walk. Dash to get through.
  for (let n = 0; n < level.traps; n++) {
    const i = pick((t) => (tiles[t - 1] === 'wall' && tiles[t + 1] === 'wall') || (tiles[t - W] === 'wall' && tiles[t + W] === 'wall'), 3)
      ?? pick(() => true, 3);
    if (i === null) continue;
    const vertical = tiles[i - 1] === 'wall' && tiles[i + 1] === 'wall';
    tiles[i] = `${n % 2 ? 'tripwire' : 'laser'}_${vertical ? 'h' : 'v'}`;
  }
  // Guards patrol straight open runs, away from the entrance.
  const guards = [];
  for (let tries = 0; guards.length < level.guards && tries < 400; tries++) {
    const i = reach[rand(reach.length)];
    const step = rand(2) ? 1 : W;
    const run = [i, i + step, i + 2 * step, i + 3 * step, i + 4 * step];
    if (run.some((t) => !['floor', 'loot'].includes(tiles[t]) || dist(t, start) < 6)) continue;
    if (guards.some((g) => dist(at(g.waypoints[0].col, g.waypoints[0].row), i) < 4)) continue;
    const cell = (t) => ({col: t % W, row: Math.floor(t / W)});
    guards.push({id: `g${guards.length}`, waypoints: [cell(i), cell(run[4])], initialHeading: step === 1 ? -Math.PI / 2 : Math.PI});
  }
  return {tiles, guards, buildingTheme: style.theme, cols: W, rows: H};
}

export const extraLayouts = (base) => STYLES.flatMap((style, s) => LEVELS.map((level, l) => ({
  name: `${style.names[l]} ${level.stars}`, pot: level.pot,
  vault: {...base[0], ...room(style, level, 1009 + s * 131 + l * 17)},
})));

// A floor plan: rooms of different sizes, doorways, a few knocked-through walls and furniture.
function plan(seed) {
  const rand = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const walls = new Set();
  const at = (c, r) => r * W + c;
  const split = (x0, y0, x1, y1, depth) => {
    const wide = x1 - x0 >= y1 - y0;
    const [a, b] = wide ? [x0, x1] : [y0, y1];
    if (depth === 0 || b - a < 6) return;
    const cut = a + 3 + rand(b - a - 5);
    const [from, to] = wide ? [y0, y1] : [x0, x1];
    const door = from + rand(to - from);
    for (let i = from; i <= to; i++) if (i !== door && i !== door + 1) walls.add(wide ? at(cut, i) : at(i, cut));
    if (wide) { split(x0, y0, cut - 1, y1, depth - 1); split(cut + 1, y0, x1, y1, depth - 1); }
    else { split(x0, y0, x1, cut - 1, depth - 1); split(x0, cut + 1, x1, y1, depth - 1); }
  };
  split(1, 1, W - 2, H - 2, 4);
  const inside = (i) => i % W > 0 && i % W < W - 1 && i >= W && i < W * (H - 1);
  const open = (i) => inside(i) && !walls.has(i);
  const connected = () => {
    const all = Array.from({length: W * H}, (_, i) => i).filter(open);
    const seen = new Set([all[0]]);
    for (const i of seen) for (const n of [i - 1, i + 1, i - W, i + W]) if (open(n)) seen.add(n);
    return seen.size === all.length;
  };
  const entrance = [at(1, H - 2), at(2, H - 2), at(1, H - 3)];
  entrance.forEach((i) => walls.delete(i));
  for (const i of [...walls]) if (rand(12) === 0) walls.delete(i); // odd-shaped rooms
  for (let n = 0; n < 40; n++) {
    const i = at(1 + rand(W - 2), 1 + rand(H - 2));
    if (!open(i) || entrance.includes(i)) continue;
    walls.add(i);
    if (!connected()) walls.delete(i);
  }
  return connected() ? (c, r) => walls.has(at(c, r)) : plan(seed + 1);
}

const BUILDINGS = [
  {name: 'The Duplex', theme: 'museum', pot: 20, levels: [0, 1]},
  {name: 'Vanta Mansion', theme: 'bank', pot: 35, levels: [0, 1, 2]},
  {name: 'Meridian Skyscraper', theme: 'tower', pot: 60, levels: [0, 1, 1, 2, 2]},
];

export const buildingLayouts = (base) => BUILDINGS.map((b, n) => {
  const floors = b.levels.map((level, f) => room({wall: plan(5003 + n * 977 + f * 131), theme: b.theme}, LEVELS[level], 2003 + n * 311 + f * 53));
  return {name: `${b.name} (${floors.length} floors)`, pot: b.pot, vault: {...base[0], ...floors[0], floors}};
});

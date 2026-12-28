import {TILE_SIZE} from './constants';
import type {
  BuildingThemeId,
  GridCell,
  GuardSpawn,
  LaserTrap,
  TileKind,
  TripwireTrap,
  VaultBlueprint,
} from './types';
import {getBuildingStyle} from './components/VaultTextures';

export const VAULT_COLS = 17;
export const VAULT_ROWS = 15;

/** Lightweight deterministic integrity checksum for verified vault blueprints. */
export function computeVaultChecksum(
  tiles: TileKind[],
  cols: number,
  rows: number,
): string {
  let hash = 2166136261 >>> 0;
  const tag = `${cols}x${rows}:`;
  for (let i = 0; i < tag.length; i++) {
    hash ^= tag.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  for (let i = 0; i < tiles.length; i++) {
    const code = tiles[i].charCodeAt(0) + (tiles[i].charCodeAt(1) ?? 0) * 3;
    hash ^= code + (i & 15);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash.toString(16).toUpperCase().padStart(8, '0');
}

export function gridToWorldX(col: number, cols = VAULT_COLS): number {
  return (col - (cols - 1) / 2) * TILE_SIZE;
}

export function gridToWorldZ(row: number, rows = VAULT_ROWS): number {
  return (row - (rows - 1) / 2) * TILE_SIZE;
}

export function worldToGrid(
  x: number,
  z: number,
  cols = VAULT_COLS,
  rows = VAULT_ROWS,
): GridCell {
  const col = Math.round(x / TILE_SIZE + (cols - 1) / 2);
  const row = Math.round(z / TILE_SIZE + (rows - 1) / 2);
  return {col, row};
}

export function isWallAtCell(
  tiles: readonly TileKind[],
  col: number,
  row: number,
  cols = VAULT_COLS,
  rows = VAULT_ROWS,
): boolean {
  if (col < 0 || col >= cols || row < 0 || row >= rows) return true;
  return tiles[row * cols + col] === 'wall';
}

export const WALL_THICKNESS = 0.5;

/** Thin wall pieces for one tile, as [dx, dz, width, depth]: a post plus arms to neighbouring walls. */
export function wallBoxes(
  tiles: readonly TileKind[], col: number, row: number, cols: number, rows: number,
): Array<[number, number, number, number]> {
  const t = WALL_THICKNESS;
  const arm = (TILE_SIZE - t) / 2;
  const off = t / 2 + arm / 2;
  const at = (c: number, r: number) =>
    c >= 0 && c < cols && r >= 0 && r < rows && tiles[r * cols + c] === 'wall';
  const out: Array<[number, number, number, number]> = [[0, 0, t, t]];
  if (at(col - 1, row)) out.push([-off, 0, arm, t]);
  if (at(col + 1, row)) out.push([off, 0, arm, t]);
  if (at(col, row - 1)) out.push([0, -off, t, arm]);
  if (at(col, row + 1)) out.push([0, off, t, arm]);
  return out;
}

export function isPointBlockedByWall(
  tiles: readonly TileKind[],
  x: number,
  z: number,
  cols = VAULT_COLS,
  rows = VAULT_ROWS,
): boolean {
  const cell = worldToGrid(x, z, cols, rows);
  if (!isWallAtCell(tiles, cell.col, cell.row, cols, rows)) return false;
  const lx = x - gridToWorldX(cell.col, cols);
  const lz = z - gridToWorldZ(cell.row, rows);
  return wallBoxes(tiles, cell.col, cell.row, cols, rows).some(
    ([dx, dz, w, d]) => Math.abs(lx - dx) <= w / 2 && Math.abs(lz - dz) <= d / 2,
  );
}

/** Ray-march line-of-sight check between two world positions. */
export function hasLineOfSight(
  tiles: readonly TileKind[],
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cols = VAULT_COLS,
  rows = VAULT_ROWS,
): boolean {
  const dist = Math.hypot(bx - ax, bz - az);
  const steps = Math.max(2, Math.ceil(dist / 0.22));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const sx = ax + (bx - ax) * t;
    const sz = az + (bz - az) * t;
    if (isPointBlockedByWall(tiles, sx, sz, cols, rows)) {
      return false;
    }
  }
  return true;
}

/** Computes clipped ray distance from (ox, oz) along unit direction (dx, dz). */
export function castWallRayDistance(
  tiles: readonly TileKind[],
  ox: number,
  oz: number,
  dx: number,
  dz: number,
  maxDist: number,
  cols = VAULT_COLS,
  rows = VAULT_ROWS,
): number {
  const step = 0.16;
  const maxSteps = Math.ceil(maxDist / step);
  for (let i = 1; i <= maxSteps; i++) {
    const d = Math.min(maxDist, i * step);
    const px = ox + dx * d;
    const pz = oz + dz * d;
    if (isPointBlockedByWall(tiles, px, pz, cols, rows)) {
      return Math.max(0.25, d - step * 0.35);
    }
  }
  return maxDist;
}

function parseAsciiVault(
  id: string,
  name: string,
  subtitle: string,
  buildingTheme: BuildingThemeId,
  difficulty: VaultBlueprint['difficulty'],
  ascii: string[],
  customGuards?: GuardSpawn[],
): VaultBlueprint {
  const rows = ascii.length;
  const cols = ascii[0].length;
  const tiles: TileKind[] = [];
  const autoGuards: GuardSpawn[] = [];

  for (let r = 0; r < rows; r++) {
    const line = ascii[r];
    for (let c = 0; c < cols; c++) {
      const ch = line[c] ?? '#';
      switch (ch) {
        case '#':
          tiles.push('wall');
          break;
        case 'S':
          tiles.push('start');
          break;
        case 'E':
          tiles.push('exit');
          break;
        case 'L':
          tiles.push('loot');
          break;
        case 'A':
          tiles.push('ammo');
          break;
        case '-':
          tiles.push('laser_h');
          break;
        case '|':
          tiles.push('laser_v');
          break;
        case 't':
          tiles.push('tripwire_h');
          break;
        case 'v':
          tiles.push('tripwire_v');
          break;
        case 'G':
          tiles.push('guard');
          autoGuards.push({
            id: `g-${c}-${r}`,
            waypoints: [{col: c, row: r}],
            initialHeading: 0,
          });
          break;
        default:
          tiles.push('floor');
          break;
      }
    }
  }

  return {
    id,
    name,
    subtitle,
    buildingTheme,
    buildingLabel: getBuildingStyle(buildingTheme).label,
    difficulty,
    cols,
    rows,
    tiles,
    guards: customGuards ?? autoGuards,
    checksum: computeVaultChecksum(tiles, cols, rows),
  };
}

/** Generate simple patrol waypoints for a guard placed in Vault Builder. */
export function buildPatrolWaypoints(
  tiles: readonly TileKind[],
  col: number,
  row: number,
  cols = VAULT_COLS,
  rows = VAULT_ROWS,
): GridCell[] {
  const walk = (c: number, r: number) => !isWallAtCell(tiles, c, r, cols, rows);
  const pts: GridCell[] = [{col, row}];

  let maxRight = col;
  while (maxRight - col < 3 && walk(maxRight + 1, row)) maxRight++;
  let maxLeft = col;
  while (col - maxLeft < 3 && walk(maxLeft - 1, row)) maxLeft--;

  let maxDown = row;
  while (maxDown - row < 3 && walk(col, maxDown + 1)) maxDown++;
  let maxUp = row;
  while (row - maxUp < 3 && walk(col, maxUp - 1)) maxUp--;

  const horizSpan = maxRight - maxLeft;
  const vertSpan = maxDown - maxUp;

  if (horizSpan >= vertSpan && horizSpan > 0) {
    if (maxLeft !== col || maxRight !== col) {
      return [
        {col: maxLeft, row},
        {col: maxRight, row},
      ];
    }
  } else if (vertSpan > 0) {
    return [
      {col, row: maxUp},
      {col, row: maxDown},
    ];
  }
  return pts;
}

/**
 * Expands any guard waypoint list into strictly adjacent, 100% wall-free
 * orthogonal grid cells via BFS so guards can NEVER pass through walls
 * (even around corners or across player-edited Vault Builder walls).
 */
export function expandGuardPatrolPath(
  tiles: readonly TileKind[],
  waypoints: readonly GridCell[],
  cols = VAULT_COLS,
  rows = VAULT_ROWS,
): GridCell[] {
  const valid = waypoints.filter(
    (wp) => !isWallAtCell(tiles, wp.col, wp.row, cols, rows),
  );
  if (valid.length <= 1) return valid.length === 1 ? [valid[0]] : [];

  const expanded: GridCell[] = [valid[0]];
  for (let i = 0; i < valid.length - 1; i++) {
    const a = valid[i];
    const b = valid[i + 1];
    const seg = findGridPath(tiles, a, b, cols, rows, false);
    if (seg && seg.length > 1) {
      for (let s = 1; s < seg.length; s++) {
        expanded.push(seg[s]);
      }
    }
  }
  return expanded;
}

export function extractVaultEntities(blueprint: VaultBlueprint): {
  startCell: GridCell;
  exitCell: GridCell;
  lootCells: GridCell[];
  ammoCells: GridCell[];
  lasers: LaserTrap[];
  tripwires: TripwireTrap[];
  guards: GuardSpawn[];
} {
  let startCell: GridCell = {col: 1, row: blueprint.rows - 2};
  let exitCell: GridCell = {col: blueprint.cols - 2, row: 1};
  const lootCells: GridCell[] = [];
  const ammoCells: GridCell[] = [];
  const lasers: LaserTrap[] = [];
  const tripwires: TripwireTrap[] = [];
  const tileGuards: GuardSpawn[] = [];

  for (let r = 0; r < blueprint.rows; r++) {
    for (let c = 0; c < blueprint.cols; c++) {
      const t = blueprint.tiles[r * blueprint.cols + c];
      if (t === 'start') startCell = {col: c, row: r};
      else if (t === 'exit') exitCell = {col: c, row: r};
      else if (t === 'loot') lootCells.push({col: c, row: r});
      else if (t === 'ammo') ammoCells.push({col: c, row: r});
      else if (t === 'laser_h' || t === 'laser_v') {
        lasers.push({
          id: `las-${c}-${r}`,
          col: c,
          row: r,
          axis: t === 'laser_h' ? 'h' : 'v',
          phaseOffset: ((c * 3 + r * 5) % 4) * 0.55,
        });
      } else if (t === 'tripwire_h' || t === 'tripwire_v') {
        tripwires.push({
          id: `trip-${c}-${r}`,
          col: c,
          row: r,
          axis: t === 'tripwire_h' ? 'h' : 'v',
        });
      } else if (t === 'guard') {
        tileGuards.push({
          id: `g-${c}-${r}`,
          waypoints: buildPatrolWaypoints(
            blueprint.tiles,
            c,
            r,
            blueprint.cols,
            blueprint.rows,
          ),
          initialHeading: 0,
        });
      }
    }
  }

  return {
    startCell,
    exitCell,
    lootCells,
    ammoCells,
    lasers,
    tripwires,
    guards: blueprint.guards.length > 0 ? blueprint.guards : tileGuards,
  };
}

/** BFS/Dijkstra shortest path between two cells. */
export function findGridPath(
  tiles: readonly TileKind[],
  from: GridCell,
  to: GridCell,
  cols = VAULT_COLS,
  rows = VAULT_ROWS,
  avoidTraps = false,
): GridCell[] | null {
  const key = (c: number, r: number) => r * cols + c;
  const dist = new Float32Array(cols * rows);
  dist.fill(Infinity);
  const prev = new Int32Array(cols * rows);
  prev.fill(-1);

  const startK = key(from.col, from.row);
  const goalK = key(to.col, to.row);
  if (isWallAtCell(tiles, from.col, from.row, cols, rows)) return null;
  if (isWallAtCell(tiles, to.col, to.row, cols, rows)) return null;

  dist[startK] = 0;
  const open: number[] = [startK];
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  while (open.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (dist[open[i]] < dist[open[bestIdx]]) bestIdx = i;
    }
    const cur = open.splice(bestIdx, 1)[0];
    if (cur === goalK) break;
    const cc = cur % cols;
    const cr = Math.floor(cur / cols);

    for (const [dc, dr] of dirs) {
      const nc = cc + dc;
      const nr = cr + dr;
      if (isWallAtCell(tiles, nc, nr, cols, rows)) continue;
      const nk = key(nc, nr);
      const tile = tiles[nk];
      let cost = 1;
      if (avoidTraps) {
        if (tile === 'laser_h' || tile === 'laser_v') cost = 2.4;
        else if (tile === 'tripwire_h' || tile === 'tripwire_v') cost = 2.0;
        else if (tile === 'guard') cost = 3.0;
      }
      const nd = dist[cur] + cost;
      if (nd < dist[nk]) {
        dist[nk] = nd;
        prev[nk] = cur;
        if (!open.includes(nk)) open.push(nk);
      }
    }
  }

  if (!Number.isFinite(dist[goalK])) return null;
  const path: GridCell[] = [];
  let cur = goalK;
  while (cur !== -1) {
    path.push({col: cur % cols, row: Math.floor(cur / cols)});
    if (cur === startK) break;
    cur = prev[cur];
  }
  path.reverse();
  return path;
}

export interface VaultValidationResult {
  valid: boolean;
  reason: string;
  lootReachable: number;
  lootTotal: number;
}

/** Ensures custom or campaign vaults have reachable loot cores and exit. */
export function validateVaultBlueprint(
  blueprint: VaultBlueprint,
): VaultValidationResult {
  const startCount = blueprint.tiles.filter((t) => t === 'start').length;
  const exitCount = blueprint.tiles.filter((t) => t === 'exit').length;
  const {startCell, exitCell, lootCells} = extractVaultEntities(blueprint);

  if (startCount !== 1) {
    return {
      valid: false,
      reason: 'Place exactly 1 Start pad.',
      lootReachable: 0,
      lootTotal: lootCells.length,
    };
  }
  if (exitCount !== 1) {
    return {
      valid: false,
      reason: 'Place exactly 1 Exit pad.',
      lootReachable: 0,
      lootTotal: lootCells.length,
    };
  }
  if (lootCells.length === 0) {
    return {
      valid: false,
      reason: 'Place at least 1 Loot core.',
      lootReachable: 0,
      lootTotal: 0,
    };
  }

  let reachable = 0;
  for (const loot of lootCells) {
    if (
      findGridPath(blueprint.tiles, startCell, loot, blueprint.cols, blueprint.rows)
    ) {
      reachable++;
    }
  }
  if (reachable < lootCells.length) {
    return {
      valid: false,
      reason: 'A Loot core is walled off.',
      lootReachable: reachable,
      lootTotal: lootCells.length,
    };
  }
  if (
    !findGridPath(
      blueprint.tiles,
      startCell,
      exitCell,
      blueprint.cols,
      blueprint.rows,
    )
  ) {
    return {
      valid: false,
      reason: 'Exit pad is walled off.',
      lootReachable: reachable,
      lootTotal: lootCells.length,
    };
  }

  return {
    valid: true,
    reason: 'Path integrity verified.',
    lootReachable: reachable,
    lootTotal: lootCells.length,
  };
}

/**
 * 3 Larger Multi-Wing Campaign Vault Facilities (17 x 15 grid = 255 tiles each).
 * Designed with flanking corridors, ammo caches, laser doors, and overlapping
 * guard patrols so tactical takedowns vs. witness stealth shine!
 */
export const CAMPAIGN_VAULTS: readonly VaultBlueprint[] = [
  parseAsciiVault(
    'vault-1',
    'Outer Wing',
    'Art-Deco Bank — marble lobby, brass colonnades, 3 cores.',
    'bank',
    'I',
    [
      '#################',
      '#L....#####....E#',
      '#...#.#.L.#.....#',
      '#.....#...#.....#',
      '#...#.#...#.#...#',
      '#.###...A...###.#',
      '#...............#',
      '#...#...|...#...#',
      '##.###.###.###.##',
      '#...#...L...#...#',
      '#.A.#..###..#.-.#',
      '#...............#',
      '#.###.##.##.###.#',
      '#S..............#',
      '#################',
    ],
    [
      {
        id: 'g1-lobby',
        waypoints: [
          {col: 1, row: 11},
          {col: 7, row: 11},
        ],
        initialHeading: -Math.PI / 2,
      },
      {
        id: 'g1-mid',
        waypoints: [
          {col: 6, row: 6},
          {col: 10, row: 6},
        ],
        initialHeading: -Math.PI / 2,
      },
      {
        id: 'g1-west',
        waypoints: [
          {col: 1, row: 3},
          {col: 1, row: 7},
        ],
        initialHeading: Math.PI,
      },
      {
        id: 'g1-north',
        waypoints: [
          {col: 12, row: 1},
          {col: 12, row: 3},
          {col: 15, row: 3},
          {col: 15, row: 7},
        ],
        initialHeading: Math.PI,
      },
    ],
  ),
  parseAsciiVault(
    'vault-2',
    'Central Atrium',
    'Glass Museum — alabaster galleries, twin laser wings, 5 patrols.',
    'museum',
    'II',
    [
      '#################',
      '#E..|#..L..#|..L#',
      '#.##.#.###.#.##.#',
      '#....t.....t....#',
      '#.##.##-#-##.##.#',
      '#.#..#..A..#..#.#',
      '#.#.-#.###.#.-#.#',
      '#....|..L..|....#',
      '#.##.#.###.#.##.#',
      '#....t.....t....#',
      '#.##.###-###.##.#',
      '#.#..#..A..#..#.#',
      '#...L#.....#....#',
      '#S..............#',
      '#################',
    ],
    [
      {
        id: 'g2-south',
        waypoints: [
          {col: 6, row: 13},
          {col: 13, row: 13},
        ],
        initialHeading: -Math.PI / 2,
      },
      {
        id: 'g2-east-patrol',
        waypoints: [
          {col: 15, row: 11},
          {col: 15, row: 3},
        ],
        initialHeading: 0,
      },
      {
        id: 'g2-mid-row',
        waypoints: [
          {col: 1, row: 9},
          {col: 15, row: 9},
        ],
        initialHeading: -Math.PI / 2,
      },
      {
        id: 'g2-upper',
        waypoints: [
          {col: 1, row: 3},
          {col: 11, row: 3},
        ],
        initialHeading: -Math.PI / 2,
      },
      {
        id: 'g2-north',
        waypoints: [
          {col: 6, row: 1},
          {col: 10, row: 1},
        ],
        initialHeading: Math.PI / 2,
      },
    ],
  ),
  parseAsciiVault(
    'vault-3',
    'Grand Bullion',
    'Bullion Bunker — steel blast walls, cooling towers, 6 sentries.',
    'bunker',
    'III',
    [
      '#################',
      '#L..#...E...#..L#',
      '#.#.#-#####-#.#.#',
      '#.#....t.t....#.#',
      '#.#.##.###.##.#.#',
      '#...#A..L..A#...#',
      '#.#-#.#-#-#.#-#.#',
      '#.....|...|.....#',
      '#.#-#.#-#-#.#-#.#',
      '#...#...L...#...#',
      '#.#.##.###.##.#.#',
      '#.#....t.t....#.#',
      '#.###.#.#.#.###.#',
      '#S..............#',
      '#################',
    ],
    [
      {
        id: 'g3-south-west',
        waypoints: [
          {col: 3, row: 11},
          {col: 9, row: 11},
        ],
        initialHeading: -Math.PI / 2,
      },
      {
        id: 'g3-south-east',
        waypoints: [
          {col: 13, row: 11},
          {col: 7, row: 11},
        ],
        initialHeading: Math.PI / 2,
      },
      {
        id: 'g3-mid-west',
        waypoints: [
          {col: 1, row: 9},
          {col: 1, row: 3},
        ],
        initialHeading: 0,
      },
      {
        id: 'g3-mid-east',
        waypoints: [
          {col: 15, row: 3},
          {col: 15, row: 9},
        ],
        initialHeading: Math.PI,
      },
      {
        id: 'g3-north',
        waypoints: [
          {col: 3, row: 3},
          {col: 13, row: 3},
        ],
        initialHeading: -Math.PI / 2,
      },
      {
        id: 'g3-core',
        waypoints: [
          {col: 6, row: 7},
          {col: 10, row: 7},
        ],
        initialHeading: -Math.PI / 2,
      },
    ],
  ),
];

/** Starter template for the player's custom 17x15 Vault Builder. */
export function createStarterCustomVault(): VaultBlueprint {
  return parseAsciiVault(
    'custom-vault',
    'My Facility',
    'Cyber Tower — design traps, verify your run, then block AI raiders.',
    'tower',
    'CUSTOM',
    [
      '#################',
      '#L...#..L..#...E#',
      '#.##.#.###.#.##.#',
      '#....#..A..#....#',
      '#.##.#.###.#.##.#',
      '#...t..#-#..t...#',
      '#.##.#..G..#.##.#',
      '#....|..L..|....#',
      '#.##.###.###.##.#',
      '#.#..G.....G..#.#',
      '#.#.-#.###.#.-#.#',
      '#....t.....t....#',
      '#.####.#.#.####.#',
      '#S..............#',
      '#################',
    ],
  );
}

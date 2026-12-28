import * as THREE from 'three';
import type {BuildingThemeId} from '../types';

function makeCanvasTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, s: number) => void,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    draw(ctx, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export interface VaultTextureSet {
  floorColor: THREE.CanvasTexture;
  floorRoughness: THREE.CanvasTexture;
  wallColor: THREE.CanvasTexture;
  wallTrim: THREE.CanvasTexture;
  hazardStripe: THREE.CanvasTexture;
  exitPad: THREE.CanvasTexture;
}

export interface BuildingStyle {
  id: BuildingThemeId;
  label: string;
  shortLabel: string;
  accentHex: string;
  bgColor: string;
  fogColor: string;
  apronColor: string;
  inlayColor: string;
  dustColor: string;
  ambientColor: string;
  ambientIntensity: number;
  sunColor: string;
  sunIntensity: number;
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  floorRoughness: number;
  floorMetalness: number;
  wallRoughness: number;
  wallMetalness: number;
  minimapBg: string;
  minimapFloor: string;
  minimapWall: string;
  minimapWallInner: string;
  minimapBorder: string;
  badgeClass: string;
}

export const BUILDING_STYLES: Record<BuildingThemeId, BuildingStyle> = {
  bank: {
    id: 'bank',
    label: 'Art-Deco Bank',
    shortLabel: 'Bank',
    accentHex: '#d4a64a',
    bgColor: '#0e0c14',
    fogColor: '#12101a',
    apronColor: '#151218',
    inlayColor: '#d4a64a',
    dustColor: '#fde68a',
    ambientColor: '#a89274',
    ambientIntensity: 1.65,
    sunColor: '#ffe7bd',
    sunIntensity: 3.3,
    hemiSkyColor: '#c9b492',
    hemiGroundColor: '#4c3a2b',
    hemiIntensity: 1.25,
    floorRoughness: 0.38,
    floorMetalness: 0.22,
    wallRoughness: 0.52,
    wallMetalness: 0.28,
    minimapBg: '#120f17',
    minimapFloor: '#1d1824',
    minimapWall: '#6d5034',
    minimapWallInner: '#9b7444',
    minimapBorder: 'border-amber-400/60',
    badgeClass: 'text-amber-300 bg-amber-950/70 border-amber-500/40',
  },
  museum: {
    id: 'museum',
    label: 'Glass Museum',
    shortLabel: 'Museum',
    accentHex: '#67e8f9',
    bgColor: '#07141c',
    fogColor: '#0a1c26',
    apronColor: '#0c1c26',
    inlayColor: '#94a3b8',
    dustColor: '#bae6fd',
    ambientColor: '#8ebad0',
    ambientIntensity: 1.75,
    sunColor: '#e0f4ff',
    sunIntensity: 3.5,
    hemiSkyColor: '#b5e3f7',
    hemiGroundColor: '#3c5666',
    hemiIntensity: 1.35,
    floorRoughness: 0.3,
    floorMetalness: 0.18,
    wallRoughness: 0.44,
    wallMetalness: 0.32,
    minimapBg: '#07151f',
    minimapFloor: '#102736',
    minimapWall: '#3b6a7d',
    minimapWallInner: '#6ca4b8',
    minimapBorder: 'border-cyan-300/60',
    badgeClass: 'text-cyan-200 bg-cyan-950/70 border-cyan-400/40',
  },
  bunker: {
    id: 'bunker',
    label: 'Bullion Bunker',
    shortLabel: 'Bunker',
    accentHex: '#f59e0b',
    bgColor: '#120b09',
    fogColor: '#1a0f0c',
    apronColor: '#18110f',
    inlayColor: '#b45309',
    dustColor: '#fdba74',
    ambientColor: '#9b7d6a',
    ambientIntensity: 1.55,
    sunColor: '#ffd2a1',
    sunIntensity: 3.4,
    hemiSkyColor: '#b88b68',
    hemiGroundColor: '#3a2d27',
    hemiIntensity: 1.2,
    floorRoughness: 0.62,
    floorMetalness: 0.48,
    wallRoughness: 0.68,
    wallMetalness: 0.45,
    minimapBg: '#160d0b',
    minimapFloor: '#241713',
    minimapWall: '#574336',
    minimapWallInner: '#8a6240',
    minimapBorder: 'border-orange-400/60',
    badgeClass: 'text-orange-300 bg-orange-950/70 border-orange-500/40',
  },
  tower: {
    id: 'tower',
    label: 'Cyber Tower',
    shortLabel: 'Tower',
    accentHex: '#a78bfa',
    bgColor: '#09091a',
    fogColor: '#0d0c24',
    apronColor: '#0c0c1f',
    inlayColor: '#6366f1',
    dustColor: '#c4b5fd',
    ambientColor: '#7b80c9',
    ambientIntensity: 1.6,
    sunColor: '#c7d2fe',
    sunIntensity: 3.3,
    hemiSkyColor: '#8b8cf0',
    hemiGroundColor: '#2e2b57',
    hemiIntensity: 1.25,
    floorRoughness: 0.28,
    floorMetalness: 0.55,
    wallRoughness: 0.36,
    wallMetalness: 0.62,
    minimapBg: '#09081c',
    minimapFloor: '#141233',
    minimapWall: '#433880',
    minimapWallInner: '#6b5fd1',
    minimapBorder: 'border-violet-400/60',
    badgeClass: 'text-violet-300 bg-violet-950/70 border-violet-400/40',
  },
};

export const BUILDING_THEME_ORDER: readonly BuildingThemeId[] = [
  'bank',
  'museum',
  'bunker',
  'tower',
];

export function getBuildingStyle(themeId: BuildingThemeId): BuildingStyle {
  return BUILDING_STYLES[themeId] ?? BUILDING_STYLES.bank;
}

const textureCache = new Map<BuildingThemeId, VaultTextureSet>();

/** Deterministic seeded RNG helper. */
function makeRng(seedStart: number) {
  let seed = seedStart >>> 0;
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

/** Generates and caches procedural textures tailored to each building theme. */
export function getVaultTextures(
  themeId: BuildingThemeId = 'bank',
): VaultTextureSet {
  const cached = textureCache.get(themeId);
  if (cached) return cached;

  const rng = makeRng(
    themeId === 'bank'
      ? 1101
      : themeId === 'museum'
        ? 2202
        : themeId === 'bunker'
          ? 3303
          : 4404,
  );

  // --- Shared hazard stripe ---
  const hazardStripe = makeCanvasTexture(128, (ctx, s) => {
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = getBuildingStyle(themeId).accentHex;
    for (let i = -s; i < s * 2; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 16, 0);
      ctx.lineTo(i - s + 16, s);
      ctx.lineTo(i - s, s);
      ctx.closePath();
      ctx.fill();
    }
  });

  // --- Shared extraction pad ---
  const exitPad = makeCanvasTexture(256, (ctx, s) => {
    ctx.fillStyle = '#092420';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, s - 28, s - 28);
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.75)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, s * 0.28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#6ee7b7';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(s * 0.34, s * 0.56);
    ctx.lineTo(s * 0.5, s * 0.38);
    ctx.lineTo(s * 0.66, s * 0.56);
    ctx.stroke();
  });

  let floorColor: THREE.CanvasTexture;
  let floorRoughness: THREE.CanvasTexture;
  let wallColor: THREE.CanvasTexture;
  let wallTrim: THREE.CanvasTexture;

  if (themeId === 'bank') {
    // ART-DECO BANK: Warm cream-and-espresso veined marble checkerboard
    floorColor = makeCanvasTexture(256, (ctx, s) => {
      const half = s / 2;
      ctx.fillStyle = '#3d332c';
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = '#5c4e41';
      ctx.fillRect(0, 0, half, half);
      ctx.fillRect(half, half, half, half);

      // Subtle marble veining
      for (let i = 0; i < 18; i++) {
        ctx.strokeStyle =
          i % 2 === 0 ? 'rgba(255,236,204,0.12)' : 'rgba(22,16,12,0.18)';
        ctx.lineWidth = 1 + rng() * 2;
        ctx.beginPath();
        const y0 = rng() * s;
        ctx.moveTo(0, y0);
        ctx.bezierCurveTo(
          s * 0.3,
          y0 + (rng() - 0.5) * 60,
          s * 0.7,
          y0 + (rng() - 0.5) * 60,
          s,
          y0 + (rng() - 0.5) * 40,
        );
        ctx.stroke();
      }
      // Brass diamond medallion center
      ctx.fillStyle = 'rgba(212,166,74,0.4)';
      ctx.beginPath();
      ctx.moveTo(half, half - 14);
      ctx.lineTo(half + 14, half);
      ctx.lineTo(half, half + 14);
      ctx.lineTo(half - 14, half);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#14100d';
      ctx.lineWidth = 8;
      ctx.strokeRect(0, 0, s, s);
      ctx.strokeStyle = 'rgba(212,166,74,0.28)';
      ctx.lineWidth = 2;
      ctx.strokeRect(10, 10, s - 20, s - 20);
    });

    floorRoughness = makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#4f4f4f';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#d0d0d0';
      ctx.lineWidth = 10;
      ctx.strokeRect(0, 0, s, s);
    });

    wallColor = makeCanvasTexture(256, (ctx, s) => {
      const grad = ctx.createLinearGradient(0, 0, 0, s);
      grad.addColorStop(0, '#6e5235');
      grad.addColorStop(0.16, '#4c3525');
      grad.addColorStop(0.75, '#342318');
      grad.addColorStop(1, '#1c120c');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);

      // Mahogany recessed art-deco wainscoting panels
      ctx.strokeStyle = '#d4a64a';
      ctx.lineWidth = 4;
      ctx.strokeRect(20, 26, s * 0.5 - 32, s * 0.56);
      ctx.strokeRect(s * 0.5 + 12, 26, s * 0.5 - 32, s * 0.56);

      // Baseboard brass trim
      ctx.fillStyle = '#d4a64a';
      ctx.fillRect(0, Math.floor(s * 0.78), s, 12);
      ctx.fillStyle = '#73531f';
      ctx.fillRect(0, Math.floor(s * 0.78) + 12, s, 6);
    });

    wallTrim = makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#4d3b2b';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#d4a64a';
      ctx.lineWidth = 6;
      ctx.strokeRect(12, 12, s - 24, s - 24);
      // Art-deco sunburst corners
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.35)';
      ctx.lineWidth = 3;
      ctx.strokeRect(30, 30, s - 60, s - 60);
    });
  } else if (themeId === 'museum') {
    // GLASS MUSEUM: Pale alabaster/ice-teal terrazzo floor & white stone gallery walls
    floorColor = makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#243c4a';
      ctx.fillRect(0, 0, s, s);

      // Terrazzo quartz flecks
      for (let i = 0; i < 650; i++) {
        const x = rng() * s;
        const y = rng() * s;
        const r = 1.5 + rng() * 4.5;
        const c = rng();
        ctx.fillStyle =
          c < 0.4
            ? 'rgba(186,230,253,0.16)'
            : c < 0.75
              ? 'rgba(226,232,240,0.18)'
              : 'rgba(14,116,144,0.22)';
        ctx.fillRect(x, y, r, r * 0.8);
      }

      // Crisp gallery grid lines
      ctx.strokeStyle = '#0d222e';
      ctx.lineWidth = 8;
      ctx.strokeRect(0, 0, s, s);
      ctx.strokeStyle = 'rgba(103, 232, 249, 0.25)';
      ctx.lineWidth = 2;
      ctx.strokeRect(14, 14, s - 28, s - 28);
      ctx.beginPath();
      ctx.moveTo(s / 2, 14);
      ctx.lineTo(s / 2, s - 14);
      ctx.moveTo(14, s / 2);
      ctx.lineTo(s - 14, s / 2);
      ctx.stroke();
    });

    floorRoughness = makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#3f3f3f';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 300; i++) {
        ctx.fillStyle = '#5c5c5c';
        ctx.fillRect(rng() * s, rng() * s, 6, 6);
      }
      ctx.strokeStyle = '#bcbcbc';
      ctx.lineWidth = 10;
      ctx.strokeRect(0, 0, s, s);
    });

    wallColor = makeCanvasTexture(256, (ctx, s) => {
      const grad = ctx.createLinearGradient(0, 0, 0, s);
      grad.addColorStop(0, '#7294a8');
      grad.addColorStop(0.18, '#4d7187');
      grad.addColorStop(0.84, '#2d4b5e');
      grad.addColorStop(1, '#182b38');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);

      // Framed glass-display architectural band
      ctx.fillStyle = 'rgba(186,230,253,0.18)';
      ctx.fillRect(24, 34, s - 48, 86);
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 3;
      ctx.strokeRect(24, 34, s - 48, 86);

      // Cool brushed silver plinth rail
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(0, Math.floor(s * 0.78), s, 8);
    });

    wallTrim = makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#5f8398';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 6;
      ctx.strokeRect(10, 10, s - 20, s - 20);
      // Skylight window mullions
      ctx.fillStyle = 'rgba(186, 230, 253, 0.25)';
      ctx.fillRect(28, 28, s - 56, s - 56);
    });
  } else if (themeId === 'bunker') {
    // BULLION BUNKER: Industrial steel diamond plate & riveted blast-door concrete
    floorColor = makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#26211d';
      ctx.fillRect(0, 0, s, s);

      // Diamond plate tread ribs
      ctx.strokeStyle = 'rgba(148, 125, 105, 0.24)';
      ctx.lineWidth = 3;
      for (let y = 16; y < s; y += 32) {
        for (let x = 16; x < s; x += 32) {
          ctx.beginPath();
          ctx.moveTo(x - 8, y - 5);
          ctx.lineTo(x + 8, y + 5);
          ctx.stroke();
        }
      }
      // Subtle rusted steel patches
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = 'rgba(120, 53, 15, 0.18)';
        ctx.beginPath();
        ctx.arc(rng() * s, rng() * s, 18 + rng() * 24, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#0f0b09';
      ctx.lineWidth = 10;
      ctx.strokeRect(0, 0, s, s);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.28)';
      ctx.lineWidth = 4;
      ctx.strokeRect(10, 10, s - 20, s - 20);
    });

    floorRoughness = makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#8a8a8a';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 900; i++) {
        const v = Math.floor(110 + rng() * 90);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(rng() * s, rng() * s, 5, 5);
      }
    });

    wallColor = makeCanvasTexture(256, (ctx, s) => {
      const grad = ctx.createLinearGradient(0, 0, 0, s);
      grad.addColorStop(0, '#524942');
      grad.addColorStop(0.18, '#3b332e');
      grad.addColorStop(0.84, '#241f1c');
      grad.addColorStop(1, '#14100d');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);

      // Diagonal industrial cross-brace
      ctx.strokeStyle = 'rgba(20, 16, 13, 0.65)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(s, s);
      ctx.moveTo(s, 0);
      ctx.lineTo(0, s);
      ctx.stroke();

      // Hazard yellow-black bottom bumper stripe
      ctx.fillStyle = '#d97706';
      ctx.fillRect(0, Math.floor(s * 0.78), s, 18);
      ctx.fillStyle = '#1c1917';
      for (let x = -32; x < s + 32; x += 36) {
        ctx.beginPath();
        ctx.moveTo(x, Math.floor(s * 0.78));
        ctx.lineTo(x + 16, Math.floor(s * 0.78));
        ctx.lineTo(x + 6, Math.floor(s * 0.78) + 18);
        ctx.lineTo(x - 10, Math.floor(s * 0.78) + 18);
        ctx.closePath();
        ctx.fill();
      }
      // Corner steel rivets
      ctx.fillStyle = '#a8a29e';
      for (const [rx, ry] of [
        [20, 20],
        [s - 20, 20],
        [20, s - 80],
        [s - 20, s - 80],
      ]) {
        ctx.beginPath();
        ctx.arc(rx, ry, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    wallTrim = makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#3f3833';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 5;
      ctx.strokeRect(10, 10, s - 20, s - 20);
      // Ventilation grates
      ctx.fillStyle = '#171412';
      for (let y = 38; y < s - 38; y += 22) {
        ctx.fillRect(34, y, s - 68, 10);
      }
    });
  } else {
    // CYBER TOWER: Dark obsidian glass grid with neon violet/cyan circuit seams
    floorColor = makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#121329';
      ctx.fillRect(0, 0, s, s);
      // Tech circuit lines
      ctx.strokeStyle = 'rgba(139, 92, 246, 0.34)';
      ctx.lineWidth = 3;
      ctx.strokeRect(14, 14, s - 28, s - 28);
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.28)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(s * 0.25, 0);
      ctx.lineTo(s * 0.25, s * 0.5);
      ctx.lineTo(s * 0.75, s * 0.5);
      ctx.lineTo(s * 0.75, s);
      ctx.stroke();

      // Subtle glowing node dots
      ctx.fillStyle = 'rgba(167, 139, 250, 0.55)';
      ctx.beginPath();
      ctx.arc(s * 0.25, s * 0.5, 4, 0, Math.PI * 2);
      ctx.arc(s * 0.75, s * 0.5, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#070714';
      ctx.lineWidth = 8;
      ctx.strokeRect(0, 0, s, s);
    });

    floorRoughness = makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#383838';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#a0a0a0';
      ctx.lineWidth = 10;
      ctx.strokeRect(0, 0, s, s);
    });

    wallColor = makeCanvasTexture(256, (ctx, s) => {
      const grad = ctx.createLinearGradient(0, 0, 0, s);
      grad.addColorStop(0, '#312c66');
      grad.addColorStop(0.2, '#1e1a42');
      grad.addColorStop(0.84, '#13112b');
      grad.addColorStop(1, '#09081a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);

      // Horizontal cyan/violet LED strip bands
      ctx.fillStyle = '#8b5cf6';
      ctx.fillRect(0, 44, s, 6);
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(0, Math.floor(s * 0.76), s, 8);
      ctx.strokeStyle = 'rgba(99,102,241,0.45)';
      ctx.lineWidth = 3;
      ctx.strokeRect(18, 66, s - 36, 98);
    });

    wallTrim = makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#25214d';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#a78bfa';
      ctx.lineWidth = 6;
      ctx.strokeRect(10, 10, s - 20, s - 20);
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2;
      ctx.strokeRect(28, 28, s - 56, s - 56);
    });
  }

  const set: VaultTextureSet = {
    floorColor,
    floorRoughness,
    wallColor,
    wallTrim,
    hazardStripe,
    exitPad,
  };
  textureCache.set(themeId, set);
  return set;
}

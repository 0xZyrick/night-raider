import {MusicTrack} from './utils/helper';

/** Visual & UI theme palette for Night Raid (Noir Vault Heist). */
export const THEME = {
  bgDeep: '#070b14',
  bgPanel: '#0f172a',
  bgPanelBorder: '#2a3a58',
  wallSlate: '#1e293d',
  wallCap: '#33415c',
  brassTrim: '#d4a64a',
  floorBase: '#161f30',
  floorGrout: '#0b101b',
  cyanVisor: '#22d3ee',
  goldLoot: '#fbbf24',
  emeraldExit: '#10b981',
  crimsonLaser: '#ff2b4a',
  amberTorch: '#ffae3d',
  guardArmor: '#1e3254',
  raiderTrim: '#f43f5e',
  fontDisplay: "'Oswald', 'Space Grotesk', sans-serif",
  fontBody: "'Inter', system-ui, sans-serif",
  fontMono: "'JetBrains Mono', ui-monospace, monospace",
} as const;

/** Game configuration schema. */
export const CONFIG = {
  // --- Game ---
  title: {
    value: 'Night Raid',
    type: 'string',
    label: 'Game Title',
    group: 'Game',
  },
  baseCanvasWidth: {
    value: 1280,
    type: 'number',
    label: 'Base Canvas Width',
    group: 'Game',
  },
  baseCanvasHeight: {
    value: 720,
    type: 'number',
    label: 'Base Canvas Height',
    group: 'Game',
  },

  // --- Camera (Closer tactical AAA view) ---
  fov: {
    value: 44,
    type: 'number',
    label: 'Field of View',
    group: 'Camera',
    min: 32,
    max: 72,
    step: 2,
  },
  cameraX: {
    value: 0,
    type: 'number',
    label: 'Camera X',
    group: 'Camera',
  },
  cameraY: {
    value: 17.8,
    type: 'number',
    label: 'Camera Y',
    group: 'Camera',
  },
  cameraZ: {
    value: 7.9,
    type: 'number',
    label: 'Camera Z',
    group: 'Camera',
  },

  // --- Visuals / Theme ---
  backgroundColor: {
    value: '#070b14',
    type: 'color',
    label: 'Background Color',
    group: 'Visuals',
  },
  primaryColor: {
    value: '#d4a64a',
    type: 'color',
    label: 'Primary Brass Accent',
    group: 'Visuals',
  },
  fontFamily: {
    value: "'Inter', system-ui, sans-serif",
    type: 'string',
    label: 'Font Family',
    group: 'Visuals',
  },
  ambientColor: {
    value: '#7088be',
    type: 'color',
    label: 'Ambient Light Color',
    group: 'Visuals',
  },
  ambientIntensity: {
    value: 1.55,
    type: 'number',
    label: 'Ambient Intensity',
    group: 'Visuals',
    min: 0.5,
    max: 4,
    step: 0.1,
  },
  sunColor: {
    value: '#c2d8ff',
    type: 'color',
    label: 'Moonlight Key Color',
    group: 'Visuals',
  },
  sunIntensity: {
    value: 3.4,
    type: 'number',
    label: 'Moonlight Key Intensity',
    group: 'Visuals',
    min: 0.5,
    max: 8,
    step: 0.1,
  },
  hemiSkyColor: {
    value: '#82a2de',
    type: 'color',
    label: 'Hemisphere Sky Color',
    group: 'Visuals',
  },
  hemiGroundColor: {
    value: '#424d66',
    type: 'color',
    label: 'Hemisphere Ground Color',
    group: 'Visuals',
  },
  hemiIntensity: {
    value: 1.25,
    type: 'number',
    label: 'Hemisphere Intensity',
    group: 'Visuals',
    min: 0.2,
    max: 3,
    step: 0.05,
  },

  // --- Rules / Gameplay ---
  playerSpeed: {
    value: 6.4,
    type: 'number',
    label: 'Operative Speed',
    group: 'Rules',
    min: 3.5,
    max: 10,
    step: 0.2,
  },
  sneakSpeedMultiplier: {
    value: 0.52,
    type: 'number',
    label: 'Sneak Speed Ratio',
    group: 'Rules',
    min: 0.3,
    max: 0.8,
    step: 0.02,
  },
  dashSpeed: {
    value: 14.2,
    type: 'number',
    label: 'Shadow Dash Speed',
    group: 'Rules',
    min: 8,
    max: 20,
    step: 0.5,
  },
  dashDuration: {
    value: 0.28,
    type: 'number',
    label: 'Dash Duration (s)',
    group: 'Rules',
    min: 0.15,
    max: 0.6,
    step: 0.02,
  },
  dashCooldown: {
    value: 1.1,
    type: 'number',
    label: 'Dash Cooldown (s)',
    group: 'Rules',
    min: 0.4,
    max: 2.5,
    step: 0.05,
  },
  startingLives: {
    value: 3,
    type: 'number',
    label: 'Starting Lives',
    group: 'Rules',
    min: 1,
    max: 6,
    step: 1,
  },
  startingAmmo: {
    value: 4,
    type: 'number',
    label: 'Starting Ammo',
    group: 'Rules',
    min: 1,
    max: 10,
    step: 1,
  },
  maxAmmo: {
    value: 6,
    type: 'number',
    label: 'Max Ammo',
    group: 'Rules',
    min: 2,
    max: 12,
    step: 1,
  },
  shootRange: {
    value: 9.5,
    type: 'number',
    label: 'Pistol Range (m)',
    group: 'Rules',
    min: 5,
    max: 16,
    step: 0.5,
  },
  shootCooldown: {
    value: 0.42,
    type: 'number',
    label: 'Fire Cooldown (s)',
    group: 'Rules',
    min: 0.2,
    max: 1.2,
    step: 0.02,
  },
  witnessRange: {
    value: 10.5,
    type: 'number',
    label: 'Witness Sight Range',
    group: 'Rules',
    min: 5,
    max: 18,
    step: 0.5,
  },
  guardSpeed: {
    value: 2.6,
    type: 'number',
    label: 'Guard Patrol Speed',
    group: 'Rules',
    min: 1.2,
    max: 5.0,
    step: 0.2,
  },
  guardConeRange: {
    value: 4.9,
    type: 'number',
    label: 'Torch Range',
    group: 'Rules',
    min: 2.5,
    max: 7.5,
    step: 0.1,
  },
  guardConeHalfAngle: {
    value: 0.48,
    type: 'number',
    label: 'Torch Half Angle (rad)',
    group: 'Rules',
    min: 0.2,
    max: 0.9,
    step: 0.02,
  },
  laserCycleSeconds: {
    value: 3.4,
    type: 'number',
    label: 'Laser Cycle (s)',
    group: 'Rules',
    min: 1.6,
    max: 6.0,
    step: 0.2,
  },
  scorePerLoot: {
    value: 250,
    type: 'number',
    label: 'Score Per Loot Core',
    group: 'Rules',
  },
  scorePerTakedown: {
    value: 150,
    type: 'number',
    label: 'Score Per Takedown',
    group: 'Rules',
  },
  coinsPerLoot: {
    value: 40,
    type: 'number',
    label: 'Practice Coins / Loot',
    group: 'Rules',
  },
  raiderFailCoins: {
    value: 55,
    type: 'number',
    label: 'Practice Coins / Blocked Raider',
    group: 'Rules',
  },

  // --- Controls / Touch Tuning ---
  touchDeadZone: {
    value: 0.14,
    type: 'number',
    label: 'Stick Dead Zone',
    group: 'CONTROLS',
  },
  touchSteerExpo: {
    value: 1.5,
    type: 'number',
    label: 'Stick Response Curve',
    group: 'CONTROLS',
  },
  turnRate: {
    value: 15,
    type: 'number',
    label: 'Character Turn Rate',
    group: 'CONTROLS',
  },
  moveSmoothRate: {
    value: 19,
    type: 'number',
    label: 'Movement Smoothing',
    group: 'CONTROLS',
  },
  stickRadiusPx: {
    value: 56,
    type: 'number',
    label: 'Joystick Travel Radius',
    group: 'CONTROLS',
  },

  // --- Physics ---
  gravity: {
    value: -9.81,
    type: 'number',
    label: 'Gravity',
    group: 'Physics',
    min: -30,
    max: 0,
    step: 0.5,
  },

  // --- System ---
  targetFPS: {
    value: 60,
    type: 'number',
    label: 'Target FPS',
    group: 'System',
  },
  stepMs: {
    value: 1000 / 60,
    type: 'number',
    label: 'Step MS',
    group: 'System',
  },
  maxSubSteps: {
    value: 5,
    type: 'number',
    label: 'Max Sub Steps',
    group: 'System',
  },

  // --- Audio ---
  defaultMusicVolume: {
    value: 0.22,
    type: 'number',
    label: 'Default Music Volume',
    group: 'Audio',
    min: 0,
    max: 1,
    step: 0.05,
  },
  defaultSfxVolume: {
    value: 0.68,
    type: 'number',
    label: 'Default SFX Volume',
    group: 'Audio',
    min: 0,
    max: 1,
    step: 0.05,
  },
  backgroundMusicUrl: {
    value:
      'https://storage.googleapis.com/assets-gen-playground/musiclibrary/case_closed.mp3',
    type: 'string',
    label: 'Background Music URL',
    group: 'Audio',
  },
};

// Merge customized config values if present (injected by Playground)
const {playgroundConfig} = globalThis as {
  playgroundConfig?: Record<string, unknown>;
};
if (playgroundConfig) {
  for (const [key, value] of Object.entries(playgroundConfig)) {
    if (key in CONFIG) {
      Object.assign(CONFIG[key as keyof typeof CONFIG], {value});
    }
  }
}

/** Type helper for reading values in game code. */
export type ConfigKey = keyof typeof CONFIG;

/**
 * Gets a configuration value by key.
 * @param key The configuration key.
 * @return The configuration value.
 */
export function getConfig<K extends ConfigKey>(
  key: K,
): (typeof CONFIG)[K]['value'] {
  return CONFIG[key].value;
}

/** Optional presets for the game. */
export const PRESETS = {};

/** Total handcrafted campaign vaults. */
export const TOTAL_CAMPAIGN_LEVELS = 3;

/** Grid tile world size (meters). */
export const TILE_SIZE = 2.0;

/** Wall height (meters). */
export const WALL_HEIGHT = 1.5;

/** Background music tracks available for the game to use. */
export const AVAILABLE_MUSIC_TRACKS: readonly MusicTrack[] = [
  {
    name: 'case_closed',
    url: 'https://storage.googleapis.com/assets-gen-playground/musiclibrary/case_closed.mp3',
    description:
      'Moody noir jazz with upright bass and muted trumpet. Use this for mystery, detective or hidden-object games.',
  },
  {
    name: 'chrome_cobblestone',
    url: 'https://storage.googleapis.com/assets-gen-playground/musiclibrary/chrome_cobblestone.mp3',
    description:
      'A smooth jazz track with a slightly industrial sound. Good for games that require precision and concentration where the user needs to focus.',
  },
  {
    name: 'grid_runner',
    url: 'https://storage.googleapis.com/assets-gen-playground/musiclibrary/grid_runner.mp3',
    description:
      'A cyberpunk-style track with a fast-paced, high-energy beat.',
  },
];

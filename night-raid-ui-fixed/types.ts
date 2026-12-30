// tslint:disable
/* eslint-disable */
/** 3D Vector. */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** 3D Position as a tuple. */
export type Position3D = [number, number, number];

/** Represents an object in the 3D scene. */
export interface Entity3D {
  id: string | number;
  type?: string;
  position: Vec3 | Position3D;
  rotation?: Vec3 | Position3D;
  scale?: Vec3 | Position3D;
  velocity?: Vec3;
  active?: boolean;
  [key: string]: any;
}

/** Represents a particle in a particle system. */
export interface Particle {
  id: string | number;
  position: Vec3 | Position3D;
  velocity?: Vec3 | Position3D;
  life: number;
  maxLife: number;
  color?: string;
  size?: number;
  [key: string]: any;
}

/** Grid coordinates (col = X, row = Z). */
export interface GridCell {
  col: number;
  row: number;
}

/** Supported vault tile types. */
export type TileKind =
  | 'floor'
  | 'wall'
  | 'laser_h'
  | 'laser_v'
  | 'tripwire_h'
  | 'tripwire_v'
  | 'loot'
  | 'ammo'
  | 'start'
  | 'exit'
  | 'guard';

/** Tool selection inside Vault Builder. */
export type BuilderTool =
  | 'wall'
  | 'floor'
  | 'laser_h'
  | 'laser_v'
  | 'tripwire_h'
  | 'guard'
  | 'loot'
  | 'ammo'
  | 'start'
  | 'exit';

/** Guard patrol route definition. */
export interface GuardSpawn {
  id: string;
  waypoints: GridCell[];
  initialHeading: number;
}

/** Laser gate definition derived from vault grid. */
export interface LaserTrap {
  id: string;
  col: number;
  row: number;
  axis: 'h' | 'v';
  phaseOffset: number;
}

/** Tripwire definition derived from vault grid. */
export interface TripwireTrap {
  id: string;
  col: number;
  row: number;
  axis: 'h' | 'v';
}

/** Architectural building theme per vault. */
export type BuildingThemeId = 'bank' | 'museum' | 'bunker' | 'tower';

/** Complete vault map specification. */
export interface VaultBlueprint {
  /** Set for buildings with several floors; floor 0 repeats the top-level tiles. */
  floors?: Array<{tiles: VaultBlueprint['tiles']; guards: VaultBlueprint['guards']}>;
  id: string;
  name: string;
  subtitle: string;
  buildingTheme: BuildingThemeId;
  buildingLabel: string;
  difficulty: 'I' | 'II' | 'III' | 'CUSTOM';
  cols: number;
  rows: number;
  tiles: TileKind[];
  guards: GuardSpawn[];
  checksum: string;
}

/** High-level game play mode. */
export type PlayMode =
  | 'campaign'
  | 'builder_edit'
  | 'builder_verify'
  | 'raider_trial'
  | 'raid';

/** Camera zoom preset. */
export type CameraZoomMode = 'close' | 'wide' | 'scout';

/** Live mutable minimap snapshot updated inside useFrame without triggering React renders. */
export interface MinimapLiveData {
  playerX: number;
  playerZ: number;
  playerRotY: number;
  playerActive: boolean;
  lootCollected: boolean[];
  ammoCollected: boolean[];
  lasersActive: Record<string, boolean>;
  guards: Array<{
    x: number;
    z: number;
    rotY: number;
    downed: boolean;
    alerting: boolean;
    exposed: boolean;
  }>;
  raiders: Array<{
    x: number;
    z: number;
    active: boolean;
  }>;
  witnessPair: [number, number] | null;
  allLootCollected: boolean;
}

/** Debrief statistics displayed on Level Complete / Victory / Busted screens. */
export interface MissionSummary {
  levelName: string;
  levelNumber: number;
  elapsedSec: number;
  lootCollected: number;
  lootTotal: number;
  guardsDown: number;
  guardsTotal: number;
  shotsFired: number;
  coinsBonus: number;
  stealthRank: 'S' | 'A' | 'B';
  rankLabel: string;
  bustedReason?: string;
}

/** Real-time 3D ending cinematic state driven by Game and rendered in App. */
export interface EndingCinematicState {
  active: boolean;
  kind: 'caught' | 'busted' | 'level_clear' | 'victory';
  title: string;
  subtitle: string;
  progress: number; // 0..1
  rankBadge?: string;
}

/** Status summary pushed up to HUD/UI on discrete/throttled intervals. */
export interface VaultHudSnapshot {
  lootCollected: number;
  lootTotal: number;
  ammo: number;
  maxAmmo: number;
  guardsDown: number;
  guardsTotal: number;
  exposedAim: boolean;
  dashReadyRatio: number; // 0..1
  alertLevel: number; // 0..1
  alarmActive: boolean;
  sneaking: boolean;
  dashing: boolean;
  elapsedSec: number;
  raidersBlocked: number;
  raidersEscaped: number;
  raidersTotal: number;
  raiderTrialDone: boolean;
  objectiveLabel: string;
  lastEventText: string;
  lastEventTone: 'info' | 'gold' | 'danger' | 'emerald';
  lastEventSeq: number;
}

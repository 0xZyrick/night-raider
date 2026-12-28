import {Canvas, useFrame, useThree, type ThreeEvent} from '@react-three/fiber';
import {Bloom, EffectComposer} from '@react-three/postprocessing';
import {
  CapsuleCollider,
  CuboidCollider,
  Physics,
  type RapierRigidBody,
  RigidBody,
} from '@react-three/rapier';
import type {MutableRefObject} from 'react';
import React, {
  Component,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import {BuildingExterior} from './components/BuildingProps';
import {GuardModel, OperativeModel} from './components/CharacterModels';
import {getBuildingStyle, getVaultTextures} from './components/VaultTextures';
import {
  THEME,
  TILE_SIZE,
  TOTAL_CAMPAIGN_LEVELS,
  WALL_HEIGHT,
  getConfig,
} from './constants';
import {type InputSnapshot, useInput} from './input';
import {approach, shapeStick, type TouchState} from './TouchControls';
import type {
  BuilderTool,
  BuildingThemeId,
  CameraZoomMode,
  EndingCinematicState,
  GridCell,
  GuardSpawn,
  LaserTrap,
  MinimapLiveData,
  MissionSummary,
  PlayMode,
  TripwireTrap,
  VaultBlueprint,
  VaultHudSnapshot,
} from './types';
import {gameAudio, isBodyAlive, toVec3} from './utils';
import {type GameState, usePageVisibility} from './utils/helper';
import {
  castWallRayDistance,
  expandGuardPatrolPath,
  extractVaultEntities,
  findGridPath,
  gridToWorldX,
  gridToWorldZ,
  hasLineOfSight,
  isPointBlockedByWall,
  wallBoxes,
  worldToGrid,
} from './vaultData';

declare interface PlaygroundWindow extends Window {
  __PLAYGROUND_RENDER_ON_CAPTURE__?: boolean;
  __PLAYGROUND_WRAP_WEBGL_RENDERER__?: unknown;
}

const INITIAL_CAMERA_CONFIG = {
  fov: getConfig('fov'),
  near: 0.2,
  far: 180,
  position: [
    getConfig('cameraX'),
    getConfig('cameraY'),
    getConfig('cameraZ'),
  ] as [number, number, number],
};

const SCENE_BG_COLOR = new THREE.Color(getConfig('backgroundColor'));

// Pre-allocated module-scope scratch objects
const moveVec = new THREE.Vector3();
const camTarget = new THREE.Vector3();
const camLook = new THREE.Vector3();
const dummyObj = new THREE.Object3D();
const tempColor = new THREE.Color();
const sunFocus = new THREE.Vector3();
const sunForward = new THREE.Vector3();
const SUN_OFFSET: readonly [number, number, number] = [12, 26, 14];
const SUN_SHADOW_EXTENT = 24;

const TORCH_RAY_COUNT = 22;
const SPARK_COUNT = 84;
const DUST_COUNT = 56;

interface SparkParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  color: string;
}

interface BulletTracer {
  active: boolean;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  life: number;
  maxLife: number;
  color: string;
}

interface GuardRuntime {
  id: string;
  waypoints: GridCell[];
  endpointIndices: Set<number>;
  wpIndex: number;
  wpDir: 1 | -1;
  x: number;
  z: number;
  rotY: number;
  pauseTimer: number;
  alerting: boolean;
  exposed: boolean;
  downed: boolean;
  sweepPhase: number;
}

interface EndingCinematicRuntime {
  phase: 'none' | 'caught' | 'busted' | 'level_clear' | 'victory';
  timer: number;
  duration: number;
  focusX: number;
  focusZ: number;
  orbitAngle: number;
  sirenStep: number;
  confettiAccum: number;
  title: string;
  subtitle: string;
  rankBadge?: string;
  summary: MissionSummary | null;
  committed: boolean;
  lastPush: number;
}

interface RaiderRuntime {
  id: number;
  x: number;
  z: number;
  rotY: number;
  path: GridCell[];
  pathIndex: number;
  lootTargets: GridCell[];
  carryingAll: boolean;
  status: 'active' | 'blocked' | 'escaped';
  spawnDelay: number;
}

export interface GameProps {
  gameState: GameState;
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  gameStateRef: MutableRefObject<GameState>;
  externalInputRef: MutableRefObject<InputSnapshot>;
  touchRef: MutableRefObject<TouchState>;
  minimapDataRef: MutableRefObject<MinimapLiveData>;
  cameraZoomMode: CameraZoomMode;
  paused: boolean;
  assistOn: boolean;
  playMode: PlayMode;
  trailRef?: React.MutableRefObject<Array<{c: number; r: number}>>;
  blueprint: VaultBlueprint;
  builderTool: BuilderTool;
  onBuilderTileClick: (col: number, row: number) => void;
  /** Drag-paint (set-only) used by the builder; click stays toggle-based. */
  onBuilderTilePaint: (col: number, row: number) => void;
  onHudUpdate: (snapshot: VaultHudSnapshot) => void;
  onPracticeCoinsEarned: (amount: number, reason: string) => void;
  onCustomVaultVerified: () => void;
  runKey: number;
  onMissionComplete: (summary: MissionSummary, isFinalVictory: boolean) => void;
  onBusted: (summary: MissionSummary) => void;
  onEndingCinematicChange?: (state: EndingCinematicState | null) => void;
  skipCinematicRef?: MutableRefObject<boolean>;
}

function SunLight({
  color,
  intensity,
}: {
  color: string;
  intensity: number;
}): React.ReactElement {
  const lightRef = useRef<THREE.DirectionalLight>(null);
  const {camera} = useThree();

  useFrame(() => {
    const light = lightRef.current;
    if (!light) return;
    camera.getWorldDirection(sunForward);
    sunFocus.copy(camera.position).addScaledVector(sunForward, 12);
    sunFocus.y = 0;
    light.position.set(
      sunFocus.x + SUN_OFFSET[0],
      sunFocus.y + SUN_OFFSET[1],
      sunFocus.z + SUN_OFFSET[2],
    );
    light.target.position.copy(sunFocus);
    light.target.updateMatrixWorld();
  });

  return (
    <directionalLight
      ref={lightRef}
      intensity={intensity}
      color={color}
      castShadow
      shadow-mapSize={[1024, 1024]}
      shadow-camera-near={1}
      shadow-camera-far={76}
      shadow-camera-left={-SUN_SHADOW_EXTENT}
      shadow-camera-right={SUN_SHADOW_EXTENT}
      shadow-camera-top={SUN_SHADOW_EXTENT}
      shadow-camera-bottom={-SUN_SHADOW_EXTENT}
      shadow-bias={-0.0005}
      shadow-normalBias={0.03}
    />
  );
}

/** Atmospheric drifting vault dust motes (InstancedMesh). */
function VaultDust({
  width,
  depth,
  paused,
  color,
}: {
  width: number;
  depth: number;
  paused: boolean;
  color: string;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const seeds = useMemo(() => {
    const arr: Array<{x: number; y: number; z: number; sp: number; ph: number}> = [];
    let s = 9182;
    const rng = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = 0; i < DUST_COUNT; i++) {
      arr.push({
        x: (rng() - 0.5) * (width + 6),
        y: 0.6 + rng() * 4.5,
        z: (rng() - 0.5) * (depth + 6),
        sp: 0.25 + rng() * 0.45,
        ph: rng() * Math.PI * 2,
      });
    }
    return arr;
  }, [width, depth]);

  useFrame(({clock}) => {
    if (paused) return;
    const mesh = meshRef.current;
    if (!mesh) return;
    const t = clock.getElapsedTime();
    for (let i = 0; i < seeds.length; i++) {
      const p = seeds[i];
      dummyObj.position.set(
        p.x + Math.sin(t * p.sp + p.ph) * 0.45,
        p.y + Math.cos(t * p.sp * 0.8 + p.ph) * 0.25,
        p.z + Math.cos(t * p.sp * 0.6 + p.ph) * 0.4,
      );
      const sc = 0.04 + Math.sin(t * 2 + p.ph) * 0.015;
      dummyObj.scale.set(sc, sc, sc);
      dummyObj.rotation.set(0, 0, 0);
      dummyObj.updateMatrix();
      mesh.setMatrixAt(i, dummyObj.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, DUST_COUNT]}>
      <sphereGeometry args={[1, 6, 6]} />
      <meshBasicMaterial color={color} transparent opacity={0.35} depthWrite={false} />
    </instancedMesh>
  );
}

/** Instanced spark / burst particle pool driven purely by refs. */
function SparkPool({
  sparksRef,
  paused,
}: {
  sparksRef: MutableRefObject<SparkParticle[]>;
  paused: boolean;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  useFrame((_, delta) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dt = paused ? 0 : Math.min(delta, 0.05);
    const pool = sparksRef.current;
    let dirty = false;

    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (!p.active) {
        dummyObj.scale.set(0, 0, 0);
        dummyObj.position.set(0, -10, 0);
        dummyObj.updateMatrix();
        mesh.setMatrixAt(i, dummyObj.matrix);
        continue;
      }
      if (!paused) {
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          dummyObj.scale.set(0, 0, 0);
          dummyObj.position.set(0, -10, 0);
          dummyObj.updateMatrix();
          mesh.setMatrixAt(i, dummyObj.matrix);
          dirty = true;
          continue;
        }
        p.vy -= 12 * dt;
        p.x += p.vx * dt;
        p.y = Math.max(0.06, p.y + p.vy * dt);
        p.z += p.vz * dt;
      }
      const ratio = Math.max(0, p.life / p.maxLife);
      const sc = 0.09 * ratio + 0.025;
      dummyObj.position.set(p.x, p.y, p.z);
      dummyObj.scale.set(sc, sc, sc);
      dummyObj.updateMatrix();
      mesh.setMatrixAt(i, dummyObj.matrix);
      tempColor.set(p.color);
      mesh.setColorAt(i, tempColor);
      dirty = true;
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (dirty && mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, SPARK_COUNT]}>
      <octahedronGeometry args={[1, 0]} />
      <meshBasicMaterial color="#ffffff" toneMapped={false} />
    </instancedMesh>
  );
}

/** Crisp tracer & witness alert beam renderer driven imperatively. */
function TracerMesh({
  tracerRef,
}: {
  tracerRef: MutableRefObject<BulletTracer>;
}) {
  const meshRef = useRef<THREE.Mesh>(null);
  const matRef = useRef<THREE.MeshBasicMaterial>(null);

  useFrame((_, delta) => {
    const t = tracerRef.current;
    const mesh = meshRef.current;
    if (!mesh) return;
    if (!t.active) {
      mesh.visible = false;
      return;
    }
    t.life -= Math.min(delta, 0.05);
    if (t.life <= 0) {
      t.active = false;
      mesh.visible = false;
      return;
    }
    const dx = t.bx - t.ax;
    const dz = t.bz - t.az;
    const len = Math.max(0.1, Math.hypot(dx, dz));
    mesh.visible = true;
    mesh.position.set((t.ax + t.bx) / 2, 1.15, (t.az + t.bz) / 2);
    mesh.rotation.set(0, Math.atan2(-dz, dx), Math.PI / 2);
    mesh.scale.set(1, len, 1);
    if (matRef.current) {
      matRef.current.color.set(t.color);
      matRef.current.opacity = Math.max(0, t.life / t.maxLife);
    }
  });

  return (
    <mesh ref={meshRef} visible={false}>
      <cylinderGeometry args={[0.04, 0.04, 1, 6]} />
      <meshBasicMaterial
        ref={matRef}
        color="#22d3ee"
        transparent
        opacity={1}
        toneMapped={false}
      />
    </mesh>
  );
}

/** Single Loot Core pedestal with bobbing gilded bullion core. */
function LootCoreMesh({
  x,
  z,
  collected,
  paused,
}: {
  x: number;
  z: number;
  collected: boolean;
  paused: boolean;
}) {
  const coreRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);

  useFrame(({clock}) => {
    if (paused || collected) return;
    const t = clock.getElapsedTime();
    if (coreRef.current) {
      coreRef.current.rotation.y = t * 1.65;
      coreRef.current.position.y = 0.96 + Math.sin(t * 3.1 + x) * 0.1;
    }
    if (ringRef.current) {
      ringRef.current.rotation.z = -t * 1.2;
    }
  });

  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.42, 0.54, 0.44, 8]} />
        <meshStandardMaterial color="#1a2438" roughness={0.45} metalness={0.55} />
      </mesh>
      <mesh position={[0, 0.45, 0]}>
        <cylinderGeometry args={[0.38, 0.42, 0.06, 8]} />
        <meshStandardMaterial color={THEME.brassTrim} roughness={0.3} metalness={0.85} />
      </mesh>
      {!collected && (
        <>
          <mesh ref={ringRef} position={[0, 0.49, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.45, 0.55, 24]} />
            <meshBasicMaterial
              color={THEME.goldLoot}
              transparent
              opacity={0.78}
              depthWrite={false}
            />
          </mesh>
          <group ref={coreRef} position={[0, 0.96, 0]}>
            <mesh castShadow>
              <octahedronGeometry args={[0.34, 0]} />
              <meshStandardMaterial
                color={THEME.goldLoot}
                emissive="#f59e0b"
                emissiveIntensity={1.35}
                metalness={0.85}
                roughness={0.2}
                toneMapped={false}
              />
            </mesh>
            <mesh rotation={[Math.PI / 4, 0, Math.PI / 4]}>
              <torusGeometry args={[0.44, 0.03, 8, 24]} />
              <meshStandardMaterial
                color="#fef08a"
                emissive="#fbbf24"
                emissiveIntensity={1.1}
                toneMapped={false}
              />
            </mesh>
          </group>
        </>
      )}
      <pointLight
          color={THEME.goldLoot}
          intensity={collected ? 0 : 8.5}
          distance={5.0}
          decay={1.6}
          position={[0, 1.15, 0]}
          castShadow={false}
        />
    </group>
  );
}

/** Tactical Ammo Crate granting +2 suppressed pistol rounds. */
function AmmoCrateMesh({
  x,
  z,
  collected,
  paused,
}: {
  x: number;
  z: number;
  collected: boolean;
  paused: boolean;
}) {
  const crateRef = useRef<THREE.Group>(null);
  useFrame(({clock}) => {
    if (paused || collected || !crateRef.current) return;
    crateRef.current.position.y = 0.28 + Math.sin(clock.getElapsedTime() * 3.2 + z) * 0.06;
    crateRef.current.rotation.y = Math.sin(clock.getElapsedTime() * 1.4) * 0.16;
  });

  if (collected) return null;
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.38, 0.48, 20]} />
        <meshBasicMaterial color="#38bdf8" transparent opacity={0.65} depthWrite={false} />
      </mesh>
      <group ref={crateRef} position={[0, 0.28, 0]}>
        <mesh castShadow>
          <boxGeometry args={[0.54, 0.34, 0.38]} />
          <meshStandardMaterial color="#1e293b" metalness={0.6} roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.18, 0]}>
          <boxGeometry args={[0.42, 0.05, 0.16]} />
          <meshStandardMaterial
            color="#38bdf8"
            emissive="#0ea5e9"
            emissiveIntensity={1.5}
            toneMapped={false}
          />
        </mesh>
      </group>
    </group>
  );
}

/** Cycling Laser Gate mesh driven imperatively via clock & phase. */
function LaserGateMesh({
  laser,
  laserActiveMapRef,
  cycleDuration,
  paused,
  themeId,
}: {
  laser: LaserTrap;
  laserActiveMapRef: MutableRefObject<Map<string, boolean>>;
  cycleDuration: number;
  paused: boolean;
  themeId: BuildingThemeId;
}) {
  const beamARef = useRef<THREE.Mesh>(null);
  const beamBRef = useRef<THREE.Mesh>(null);
  const emitterLRef = useRef<THREE.MeshStandardMaterial>(null);
  const emitterRRef = useRef<THREE.MeshStandardMaterial>(null);
  const textures = useMemo(() => getVaultTextures(themeId), [themeId]);
  const x = gridToWorldX(laser.col);
  const z = gridToWorldZ(laser.row);
  const isHoriz = laser.axis === 'h';

  useFrame(({clock}) => {
    const t = (clock.getElapsedTime() + laser.phaseOffset) % cycleDuration;
    const onDuration = cycleDuration * 0.56;
    const telegraphStart = cycleDuration - 0.55;
    const active = t < onDuration;
    const warning = !active && t >= telegraphStart;
    laserActiveMapRef.current.set(laser.id, active);

    if (!paused) {
      const pulse = warning ? (Math.sin(clock.getElapsedTime() * 34) > 0 ? 1 : 0.25) : 1;
      if (beamARef.current && beamBRef.current) {
        beamARef.current.visible = active || warning;
        beamBRef.current.visible = active;
        beamARef.current.scale.set(1, active ? 1.0 : 0.25, active ? 1.0 : 0.25);
      }
      const colorHex = active ? THEME.crimsonLaser : warning ? '#fb923c' : '#334155';
      const intensity = active ? 2.1 : warning ? 1.3 * pulse : 0.15;
      if (emitterLRef.current) {
        emitterLRef.current.color.set(colorHex);
        emitterLRef.current.emissive.set(colorHex);
        emitterLRef.current.emissiveIntensity = intensity;
      }
      if (emitterRRef.current) {
        emitterRRef.current.color.set(colorHex);
        emitterRRef.current.emissive.set(colorHex);
        emitterRRef.current.emissiveIntensity = intensity;
      }
    }
  });

  const halfSpan = TILE_SIZE * 0.48;
  return (
    <group position={[x, 0, z]} rotation={[0, isHoriz ? 0 : Math.PI / 2, 0]}>
      <mesh position={[-halfSpan, 0.72, 0]} castShadow>
        <boxGeometry args={[0.18, 1.44, 0.28]} />
        <meshStandardMaterial map={textures.hazardStripe} roughness={0.5} metalness={0.5} />
      </mesh>
      <mesh position={[halfSpan, 0.72, 0]} castShadow>
        <boxGeometry args={[0.18, 1.44, 0.28]} />
        <meshStandardMaterial map={textures.hazardStripe} roughness={0.5} metalness={0.5} />
      </mesh>
      <mesh position={[-halfSpan + 0.1, 0.95, 0]}>
        <boxGeometry args={[0.06, 0.16, 0.16]} />
        <meshStandardMaterial
          ref={emitterLRef}
          color={THEME.crimsonLaser}
          emissive={THEME.crimsonLaser}
          emissiveIntensity={1.6}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[halfSpan - 0.1, 0.95, 0]}>
        <boxGeometry args={[0.06, 0.16, 0.16]} />
        <meshStandardMaterial
          ref={emitterRRef}
          color={THEME.crimsonLaser}
          emissive={THEME.crimsonLaser}
          emissiveIntensity={1.6}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={beamARef} position={[0, 0.92, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.036, 0.036, TILE_SIZE * 0.9, 8]} />
        <meshBasicMaterial color={THEME.crimsonLaser} toneMapped={false} />
      </mesh>
      <mesh ref={beamBRef} position={[0, 1.24, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.032, 0.032, TILE_SIZE * 0.9, 8]} />
        <meshBasicMaterial color="#ff5577" toneMapped={false} />
      </mesh>
    </group>
  );
}

/** Floor ankle-height tripwire. */
function TripwireMesh({tripwire}: {tripwire: TripwireTrap}) {
  const wireMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const x = gridToWorldX(tripwire.col);
  const z = gridToWorldZ(tripwire.row);
  const isHoriz = tripwire.axis === 'h';
  const halfSpan = TILE_SIZE * 0.46;

  useFrame(({clock}) => {
    if (wireMatRef.current) {
      wireMatRef.current.opacity = 0.68 + Math.sin(clock.getElapsedTime() * 8) * 0.25;
    }
  });

  return (
    <group position={[x, 0, z]} rotation={[0, isHoriz ? 0 : Math.PI / 2, 0]}>
      <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[TILE_SIZE * 0.9, 0.26]} />
        <meshBasicMaterial color="#7f1d1d" transparent opacity={0.38} depthWrite={false} />
      </mesh>
      <mesh position={[-halfSpan, 0.2, 0]} castShadow>
        <cylinderGeometry args={[0.06, 0.08, 0.4, 8]} />
        <meshStandardMaterial color={THEME.brassTrim} metalness={0.8} roughness={0.3} />
      </mesh>
      <mesh position={[halfSpan, 0.2, 0]} castShadow>
        <cylinderGeometry args={[0.06, 0.08, 0.4, 8]} />
        <meshStandardMaterial color={THEME.brassTrim} metalness={0.8} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.24, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.018, 0.018, TILE_SIZE * 0.92, 6]} />
        <meshBasicMaterial
          ref={wireMatRef}
          color="#ff3b5c"
          transparent
          opacity={0.9}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

/** Dynamic wall-clipped flashlight fan geometry per patrolling guard. */
function GuardActor({
  guardSpawn,
  index,
  guardsRef,
  tiles,
  coneRange,
  coneHalfAngle,
  paused,
  builderEdit,
  downed,
  exposed,
  alerting,
}: {
  guardSpawn: GuardSpawn;
  index: number;
  guardsRef: MutableRefObject<GuardRuntime[]>;
  tiles: readonly string[];
  coneRange: number;
  coneHalfAngle: number;
  paused: boolean;
  builderEdit: boolean;
  downed: boolean;
  exposed: boolean;
  alerting: boolean;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const coneMeshRef = useRef<THREE.Mesh>(null);
  const coneMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const coneGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const verts = new Float32Array((TORCH_RAY_COUNT + 2) * 3);
    const indices: number[] = [];
    for (let i = 1; i <= TORCH_RAY_COUNT; i++) {
      indices.push(0, i + 1, i);
    }
    g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    g.setIndex(indices);
    return g;
  }, []);

  useEffect(() => {
    return () => {
      coneGeo.dispose();
    };
  }, [coneGeo]);

  useFrame(() => {
    const g = guardsRef.current[index];
    const root = rootRef.current;
    if (!g || !root) return;
    root.position.set(g.x, 0, g.z);
    root.rotation.y = g.rotY;

    const cone = coneMeshRef.current;
    if (cone) {
      cone.visible = !g.downed;
      if (!g.downed) {
        const posAttr = coneGeo.getAttribute('position') as THREE.BufferAttribute;
        const ox = g.x - Math.sin(g.rotY) * 0.42;
        const oz = g.z - Math.cos(g.rotY) * 0.42;
        posAttr.setXYZ(0, ox, 0.09, oz);
        for (let i = 0; i <= TORCH_RAY_COUNT; i++) {
          const frac = i / TORCH_RAY_COUNT;
          const a = g.rotY + (frac - 0.5) * 2 * coneHalfAngle;
          const dx = -Math.sin(a);
          const dz = -Math.cos(a);
          const dist = castWallRayDistance(tiles as any, ox, oz, dx, dz, coneRange);
          posAttr.setXYZ(i + 1, ox + dx * dist, 0.09, oz + dz * dist);
        }
        posAttr.needsUpdate = true;
        coneGeo.computeBoundingSphere();
      }
    }
    if (coneMatRef.current) {
      coneMatRef.current.color.set(g.alerting ? '#ff334b' : THEME.amberTorch);
      coneMatRef.current.opacity = builderEdit
        ? 0.24
        : g.alerting
          ? 0.48
          : paused
            ? 0.22
            : 0.32;
    }
  });

  return (
    <>
      <group ref={rootRef}>
        <GuardModel
          key={guardSpawn.id}
          alerting={alerting}
          downed={downed}
          exposed={exposed}
        />
      </group>
      <mesh ref={coneMeshRef} geometry={coneGeo}>
        <meshBasicMaterial
          ref={coneMatRef}
          color={THEME.amberTorch}
          transparent
          opacity={0.32}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
    </>
  );
}

interface VaultSceneProps extends GameProps {
  inputRef: MutableRefObject<InputSnapshot>;
}

/** Main Vault Scene implementing Campaign Raid, Tactical Gunplay + Witness Bust, Builder Edit, Verify Run, and AI Raider Trial. */
function VaultScene({
  setGameState,
  gameStateRef,
  inputRef,
  touchRef,
  minimapDataRef,
  cameraZoomMode,
  paused,
  assistOn,
  playMode,
  trailRef,
  blueprint,
  builderTool,
  onBuilderTileClick,
  onBuilderTilePaint,
  onHudUpdate,
  onPracticeCoinsEarned,
  onCustomVaultVerified,
  onMissionComplete,
  onBusted,
  onEndingCinematicChange,
  skipCinematicRef,
}: VaultSceneProps) {
  const {camera, size, scene} = useThree();
  const buildingStyle = useMemo(
    () => getBuildingStyle(blueprint.buildingTheme),
    [blueprint.buildingTheme],
  );
  const textures = useMemo(
    () => getVaultTextures(blueprint.buildingTheme),
    [blueprint.buildingTheme],
  );
  const extracted = useMemo(() => extractVaultEntities(blueprint), [blueprint]);

  // Keep WebGL scene background smoothly synced to active building architecture
  useEffect(() => {
    scene.background = new THREE.Color(buildingStyle.bgColor);
  }, [scene, buildingStyle.bgColor]);

  const cols = blueprint.cols;
  const rows = blueprint.rows;
  const vaultWidth = cols * TILE_SIZE;
  const vaultDepth = rows * TILE_SIZE;

  const isEditing = playMode === 'builder_edit';
  const isRaiderTrial = playMode === 'raider_trial';
  const isPlayerControlled = playMode === 'campaign' || playMode === 'builder_verify' || playMode === 'raid';

  const playerBodyRef = useRef<RapierRigidBody>(null);
  const playerVisualRef = useRef<THREE.Group>(null);
  const muzzleLightRef = useRef<THREE.PointLight>(null);
  const tracerRef = useRef<BulletTracer>({
    active: false,
    ax: 0,
    az: 0,
    bx: 0,
    bz: 0,
    life: 0,
    maxLife: 0.14,
    color: '#22d3ee',
  });
  const witnessBeamRef = useRef<BulletTracer>({
    active: false,
    ax: 0,
    az: 0,
    bx: 0,
    bz: 0,
    life: 0,
    maxLife: 1.5,
    color: '#ff2b4a',
  });

  const playerRef = useRef({
    x: gridToWorldX(extracted.startCell.col, cols),
    z: gridToWorldZ(extracted.startCell.row, rows),
    rotY: 0,
    vx: 0,
    vz: 0,
    dashTimer: 0,
    dashCooldown: 0,
    fireCooldown: 0,
    muzzleTimer: 0,
    invulnTimer: 0,
    hitFlashTimer: 0,
    footstepAccum: 0,
    wasDashPressed: false,
    wasDashPressedPad: false,
    prevDashTapCount: 0,
    wasFirePressed: false,
    wasFirePressedPad: false,
    prevFireTapCount: 0,
    ammo: getConfig('startingAmmo'),
    shotsFired: 0,
    elapsedSec: 0,
  });

  const [playerAnim, setPlayerAnim] = useState({
    moving: false,
    sneaking: false,
    dashing: false,
    flashHit: false,
    aimDanger: false,
  });
  const [collectedLoot, setCollectedLoot] = useState<boolean[]>(() =>
    extracted.lootCells.map(() => false),
  );
  const [collectedAmmo, setCollectedAmmo] = useState<boolean[]>(() =>
    extracted.ammoCells.map(() => false),
  );
  const collectedLootRef = useRef<boolean[]>(collectedLoot);
  collectedLootRef.current = collectedLoot;
  const collectedAmmoRef = useRef<boolean[]>(collectedAmmo);
  collectedAmmoRef.current = collectedAmmo;

  // Discrete guard status snapshots for clean React model toggles
  const [guardFlags, setGuardFlags] = useState<
    Array<{downed: boolean; exposed: boolean; alerting: boolean}>
  >(() =>
    extracted.guards.map(() => ({downed: false, exposed: false, alerting: false})),
  );

  const hoverRingRef = useRef<THREE.Mesh>(null);
  const guardsRef = useRef<GuardRuntime[]>([]);

  const initGuards = useCallback(() => {
    guardsRef.current = extracted.guards.map((g) => {
      const expanded = expandGuardPatrolPath(
        blueprint.tiles,
        g.waypoints,
        cols,
        rows,
      );
      const safePath =
        expanded.length > 0 ? expanded : [g.waypoints[0] ?? {col: 1, row: 1}];
      const start = safePath[0];
      const endpoints = new Set<number>([0, safePath.length - 1]);
      return {
        id: g.id,
        waypoints: safePath,
        endpointIndices: endpoints,
        wpIndex: 0,
        wpDir: 1,
        x: gridToWorldX(start.col, cols),
        z: gridToWorldZ(start.row, rows),
        rotY: g.initialHeading,
        pauseTimer: 0,
        alerting: false,
        exposed: false,
        downed: false,
        sweepPhase: Math.random() * Math.PI * 2,
      };
    });
    setGuardFlags(
      extracted.guards.map(() => ({downed: false, exposed: false, alerting: false})),
    );
  }, [blueprint.tiles, extracted.guards, cols, rows]);

  useEffect(() => {
    initGuards();
  }, [initGuards]);

  const laserActiveMapRef = useRef<Map<string, boolean>>(new Map());
  const raidersRef = useRef<RaiderRuntime[]>([]);
  const raiderGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const [raiderCount, setRaiderCount] = useState(0);

  const initRaiders = useCallback(() => {
    if (!isRaiderTrial) {
      raidersRef.current = [];
      setRaiderCount(0);
      return;
    }
    const sx = gridToWorldX(extracted.startCell.col, cols);
    const sz = gridToWorldZ(extracted.startCell.row, rows);
    const list: RaiderRuntime[] = [0, 1, 2].map((idx) => {
      const lootTargets = [...extracted.lootCells];
      const firstTarget = lootTargets[0] ?? extracted.exitCell;
      const path =
        findGridPath(blueprint.tiles, extracted.startCell, firstTarget, cols, rows, idx === 1) ??
        [extracted.startCell, extracted.exitCell];
      return {
        id: idx,
        x: sx,
        z: sz,
        rotY: 0,
        path,
        pathIndex: 1,
        lootTargets,
        carryingAll: lootTargets.length === 0,
        status: 'active',
        spawnDelay: idx * 2.1,
      };
    });
    raidersRef.current = list;
    setRaiderCount(list.length);
  }, [isRaiderTrial, extracted, blueprint.tiles, cols, rows]);

  useEffect(() => {
    initRaiders();
  }, [initRaiders]);

  const sparksRef = useRef<SparkParticle[]>(
    Array.from({length: SPARK_COUNT}, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 0.5,
      color: THEME.goldLoot,
    })),
  );
  const shakeRef = useRef(0);
  const alarmBeaconTimerRef = useRef(0);
  const witnessPairRef = useRef<[number, number] | null>(null);
  const endingRef = useRef<EndingCinematicRuntime>({
    phase: 'none',
    timer: 0,
    duration: 2.5,
    focusX: 0,
    focusZ: 0,
    orbitAngle: 0,
    sirenStep: 0,
    confettiAccum: 0,
    title: '',
    subtitle: '',
    summary: null,
    committed: false,
    lastPush: 0,
  });
  const strobeRedRef = useRef<THREE.PointLight>(null);
  const strobeBlueRef = useRef<THREE.PointLight>(null);
  const spotlightConeRef = useRef<THREE.Mesh>(null);
  const spotlightMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const hudSyncRef = useRef({
    lastPush: 0,
    lastGuardFlagPush: 0,
    seq: 0,
    text: '',
    tone: 'info' as VaultHudSnapshot['lastEventTone'],
    raidersBlocked: 0,
    raidersEscaped: 0,
    trialDone: false,
    outcomeSent: false,
  });

  const emitSparks = useCallback(
    (x: number, y: number, z: number, color: string, count = 14) => {
      const pool = sparksRef.current;
      let spawned = 0;
      for (let i = 0; i < pool.length && spawned < count; i++) {
        if (!pool[i].active) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 2.0 + Math.random() * 4.8;
          pool[i] = {
            active: true,
            x,
            y,
            z,
            vx: Math.cos(ang) * spd,
            vy: 2.0 + Math.random() * 4.4,
            vz: Math.sin(ang) * spd,
            life: 0.35 + Math.random() * 0.35,
            maxLife: 0.7,
            color,
          };
          spawned++;
        }
      }
    },
    [],
  );

  const pushHudEvent = useCallback(
    (text: string, tone: VaultHudSnapshot['lastEventTone']) => {
      hudSyncRef.current.seq += 1;
      hudSyncRef.current.text = text;
      hudSyncRef.current.tone = tone;
    },
    [],
  );

  useFrame(() => {
    if (!isPlayerControlled || !trailRef) return;
    const x0 = gridToWorldX(0, cols);
    const z0 = gridToWorldZ(0, rows);
    const c = (playerRef.current.x - x0) / (gridToWorldX(1, cols) - x0);
    const r = (playerRef.current.z - z0) / (gridToWorldZ(1, rows) - z0);
    const last = trailRef.current[trailRef.current.length - 1];
    if (!last || Math.hypot(c - last.c, r - last.r) > 0.35) trailRef.current.push({c, r});
  });

  const respawnPlayer = useCallback(() => {
    const sx = gridToWorldX(extracted.startCell.col, cols);
    const sz = gridToWorldZ(extracted.startCell.row, rows);
    playerRef.current.x = sx;
    playerRef.current.z = sz;
    playerRef.current.vx = 0;
    playerRef.current.vz = 0;
    playerRef.current.dashTimer = 0;
    playerRef.current.invulnTimer = 1.1;
    playerRef.current.hitFlashTimer = 0.45;
    const body = playerBodyRef.current;
    if (body && isBodyAlive(body)) {
      body.setTranslation(toVec3({x: sx, y: 0.02, z: sz}), true);
      body.setLinvel(toVec3({x: 0, y: 0, z: 0}), true);
    }
  }, [extracted.startCell, cols, rows]);

  useEffect(() => {
    const freshLoot = extracted.lootCells.map(() => false);
    const freshAmmo = extracted.ammoCells.map(() => false);
    setCollectedLoot(freshLoot);
    collectedLootRef.current = freshLoot;
    setCollectedAmmo(freshAmmo);
    collectedAmmoRef.current = freshAmmo;
    playerRef.current.ammo = getConfig('startingAmmo');
    playerRef.current.shotsFired = 0;
    playerRef.current.elapsedSec = 0;
    hudSyncRef.current.raidersBlocked = 0;
    hudSyncRef.current.raidersEscaped = 0;
    hudSyncRef.current.trialDone = false;
    hudSyncRef.current.outcomeSent = false;
    witnessPairRef.current = null;
    alarmBeaconTimerRef.current = 0;
    endingRef.current = {
      phase: 'none',
      timer: 0,
      duration: 2.5,
      focusX: 0,
      focusZ: 0,
      orbitAngle: 0,
      sirenStep: 0,
      confettiAccum: 0,
      title: '',
      subtitle: '',
      summary: null,
      committed: false,
      lastPush: 0,
    };
    if (skipCinematicRef) skipCinematicRef.current = false;
    onEndingCinematicChange?.(null);
    respawnPlayer();
    playerRef.current.invulnTimer = 0.6;
    playerRef.current.hitFlashTimer = 0;
  }, [
    blueprint.id,
    blueprint.checksum,
    extracted.lootCells,
    extracted.ammoCells,
    respawnPlayer,
    onEndingCinematicChange,
    skipCinematicRef,
  ]);

  const wallCells = useMemo(() => {
    const list: Array<{col: number; row: number; x: number; z: number; key: string}> = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (blueprint.tiles[r * cols + c] === 'wall') {
          list.push({
            col: c,
            row: r,
            x: gridToWorldX(c, cols),
            z: gridToWorldZ(r, rows),
            key: `w-${c}-${r}`,
          });
        }
      }
    }
    return list;
  }, [blueprint.tiles, cols, rows]);

  const exitPos = useMemo(
    () => ({
      x: gridToWorldX(extracted.exitCell.col, cols),
      z: gridToWorldZ(extracted.exitCell.row, rows),
    }),
    [extracted.exitCell, cols, rows],
  );
  const startPos = useMemo(
    () => ({
      x: gridToWorldX(extracted.startCell.col, cols),
      z: gridToWorldZ(extracted.startCell.row, rows),
    }),
    [extracted.startCell, cols, rows],
  );

  const buildSummary = useCallback(
    (bustedReason?: string): MissionSummary => {
      const p = playerRef.current;
      const guardsDown = guardsRef.current.filter((g) => g.downed).length;
      const lootDone = collectedLootRef.current.filter(Boolean).length;
      const stealthRank: MissionSummary['stealthRank'] =
        guardsDown === 0 ? 'S' : guardsDown <= 1 ? 'A' : 'B';
      const rankLabel =
        stealthRank === 'S'
          ? 'GHOST'
          : stealthRank === 'A'
            ? 'SHADOW'
            : 'ENFORCER';
      const coinsBonus = bustedReason
        ? 0
        : stealthRank === 'S'
          ? 120
          : stealthRank === 'A'
            ? 80
            : 50;
      return {
        levelName: blueprint.name,
        levelNumber: Number(gameStateRef.current.level || 1),
        elapsedSec: p.elapsedSec,
        lootCollected: lootDone,
        lootTotal: extracted.lootCells.length,
        guardsDown,
        guardsTotal: guardsRef.current.length,
        shotsFired: p.shotsFired,
        coinsBonus,
        stealthRank,
        rankLabel,
        bustedReason,
      };
    },
    [blueprint.name, extracted.lootCells.length, gameStateRef],
  );

  const exitBeaconRef = useRef<THREE.Mesh>(null);
  const alarmLightRef = useRef<THREE.PointLight>(null);

  const triggerEndingCinematic = useCallback(
    (
      phase: EndingCinematicRuntime['phase'],
      focusX: number,
      focusZ: number,
      title: string,
      subtitle: string,
      summary: MissionSummary,
      rankBadge?: string,
    ) => {
      if (endingRef.current.phase !== 'none') return;
      hudSyncRef.current.outcomeSent = true;
      const isFail = phase === 'caught' || phase === 'busted';
      const duration = isFail ? 4.8 : 3.6; // long enough to read why you were caught
      endingRef.current = {
        phase,
        timer: 0,
        duration,
        focusX,
        focusZ,
        orbitAngle: Math.PI * 0.15,
        sirenStep: 0,
        confettiAccum: 0,
        title,
        subtitle,
        rankBadge,
        summary,
        committed: false,
        lastPush: 0,
      };
      if (skipCinematicRef) skipCinematicRef.current = false;

      // Freeze player body smoothly for cinematic
      const body = playerBodyRef.current;
      if (body && isBodyAlive(body)) {
        body.setLinvel(toVec3({x: 0, y: 0, z: 0}), true);
      }

      if (isFail) {
        shakeRef.current = 0.85;
        alarmBeaconTimerRef.current = 4.0;
        gameAudio.playDefeatMotif();
        emitSparks(focusX, 1.0, focusZ, '#ff2b4a', 26);
      } else {
        shakeRef.current = 0.2;
        if (phase === 'victory') {
          gameAudio.playVictoryFanfare();
        } else {
          gameAudio.playLevelUpStinger();
        }
        emitSparks(focusX, 1.0, focusZ, THEME.goldLoot, 28);
        emitSparks(focusX, 1.2, focusZ, THEME.emeraldExit, 22);
      }

      queueMicrotask(() => {
        onEndingCinematicChange?.({
          active: true,
          kind: phase as EndingCinematicState['kind'],
          title,
          subtitle,
          progress: 0,
          rankBadge,
        });
      });
    },
    [emitSparks, onEndingCinematicChange, skipCinematicRef],
  );

  const handlePlayerCaught = useCallback(
    (sourceLabel: string, hx: number, hz: number, forceInstantBust = false, reasonText?: string) => {
      if (hudSyncRef.current.outcomeSent || endingRef.current.phase !== 'none') return;
      if (!forceInstantBust && playerRef.current.invulnTimer > 0) return;

      shakeRef.current = forceInstantBust ? 0.9 : 0.65;
      alarmBeaconTimerRef.current = forceInstantBust ? 3.5 : 1.6;
      emitSparks(hx, 0.95, hz, THEME.crimsonLaser, forceInstantBust ? 28 : 20);
      gameAudio.playErrorBuzz();
      if (sourceLabel === 'Tripwire') {
        gameAudio.playChiptuneExplosion();
        forceInstantBust = true;
        reasonText = 'You crossed a tripwire.';
      } else if (sourceLabel === 'Laser') {
        gameAudio.playArcadeLaser();
      }

      if (forceInstantBust) {
        const msg = reasonText ?? 'Witnessed by security!';
        pushHudEvent(`BUSTED! ${msg}`, 'danger');
        const summary = buildSummary(`BUSTED! ${msg}`);
        triggerEndingCinematic(
          'busted',
          playerRef.current.x,
          playerRef.current.z,
          'BUSTED',
          msg,
          summary,
        );
        return;
      }

      pushHudEvent(`${sourceLabel} triggered!`, 'danger');
      const currentLives = gameStateRef.current.lives ?? getConfig('startingLives');
      const nextLives = Math.max(0, currentLives - 1);
      if (nextLives <= 0) {
        const msg = `${sourceLabel} blew your cover`;
        const summary = buildSummary(`${sourceLabel} compromised your cover.`);
        triggerEndingCinematic(
          'caught',
          playerRef.current.x,
          playerRef.current.z,
          'CAUGHT',
          msg,
          summary,
        );
        queueMicrotask(() => {
          setGameState((prev) => ({
            ...prev,
            lives: 0,
          }));
        });
      } else {
        respawnPlayer();
        queueMicrotask(() => {
          setGameState((prev) => ({
            ...prev,
            lives: nextLives,
          }));
        });
      }
    },
    [
      buildSummary,
      emitSparks,
      gameStateRef,
      pushHudEvent,
      respawnPlayer,
      setGameState,
      triggerEndingCinematic,
    ],
  );

  /** Suppressed pistol shot with ray-march guard hit & strict witness check! */
  const fireSuppressedPistol = useCallback(() => {
    const p = playerRef.current;
    if (p.fireCooldown > 0 || hudSyncRef.current.outcomeSent) return;
    if (p.ammo <= 0) {
      gameAudio.playCrispClick();
      pushHudEvent('Out of ammo! Grab a cyan crate.', 'danger');
      p.fireCooldown = 0.25;
      return;
    }

    p.ammo -= 1;
    p.shotsFired += 1;
    p.fireCooldown = getConfig('shootCooldown');
    p.muzzleTimer = 0.08;
    shakeRef.current = 0.24;
    gameAudio.playGunshotBlast();

    const dirX = -Math.sin(p.rotY);
    const dirZ = -Math.cos(p.rotY);
    const range = getConfig('shootRange');
    const wallDist = castWallRayDistance(blueprint.tiles, p.x, p.z, dirX, dirZ, range, cols, rows);

    // Find closest active guard intersected by bullet ray
    let hitIdx = -1;
    let hitDist = wallDist;
    for (let i = 0; i < guardsRef.current.length; i++) {
      const g = guardsRef.current[i];
      if (g.downed) continue;
      const gx = g.x - p.x;
      const gz = g.z - p.z;
      const proj = gx * dirX + gz * dirZ;
      if (proj < 0.25 || proj > hitDist) continue;
      const perp = Math.abs(gx * -dirZ + gz * dirX);
      if (perp <= 0.62) {
        hitDist = proj;
        hitIdx = i;
      }
    }

    const endX = p.x + dirX * hitDist;
    const endZ = p.z + dirZ * hitDist;
    tracerRef.current = {
      active: true,
      ax: p.x + dirX * 0.48,
      az: p.z + dirZ * 0.48,
      bx: endX,
      bz: endZ,
      life: 0.14,
      maxLife: 0.14,
      color: hitIdx >= 0 ? '#fbbf24' : '#38bdf8',
    };

    if (hitIdx < 0) {
      emitSparks(endX, 1.15, endZ, '#94a3b8', 8);
      gameAudio.playShieldBlock();
      return;
    }

    // Neutralize target guard (clean stylized takedown)
    const target = guardsRef.current[hitIdx];
    target.downed = true;
    target.alerting = false;
    target.exposed = false;
    emitSparks(target.x, 1.0, target.z, THEME.goldLoot, 20);
    gameAudio.playMeleePunch();
    onPracticeCoinsEarned(20, 'Clean takedown');
    queueMicrotask(() => {
      setGameState((prev) => ({
        ...prev,
        score: prev.score + getConfig('scorePerTakedown'),
      }));
    });

    // CRITICAL WITNESS CHECK: Did ANY other active guard see either the operative OR the takedown?
    const witnessRange = getConfig('witnessRange') * (assistOn ? 0.82 : 1.0);
    let witnessIdx = -1;
    for (let i = 0; i < guardsRef.current.length; i++) {
      if (i === hitIdx) continue;
      const other = guardsRef.current[i];
      if (other.downed) continue;

      const dToTarget = Math.hypot(target.x - other.x, target.z - other.z);
      const dToPlayer = Math.hypot(p.x - other.x, p.z - other.z);
      const seesTarget =
        dToTarget <= witnessRange &&
        hasLineOfSight(blueprint.tiles, other.x, other.z, target.x, target.z, cols, rows);
      const seesPlayer =
        dToPlayer <= witnessRange &&
        hasLineOfSight(blueprint.tiles, other.x, other.z, p.x, p.z, cols, rows);

      if (seesTarget || seesPlayer) {
        witnessIdx = i;
        break;
      }
    }

    if (witnessIdx >= 0) {
      const witness = guardsRef.current[witnessIdx];
      witness.alerting = true;
      witnessPairRef.current = [witnessIdx, hitIdx];
      witnessBeamRef.current = {
        active: true,
        ax: witness.x,
        az: witness.z,
        bx: target.x,
        bz: target.z,
        life: 1.5,
        maxLife: 1.5,
        color: '#ff2b4a',
      };
      handlePlayerCaught(
        'Witness',
        witness.x,
        witness.z,
        true,
        'BUSTED! Another guard witnessed the takedown.',
      );
    } else {
      pushHudEvent('Silent takedown — no witnesses! +150', 'emerald');
    }
  }, [
    assistOn,
    blueprint.tiles,
    cols,
    emitSparks,
    handlePlayerCaught,
    onPracticeCoinsEarned,
    pushHudEvent,
    rows,
    setGameState,
  ]);

  // Main simulation, witness exposure check, camera & minimap loop
  useFrame(({clock}, delta) => {
    const dt = Math.min(delta, 0.08);
    const active = gameStateRef.current.status === 'PLAYING' && !paused;
    const assistFactor = assistOn ? 0.8 : 1.0;
    const coneRange = getConfig('guardConeRange') * (assistOn ? 0.86 : 1.0);
    const coneHalfAngle = getConfig('guardConeHalfAngle') * (assistOn ? 0.88 : 1.0);
    const witnessRange = getConfig('witnessRange') * (assistOn ? 0.82 : 1.0);

    const p = playerRef.current;
    if (active && isPlayerControlled) p.elapsedSec += dt;
    if (p.hitFlashTimer > 0) p.hitFlashTimer = Math.max(0, p.hitFlashTimer - dt);
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    if (p.dashTimer > 0) p.dashTimer = Math.max(0, p.dashTimer - dt);
    if (p.fireCooldown > 0) p.fireCooldown = Math.max(0, p.fireCooldown - dt);
    if (p.muzzleTimer > 0) p.muzzleTimer = Math.max(0, p.muzzleTimer - dt);

    // 0. If an ending cinematic is active, run real-time dramatic 3D sequence!
    const end = endingRef.current;
    if (end.phase !== 'none') {
      end.timer += dt;
      end.orbitAngle += dt * (end.phase === 'caught' || end.phase === 'busted' ? 0.58 : 0.72);
      const isFail = end.phase === 'caught' || end.phase === 'busted';
      const progress = Math.min(1, end.timer / Math.max(0.01, end.duration));

      // Handle manual skip after brief beat so the moment lands first
      if (skipCinematicRef?.current && end.timer >= 0.45 && !end.committed) {
        end.timer = end.duration;
      }

      // Dramatic operative animation in the 3D scene
      const vis = playerVisualRef.current;
      if (vis) {
        vis.rotation.order = 'YXZ'; // pitch and roll follow the way the thief faces
        const t = end.timer;
        if (isFail) {
          // Drops face down, then shakes with sobs.
          const fall = Math.min(1, t / 0.5);
          vis.position.y = 0.25 * fall;
          vis.rotation.x = (-Math.PI / 2) * fall * fall;
          vis.rotation.z = fall === 1 ? Math.sin(t * 22) * 0.05 * (Math.sin(t * 4) > 0 ? 1 : 0) : 0;
        } else {
          // Dance first, then the extraction beam switches on and lifts him out.
          const rise = Math.max(0, t - 1.9);
          vis.position.y = rise > 0 ? Math.min(5.2, rise * rise * 2) : Math.abs(Math.sin(t * 9)) * 0.55;
          vis.rotation.z = rise > 0 ? 0 : Math.sin(t * 9) * 0.3;
          vis.rotation.x = 0;
          vis.rotation.y += dt * (rise > 0 ? 2 : t % 1.4 > 0.7 ? 9 : 0);
          const beam = vis.parent?.getObjectByName('beam');
          if (beam) beam.visible = t > 1.5;
        }
      }

      // Guards turn to lock their torches onto the caught operative
      if (isFail) {
        for (const g of guardsRef.current) {
          if (g.downed) continue;
          g.alerting = true;
          const dx = end.focusX - g.x;
          const dz = end.focusZ - g.z;
          const targetRot = Math.atan2(-dx, -dz);
          const diff =
            THREE.MathUtils.euclideanModulo(targetRot - g.rotY + Math.PI, Math.PI * 2) -
            Math.PI;
          g.rotY += THREE.MathUtils.clamp(diff, -4.5 * dt, 4.5 * dt);
        }
        // Subtle pulsing siren SFX accents
        const sirenTick = Math.floor(end.timer / 0.55);
        if (sirenTick > end.sirenStep && sirenTick <= 3) {
          end.sirenStep = sirenTick;
          gameAudio.playErrorBuzz();
        }
      } else {
        // Celebratory gold & emerald confetti bursts around the extraction pad
        end.confettiAccum += dt;
        if (end.confettiAccum >= 0.28) {
          end.confettiAccum = 0;
          emitSparks(
            end.focusX + (Math.random() - 0.5) * 1.6,
            0.9 + Math.random() * 1.8,
            end.focusZ + (Math.random() - 0.5) * 1.6,
            Math.random() > 0.45 ? THEME.goldLoot : THEME.emeraldExit,
            10,
          );
        }
      }

      // Alternating Red/Blue police strobes & dramatic capture/extraction spotlight beam
      const strobeFlash = Math.sin(clock.getElapsedTime() * 14);
      if (strobeRedRef.current && strobeBlueRef.current) {
        if (isFail) {
          strobeRedRef.current.position.set(end.focusX - 2.6, 4.8, end.focusZ - 1.2);
          strobeBlueRef.current.position.set(end.focusX + 2.6, 4.8, end.focusZ + 1.2);
          strobeRedRef.current.intensity = strobeFlash > 0 ? 48 : 4;
          strobeBlueRef.current.intensity = strobeFlash <= 0 ? 48 : 4;
        } else {
          strobeRedRef.current.intensity = 0;
          strobeBlueRef.current.intensity = 0;
        }
      }
      if (spotlightConeRef.current && spotlightMatRef.current) {
        spotlightConeRef.current.visible = true;
        spotlightConeRef.current.position.set(end.focusX, 3.2, end.focusZ);
        spotlightMatRef.current.color.set(
          isFail ? (strobeFlash > 0 ? '#ff3355' : '#60a5fa') : THEME.emeraldExit,
        );
        spotlightMatRef.current.opacity = isFail
          ? 0.22 + 0.08 * Math.abs(strobeFlash)
          : 0.28 + 0.08 * Math.sin(clock.getElapsedTime() * 6);
      }

      // Smooth cinematic close orbit camera
      const radius = isFail ? 6.8 : 7.6;
      const height = isFail ? 5.1 : 4.9 + Math.min(2.2, end.timer * 0.55);
      camTarget.set(
        end.focusX + Math.sin(end.orbitAngle) * radius,
        height,
        end.focusZ + Math.cos(end.orbitAngle) * radius,
      );
      camLook.set(
        end.focusX,
        isFail ? 0.95 : 1.3 + Math.min(2.4, Math.max(0, end.timer - 0.15) * 0.65),
        end.focusZ,
      );
      if (shakeRef.current > 0.01) {
        camTarget.x += (Math.random() - 0.5) * shakeRef.current;
        camTarget.z += (Math.random() - 0.5) * shakeRef.current;
        shakeRef.current = Math.max(0, shakeRef.current - dt * 1.8);
      }
      camera.position.lerp(camTarget, Math.min(1, dt * 4.5));
      camera.lookAt(camLook);

      if (camera instanceof THREE.PerspectiveCamera) {
        const targetFov = isFail ? 38 : 42;
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, dt * 3.5);
        camera.updateProjectionMatrix();
      }

      // Throttle cinematic progress callback
      if (end.timer - end.lastPush > 0.06 || progress >= 1) {
        end.lastPush = end.timer;
        onEndingCinematicChange?.({
          active: !end.committed,
          kind: end.phase as EndingCinematicState['kind'],
          title: end.title,
          subtitle: end.subtitle,
          progress,
          rankBadge: end.rankBadge,
        });
      }

      // Commit to final modal card once cinematic finishes (live 3D scene keeps orbiting!)
      if (!end.committed && end.timer >= end.duration && end.summary) {
        end.committed = true;
        const summary = end.summary;
        const phase = end.phase;
        queueMicrotask(() => {
          onEndingCinematicChange?.(null);
          if (phase === 'caught' || phase === 'busted') {
            onBusted(summary);
          } else {
            onMissionComplete(summary, phase === 'victory');
          }
        });
      }
      return;
    }

    // Ensure ending spotlight & police strobes stay off during regular stealth play
    if (strobeRedRef.current) strobeRedRef.current.intensity = 0;
    if (strobeBlueRef.current) strobeBlueRef.current.intensity = 0;
    if (spotlightConeRef.current) spotlightConeRef.current.visible = false;

    // 1. Update patrolling guards along strictly wall-free BFS expanded paths
    if ((active || gameStateRef.current.status === 'START') && !isEditing) {
      const gSpeed = getConfig('guardSpeed') * assistFactor;
      const wallMargin = 0.34;
      for (const g of guardsRef.current) {
        if (g.downed) continue;
        if (g.waypoints.length <= 1) {
          g.sweepPhase += dt * 1.15 * assistFactor;
          g.rotY = Math.sin(g.sweepPhase) * 1.1;
          continue;
        }
        if (g.pauseTimer > 0) {
          g.pauseTimer -= dt;
          g.sweepPhase += dt * 2.8;
          g.rotY += Math.sin(g.sweepPhase) * 0.65 * dt;
          continue;
        }
        const wp = g.waypoints[g.wpIndex];
        const tx = gridToWorldX(wp.col, cols);
        const tz = gridToWorldZ(wp.row, rows);
        const dx = tx - g.x;
        const dz = tz - g.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.14) {
          g.x = tx;
          g.z = tz;
          g.pauseTimer = g.endpointIndices.has(g.wpIndex) ? 0.55 : 0.04;
          let nextIdx = g.wpIndex + g.wpDir;
          if (nextIdx >= g.waypoints.length || nextIdx < 0) {
            g.wpDir = (g.wpDir * -1) as 1 | -1;
            nextIdx = g.wpIndex + g.wpDir;
          }
          g.wpIndex = THREE.MathUtils.clamp(nextIdx, 0, g.waypoints.length - 1);
        } else {
          const step = Math.min(dist, gSpeed * dt);
          const nx = g.x + (dx / dist) * step;
          const nz = g.z + (dz / dist) * step;
          // Strict runtime wall collision guard — never allow police to enter walls!
          const blocked =
            isPointBlockedByWall(blueprint.tiles, nx, nz, cols, rows) ||
            isPointBlockedByWall(blueprint.tiles, nx + wallMargin, nz, cols, rows) ||
            isPointBlockedByWall(blueprint.tiles, nx - wallMargin, nz, cols, rows) ||
            isPointBlockedByWall(blueprint.tiles, nx, nz + wallMargin, cols, rows) ||
            isPointBlockedByWall(blueprint.tiles, nx, nz - wallMargin, cols, rows);

          if (blocked) {
            g.wpDir = (g.wpDir * -1) as 1 | -1;
            g.wpIndex = THREE.MathUtils.clamp(
              g.wpIndex + g.wpDir,
              0,
              g.waypoints.length - 1,
            );
            g.pauseTimer = 0.28;
          } else {
            g.x = nx;
            g.z = nz;
            const targetRot = Math.atan2(-dx, -dz);
            const diff =
              THREE.MathUtils.euclideanModulo(targetRot - g.rotY + Math.PI, Math.PI * 2) -
              Math.PI;
            g.rotY += THREE.MathUtils.clamp(diff, -6.5 * dt, 6.5 * dt);
          }
        }
      }

      // Compute witness exposure flag for each active guard
      for (let i = 0; i < guardsRef.current.length; i++) {
        const gi = guardsRef.current[i];
        if (gi.downed) {
          gi.exposed = false;
          continue;
        }
        let watched = false;
        for (let j = 0; j < guardsRef.current.length; j++) {
          if (i === j) continue;
          const gj = guardsRef.current[j];
          if (gj.downed) continue;
          const d = Math.hypot(gi.x - gj.x, gi.z - gj.z);
          if (
            d <= witnessRange &&
            hasLineOfSight(blueprint.tiles, gj.x, gj.z, gi.x, gi.z, cols, rows)
          ) {
            watched = true;
            break;
          }
        }
        gi.exposed = watched;
      }
    }

    // 2. Player operative movement, aiming, shooting & collisions
    const body = playerBodyRef.current;
    const vis = playerVisualRef.current;
    let aimDanger = false;

    if (active && isPlayerControlled && body && vis && isBodyAlive(body)) {
      const actions = inputRef.current.actions;
      const touch = touchRef.current;

      moveVec.set(0, 0, 0);
      if (actions.left) moveVec.x -= 1;
      if (actions.right) moveVec.x += 1;
      if (actions.up) moveVec.z -= 1;
      if (actions.down) moveVec.z += 1;
      if (touch.stickActive) {
        const shaped = shapeStick(
          touch.stickX,
          touch.stickY,
          getConfig('touchDeadZone'),
          getConfig('touchSteerExpo'),
        );
        moveVec.x += shaped.x;
        moveVec.z += shaped.y;
      }
      // Gamepad stick / D-pad rides its own analog channel (never clobbers keys).
      const gpAnalog = inputRef.current.analogMove;
      if (gpAnalog && (Math.abs(gpAnalog.x) > 0.01 || Math.abs(gpAnalog.y) > 0.01)) {
        moveVec.x += gpAnalog.x;
        moveVec.z += gpAnalog.y;
      }
      const lenSq = moveVec.lengthSq();
      const isMoving = lenSq > 0.0004;
      if (lenSq > 1) moveVec.normalize();

      const isSneaking = Boolean(
        actions.sneak || touch.held.sneak || inputRef.current.gamepad?.sneak,
      );
      const dashKey = Boolean(actions.dash);
      const dashEdgeKey = dashKey && !p.wasDashPressed;
      p.wasDashPressed = dashKey;
      const dashPad = Boolean(inputRef.current.gamepad?.dash);
      const dashEdgePad = dashPad && !p.wasDashPressedPad;
      p.wasDashPressedPad = dashPad;
      const dashTapCount = touch.taps.dash ?? 0;
      const dashEdgeTouch = dashTapCount > p.prevDashTapCount;
      p.prevDashTapCount = dashTapCount;

      if (
        (dashEdgeKey || dashEdgePad || dashEdgeTouch) &&
        p.dashCooldown <= 0
      ) {
        p.dashTimer = getConfig('dashDuration');
        p.dashCooldown = getConfig('dashCooldown');
        p.invulnTimer = Math.max(p.invulnTimer, getConfig('dashDuration') + 0.06);
        gameAudio.playPowerupChime();
        emitSparks(p.x, 0.25, p.z, THEME.cyanVisor, 10);
      }

      const fireKey = Boolean(actions.fire);
      const fireEdgeKey = fireKey && !p.wasFirePressed;
      p.wasFirePressed = fireKey;
      const firePad = Boolean(inputRef.current.gamepad?.fire);
      const fireEdgePad = firePad && !p.wasFirePressedPad;
      p.wasFirePressedPad = firePad;
      const fireTapCount = touch.taps.fire ?? 0;
      const fireEdgeTouch = fireTapCount > p.prevFireTapCount;
      p.prevFireTapCount = fireTapCount;
      if (fireEdgeKey || fireEdgePad || fireEdgeTouch) {
        fireSuppressedPistol();
      }

      const isDashing = p.dashTimer > 0;
      const targetSpeed = isDashing
        ? getConfig('dashSpeed')
        : isSneaking
          ? getConfig('playerSpeed') * getConfig('sneakSpeedMultiplier')
          : getConfig('playerSpeed');

      const tvx = isDashing
        ? (isMoving ? moveVec.x : -Math.sin(p.rotY)) * targetSpeed
        : moveVec.x * targetSpeed;
      const tvz = isDashing
        ? (isMoving ? moveVec.z : -Math.cos(p.rotY)) * targetSpeed
        : moveVec.z * targetSpeed;

      const smooth = getConfig('moveSmoothRate');
      p.vx = approach(p.vx, tvx, smooth, dt);
      p.vz = approach(p.vz, tvz, smooth, dt);

      const curVel = body.linvel();
      body.setLinvel(toVec3({x: p.vx, y: curVel.y, z: p.vz}), true);
      const tr = body.translation();
      p.x = tr.x;
      p.z = tr.z;

      if (isMoving) {
        const targetRot = Math.atan2(-moveVec.x, -moveVec.z);
        const turn =
          THREE.MathUtils.euclideanModulo(targetRot - p.rotY + Math.PI, Math.PI * 2) -
          Math.PI;
        const maxTurn = getConfig('turnRate') * dt;
        p.rotY += THREE.MathUtils.clamp(turn, -maxTurn, maxTurn);

        if (!isDashing) {
          p.footstepAccum += dt * (isSneaking ? 1.5 : 3.2);
          if (p.footstepAccum >= 1) {
            p.footstepAccum = 0;
            if (!isSneaking) gameAudio.playFootstepStone();
          }
        }
      }
      vis.rotation.y = p.rotY;

      // Check if forward aim laser points at an EXPOSED (witnessed) guard!
      const fwdX = -Math.sin(p.rotY);
      const fwdZ = -Math.cos(p.rotY);
      const wallDist = castWallRayDistance(blueprint.tiles, p.x, p.z, fwdX, fwdZ, getConfig('shootRange'), cols, rows);
      for (const g of guardsRef.current) {
        if (g.downed || !g.exposed) continue;
        const gx = g.x - p.x;
        const gz = g.z - p.z;
        const proj = gx * fwdX + gz * fwdZ;
        if (proj > 0.25 && proj <= wallDist) {
          const perp = Math.abs(gx * -fwdZ + gz * fwdX);
          if (perp <= 0.65) {
            aimDanger = true;
            break;
          }
        }
      }

      const flashHit = p.hitFlashTimer > 0;
      if (
        playerAnim.moving !== isMoving ||
        playerAnim.sneaking !== isSneaking ||
        playerAnim.dashing !== isDashing ||
        playerAnim.flashHit !== flashHit ||
        playerAnim.aimDanger !== aimDanger
      ) {
        setPlayerAnim({
          moving: isMoving,
          sneaking: isSneaking,
          dashing: isDashing,
          flashHit,
          aimDanger,
        });
      }

      // 2a. Loot pickups (+1 bonus round on pickup!)
      for (let i = 0; i < extracted.lootCells.length; i++) {
        if (collectedLootRef.current[i]) continue;
        const lc = extracted.lootCells[i];
        const lx = gridToWorldX(lc.col, cols);
        const lz = gridToWorldZ(lc.row, rows);
        if (Math.hypot(p.x - lx, p.z - lz) < (assistOn ? 1.25 : 0.96)) {
          const next = [...collectedLootRef.current];
          next[i] = true;
          collectedLootRef.current = next;
          p.ammo = Math.min(getConfig('maxAmmo'), p.ammo + 1);
          queueMicrotask(() => {
            setCollectedLoot(next);
          });
          gameAudio.playCoinPickup();
          emitSparks(lx, 0.95, lz, THEME.goldLoot, 18);
          pushHudEvent('Loot secured! +1 round', 'gold');
          onPracticeCoinsEarned(getConfig('coinsPerLoot'), 'Loot core');
          queueMicrotask(() => {
            setGameState((prev) => ({
              ...prev,
              score: prev.score + getConfig('scorePerLoot'),
            }));
          });
        }
      }

      // 2b. Tactical Ammo Crate pickups
      for (let i = 0; i < extracted.ammoCells.length; i++) {
        if (collectedAmmoRef.current[i]) continue;
        const ac = extracted.ammoCells[i];
        const ax = gridToWorldX(ac.col, cols);
        const az = gridToWorldZ(ac.row, rows);
        if (Math.hypot(p.x - ax, p.z - az) < 0.95) {
          const next = [...collectedAmmoRef.current];
          next[i] = true;
          collectedAmmoRef.current = next;
          p.ammo = Math.min(getConfig('maxAmmo'), p.ammo + 2);
          queueMicrotask(() => {
            setCollectedAmmo(next);
          });
          gameAudio.playConfirmSelect();
          emitSparks(ax, 0.45, az, '#38bdf8', 12);
          pushHudEvent('+2 Suppressed rounds', 'info');
        }
      }

      // 2c. Extraction Zone check
      const lootDone = collectedLootRef.current.every(Boolean);
      if (
        lootDone &&
        !hudSyncRef.current.outcomeSent &&
        Math.hypot(p.x - exitPos.x, p.z - exitPos.z) < 1.0
      ) {
        hudSyncRef.current.outcomeSent = true;
        emitSparks(exitPos.x, 1.0, exitPos.z, THEME.emeraldExit, 26);
        if (playMode === 'builder_verify') {
          gameAudio.playLevelUpStinger();
          pushHudEvent('Vault Verified! Ready for raiders.', 'emerald');
          queueMicrotask(() => onCustomVaultVerified());
        } else {
          const levelNum = Number(gameStateRef.current.level || 1);
          const summary = buildSummary();
          const isFinal = levelNum >= TOTAL_CAMPAIGN_LEVELS;
          onPracticeCoinsEarned(summary.coinsBonus, 'Mission bonus');
          triggerEndingCinematic(
            isFinal ? 'victory' : 'level_clear',
            exitPos.x,
            exitPos.z,
            isFinal ? 'HEIST COMPLETE' : 'VAULT CLEARED',
            isFinal
              ? `All 3 landmarks conquered — ${summary.stealthRank} Rank`
              : `${blueprint.name} extracted cleanly`,
            summary,
            `${summary.stealthRank} — ${summary.rankLabel}`,
          );
        }
      }

      // 2d. Guard Torch, Laser & Tripwire hazard detection
      for (const g of guardsRef.current) {
        if (g.downed) continue;
        const dx = p.x - g.x;
        const dz = p.z - g.z;
        const dist = Math.hypot(dx, dz);
        let spotted = false;
        if (dist < coneRange) {
          const fwdX = -Math.sin(g.rotY);
          const fwdZ = -Math.cos(g.rotY);
          const dot = (dx / Math.max(0.001, dist)) * fwdX + (dz / Math.max(0.001, dist)) * fwdZ;
          const angle = Math.acos(THREE.MathUtils.clamp(dot, -1, 1));
          const effAngle = isSneaking ? coneHalfAngle * 0.85 : coneHalfAngle;
          if (angle <= effAngle && hasLineOfSight(blueprint.tiles, g.x, g.z, p.x, p.z, cols, rows)) {
            spotted = true;
          }
        }
        g.alerting = spotted;
        if (spotted && !isDashing) {
          handlePlayerCaught('Guard torch', p.x, p.z);
        }
      }

      for (const las of extracted.lasers) {
        if (!laserActiveMapRef.current.get(las.id)) continue;
        const lx = gridToWorldX(las.col, cols);
        const lz = gridToWorldZ(las.row, rows);
        const hit =
          las.axis === 'h'
            ? Math.abs(p.x - lx) < TILE_SIZE * 0.44 && Math.abs(p.z - lz) < 0.28
            : Math.abs(p.z - lz) < TILE_SIZE * 0.44 && Math.abs(p.x - lx) < 0.28;
        if (hit && !isDashing) {
          handlePlayerCaught('Laser', p.x, p.z);
        }
      }

      for (const tw of extracted.tripwires) {
        const tx = gridToWorldX(tw.col, cols);
        const tz = gridToWorldZ(tw.row, rows);
        const hit =
          tw.axis === 'h'
            ? Math.abs(p.x - tx) < TILE_SIZE * 0.42 && Math.abs(p.z - tz) < 0.24
            : Math.abs(p.z - tz) < TILE_SIZE * 0.42 && Math.abs(p.x - tx) < 0.24;
        if (hit && !isDashing) {
          handlePlayerCaught('Tripwire', p.x, p.z);
        }
      }
    }

    // 3. Simulated AI Raider Trials
    if (active && isRaiderTrial && !hudSyncRef.current.trialDone) {
      let activeOrPending = 0;
      const raiderSpeed = 3.2;

      for (let i = 0; i < raidersRef.current.length; i++) {
        const r = raidersRef.current[i];
        const grp = raiderGroupRefs.current[i];
        if (r.status !== 'active') {
          if (grp) grp.visible = false;
          continue;
        }
        activeOrPending++;
        if (r.spawnDelay > 0) {
          r.spawnDelay -= dt;
          if (grp) grp.visible = false;
          continue;
        }
        if (grp) {
          grp.visible = true;
          grp.position.set(r.x, 0, r.z);
          grp.rotation.y = r.rotY;
        }

        const target = r.path[r.pathIndex];
        if (target) {
          const tx = gridToWorldX(target.col, cols);
          const tz = gridToWorldZ(target.row, rows);
          const dx = tx - r.x;
          const dz = tz - r.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.16) {
            r.pathIndex++;
            if (r.pathIndex >= r.path.length) {
              if (!r.carryingAll && r.lootTargets.length > 0) {
                const reached = r.lootTargets.shift()!;
                const nextGoal = r.lootTargets[0] ?? extracted.exitCell;
                r.carryingAll = r.lootTargets.length === 0;
                r.path =
                  findGridPath(blueprint.tiles, reached, nextGoal, cols, rows, r.id === 1) ??
                  [reached, nextGoal];
                r.pathIndex = 1;
              } else {
                r.status = 'escaped';
                hudSyncRef.current.raidersEscaped += 1;
                gameAudio.playErrorBuzz();
                pushHudEvent('A simulated raider escaped!', 'danger');
                continue;
              }
            }
          } else {
            const step = Math.min(dist, raiderSpeed * dt);
            r.x += (dx / dist) * step;
            r.z += (dz / dist) * step;
            r.rotY = Math.atan2(-dx, -dz);
          }
        }

        let caughtReason = '';
        for (const g of guardsRef.current) {
          if (g.downed) continue;
          const dx = r.x - g.x;
          const dz = r.z - g.z;
          const dist = Math.hypot(dx, dz);
          if (dist < coneRange) {
            const fwdX = -Math.sin(g.rotY);
            const fwdZ = -Math.cos(g.rotY);
            const dot = (dx / Math.max(0.001, dist)) * fwdX + (dz / Math.max(0.001, dist)) * fwdZ;
            const angle = Math.acos(THREE.MathUtils.clamp(dot, -1, 1));
            if (angle <= coneHalfAngle && hasLineOfSight(blueprint.tiles, g.x, g.z, r.x, r.z, cols, rows)) {
              caughtReason = 'Torch caught raider!';
              g.alerting = true;
              break;
            }
          }
        }
        if (!caughtReason) {
          for (const las of extracted.lasers) {
            if (!laserActiveMapRef.current.get(las.id)) continue;
            const lx = gridToWorldX(las.col, cols);
            const lz = gridToWorldZ(las.row, rows);
            const hit =
              las.axis === 'h'
                ? Math.abs(r.x - lx) < TILE_SIZE * 0.44 && Math.abs(r.z - lz) < 0.3
                : Math.abs(r.z - lz) < TILE_SIZE * 0.44 && Math.abs(r.x - lx) < 0.3;
            if (hit) {
              caughtReason = 'Laser stopped raider!';
              break;
            }
          }
        }
        if (!caughtReason) {
          for (const tw of extracted.tripwires) {
            const tx = gridToWorldX(tw.col, cols);
            const tz = gridToWorldZ(tw.row, rows);
            const hit =
              tw.axis === 'h'
                ? Math.abs(r.x - tx) < TILE_SIZE * 0.42 && Math.abs(r.z - tz) < 0.28
                : Math.abs(r.z - tz) < TILE_SIZE * 0.42 && Math.abs(r.x - tx) < 0.28;
            if (hit) {
              caughtReason = 'Tripwire stopped raider!';
              break;
            }
          }
        }

        if (caughtReason) {
          r.status = 'blocked';
          hudSyncRef.current.raidersBlocked += 1;
          shakeRef.current = 0.28;
          emitSparks(r.x, 0.9, r.z, THEME.goldLoot, 20);
          gameAudio.playCoinPickup();
          pushHudEvent(`${caughtReason} +${getConfig('raiderFailCoins')} coins`, 'gold');
          onPracticeCoinsEarned(getConfig('raiderFailCoins'), caughtReason);
          queueMicrotask(() => {
            setGameState((prev) => ({
              ...prev,
              score: prev.score + 150,
            }));
          });
        }
      }

      if (activeOrPending === 0 && raidersRef.current.length > 0) {
        hudSyncRef.current.trialDone = true;
        gameAudio.playVictoryFanfare();
        pushHudEvent(
          `Defense complete: ${hudSyncRef.current.raidersBlocked}/${raidersRef.current.length} blocked!`,
          'emerald',
        );
      }
    }

    // 4. Muzzle flash, overhead alarm & exit beacon
    if (muzzleLightRef.current) {
      muzzleLightRef.current.intensity = p.muzzleTimer > 0 ? 22 : 0;
      muzzleLightRef.current.position.set(
        p.x - Math.sin(p.rotY) * 0.75,
        1.15,
        p.z - Math.cos(p.rotY) * 0.75,
      );
    }
    if (alarmBeaconTimerRef.current > 0) {
      alarmBeaconTimerRef.current = Math.max(0, alarmBeaconTimerRef.current - dt);
    }
    if (alarmLightRef.current) {
      alarmLightRef.current.intensity =
        alarmBeaconTimerRef.current > 0
          ? 34 * (0.5 + 0.5 * Math.sin(clock.getElapsedTime() * 26))
          : 0;
    }
    if (exitBeaconRef.current) {
      const unlocked = collectedLootRef.current.every(Boolean);
      exitBeaconRef.current.visible = unlocked;
      if (unlocked) {
        exitBeaconRef.current.rotation.y = clock.getElapsedTime() * 1.4;
      }
    }

    // 5. Closer Tactical Camera with Velocity Look-Ahead & Zoom Preset
    const aspect = size.width / Math.max(1, size.height);
    const portraitBoost = aspect < 1 ? Math.min(1.68, 1 / Math.sqrt(Math.max(aspect, 0.45))) : 1;
    const baseFov = getConfig('fov');
    if (camera instanceof THREE.PerspectiveCamera) {
      const zoomFov = cameraZoomMode === 'wide' ? baseFov + 8 : baseFov;
      const targetFov =
        (aspect < 1 ? Math.min(78, zoomFov / Math.pow(Math.max(aspect, 0.45), 0.35)) : zoomFov) +
        (playerRef.current.dashTimer > 0 ? 4.5 : 0);
      if (Math.abs(camera.fov - targetFov) > 0.1) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 0.15);
        camera.updateProjectionMatrix();
      }
    }

    if (gameStateRef.current.status === 'START') {
      // Home: the live vault sits to the right of the board (above it on phones).
      const shift = aspect < 1 ? 0 : -6;
      const drop = aspect < 1 ? 7 : 0;
      camTarget.set(shift, 17 * portraitBoost, 14 * portraitBoost + drop);
      camLook.set(shift, 0, drop);
    } else if (isEditing || cameraZoomMode === 'scout') {
      // Straight down: the whole floor, for building and scouting.
      camTarget.set(0, 52 * portraitBoost, -2.49);
      camLook.set(0, 0, -2.5);
    } else if (isRaiderTrial) {
      camTarget.set(0, 31 * portraitBoost, 11.5 * portraitBoost);
      camLook.set(0, 0, 0);
    } else {
      const camHeight = cameraZoomMode === 'wide' ? 29 : getConfig('cameraY');
      const camDistZ = cameraZoomMode === 'wide' ? 11 : getConfig('cameraZ');
      const lookAheadX = -Math.sin(p.rotY) * 1.1;
      const lookAheadZ = -Math.cos(p.rotY) * 1.1;
      camTarget.set(
        p.x + lookAheadX * 0.45,
        camHeight * portraitBoost,
        p.z + lookAheadZ * 0.45 + camDistZ * portraitBoost,
      );
      camLook.set(p.x + lookAheadX * 0.25, 0.55, p.z + lookAheadZ * 0.25);
    }
    if (shakeRef.current > 0.01) {
      camTarget.x += (Math.random() - 0.5) * shakeRef.current;
      camTarget.z += (Math.random() - 0.5) * shakeRef.current;
      shakeRef.current = Math.max(0, shakeRef.current - dt * 2.5);
    }
    const glide = Math.min(1, dt * (cameraZoomMode === 'scout' ? 3 : 6.5));
    camera.position.lerp(camTarget, glide);
    // The aim point lives on the camera, so it survives a scene reload and pans smoothly.
    const aim: THREE.Vector3 = (camera.userData.aim ??= camLook.clone());
    camera.lookAt(aim.lerp(camLook, glide));

    // 6. Write live mutable minimap state (zero React re-renders!)
    const lasersObj: Record<string, boolean> = {};
    laserActiveMapRef.current.forEach((v, k) => {
      lasersObj[k] = v;
    });
    minimapDataRef.current = {
      playerX: p.x,
      playerZ: p.z,
      playerRotY: p.rotY,
      playerActive: isPlayerControlled,
      lootCollected: collectedLootRef.current,
      ammoCollected: collectedAmmoRef.current,
      lasersActive: lasersObj,
      guards: guardsRef.current.map((g) => ({
        x: g.x,
        z: g.z,
        rotY: g.rotY,
        downed: g.downed,
        alerting: g.alerting,
        exposed: g.exposed,
      })),
      raiders: raidersRef.current.map((r) => ({
        x: r.x,
        z: r.z,
        active: r.status === 'active' && r.spawnDelay <= 0,
      })),
      witnessPair: witnessPairRef.current,
      allLootCollected: collectedLootRef.current.every(Boolean),
    };

    // 7. Throttled discrete guard flag & HUD sync (~8-10 Hz)
    const now = clock.getElapsedTime();
    if (now - hudSyncRef.current.lastGuardFlagPush > 0.14) {
      hudSyncRef.current.lastGuardFlagPush = now;
      let diff = false;
      for (let i = 0; i < guardsRef.current.length; i++) {
        const g = guardsRef.current[i];
        const prev = guardFlags[i];
        if (
          !prev ||
          prev.downed !== g.downed ||
          prev.exposed !== g.exposed ||
          prev.alerting !== g.alerting
        ) {
          diff = true;
          break;
        }
      }
      if (diff) {
        setGuardFlags(
          guardsRef.current.map((g) => ({
            downed: g.downed,
            exposed: g.exposed,
            alerting: g.alerting,
          })),
        );
      }
    }

    if (now - hudSyncRef.current.lastPush > 0.1) {
      hudSyncRef.current.lastPush = now;
      const lootDoneCount = collectedLootRef.current.filter(Boolean).length;
      const lootTotal = extracted.lootCells.length;
      const dashCd = getConfig('dashCooldown');
      const dashReady = 1 - THREE.MathUtils.clamp(p.dashCooldown / Math.max(0.01, dashCd), 0, 1);
      const guardsDown = guardsRef.current.filter((g) => g.downed).length;
      const objectiveLabel =
        playMode === 'builder_edit'
          ? 'DESIGN VAULT'
          : playMode === 'raider_trial'
            ? 'DEFEND VAULT'
            : lootDoneCount < lootTotal
              ? `STEAL LOOT ${lootDoneCount}/${lootTotal}`
              : 'EXTRACT AT EXIT';

      onHudUpdate({
        lootCollected: lootDoneCount,
        lootTotal,
        ammo: p.ammo,
        maxAmmo: getConfig('maxAmmo'),
        guardsDown,
        guardsTotal: guardsRef.current.length,
        exposedAim: aimDanger,
        dashReadyRatio: dashReady,
        alertLevel:
          alarmBeaconTimerRef.current > 0
            ? 1
            : guardsRef.current.some((g) => !g.downed && g.alerting)
              ? 0.85
              : 0,
        alarmActive: alarmBeaconTimerRef.current > 0,
        sneaking: playerAnim.sneaking,
        dashing: playerAnim.dashing,
        elapsedSec: p.elapsedSec,
        raidersBlocked: hudSyncRef.current.raidersBlocked,
        raidersEscaped: hudSyncRef.current.raidersEscaped,
        raidersTotal: raidersRef.current.length,
        raiderTrialDone: hudSyncRef.current.trialDone,
        objectiveLabel,
        lastEventText: hudSyncRef.current.text,
        lastEventTone: hudSyncRef.current.tone,
        lastEventSeq: hudSyncRef.current.seq,
      });
    }
  });

  // Builder drag-paint state: pointerdown arms, move paints new cells (set-only),
  // pointerup falls back to the classic toggle-click when nothing was painted.
  const paintStateRef = useRef<{
    active: boolean;
    lastCol: number;
    lastRow: number;
    painted: boolean;
  }>({active: false, lastCol: -1, lastRow: -1, painted: false});

  const cellInEditBounds = useCallback(
    (col: number, row: number) =>
      col > 0 && col < cols - 1 && row > 0 && row < rows - 1,
    [cols, rows],
  );

  // Bresenham line so fast drags never leave gaps between painted cells.
  const paintLine = useCallback(
    (fromCol: number, fromRow: number, toCol: number, toRow: number) => {
      let x0 = fromCol;
      let y0 = fromRow;
      const dx = Math.abs(toCol - x0);
      const dy = Math.abs(toRow - y0);
      const sx = x0 < toCol ? 1 : -1;
      const sy = y0 < toRow ? 1 : -1;
      let err = dx - dy;
      for (;;) {
        if (cellInEditBounds(x0, y0)) onBuilderTilePaint(x0, y0);
        if (x0 === toCol && y0 === toRow) break;
        const e2 = 2 * err;
        if (e2 > -dy) {
          err -= dy;
          x0 += sx;
        }
        if (e2 < dx) {
          err += dx;
          y0 += sy;
        }
      }
    },
    [cellInEditBounds, onBuilderTilePaint],
  );

  // Floor pointer handler: edit tiles in Builder (click = toggle, drag = paint),
  // or fire suppressed pistol on desktop click during a raid
  const handleFloorPointerDown = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (isEditing) {
        e.stopPropagation();
        const cell = worldToGrid(e.point.x, e.point.z, cols, rows);
        paintStateRef.current = {
          active: true,
          lastCol: cell.col,
          lastRow: cell.row,
          painted: false,
        };
        return;
      }
      if (
        isPlayerControlled &&
        !paused &&
        gameStateRef.current.status === 'PLAYING' &&
        !touchRef.current.usingTouch
      ) {
        // Face click point briefly before firing so mouse shooting feels crisp & AAA!
        const dx = e.point.x - playerRef.current.x;
        const dz = e.point.z - playerRef.current.z;
        if (Math.hypot(dx, dz) > 0.25) {
          playerRef.current.rotY = Math.atan2(-dx, -dz);
          if (playerVisualRef.current) {
            playerVisualRef.current.rotation.y = playerRef.current.rotY;
          }
        }
        fireSuppressedPistol();
      }
    },
    [
      isEditing,
      isPlayerControlled,
      paused,
      cols,
      rows,
      fireSuppressedPistol,
      gameStateRef,
      touchRef,
    ],
  );

  const handleFloorMove = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (!isEditing || !hoverRingRef.current) return;
      const cell = worldToGrid(e.point.x, e.point.z, cols, rows);
      const valid = cellInEditBounds(cell.col, cell.row);
      hoverRingRef.current.visible = valid;
      if (valid) {
        hoverRingRef.current.position.set(
          gridToWorldX(cell.col, cols),
          0.08,
          gridToWorldZ(cell.row, rows),
        );
      }
      const paint = paintStateRef.current;
      if (!paint.active) return;
      if (cell.col === paint.lastCol && cell.row === paint.lastRow) return;
      paintLine(paint.lastCol, paint.lastRow, cell.col, cell.row);
      paint.lastCol = cell.col;
      paint.lastRow = cell.row;
      paint.painted = true;
    },
    [isEditing, cols, rows, cellInEditBounds, paintLine],
  );

  const handleFloorPointerUp = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      const paint = paintStateRef.current;
      if (!paint.active) return;
      paintStateRef.current = {
        active: false,
        lastCol: -1,
        lastRow: -1,
        painted: false,
      };
      if (paint.painted) return;
      // Plain click without drag: keep the classic toggle behaviour.
      const cell = worldToGrid(e.point.x, e.point.z, cols, rows);
      if (cellInEditBounds(cell.col, cell.row)) {
        onBuilderTileClick(cell.col, cell.row);
      }
    },
    [cols, rows, cellInEditBounds, onBuilderTileClick],
  );

  // Safety net: release drag-paint even when the pointer leaves the floor mesh.
  useEffect(() => {
    if (!isEditing) return;
    const clear = () => {
      paintStateRef.current = {
        active: false,
        lastCol: -1,
        lastRow: -1,
        painted: false,
      };
    };
    window.addEventListener('pointerup', clear);
    window.addEventListener('pointercancel', clear);
    return () => {
      window.removeEventListener('pointerup', clear);
      window.removeEventListener('pointercancel', clear);
    };
  }, [isEditing]);

  const allLootCollected = collectedLoot.every(Boolean);

  return (
    <group>
      <fog attach="fog" args={[buildingStyle.fogColor, 28, 76]} />

      {/* Outer subterranean vault foundation apron */}
      <mesh position={[0, -0.58, 0]} receiveShadow>
        <boxGeometry args={[vaultWidth + 36, 0.96, vaultDepth + 36]} />
        <meshStandardMaterial
          color={buildingStyle.apronColor}
          roughness={0.82}
          metalness={0.22}
        />
      </mesh>

      {/* Main textured Vault Floor with thick physics slab */}
      <RigidBody type="fixed" colliders={false} friction={0.4}>
        <CuboidCollider
          args={[vaultWidth / 2, 0.5, vaultDepth / 2]}
          position={[0, -0.5, 0]}
        />
        <mesh
          position={[0, -0.02, 0]}
          receiveShadow
          onPointerDown={handleFloorPointerDown}
          onPointerMove={handleFloorMove}
          onPointerUp={handleFloorPointerUp}>
          <boxGeometry args={[vaultWidth, 0.04, vaultDepth]} />
          <meshStandardMaterial
            key={`floor-mat-${blueprint.buildingTheme}`}
            map={textures.floorColor}
            roughnessMap={textures.floorRoughness}
            roughness={buildingStyle.floorRoughness}
            metalness={buildingStyle.floorMetalness}
            onUpdate={(mat) => {
              if (mat.map) {
                mat.map.repeat.set(cols, rows);
                mat.map.needsUpdate = true;
              }
              if (mat.roughnessMap) {
                mat.roughnessMap.repeat.set(cols, rows);
                mat.roughnessMap.needsUpdate = true;
              }
            }}
          />
        </mesh>
      </RigidBody>

      {/* Architectural perimeter floor inlay */}
      <mesh position={[0, 0.01, -vaultDepth / 2 - 0.16]}>
        <boxGeometry args={[vaultWidth + 0.8, 0.05, 0.28]} />
        <meshStandardMaterial
          color={buildingStyle.inlayColor}
          metalness={0.78}
          roughness={0.32}
        />
      </mesh>
      <mesh position={[0, 0.01, vaultDepth / 2 + 0.16]}>
        <boxGeometry args={[vaultWidth + 0.8, 0.05, 0.28]} />
        <meshStandardMaterial
          color={buildingStyle.inlayColor}
          metalness={0.78}
          roughness={0.32}
        />
      </mesh>

      {/* Distinct perimeter building architecture for each vault */}
      <BuildingExterior
        themeId={blueprint.buildingTheme}
        vaultWidth={vaultWidth}
        vaultDepth={vaultDepth}
      />

      {/* Muzzle flash, alarm strobe & alternating police ending lights */}
      <pointLight
        ref={muzzleLightRef}
        color="#38bdf8"
        intensity={0}
        distance={8}
        decay={1.8}
        castShadow={false}
      />
      <pointLight
        ref={alarmLightRef}
        color={THEME.crimsonLaser}
        intensity={0}
        distance={38}
        decay={1.1}
        position={[0, 7.5, 0]}
        castShadow={false}
      />
      <pointLight
        ref={strobeRedRef}
        color="#ff2442"
        intensity={0}
        distance={26}
        decay={1.1}
        castShadow={false}
      />
      <pointLight
        ref={strobeBlueRef}
        color="#2e8cff"
        intensity={0}
        distance={26}
        decay={1.1}
        castShadow={false}
      />
      {/* Volumetric Ending Spotlight / Extraction Beam */}
      <mesh ref={spotlightConeRef} visible={false} position={[0, 3.2, 0]}>
        <cylinderGeometry args={[0.7, 2.35, 6.8, 24, 1, true]} />
        <meshBasicMaterial
          ref={spotlightMatRef}
          color={THEME.emeraldExit}
          transparent
          opacity={0.28}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Vault Walls with architectural caps themed per building */}
      {wallCells.map((w) => (
        <RigidBody key={`${blueprint.buildingTheme}-${w.key}`} type="fixed" colliders={false}>
          {wallBoxes(blueprint.tiles, w.col, w.row, cols, rows).map(([dx, dz, bw, bd], i) => (
            <group key={i}>
              <CuboidCollider
                args={[bw / 2, WALL_HEIGHT / 2, bd / 2]}
                position={[w.x + dx, WALL_HEIGHT / 2, w.z + dz]}
              />
              <group position={[w.x + dx, 0, w.z + dz]}>
                <mesh position={[0, WALL_HEIGHT / 2, 0]} castShadow receiveShadow>
                  <boxGeometry args={[bw, WALL_HEIGHT, bd]} />
                  <meshStandardMaterial
                    map={textures.wallColor}
                    roughness={buildingStyle.wallRoughness}
                    metalness={buildingStyle.wallMetalness}
                  />
                </mesh>
                <mesh position={[0, WALL_HEIGHT + 0.04, 0]}>
                  <boxGeometry args={[bw, 0.08, bd]} />
                  <meshStandardMaterial color="#141a26" roughness={0.7} />
                </mesh>
              </group>
            </group>
          ))}
        </RigidBody>
      ))}

      {/* Bank room floors: green vault and marble lobby */}
      {blueprint.buildingTheme === 'bank' && !isEditing && (
        <group>
          <mesh position={[0, 0.006, -4 * TILE_SIZE]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[3.6 * TILE_SIZE, 3.4 * TILE_SIZE]} />
            <meshStandardMaterial color="#1f5c4a" roughness={0.3} metalness={0.3} />
          </mesh>
          <pointLight position={[0, 2.6, -4 * TILE_SIZE]} color="#3dffb0" intensity={22} distance={10} />
          <mesh position={[0, 0.006, 5 * TILE_SIZE]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[15 * TILE_SIZE, 3 * TILE_SIZE]} />
            <meshStandardMaterial color="#b9b3a6" roughness={0.25} transparent opacity={0.55} />
          </mesh>
          {[-5, 5].map((c) => (
            <pointLight key={c} position={[c * TILE_SIZE, 2.6, 0]} color="#ffb457" intensity={18} distance={11} />
          ))}
        </group>
      )}

      {/* Start infiltration pad */}
      <group position={[startPos.x, 0.02, startPos.z]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.52, 0.72, 24]} />
          <meshBasicMaterial color={THEME.cyanVisor} transparent opacity={0.78} depthWrite={false} />
        </mesh>
      </group>

      {/* Extraction Elevator Pad + Archway */}
      <group position={[exitPos.x, 0, exitPos.z]}>
        <mesh position={[0, 0.025, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[TILE_SIZE * 0.92, TILE_SIZE * 0.92]} />
          <meshStandardMaterial
            map={textures.exitPad}
            emissive={THEME.emeraldExit}
            emissiveIntensity={allLootCollected ? 1.25 : 0.25}
            roughness={0.32}
          />
        </mesh>
        {/* Subtle vault doorframe glow */}
        <mesh position={[0, 1.35, -0.78]}>
          <torusGeometry args={[0.68, 0.09, 10, 24, Math.PI]} />
          <meshStandardMaterial
            color={allLootCollected ? THEME.emeraldExit : THEME.brassTrim}
            emissive={allLootCollected ? THEME.emeraldExit : '#4a3511'}
            emissiveIntensity={allLootCollected ? 0.95 : 0.15}
            metalness={0.75}
            roughness={0.3}
          />
        </mesh>
        <mesh ref={exitBeaconRef} position={[0, 1.6, 0]} visible={false}>
          <cylinderGeometry args={[0.7, 0.84, 3.2, 16, 1, true]} />
          <meshBasicMaterial
            color={THEME.emeraldExit}
            transparent
            opacity={0.3}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Loot Cores */}
      {extracted.lootCells.map((lc, i) => (
        <LootCoreMesh
          key={`loot-${lc.col}-${lc.row}-${i}`}
          x={gridToWorldX(lc.col, cols)}
          z={gridToWorldZ(lc.row, rows)}
          collected={collectedLoot[i] ?? false}
          paused={paused}
        />
      ))}

      {/* Tactical Ammo Crates */}
      {extracted.ammoCells.map((ac, i) => (
        <AmmoCrateMesh
          key={`ammo-${ac.col}-${ac.row}-${i}`}
          x={gridToWorldX(ac.col, cols)}
          z={gridToWorldZ(ac.row, rows)}
          collected={collectedAmmo[i] ?? false}
          paused={paused}
        />
      ))}

      {/* Cycling Laser Gates */}
      {extracted.lasers.map((las) => (
        <LaserGateMesh
          key={`${blueprint.buildingTheme}-${las.id}`}
          laser={las}
          laserActiveMapRef={laserActiveMapRef}
          cycleDuration={getConfig('laserCycleSeconds') * (assistOn ? 1.25 : 1.0)}
          paused={paused || isEditing}
          themeId={blueprint.buildingTheme}
        />
      ))}

      {/* Floor Tripwires */}
      {extracted.tripwires.map((tw) => (
        <TripwireMesh key={tw.id} tripwire={tw} />
      ))}

      {/* Patrolling Security Guards with dynamic wall-clipped torch cones + witness exposure rings */}
      {extracted.guards.map((g, idx) => (
        <GuardActor
          key={`${blueprint.checksum}-${g.id}`}
          guardSpawn={g}
          index={idx}
          guardsRef={guardsRef}
          tiles={blueprint.tiles}
          coneRange={getConfig('guardConeRange') * (assistOn ? 0.86 : 1.0)}
          coneHalfAngle={getConfig('guardConeHalfAngle') * (assistOn ? 0.88 : 1.0)}
          paused={paused}
          builderEdit={isEditing}
          downed={guardFlags[idx]?.downed ?? false}
          exposed={guardFlags[idx]?.exposed ?? false}
          alerting={guardFlags[idx]?.alerting ?? false}
        />
      ))}

      {/* Builder hover tile selector */}
      {isEditing && (
        <mesh ref={hoverRingRef} visible={false} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.78, 0.96, 4]} />
          <meshBasicMaterial
            color={builderTool === 'floor' ? '#94a3b8' : THEME.cyanVisor}
            transparent
            opacity={0.95}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* Player Operative with suppressed tactical pistol */}
      {isPlayerControlled && (
        <RigidBody
          ref={playerBodyRef}
          colliders={false}
          type="dynamic"
          mass={1}
          linearDamping={0}
          lockRotations
          position={[startPos.x, 0.02, startPos.z]}>
          <CapsuleCollider args={[0.35, 0.32]} position={[0, 0.67, 0]} friction={0} />
          <mesh name="beam" visible={false} position={[0, 3, 0]}>
            <cylinderGeometry args={[0.8, 1.1, 7, 24, 1, true]} />
            <meshBasicMaterial color={THEME.emeraldExit} transparent opacity={0.3} side={THREE.DoubleSide} depthWrite={false} />
          </mesh>
          <group ref={playerVisualRef}>
            <OperativeModel
              moving={playerAnim.moving}
              sneaking={playerAnim.sneaking}
              dashing={playerAnim.dashing}
              lootRatio={
                extracted.lootCells.length > 0
                  ? collectedLoot.filter(Boolean).length / extracted.lootCells.length
                  : 0
              }
              flashHit={playerAnim.flashHit}
              showPistol
              aimLaserLength={5.4}
              aimLaserDanger={playerAnim.aimDanger}
            />
          </group>
        </RigidBody>
      )}

      {/* Autonomous Simulated AI Raiders */}
      {isRaiderTrial &&
        Array.from({length: raiderCount}).map((_, i) => (
          <group
            key={`raider-${i}`}
            ref={(el) => {
              raiderGroupRefs.current[i] = el;
            }}
            visible={false}>
            <OperativeModel moving trimColor={THEME.raiderTrim} showPistol={false} />
          </group>
        ))}

      <TracerMesh tracerRef={tracerRef} />
      <TracerMesh tracerRef={witnessBeamRef} />
      <VaultDust
        width={vaultWidth}
        depth={vaultDepth}
        paused={paused}
        color={buildingStyle.dustColor}
      />
      <SparkPool sparksRef={sparksRef} paused={paused} />
    </group>
  );
}

function canCreateWebGLContext(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const probe = document.createElement('canvas');
    probe.width = 1;
    probe.height = 1;
    const gl = probe.getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    probe.width = 0;
    probe.height = 0;
    return true;
  } catch {
    return false;
  }
}

class CanvasErrorBoundary extends Component {
  declare readonly props: {readonly children: React.ReactNode};
  state: {error: Error | null} = {error: null};

  static getDerivedStateFromError(error: Error) {
    return {error};
  }

  render(): React.ReactNode {
    if (this.state.error) {
      if (!/webgl2? context/i.test(this.state.error.message ?? '')) {
        throw this.state.error;
      }
      return (
        <div
          role="alert"
          className="w-full h-full flex items-center justify-center bg-slate-950 text-slate-300 p-6 text-center text-sm">
          3D graphics unavailable on this device or browser tab.
        </div>
      );
    }
    return this.props.children;
  }
}

function CanvasSleepInvalidator({
  paused,
  visible,
}: {
  paused: boolean;
  visible: boolean;
}) {
  const invalidate = useThree((s) => s.invalidate);
  const gl = useThree((s) => s.gl);
  const prevRef = useRef(paused);

  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = paused;
    if (!visible) return;
    if (paused || prev !== paused) {
      invalidate();
    }
    if (!paused) return;
    const canvas = gl?.domElement;
    if (!canvas) return;
    const onRestore = () => invalidate();
    canvas.addEventListener('webglcontextrestored', onRestore);
    return () => canvas.removeEventListener('webglcontextrestored', onRestore);
  }, [gl, invalidate, paused, visible]);

  return null;
}

export const Game = React.memo(function Game(props: GameProps) {
  const {externalInputRef, paused, gameState, blueprint} = props;
  const activeStyle = useMemo(
    () => getBuildingStyle(blueprint.buildingTheme),
    [blueprint.buildingTheme],
  );
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useInput(containerRef, {enabled: true, externalInputRef});
  const [webGlAvailable, setWebGlAvailable] = useState(canCreateWebGLContext);
  const isPageVisible = usePageVisibility();

  const pgWindow =
    typeof window !== 'undefined' ? (window as PlaygroundWindow) : undefined;
  const isHeadlessRenderThrottled =
    pgWindow?.__PLAYGROUND_RENDER_ON_CAPTURE__ === true ||
    typeof pgWindow?.__PLAYGROUND_WRAP_WEBGL_RENDERER__ === 'function';

  const createGlRenderer = useCallback((defaultProps: Record<string, unknown>) => {
    try {
      // R3F version compatibility: v8 calls the gl factory with the canvas
      // ELEMENT itself; v9 calls it with a props object containing `canvas`.
      // Without this resolution the renderer silently binds its own detached
      // canvas and the on-screen viewport stays black.
      const canvasEl =
        defaultProps instanceof HTMLCanvasElement
          ? defaultProps
          : defaultProps.canvas instanceof HTMLCanvasElement
            ? (defaultProps.canvas as HTMLCanvasElement)
            : undefined;
      const baseProps =
        defaultProps instanceof HTMLCanvasElement
          ? {}
          : (defaultProps as Record<string, unknown>);
      const context =
        !baseProps.context && canvasEl
          ? (canvasEl.getContext('webgl2', {
              alpha: false,
              antialias: false,
              powerPreference: 'high-performance',
              preserveDrawingBuffer: false,
            }) ?? undefined)
          : undefined;
      const renderer = new THREE.WebGLRenderer({
        ...baseProps,
        ...(canvasEl && !baseProps.canvas ? {canvas: canvasEl} : {}),
        ...(context ? {context} : {}),
        alpha: false,
        antialias: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      });
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.14;
      return renderer;
    } catch (err) {
      console.error(err);
      setWebGlAvailable(false);
      return new Promise<never>(() => {});
    }
  }, []);

  const physicsPaused = paused || gameState.status !== 'PLAYING';

  return (
    <div ref={containerRef} className="w-full h-full relative canvas-wrapper">
      {webGlAvailable ? (
        <CanvasErrorBoundary>
          <Canvas
            frameloop={
              !isPageVisible
                ? 'never'
                : paused && !isHeadlessRenderThrottled
                  ? 'demand'
                  : 'always'
            }
            shadows
            dpr={[1, 1.25]}
            camera={INITIAL_CAMERA_CONFIG}
            gl={createGlRenderer}
            scene={{background: SCENE_BG_COLOR}}>
            <CanvasSleepInvalidator paused={paused} visible={isPageVisible} />
            <Suspense fallback={null}>
              <ambientLight
                color={activeStyle.ambientColor}
                intensity={activeStyle.ambientIntensity}
              />
              <SunLight
                color={activeStyle.sunColor}
                intensity={activeStyle.sunIntensity}
              />
              <hemisphereLight
                color={activeStyle.hemiSkyColor}
                groundColor={activeStyle.hemiGroundColor}
                intensity={activeStyle.hemiIntensity}
              />

              <Physics
                key={props.runKey}
                gravity={[0, getConfig('gravity'), 0]}
                paused={physicsPaused}
                timeStep={1 / 60}
                interpolate={false}>
                <VaultScene {...props} inputRef={inputRef} />
              </Physics>

              <EffectComposer multisampling={4}>
                <Bloom
                  luminanceThreshold={1.0}
                  luminanceSmoothing={0.85}
                  intensity={0.45}
                  mipmapBlur
                />
              </EffectComposer>
            </Suspense>
          </Canvas>
        </CanvasErrorBoundary>
      ) : (
        <div
          role="alert"
          className="w-full h-full flex items-center justify-center bg-slate-950 text-slate-300 p-6 text-center text-sm">
          3D graphics unavailable on this device or browser tab.
        </div>
      )}
    </div>
  );
});

import React from 'react';
import type {VaultBlueprint} from './types';

export const RAID_SECONDS = 90;
export type TrailPoint = {c: number; r: number};
export type RaidStats = {raids: number; fails: number; best: number | null};

export function encodeVault(v: VaultBlueprint): string {
  return btoa(encodeURIComponent(JSON.stringify(v)));
}

/** Accepts a bare code or a whole link. Returns null if it is not a usable vault. */
export function decodeVault(input: string): VaultBlueprint | null {
  try {
    const code = input.trim().split('#v=').pop() ?? '';
    const v = JSON.parse(decodeURIComponent(atob(code))) as VaultBlueprint;
    const ok =
      v.cols === 17 && v.rows === 15 && v.tiles.length === 255 && Array.isArray(v.guards) &&
      v.tiles.includes('start') && v.tiles.includes('exit');
    return ok ? v : null;
  } catch {
    return null;
  }
}

const key = (v: VaultBlueprint) => `nightraid.stats.${v.checksum}`;

export function readStats(v: VaultBlueprint): RaidStats {
  try {
    return JSON.parse(localStorage.getItem(key(v)) ?? '') as RaidStats;
  } catch {
    return {raids: 0, fails: 0, best: null};
  }
}

export function recordRaid(v: VaultBlueprint, won: boolean, seconds: number) {
  const s = readStats(v);
  s.raids += 1;
  if (!won) s.fails += 1;
  else if (s.best === null || seconds < s.best) s.best = seconds;
  try {
    localStorage.setItem(key(v), JSON.stringify(s));
  } catch {
    /* storage blocked: stats are skipped */
  }
}

const COLOURS: Record<string, string> = {
  wall: '#64748b', exit: '#22c55e', start: '#38bdf8', loot: '#facc15', ammo: '#a3a3a3', guard: '#fb923c',
};

export function ReplayMap({vault, trail, won}: {vault: VaultBlueprint; trail: TrailPoint[]; won: boolean}) {
  if (trail.length < 2) return null;
  const d = trail.map((p, i) => `${i ? 'L' : 'M'}${p.c + 0.5} ${p.r + 0.5}`).join(' ');
  const end = trail[trail.length - 1];
  return (
    <svg viewBox={`0 0 ${vault.cols} ${vault.rows}`} role="img" aria-label="Replay of your route" style={{width: '100%', maxHeight: '32dvh', background: '#0f172a'}}>
      {vault.tiles.map((t, i) => {
        const kind = String(t);
        const fill = COLOURS[kind] ?? (/laser|tripwire/.test(kind) ? '#ef4444' : null);
        return fill && <rect key={i} x={i % vault.cols} y={Math.floor(i / vault.cols)} width={0.9} height={0.9} fill={fill} />;
      })}
      <path d={d} fill="none" stroke="#fff" strokeWidth={0.18} strokeDasharray="0.3 0.2" />
      <circle r={0.45} fill="#fff">
        <animateMotion dur="4s" repeatCount="indefinite" path={d} />
      </circle>
      <text x={end.c + 0.5} y={end.r + 0.85} fontSize={1.3} textAnchor="middle" fill={won ? '#4ade80' : '#f43f5e'}>
        {won ? '✓' : '✕'}
      </text>
    </svg>
  );
}

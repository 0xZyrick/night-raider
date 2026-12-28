import React, {useEffect, useRef} from 'react';
import {THEME, TILE_SIZE, getConfig} from '../constants';
import type {MinimapLiveData, VaultBlueprint} from '../types';
import {extractVaultEntities} from '../vaultData';
import {getBuildingStyle} from './VaultTextures';

export interface TacticalMinimapProps {
  blueprint: VaultBlueprint;
  liveDataRef: React.MutableRefObject<MinimapLiveData>;
  expanded: boolean;
  onToggleExpand: () => void;
}

/**
 * Crisp glassmorphic canvas radar drawing live facility geometry, guards,
 * torch sight cones, witness exposure links, loot cores, ammo, and exit.
 * Positioned below the top header (never overlapping bottom touch zones).
 */
export function TacticalMinimap({
  blueprint,
  liveDataRef,
  expanded,
  onToggleExpand,
}: TacticalMinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const style = getBuildingStyle(blueprint.buildingTheme);
    const extracted = extractVaultEntities(blueprint);
    const cols = blueprint.cols;
    const rows = blueprint.rows;
    let rafId = 0;

    const render = () => {
      const w = canvas.width;
      const h = canvas.height;
      const cellW = w / cols;
      const cellH = h / rows;
      const halfW = (cols - 1) / 2;
      const halfH = (rows - 1) / 2;

      const worldToMapX = (wx: number) => (wx / TILE_SIZE + halfW + 0.5) * cellW;
      const worldToMapY = (wz: number) => (wz / TILE_SIZE + halfH + 0.5) * cellH;

      // Clear background matched to building style
      ctx.fillStyle = style.minimapBg;
      ctx.fillRect(0, 0, w, h);

      // Subtle grid tiles & walls matched to building style
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const t = blueprint.tiles[r * cols + c];
          const x = c * cellW;
          const y = r * cellH;
          if (t === 'wall') {
            ctx.fillStyle = style.minimapWall;
            ctx.fillRect(x, y, cellW + 0.4, cellH + 0.4);
            ctx.fillStyle = style.minimapWallInner;
            ctx.fillRect(x + 1, y + 1, Math.max(0, cellW - 2), Math.max(0, cellH - 2));
          } else {
            ctx.fillStyle = style.minimapFloor;
            ctx.fillRect(x, y, cellW, cellH);
          }
        }
      }

      const data = liveDataRef.current;

      // Exit pad
      const ex = extracted.exitCell.col * cellW;
      const ey = extracted.exitCell.row * cellH;
      ctx.fillStyle = data.allLootCollected
        ? 'rgba(16, 185, 129, 0.72)'
        : 'rgba(16, 185, 129, 0.25)';
      ctx.fillRect(ex + 1, ey + 1, Math.max(1, cellW - 2), Math.max(1, cellH - 2));
      ctx.strokeStyle = THEME.emeraldExit;
      ctx.lineWidth = 1;
      ctx.strokeRect(ex + 1, ey + 1, Math.max(1, cellW - 2), Math.max(1, cellH - 2));

      // Lasers
      for (const las of extracted.lasers) {
        const active = data.lasersActive[las.id] ?? true;
        ctx.strokeStyle = active ? '#ff2b4a' : 'rgba(255,43,74,0.22)';
        ctx.lineWidth = Math.max(1.2, cellW * 0.16);
        const cx = (las.col + 0.5) * cellW;
        const cy = (las.row + 0.5) * cellH;
        ctx.beginPath();
        if (las.axis === 'h') {
          ctx.moveTo(cx - cellW * 0.45, cy);
          ctx.lineTo(cx + cellW * 0.45, cy);
        } else {
          ctx.moveTo(cx, cy - cellH * 0.45);
          ctx.lineTo(cx, cy + cellH * 0.45);
        }
        ctx.stroke();
      }

      // Tripwires
      ctx.strokeStyle = 'rgba(251,113,133,0.65)';
      ctx.lineWidth = 1;
      for (const tw of extracted.tripwires) {
        const cx = (tw.col + 0.5) * cellW;
        const cy = (tw.row + 0.5) * cellH;
        ctx.beginPath();
        if (tw.axis === 'h') {
          ctx.moveTo(cx - cellW * 0.42, cy);
          ctx.lineTo(cx + cellW * 0.42, cy);
        } else {
          ctx.moveTo(cx, cy - cellH * 0.42);
          ctx.lineTo(cx, cy + cellH * 0.42);
        }
        ctx.stroke();
      }

      // Ammo crates
      ctx.fillStyle = '#38bdf8';
      for (let i = 0; i < extracted.ammoCells.length; i++) {
        if (data.ammoCollected[i]) continue;
        const ac = extracted.ammoCells[i];
        const s = Math.max(3, cellW * 0.42);
        ctx.fillRect(
          (ac.col + 0.5) * cellW - s / 2,
          (ac.row + 0.5) * cellH - s / 2,
          s,
          s,
        );
      }

      // Loot cores (gold diamonds)
      ctx.fillStyle = THEME.goldLoot;
      for (let i = 0; i < extracted.lootCells.length; i++) {
        if (data.lootCollected[i]) continue;
        const lc = extracted.lootCells[i];
        const cx = (lc.col + 0.5) * cellW;
        const cy = (lc.row + 0.5) * cellH;
        const rad = Math.max(2.5, cellW * 0.36);
        ctx.beginPath();
        ctx.moveTo(cx, cy - rad);
        ctx.lineTo(cx + rad, cy);
        ctx.lineTo(cx, cy + rad);
        ctx.lineTo(cx - rad, cy);
        ctx.closePath();
        ctx.fill();
      }

      // Guard torch cones & dots
      const coneRangePx = (getConfig('guardConeRange') / TILE_SIZE) * cellW;
      const halfAngle = getConfig('guardConeHalfAngle');

      for (const g of data.guards) {
        const gx = worldToMapX(g.x);
        const gy = worldToMapY(g.z);
        if (g.downed) {
          ctx.strokeStyle = 'rgba(148,163,184,0.65)';
          ctx.lineWidth = 1.4;
          const s = Math.max(2.2, cellW * 0.28);
          ctx.beginPath();
          ctx.moveTo(gx - s, gy - s);
          ctx.lineTo(gx + s, gy + s);
          ctx.moveTo(gx + s, gy - s);
          ctx.lineTo(gx - s, gy + s);
          ctx.stroke();
          continue;
        }

        // Heading vector from -Z rotation: (-sin(rotY), -cos(rotY))
        const dirAngle = Math.atan2(-Math.cos(g.rotY), -Math.sin(g.rotY));
        ctx.fillStyle = g.alerting
          ? 'rgba(255,43,74,0.42)'
          : 'rgba(255,174,61,0.28)';
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.arc(gx, gy, Math.max(1, coneRangePx), dirAngle - halfAngle, dirAngle + halfAngle);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = g.alerting ? '#ff2b4a' : g.exposed ? '#f97316' : '#fbbf24';
        ctx.beginPath();
        ctx.arc(gx, gy, Math.max(2.2, cellW * 0.3), 0, Math.PI * 2);
        ctx.fill();
      }

      // Witness bust line
      if (data.witnessPair) {
        const [aIdx, bIdx] = data.witnessPair;
        const ga = data.guards[aIdx];
        const gb = data.guards[bIdx];
        if (ga && gb) {
          ctx.strokeStyle = '#ff2b4a';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(worldToMapX(ga.x), worldToMapY(ga.z));
          ctx.lineTo(worldToMapX(gb.x), worldToMapY(gb.z));
          ctx.stroke();
        }
      }

      // Simulated AI raiders
      for (const r of data.raiders) {
        if (!r.active) continue;
        ctx.fillStyle = THEME.raiderTrim;
        ctx.beginPath();
        ctx.arc(
          worldToMapX(r.x),
          worldToMapY(r.z),
          Math.max(2.4, cellW * 0.3),
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }

      // Player arrow (cyan)
      if (data.playerActive) {
        const px = worldToMapX(data.playerX);
        const py = worldToMapY(data.playerZ);
        const dirAngle = Math.atan2(-Math.cos(data.playerRotY), -Math.sin(data.playerRotY));
        const rLen = Math.max(4, cellW * 0.55);
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(dirAngle);
        ctx.fillStyle = '#22d3ee';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(rLen, 0);
        ctx.lineTo(-rLen * 0.72, -rLen * 0.62);
        ctx.lineTo(-rLen * 0.35, 0);
        ctx.lineTo(-rLen * 0.72, rLen * 0.62);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [blueprint, liveDataRef]);

  const style = getBuildingStyle(blueprint.buildingTheme);
  return (
    <button
      type="button"
      onClick={onToggleExpand}
      aria-label={expanded ? 'Collapse tactical map' : 'Expand tactical map'}
      title={expanded ? 'Tap to shrink map (M)' : 'Tap to expand map (M)'}
      className={`pointer-events-auto rounded-lg overflow-hidden border ${style.minimapBorder} bg-[#070c16]/90 shadow-xl transition-all ${
        expanded
          ? 'w-[min(86vw,440px)] ring-2 ring-white/25'
          : 'w-[104px] sm:w-[136px] hover:border-white/70'
      }`}>
      <div className="flex items-center justify-between px-1.5 py-0.5 bg-slate-900/95 border-b border-slate-700/80 text-[8px] sm:text-[9px] font-bold tracking-widest uppercase text-slate-100">
        <span className="truncate">
          {expanded ? `${blueprint.buildingLabel} · ${blueprint.name}` : `${style.shortLabel} [M]`}
        </span>
        <span className="text-slate-400 shrink-0 ml-1">{expanded ? '×' : '+'}</span>
      </div>
      <canvas
        ref={canvasRef}
        width={expanded ? 408 : 136}
        height={expanded ? 360 : 120}
        className="w-full h-auto block"
      />
      {expanded && (
        <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-0.5 px-2 py-1 bg-slate-950/95 border-t border-slate-800 text-[9px] text-slate-300">
          <span className="flex items-center gap-1"><i className="inline-block w-2 h-2 rounded-full bg-cyan-400" />You</span>
          <span className="flex items-center gap-1"><i className="inline-block w-2 h-2 rounded-full bg-amber-400" />Guard</span>
          <span className="flex items-center gap-1"><i className="inline-block w-2 h-2 rounded-full bg-orange-500" />Watched</span>
          <span className="flex items-center gap-1"><i className="inline-block w-2 h-2 rotate-45 bg-yellow-400" />Loot</span>
          <span className="flex items-center gap-1"><i className="inline-block w-2 h-2 bg-sky-400" />Ammo</span>
          <span className="flex items-center gap-1"><i className="inline-block w-2 h-2 bg-emerald-400" />Exit</span>
        </div>
      )}
    </button>
  );
}

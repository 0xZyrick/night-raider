import React, {useEffect, useState} from 'react';
import {Gamepad, Keyboard, RotateCw, Volume2, VolumeX} from 'lucide-react';
import {
  BINDABLE_ACTION_LABELS,
  clearProgress,
  DEFAULT_BINDINGS,
  getSettings,
  keyLabel,
  resetBindings,
  setBinding,
  updateSettings,
  type BindableAction,
} from '../settings';

const BINDABLE_ORDER: BindableAction[] = [
  'up',
  'down',
  'left',
  'right',
  'sneak',
  'dash',
  'fire',
  'map',
  'camera',
  'menu',
];

/**
 * Settings screen: audio toggles, assist mode, desktop key rebinding and
 * saved-progress reset. Edits the persistent store in ./settings directly.
 */
export function SettingsPanel({
  onClose,
  onProgressCleared,
  showToast,
}: {
  onClose: () => void;
  onProgressCleared: () => void;
  showToast: (text: string, tone?: 'info' | 'gold' | 'danger' | 'emerald') => void;
}) {
  // version bump forces a re-render whenever the settings store changes.
  const [version, setVersion] = useState(0);
  const [capturing, setCapturing] = useState<BindableAction | null>(null);

  useEffect(() => {
    if (!capturing) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape' && getSettings().bindings.menu === 'Escape') {
        setCapturing(null);
        return;
      }
      if (e.code === 'Escape') {
        setCapturing(null);
        return;
      }
      setBinding(capturing, e.code);
      setVersion((v) => v + 1);
      showToast(
        `${BINDABLE_ACTION_LABELS[capturing]} bound to ${keyLabel(e.code)}`,
        'info',
      );
      setCapturing(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [capturing, showToast]);

  const settings = getSettings();
  const sectionTitle =
    'w-full text-left text-[10px] font-bold tracking-widest uppercase text-slate-400';
  const toggleClass = (on: boolean) =>
    `min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 border transition-colors ${
      on
        ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
        : 'bg-slate-800 border-slate-600 text-slate-300'
    }`;

  return (
    <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#0f172a] border-2 border-slate-500 rounded-2xl p-5 gap-3 shadow-2xl" data-version={version}>
      <h2
        className="text-2xl font-bold text-amber-400 tracking-wider uppercase"
        style={{fontFamily: 'Oswald, Inter, sans-serif'}}>
        Settings
      </h2>

      {/* Audio */}
      <div className="w-full flex flex-col gap-1.5">
        <span className={sectionTitle}>Audio</span>
        <div className="w-full grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              updateSettings({sfxMuted: !settings.sfxMuted});
              setVersion((v) => v + 1);
            }}
            className={toggleClass(!settings.sfxMuted)}>
            {settings.sfxMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
            SFX: {settings.sfxMuted ? 'Off' : 'On'}
          </button>
          <button
            type="button"
            onClick={() => {
              updateSettings({musicMuted: !settings.musicMuted});
              setVersion((v) => v + 1);
            }}
            className={toggleClass(!settings.musicMuted)}>
            {settings.musicMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
            Music: {settings.musicMuted ? 'Off' : 'On'}
          </button>
        </div>
      </div>

      {/* Gameplay aids */}
      <div className="w-full flex flex-col gap-1.5">
        <span className={sectionTitle}>Gameplay Aids</span>
        <button
          type="button"
          onClick={() => {
            updateSettings({assistOn: !settings.assistOn});
            setVersion((v) => v + 1);
          }}
          className={toggleClass(settings.assistOn)}>
          Loot Magnet Assist: {settings.assistOn ? 'On' : 'Off'}
        </button>
      </div>

      {/* Key bindings */}
      <div className="w-full flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className={sectionTitle}>
            <span className="inline-flex items-center gap-1">
              <Keyboard size={12} /> Keyboard
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              resetBindings();
              setVersion((v) => v + 1);
              showToast('Key bindings reset to defaults', 'info');
            }}
            className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[10px] font-bold text-slate-300 flex items-center gap-1">
            <RotateCw size={11} /> Reset
          </button>
        </div>
        <div className="w-full rounded-xl border border-slate-700/80 bg-slate-950/50 overflow-hidden">
          {BINDABLE_ORDER.map((action) => {
            const capturingThis = capturing === action;
            const isDefault = settings.bindings[action] === DEFAULT_BINDINGS[action];
            return (
              <button
                key={action}
                type="button"
                onClick={() => setCapturing(action)}
                className={`w-full flex items-center justify-between px-3 py-1.5 text-xs border-b border-slate-800 last:border-b-0 transition-colors ${
                  capturingThis
                    ? 'bg-amber-500/15 text-amber-200'
                    : 'bg-transparent hover:bg-slate-800/60 text-slate-200'
                }`}>
                <span className="font-semibold">{BINDABLE_ACTION_LABELS[action]}</span>
                <span
                  className={`px-2 py-0.5 rounded font-mono text-[11px] font-bold border ${
                    capturingThis
                      ? 'bg-amber-400 text-slate-950 border-amber-300 animate-pulse'
                      : isDefault
                        ? 'bg-slate-800 border-slate-600 text-slate-200'
                        : 'bg-cyan-500/15 border-cyan-400/50 text-cyan-200'
                  }`}>
                  {capturingThis ? 'PRESS A KEY…' : keyLabel(settings.bindings[action])}
                </span>
              </button>
            );
          })}
        </div>
        <p className="text-[10px] text-slate-400 leading-snug">
          Click a row, then press the new key. Arrow keys always work for movement.
          Conflicts swap automatically.
        </p>
      </div>

      {/* Controller */}
      <div className="w-full flex flex-col gap-1.5">
        <span className={sectionTitle}>
          <span className="inline-flex items-center gap-1">
            <Gamepad size={12} /> Controller
          </span>
        </span>
        <p className="w-full rounded-xl border border-slate-700/80 bg-slate-950/50 px-3 py-2 text-[10px] text-slate-300 leading-snug">
          Plug in a gamepad and press any button — stick moves, A/RT dash, X/RB
          fire, LB/LT sneak, Y map, B camera, Start pauses.
        </p>
      </div>

      {/* Saved data */}
      <div className="w-full flex flex-col gap-1.5">
        <span className={sectionTitle}>Saved Data</span>
        <button
          type="button"
          onClick={() => {
            clearProgress();
            onProgressCleared();
            setVersion((v) => v + 1);
            showToast('Saved progress cleared', 'danger');
          }}
          className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-900/60 hover:bg-rose-800/70 border border-rose-500/50 text-rose-100">
          Clear Saved Progress (stages &amp; coins)
        </button>
      </div>

      <button
        type="button"
        autoFocus
        onClick={onClose}
        className="w-full min-h-[48px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm sm:text-base">
        Done
      </button>
    </div>
  );
}

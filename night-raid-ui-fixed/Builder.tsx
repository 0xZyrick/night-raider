import {useEffect} from 'react';

type Tool = {id: string; label: string; hint: string};
type Props = {
  tools: Tool[]; tool: string; tiles: readonly string[]; verified: boolean; problem: string | null;
  theme: string; themes: {id: string; label: string}[];
  onTool: (id: string) => void; onTheme: (id: string) => void; onTest: () => void;
  onPublish: () => void; onClear: () => void; onExit: () => void; onShare: () => void;
};
const ICON: Record<string, string> = {wall: '▮', floor: '⌫', start: '⇥', exit: '⇤', guard: '♟', laser_h: '↔', laser_v: '↕', tripwire_h: '⚠', loot: '◆', ammo: '▥'};
const panel = 'pointer-events-auto bg-[#17120de6] border border-white/20 rounded-lg';

export function Builder(p: Props) {
  const count = (id: string) => p.tiles.filter((t) => t === id).length;
  const current = p.tools.find((t) => t.id === p.tool);
  const primary = p.verified ? p.onPublish : p.onTest;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || (e.target as HTMLElement).tagName === 'SELECT') return;
      const n = e.code.startsWith('Digit') ? (Number(e.code.slice(5)) + 9) % 10 : -1;
      if (p.tools[n]) p.onTool(p.tools[n].id);
      else if (e.code === 'Space') { e.preventDefault(); if (!p.problem) primary(); }
      else if (e.code === 'Escape') p.onExit();
      else if (e.code === 'KeyX') p.onClear();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const checks: [boolean, string][] = [
    [count('start') > 0, 'Entrance set'], [count('exit') > 0, 'Exit set'], [count('loot') > 0, 'Loot placed'],
    [!p.problem, p.problem ?? 'Layout is playable'], [p.verified, 'You cracked it yourself'],
  ];
  return (
    <div className="absolute inset-0 z-30 pointer-events-none flex flex-col justify-between gap-2 p-3 text-white text-xs">
      <div className="flex flex-wrap items-start gap-3">
        <div className="drop-shadow-lg">
          <h1 className="text-2xl whitespace-nowrap font-black uppercase leading-none" style={{fontFamily: "'Orbitron', sans-serif", textShadow: '0 0 18px #e8a33d99'}}>Night Raid</h1>
          <p className="mt-1 text-sm font-bold uppercase text-amber-300">Vault builder</p>
        </div>
        <div className={`${panel} mx-auto p-1.5 flex flex-wrap justify-center gap-1 max-w-full max-md:flex-nowrap max-md:justify-start max-md:overflow-x-auto max-md:w-full`} role="toolbar" aria-label="Build tools">
          {p.tools.map((t, i) => (
            <button key={t.id} type="button" aria-pressed={p.tool === t.id} onClick={() => p.onTool(t.id)}
              className={`relative shrink-0 w-16 py-1 rounded border ${p.tool === t.id ? 'border-amber-400 bg-amber-400/20 text-amber-200' : 'border-transparent'}`}>
              <span className="absolute left-1 top-0 text-[9px] text-white/50">{(i + 1) % 10}</span>
              <span className="block text-xl leading-7">{ICON[t.id]}</span>
              <span className="block font-bold uppercase text-[10px]">{t.label}</span>
              <span className="block text-[10px] text-white/60">{t.id === 'floor' ? '\u00a0' : `${count(t.id)} placed`}</span>
            </button>
          ))}
          <p className="w-full text-center text-white/70 max-md:hidden">{current?.hint} Click to place, click again to remove.</p>
        </div>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className={`${panel} p-3 w-56 max-md:hidden`}>
          <p className="font-bold uppercase mb-1">Checklist</p>
          {checks.map(([ok, label]) => <p key={label} className={ok ? 'text-emerald-300' : 'text-white/60'}>{ok ? '☑' : '☐'} {label}</p>)}
          <label className="block mt-2 uppercase text-white/60">Building
            <select value={p.theme} onChange={(e) => p.onTheme(e.target.value)} className="ml-2 bg-[#2a2016] text-white rounded p-1">
              {p.themes.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </label>
        </div>
        <div className="flex flex-col items-center md:items-stretch md:w-56 gap-2 max-md:mx-auto">
          {p.problem && <p role="alert" className={`${panel} px-3 py-1 text-amber-200 md:hidden`}>{p.problem}</p>}
          <button type="button" onClick={primary} disabled={!!p.problem}
            className="pointer-events-auto min-h-[48px] px-6 rounded-full bg-amber-400 text-slate-950 text-base font-black uppercase disabled:opacity-40">
            [Space] {p.verified ? 'Set pot and publish' : 'Test run'}
          </button>
          <div className="flex flex-wrap justify-center gap-2">
            {([['[Esc] Exit', p.onExit], ['[X] Clear all', p.onClear], ...(p.verified ? [['Share link', p.onShare]] : [])] as [string, () => void][]).map(([l, f]) => (
              <button key={l} type="button" onClick={f} className={`${panel} min-h-[40px] px-4 font-bold uppercase`}>{l}</button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

type Props = {
  levels: {id: string; name: string; place: string; difficulty: string; cleared: boolean}[];
  selected: number; onSelect: (n: number) => void; onPlay: () => void; playRef: React.Ref<HTMLButtonElement>;
  onBack: () => void; onHowTo: () => void; onSettings: () => void;
};

/** Same layout as the home board: live vault behind, rows on the left. */
export function Practice({levels, selected, onSelect, onPlay, playRef, onBack, onHowTo, onSettings}: Props) {
  const wide = window.innerWidth > window.innerHeight;
  const link = 'min-h-[44px] underline underline-offset-4 decoration-white/30 text-white/80';
  return (
    <div className="fixed inset-0 z-40 overflow-y-auto text-white text-sm"
      style={{background: wide ? 'linear-gradient(90deg, #120e0ae6 0, #120e0a99 30rem, transparent 46rem)' : 'linear-gradient(0deg, #120e0af2 60%, transparent 85%)'}}>
      <div className="max-w-xl min-h-full p-5 sm:px-10 sm:py-6 portrait:pt-[22vh] flex flex-col gap-4">
        <h1 className="text-4xl sm:text-5xl whitespace-nowrap font-black uppercase" style={{fontFamily: "'Orbitron', sans-serif", textShadow: '0 0 24px #e8a33d99'}}>Night Raid</h1>
        <div>
          <h2 className="text-lg font-bold uppercase text-amber-300">Practice</h2>
          <p className="text-slate-300">Free to play. Slip past the guards. If a second guard sees you take one down, you’re caught.</p>
        </div>
        <div className="flex-1 border-t border-white/15">
          {levels.map((l, i) => {
            const on = selected === i + 1;
            return (
              <div key={l.id} onMouseEnter={() => onSelect(i + 1)}
                className={`flex items-center justify-between gap-3 py-3 pl-3 border-b border-white/15 border-l-2 ${on ? 'border-l-amber-400 bg-gradient-to-r from-amber-400/15 to-transparent' : 'border-l-transparent'}`}>
                <div>
                  <h3 className="text-xl uppercase">{l.name}</h3>
                  <p className="text-slate-300">{l.place} · {l.difficulty}{l.cleared ? ' · ✓ Cleared' : ''}</p>
                </div>
                <button type="button" ref={on ? playRef : undefined} data-testid={on ? 'start-button' : undefined}
                  onFocus={() => onSelect(i + 1)} onClick={() => { onSelect(i + 1); if (on) onPlay(); }}
                  className="min-h-[44px] px-3 shrink-0 text-lg font-bold uppercase text-amber-300">Play</button>
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-5">
          <button type="button" onClick={onBack} className="min-h-[46px] px-5 rounded-full border border-white/30 bg-white/10 font-bold uppercase">Back to vaults</button>
          <button type="button" onClick={onHowTo} className={link}>How to play</button>
          <button type="button" onClick={onSettings} className={link}>Settings</button>
        </div>
      </div>
    </div>
  );
}

import {useEffect, useState, type ReactNode} from 'react';

type Props = {
  won: boolean; title: string; message: string; payout: string | null; loot: string; time: string;
  primary: string; onPrimary: () => void; onQuit: () => void; children?: ReactNode;
};
const display = {fontFamily: "'Orbitron', sans-serif"};

/** Winning sprays money first, then shows the card. */
export function Result({won, title, message, payout, loot, time, primary, onPrimary, onQuit, children}: Props) {
  const [ready, setReady] = useState(!won);
  useEffect(() => {
    if (!won) return;
    const id = window.setTimeout(() => setReady(true), 1800);
    return () => window.clearTimeout(id);
  }, [won]);
  const tone = won ? '#67e8f9' : '#ff4d4d';
  const row = 'flex justify-between gap-4 rounded-md border border-white/15 bg-black/50 px-3 py-2 text-sm uppercase';
  return (
    <>
      <style>{`
        @keyframes spray { 0% { transform: translate(0,0) rotate(0); opacity: 1 } 40% { transform: translate(calc(var(--x) * .6), var(--up)) rotate(200deg) } 100% { transform: translate(var(--x), 70vh) rotate(560deg); opacity: 0 } }
        @keyframes fill { from { transform: translateY(100%) } to { transform: translateY(0) } }
        @media (prefers-reduced-motion: reduce) { .bill { display: none } }
      `}</style>
      {won && Array.from({length: 60}, (_, i) => (
        <span key={i} aria-hidden className="bill pointer-events-none fixed left-1/2 bottom-1/4 z-50 w-9 h-5 rounded-sm border-2 border-emerald-900 bg-emerald-400 text-[10px] font-black text-emerald-950 text-center leading-4"
          style={{['--x' as string]: `${((i * 37) % 100) - 50}vw`, ['--up' as string]: `${-25 - ((i * 53) % 45)}vh`, animation: `spray ${1.8 + (i % 5) * 0.25}s ${(i % 12) * 0.08}s ease-out both`}}>$</span>
      ))}
      {ready && (
        <div className="w-full max-w-md flex flex-col gap-2 text-center text-white">
          <h2 className="text-5xl sm:text-6xl font-black uppercase" style={{...display, color: tone, textShadow: `0 0 28px ${tone}`}}>{won ? 'Victory' : 'Defeat'}</h2>
          <p className="font-bold uppercase" style={{color: won ? '#fbbf24' : '#fca5a5'}}>{title}</p>
          {payout && (
            <div className="flex items-center justify-center gap-3 border-y py-2" style={{borderColor: tone}}>
              <p className="text-3xl font-black" style={{...display, color: won ? '#fbbf24' : '#ff6b6b'}}>{payout}</p>
              <svg width="52" height="52" viewBox="0 0 52 52" aria-hidden>
                <clipPath id="coin"><circle cx="26" cy="26" r="23" /></clipPath>
                {won && <g clipPath="url(#coin)"><rect width="52" height="52" fill="#fbbf24" style={{animation: 'fill 1.6s ease-in-out both'}} /></g>}
                <circle cx="26" cy="26" r="23" fill="none" stroke={won ? '#fde68a' : '#ff6b6b'} strokeWidth="4" />
                <text x="26" y="35" textAnchor="middle" fontSize="26" fontWeight="900" fill={won ? '#451a03' : '#ff6b6b'}>$</text>
              </svg>
            </div>
          )}
          <p className={row}><span>{won ? 'Heist' : 'Cause'}</span><b>{message}</b></p>
          <p className={row}><span>Loot secured</span><b>{loot}</b></p>
          <p className={row}><span>Time</span><b>{time}</b></p>
          {children}
          <button type="button" autoFocus onClick={onPrimary} className="min-h-[48px] rounded-md border-2 font-black uppercase"
            style={{borderColor: won ? '#fbbf24' : tone, color: won ? '#fbbf24' : tone, background: '#0008'}}>{primary}</button>
          <button type="button" onClick={onQuit} className="min-h-[40px] text-sm font-bold uppercase text-white/70 underline underline-offset-4">Quit to menu</button>
        </div>
      )}
    </>
  );
}

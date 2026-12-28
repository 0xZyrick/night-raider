import type {ReactNode} from 'react';

type Props = {
  won: boolean; title: string; message: string; payout: string | null; loot: string; time: string;
  primary: string; onPrimary: () => void; onQuit: () => void; children?: ReactNode;
};
const display = {fontFamily: "'Orbitron', sans-serif"};

/** Win is a warm gold card; loss is a cold, flat case file. The character stays visible beside both. */
export function Result({won, title, message, payout, loot, time, primary, onPrimary, onQuit, children}: Props) {
  return (
    <div className={`w-full max-w-sm max-h-[calc(100dvh-24px)] overflow-y-auto flex flex-col gap-3 p-6 text-white ${
      won
        ? 'items-center text-center rounded-3xl border-2 border-amber-300 bg-gradient-to-b from-[#4a3308f2] to-[#17120df2] shadow-[0_0_60px_#f5b94288]'
        : 'items-start text-left rounded-md border-l-4 border-slate-400 bg-[#0d1117f2]'
    }`}>
      {won && <p className="text-4xl" aria-hidden>★ ★ ★</p>}
      <h2 className={`text-3xl font-black uppercase ${won ? 'text-amber-300' : 'text-slate-300'}`} style={display}>{title}</h2>
      <p className={`text-sm ${won ? 'text-amber-50' : 'text-slate-400'}`}>{message}</p>
      {payout && <p className={`text-4xl font-black ${won ? 'text-emerald-300' : 'text-rose-400'}`} style={display}>{payout}</p>}
      <p className="text-sm font-bold uppercase text-white/70">Loot {loot} · Time {time}</p>
      {children}
      <button type="button" autoFocus onClick={onPrimary}
        className={`w-full min-h-[48px] font-black uppercase ${won ? 'rounded-full bg-amber-300 text-slate-950' : 'rounded-md border border-slate-400 text-white'}`}>{primary}</button>
      <button type="button" onClick={onQuit} className="w-full min-h-[40px] text-sm font-bold uppercase text-white/60 underline underline-offset-4">Quit to menu</button>
    </div>
  );
}

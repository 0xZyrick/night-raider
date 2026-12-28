import {useEffect, useState} from 'react';

const RUN = 2400; // ms spent counting up

/** Full-screen "your money arrived" moment: coins fly in, the balance ticks up, then shines. */
export function MoneyIn({from, to, onDone}: {from: number; to: number; onDone: () => void}) {
  const [value, setValue] = useState(from);
  const done = value >= to;

  useEffect(() => {
    const ctx = new AudioContext();
    void ctx.resume();
    const blip = (freq: number, length: number) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'square';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.05, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + length);
      o.connect(g).connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + length);
    };
    const start = Date.now() + 500; // let the first coins land
    const timer = window.setInterval(() => {
      const t = Math.min(1, Math.max(0, (Date.now() - start) / RUN));
      if (t === 0) return;
      setValue(from + (to - from) * t);
      blip(900 + t * 700, 0.05);
      if (t === 1) {
        window.clearInterval(timer);
        blip(1760, 0.6);
      }
    }, 70);
    return () => {
      window.clearInterval(timer);
      void ctx.close();
    };
  }, [from, to]);

  return (
    <button type="button" onClick={onDone} aria-label={`${(to - from).toFixed(2)} TUSD received. Close`}
      className="fixed inset-0 z-[90] flex flex-col items-center justify-center gap-3 bg-black/80 text-white overflow-hidden">
      <style>{`
        @keyframes coinIn { 0% { transform: translate(var(--x), var(--y)) scale(1.3); opacity: 0 } 15% { opacity: 1 } 100% { transform: translate(0,0) scale(.4); opacity: 0 } }
        @keyframes shine { from { transform: translateX(-160%) skewX(-20deg) } to { transform: translateX(360%) skewX(-20deg) } }
        @media (prefers-reduced-motion: reduce) { .coin { display: none } }
      `}</style>
      {!done && Array.from({length: 36}, (_, i) => (
        <span key={i} aria-hidden className="coin absolute left-1/2 top-1/2 -ml-4 -mt-4 w-8 h-8 rounded-full border-2 border-amber-200 bg-amber-400 text-amber-950 font-black leading-7"
          style={{['--x' as string]: `${((i * 41) % 100) - 50}vw`, ['--y' as string]: `${i % 2 ? 55 : -55 + ((i * 17) % 40)}vh`, animation: `coinIn .8s ${(i * 0.08).toFixed(2)}s ease-in both`}}>$</span>
      ))}
      <span className="text-sm font-bold uppercase text-amber-200">Your balance</span>
      <span className="relative overflow-hidden rounded-2xl border-2 border-amber-400 bg-[#1b1408] px-8 py-4 text-5xl font-black text-amber-300"
        style={{fontFamily: "'Orbitron', sans-serif", boxShadow: done ? '0 0 60px #fbbf24' : '0 0 14px #fbbf2455', transition: 'box-shadow .4s'}}>
        ${value.toFixed(2)}
        {done && <span aria-hidden className="absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/70 to-transparent" style={{animation: 'shine 1s ease-in-out 2 both'}} />}
      </span>
      <span className="text-xl font-bold text-emerald-300">+${(to - from).toFixed(2)} TUSD</span>
      <span className="text-xs text-white/60">{done ? 'Tap to continue' : ' '}</span>
    </button>
  );
}

import {useCallback, useEffect, useState} from 'react';
import {GameLogo} from './GameLogo';

type Props = {onComplete: () => void};

/** Title screen: press start, the combination spins, the vault doors slide open. */
export function GameIntro({onComplete}: Props) {
  const [stage, setStage] = useState<'idle' | 'dial' | 'open'>('idle');

  const start = useCallback(() => {
    if (stage !== 'idle') return;
    setStage('dial');
    const ctx = new AudioContext();
    const hit = (at: number, freq: number, length: number, volume = 0.12) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'square';
      o.frequency.value = freq;
      g.gain.setValueAtTime(volume, ctx.currentTime + at);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + at + length);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + at);
      o.stop(ctx.currentTime + at + length);
    };
    for (let i = 0; i < 12; i++) hit(i * 0.09, 1400 - (i % 3) * 200, 0.03, 0.06); // dial clicks
    hit(1.2, 70, 0.7, 0.3); // the bolt
  }, [stage]);

  useEffect(() => {
    window.addEventListener('keydown', start);
    return () => window.removeEventListener('keydown', start);
  }, [start]);

  useEffect(() => {
    if (stage === 'idle') return;
    const id = window.setTimeout(stage === 'dial' ? () => setStage('open') : onComplete, stage === 'dial' ? 1300 : 900);
    return () => window.clearTimeout(id);
  }, [stage, onComplete]);

  const door = 'absolute inset-y-0 w-1/2 transition-transform duration-[900ms] ease-in';
  const steel = 'repeating-linear-gradient(90deg, #1b2030 0 38px, #232a3f 38px 40px)';
  return (
    <button type="button" onClick={start} aria-label="Start Night Raid" className="fixed inset-0 z-[100] overflow-hidden text-white">
      <style>{`
        @keyframes blink { 50% { opacity: .2 } }
        @media (prefers-reduced-motion: reduce) { .dial, .door { transition: none !important } }
      `}</style>
      <span className={`door ${door} left-0 border-r-4 border-amber-500`} style={{background: steel, transform: stage === 'open' ? 'translateX(-101%)' : 'none'}} />
      <span className={`door ${door} right-0 border-l-4 border-amber-500`} style={{background: steel, transform: stage === 'open' ? 'translateX(101%)' : 'none'}} />
      <span className={`relative flex flex-col items-center gap-6 transition-opacity duration-300 ${stage === 'open' ? 'opacity-0' : ''}`}>
        <GameLogo />
        <span className="dial block w-52 h-52 rounded-full p-3 transition-transform duration-[1200ms] ease-in-out"
          style={{background: 'repeating-conic-gradient(#fbbf24 0 4deg, #5b4312 4deg 15deg)', transform: stage === 'idle' ? 'none' : 'rotate(540deg)', boxShadow: '0 0 60px #fbbf2455'}}>
          <span className="relative block w-full h-full rounded-full border-4 border-amber-400 bg-[#0d1120]">
            {[0, 60, 120].map((a) => <span key={a} className="absolute left-4 right-4 top-1/2 -mt-1.5 h-3 rounded-full bg-amber-400" style={{transform: `rotate(${a}deg)`}} />)}
            <span className="absolute inset-0 m-auto w-14 h-14 rounded-full bg-amber-300 border-4 border-amber-700" />
          </span>
        </span>
        <span className="text-2xl font-black uppercase tracking-widest text-amber-300" style={{fontFamily: "'Orbitron', sans-serif", animation: stage === 'idle' ? 'blink 1.1s steps(2) infinite' : 'none'}}>
          {stage === 'idle' ? 'Tap to break in' : 'Cracking…'}
        </span>
      </span>
    </button>
  );
}

/** Shows the title screen once per page load. */
export function IntroOnce() {
  const [show, setShow] = useState(true);
  const done = useCallback(() => setShow(false), []);
  return show ? <GameIntro onComplete={done} /> : null;
}

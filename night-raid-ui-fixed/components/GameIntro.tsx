import {useEffect, useState} from 'react';
import {GameLogo} from './GameLogo';

type Props = {onComplete: () => void};

export function GameIntro({onComplete}: Props) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const startedAt = performance.now();
    const duration = 2300;
    let frame = 0;
    let completionTimer = 0;
    const update = () => {
      const next = Math.min(100, ((performance.now() - startedAt) / duration) * 100);
      setProgress(next);
      if (next >= 100) {
        completionTimer = window.setTimeout(onComplete, 220);
        return;
      }
      frame = window.requestAnimationFrame(update);
    };
    frame = window.requestAnimationFrame(update);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(completionTimer);
    };
  }, [onComplete]);

  const status =
    progress < 32
      ? 'Establishing secure uplink'
      : progress < 66
        ? 'Mapping vault interior'
        : progress < 92
          ? 'Synchronizing security feeds'
          : 'Preparing infiltration';

  return (
    <div className="game-intro fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-[#080906] px-6 text-white">
      <style>{`
        @keyframes intro-scan { from { transform: translateY(-100%); } to { transform: translateY(100vh); } }
        @keyframes intro-pulse { 50% { opacity: .45; transform: scale(.96); } }
        @keyframes intro-blink { 50% { opacity: .25; } }
        .game-intro::before { content: ""; position: absolute; inset: 0; pointer-events: none; opacity: .22; background-image: linear-gradient(rgba(255,255,255,.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.035) 1px, transparent 1px); background-size: 48px 48px; mask-image: linear-gradient(transparent, black 25%, black 75%, transparent); }
        .game-intro::after { content: ""; position: absolute; top: 0; left: 0; width: 100%; height: 30%; pointer-events: none; background: linear-gradient(transparent, rgba(251,191,36,.045), transparent); animation: intro-scan 4s linear infinite; }
        @media (prefers-reduced-motion: reduce) { .game-intro::after { animation: none; } .intro-emblem, .intro-live { animation: none !important; } }
      `}</style>
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_rgba(130,75,16,0.18),_transparent_60%)]" />
      <div className="relative z-10 flex w-full max-w-md flex-col items-center text-center">
        <div className="intro-emblem mb-7" style={{animation: 'intro-pulse 2.8s ease-in-out infinite'}}>
          <GameLogo />
        </div>
        <div className="mb-3 flex w-full items-center justify-between font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-amber-200/70">
          <span>Operation: Nightfall</span>
          <span className="intro-live flex items-center gap-1.5" style={{animation: 'intro-blink 1.2s steps(2, start) infinite'}}>
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
            Live
          </span>
        </div>
        <div
          className="h-2 w-full overflow-hidden border border-amber-200/30 bg-black/70 p-[2px]"
          role="progressbar"
          aria-label="Loading Night Raid"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress)}>
          <div
            className="h-full bg-gradient-to-r from-amber-700 via-amber-300 to-yellow-100 shadow-[0_0_14px_#fbbf24]"
            style={{width: `${progress}%`, transition: 'width 80ms linear'}}
          />
        </div>
        <div className="mt-2 flex w-full items-center justify-between font-mono text-[10px] uppercase tracking-widest text-white/45">
          <span>{status}</span>
          <span>{Math.floor(progress).toString().padStart(2, '0')}%</span>
        </div>
        <p className="mt-8 font-mono text-[9px] uppercase tracking-[0.3em] text-white/30">
          Unauthorized entry will be prosecuted
        </p>
        <button
          type="button"
          onClick={onComplete}
          className="mt-5 min-h-11 border border-white/15 px-5 font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white/50 transition hover:border-amber-300/60 hover:text-amber-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300">
          Skip briefing
        </button>
      </div>
    </div>
  );
}

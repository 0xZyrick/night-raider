import {useEffect} from 'react';

// Slow minor-key pads made in the browser: no audio file to host.
const CHORDS = [[110, 220, 261.6, 329.6], [87.3, 174.6, 220, 261.6], [98, 196, 233.1, 293.7], [82.4, 164.8, 207.7, 246.9]];

export function SlowMusic({muted}: {muted: boolean}) {
  useEffect(() => {
    if (muted) return;
    const ctx = new AudioContext();
    const out = ctx.createGain();
    out.gain.value = 0.09;
    out.connect(ctx.destination);
    let next = 0;
    let n = 0;
    const tick = () => {
      if (ctx.state !== 'running') return;
      if (next < ctx.currentTime) next = ctx.currentTime;
      if (next - ctx.currentTime > 1) return;
      for (const f of CHORDS[n++ % CHORDS.length]) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'triangle';
        o.frequency.value = f;
        g.gain.setValueAtTime(0, next);
        g.gain.linearRampToValueAtTime(0.22, next + 2);
        g.gain.linearRampToValueAtTime(0, next + 6.5);
        o.connect(g).connect(out);
        o.start(next);
        o.stop(next + 6.6);
      }
      next += 5;
    };
    const timer = window.setInterval(tick, 500);
    const wake = () => void ctx.resume(); // browsers only allow sound after a tap or key
    window.addEventListener('pointerdown', wake);
    window.addEventListener('keydown', wake);
    wake();
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pointerdown', wake);
      window.removeEventListener('keydown', wake);
      void ctx.close();
    };
  }, [muted]);
  return null;
}

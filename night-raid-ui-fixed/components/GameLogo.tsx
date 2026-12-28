type Props = {
  size?: 'hero' | 'compact';
  className?: string;
};

export function GameLogo({size = 'hero', className = ''}: Props) {
  const hero = size === 'hero';

  return (
    <div
      className={`flex items-center gap-3 ${className}`}
      role="img"
      aria-label="Night Raid — Noir Vault Heist">
      <img
        src="/night-raid-mark.svg"
        alt=""
        aria-hidden="true"
        className={hero ? 'h-14 w-14 sm:h-16 sm:w-16' : 'h-10 w-10'}
      />
      <span className="flex flex-col leading-none">
        <span
          className={`font-black uppercase tracking-[0.14em] text-white ${
            hero ? 'text-3xl sm:text-4xl' : 'text-xl sm:text-2xl'
          }`}
          style={{fontFamily: "'Orbitron', sans-serif", textShadow: '0 0 20px #e8a33d88'}}>
          NIGHT RAID
        </span>
        <span className="mt-1 text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.32em] text-amber-300/90">
          Noir Vault Heist
        </span>
      </span>
    </div>
  );
}

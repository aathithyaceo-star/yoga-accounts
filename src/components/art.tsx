/** Hand-drawn lotus, peacock feather and mantra decorations (original artwork, no logos). */

export function Lotus({ className = "h-8 w-8" }: { className?: string }) {
  const petals = [-64, -40, -16, 16, 40, 64];
  return (
    <svg viewBox="0 0 100 70" className={className} aria-hidden>
      <g transform="translate(50 60)">
        {petals.map((a) => (
          <path key={a} d="M0 0 C -12 -18 -9 -38 0 -50 C 9 -38 12 -18 0 0Z" transform={`rotate(${a})`} fill="#ee8bb0" stroke="#c2477a" strokeWidth="1" opacity="0.85" />
        ))}
        <path d="M0 0 C -13 -20 -10 -42 0 -56 C 10 -42 13 -20 0 0Z" fill="#f7a8c6" stroke="#c2477a" strokeWidth="1.2" />
        <path d="M-34 4 Q 0 -6 34 4 Q 0 12 -34 4Z" fill="#4a5f85" opacity="0.9" />
        <circle cx="0" cy="-6" r="4" fill="#d4a017" />
      </g>
    </svg>
  );
}

export function PeacockFeather({ className = "h-10 w-10" }: { className?: string }) {
  return (
    <svg viewBox="0 0 60 120" className={className} aria-hidden>
      <path d="M30 118 C 30 90 31 60 30 40" stroke="#8a6d1d" strokeWidth="2" fill="none" />
      {Array.from({ length: 14 }).map((_, i) => {
        const y = 100 - i * 5;
        return <path key={i} d={`M30 ${y} q -16 -6 -22 -16 M30 ${y} q 16 -6 22 -16`} stroke="#3c8d5a" strokeWidth="1" fill="none" opacity="0.6" />;
      })}
      <ellipse cx="30" cy="30" rx="22" ry="28" fill="#2e8b57" />
      <ellipse cx="30" cy="32" rx="16" ry="20" fill="#d4a017" />
      <ellipse cx="30" cy="34" rx="11" ry="14" fill="#4a5f85" />
      <ellipse cx="30" cy="36" rx="6" ry="8" fill="#0a2a5e" />
    </svg>
  );
}

export function Divider() {
  return (
    <div className="my-3 flex items-center gap-2 text-gold-500" aria-hidden>
      <span className="h-px flex-1 bg-gradient-to-r from-transparent to-gold-300" />
      <Lotus className="h-4 w-6" />
      <span className="h-px flex-1 bg-gradient-to-l from-transparent to-gold-300" />
    </div>
  );
}

export function Mantra() {
  return (
    <p className="mt-8 text-center font-display text-xs leading-relaxed text-peacock-700/70">
      Hare Kṛṣṇa Hare Kṛṣṇa Kṛṣṇa Kṛṣṇa Hare Hare<br />Hare Rāma Hare Rāma Rāma Rāma Hare Hare
    </p>
  );
}

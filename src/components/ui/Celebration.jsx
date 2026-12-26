import { useToast } from '../../context/ToastContext';
import { Mascot } from '../characters/Mascots';

const CONFETTI_PIECES = [
  { left: '12%', color: '#10b981', delay: '0ms' },
  { left: '24%', color: '#fbbf24', delay: '80ms' },
  { left: '38%', color: '#0ea5e9', delay: '40ms' },
  { left: '52%', color: '#f43f5e', delay: '120ms' },
  { left: '66%', color: '#8b5cf6', delay: '60ms' },
  { left: '78%', color: '#10b981', delay: '100ms' },
  { left: '88%', color: '#fbbf24', delay: '20ms' },
];

export function CelebrationOverlay() {
  const { celebration, closeCelebration } = useToast();
  if (!celebration) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[1px]"
      onClick={closeCelebration}
      role="status"
      aria-live="polite"
    >
      <div className="animate-pop-in relative w-full max-w-xs overflow-hidden rounded-3xl border-2 border-b-4 border-emerald-400 bg-[var(--bg-card)] px-6 py-7 text-center shadow-2xl">
        {/* Lightweight CSS confetti */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-40 overflow-hidden">
          {CONFETTI_PIECES.map((p, idx) => (
            <span
              key={`${celebration.key}_${idx}`}
              style={{
                left: p.left,
                backgroundColor: p.color,
                animation: `confettiFall 1.3s ease-out ${p.delay} forwards`,
              }}
              className="absolute top-0 h-3 w-3 rounded-sm"
            />
          ))}
        </div>
        <div className="relative z-10 flex flex-col items-center">
          <Mascot name={celebration.mascot || 'tara'} expression="celebrate" size={96} />
          <h3 className="mt-3 text-xl font-black text-[var(--text-primary)]">{celebration.title}</h3>
          {celebration.subtitle && (
            <p className="mt-1 text-sm font-bold text-[var(--text-secondary)]">{celebration.subtitle}</p>
          )}
        </div>
      </div>
    </div>
  );
}

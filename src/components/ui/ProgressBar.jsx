
export function ProgressBar({ value = 0, tone = 'auto', height = 'h-4', striped = true, className = '' }) {
  const clamped = Math.max(0, Math.min(100, Number(value) || 0));
  let resolved = tone;
  if (tone === 'auto') {
    resolved = clamped >= 100 ? 'danger' : clamped >= 80 ? 'warning' : 'emerald';
  }
  const fillClass =
    resolved === 'danger'
      ? 'bg-red-500'
      : resolved === 'warning'
        ? 'bg-amber-400'
        : resolved === 'sky'
          ? 'bg-sky-500'
          : 'bg-emerald-500';

  return (
    <div
      className={`w-full overflow-hidden rounded-full bg-[var(--bg-subtle)] p-0.5 ${height} ${className}`}
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={`relative h-full rounded-full transition-all duration-500 ease-out ${fillClass} ${striped ? 'animate-stripes' : ''}`}
        style={{ width: `${clamped}%` }}
      >
        <div className="mx-1.5 mt-0.5 h-1 rounded-full bg-white/35" />
      </div>
    </div>
  );
}

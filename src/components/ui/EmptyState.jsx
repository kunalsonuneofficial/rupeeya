import { Mascot } from '../characters/Mascots';
import { Button } from './Button';

export function EmptyState({
  mascot = 'sikka',
  expression = 'idle',
  title,
  description,
  actionLabel,
  onAction,
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-3xl border-2 border-dashed border-[var(--border-card)] bg-[var(--bg-card)] px-6 py-10 text-center">
      <Mascot name={mascot} expression={expression} size={86} />
      <h3 className="mt-3 text-base font-extrabold text-[var(--text-primary)]">{title}</h3>
      {description && <p className="mt-1 max-w-xs text-sm font-semibold text-[var(--text-muted)]">{description}</p>}
      {actionLabel && onAction && (
        <Button onClick={onAction} size="sm" className="mt-4">
          {actionLabel}
        </Button>
      )}
    </div>
  );
}

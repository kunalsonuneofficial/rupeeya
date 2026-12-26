import { Loader2 } from 'lucide-react';

const VARIANTS = {
  primary:
    'bg-emerald-500 text-white border-emerald-600 shadow-[0_4px_0_#047857] hover:brightness-105 active:shadow-[0_1px_0_#047857]',
  secondary:
    'bg-sky-500 text-white border-sky-600 shadow-[0_4px_0_#0369a1] hover:brightness-105 active:shadow-[0_1px_0_#0369a1]',
  warning:
    'bg-amber-400 text-amber-950 border-amber-500 shadow-[0_4px_0_#b45309] hover:brightness-105 active:shadow-[0_1px_0_#b45309]',
  danger:
    'bg-red-500 text-white border-red-600 shadow-[0_4px_0_#b91c1c] hover:brightness-105 active:shadow-[0_1px_0_#b91c1c]',
  ghost:
    'bg-[var(--bg-card)] text-[var(--text-primary)] border-[var(--border-card)] shadow-[0_3px_0_var(--border-card-deep)] hover:border-emerald-400 active:shadow-[0_1px_0_var(--border-card-deep)]',
  subtle:
    'bg-[var(--bg-subtle)] text-[var(--text-primary)] border-transparent shadow-none hover:brightness-95',
};

const SIZES = {
  sm: 'px-3 py-2 text-xs rounded-xl min-h-[36px]',
  md: 'px-4 py-2.5 text-sm rounded-2xl min-h-[44px]',
  lg: 'px-6 py-3.5 text-base rounded-2xl min-h-[52px]',
};

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  fullWidth = false,
  icon: Icon,
  className = '',
  type = 'button',
  ...rest
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`btn-3d inline-flex cursor-pointer items-center justify-center gap-2 border-2 font-extrabold tracking-wide disabled:cursor-not-allowed disabled:opacity-55 ${VARIANTS[variant] || VARIANTS.primary} ${SIZES[size] || SIZES.md} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : Icon ? <Icon className="h-4 w-4 shrink-0" strokeWidth={2.6} /> : null}
      {children}
    </button>
  );
}

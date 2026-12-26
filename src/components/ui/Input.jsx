
export function Input({ label, error, hint, id, className = '', prefix, ...rest }) {
  const inputId = id || (label ? `inp_${label.toLowerCase().replace(/\W+/g, '_')}` : undefined);
  return (
    <div className={className}>
      {label && (
        <label htmlFor={inputId} className="mb-1.5 block text-xs font-extrabold tracking-wide text-[var(--text-secondary)] uppercase">
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        {prefix && (
          <span className="pointer-events-none absolute left-3.5 text-sm font-extrabold text-[var(--text-muted)]">
            {prefix}
          </span>
        )}
        <input
          id={inputId}
          className={`w-full rounded-2xl border-2 border-[var(--border-card)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-sm font-bold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors focus:border-emerald-500 focus:bg-[var(--bg-card)] focus:outline-none min-h-[46px] ${prefix ? 'pl-8' : ''} ${error ? 'border-red-500 focus:border-red-500' : ''}`}
          {...rest}
        />
      </div>
      {error && <p className="mt-1 text-xs font-bold text-red-500">{error}</p>}
      {!error && hint && <p className="mt-1 text-xs font-semibold text-[var(--text-muted)]">{hint}</p>}
    </div>
  );
}

export function Select({ label, error, id, children, className = '', ...rest }) {
  const selectId = id || (label ? `sel_${label.toLowerCase().replace(/\W+/g, '_')}` : undefined);
  return (
    <div className={className}>
      {label && (
        <label htmlFor={selectId} className="mb-1.5 block text-xs font-extrabold tracking-wide text-[var(--text-secondary)] uppercase">
          {label}
        </label>
      )}
      <select
        id={selectId}
        className={`w-full rounded-2xl border-2 border-[var(--border-card)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-sm font-bold text-[var(--text-primary)] transition-colors focus:border-emerald-500 focus:bg-[var(--bg-card)] focus:outline-none min-h-[46px] ${error ? 'border-red-500' : ''}`}
        {...rest}
      >
        {children}
      </select>
      {error && <p className="mt-1 text-xs font-bold text-red-500">{error}</p>}
    </div>
  );
}

export function Textarea({ label, error, id, className = '', rows = 2, ...rest }) {
  const taId = id || (label ? `ta_${label.toLowerCase().replace(/\W+/g, '_')}` : undefined);
  return (
    <div className={className}>
      {label && (
        <label htmlFor={taId} className="mb-1.5 block text-xs font-extrabold tracking-wide text-[var(--text-secondary)] uppercase">
          {label}
        </label>
      )}
      <textarea
        id={taId}
        rows={rows}
        className={`w-full rounded-2xl border-2 border-[var(--border-card)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-sm font-bold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors focus:border-emerald-500 focus:bg-[var(--bg-card)] focus:outline-none ${error ? 'border-red-500' : ''}`}
        {...rest}
      />
      {error && <p className="mt-1 text-xs font-bold text-red-500">{error}</p>}
    </div>
  );
}

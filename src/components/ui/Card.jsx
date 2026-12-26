
export function Card({ children, className = '', onClick, as = 'div', padded = true, ...rest }) {
  const interactive = typeof onClick === 'function';
  const Tag = interactive && as === 'div' ? 'button' : as;
  return (
    <Tag
      type={Tag === 'button' ? 'button' : undefined}
      onClick={onClick}
      className={`card-tactile ${interactive ? 'card-tactile-interactive w-full cursor-pointer text-left' : ''} ${padded ? 'p-4 sm:p-5' : ''} ${className}`}
      {...rest}
    >
      {children}
    </Tag>
  );
}

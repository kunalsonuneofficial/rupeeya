import { Mascot, AVATAR_COLORS } from './Mascots';

export function AvatarBadge({
  avatarKey = 'sikka',
  avatarColor = 'emerald',
  size = 44,
  expression = 'idle',
  animate = false,
  className = '',
}) {
  const palette = AVATAR_COLORS.find((c) => c.key === avatarColor) || AVATAR_COLORS[0];
  return (
    <div
      style={{ width: size, height: size }}
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border-2 ${palette.bg} ${palette.ring} ${className}`}
    >
      <Mascot name={avatarKey} expression={expression} size={Math.round(size * 0.86)} animate={animate} />
    </div>
  );
}

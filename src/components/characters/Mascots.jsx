
/**
 * Original Rupeeya Mascot Family (ZERO emoji, ZERO copied assets).
 *   - sikka:  Golden Rupee coin buddy (Finance / Wallet)
 *   - munshi: Mint ledger keeper with round glasses (Budgets / Admin)
 *   - chaap:  Sky-blue friendly printer pal with paper crest (Printing)
 *   - ank:    Violet bar-graph sprite (Statistics)
 *   - tara:   Coral-gold star spark (Achievements / Celebrations)
 *
 * Expressions: 'idle' | 'happy' | 'celebrate' | 'warn' | 'sad' | 'wave'
 */
function Eyes({ cx1 = 41, cx2 = 59, cy = 47, expression = 'idle', color = '#14221a' }) {
  if (expression === 'happy' || expression === 'celebrate') {
    return (
      <g stroke={color} strokeWidth="3.6" strokeLinecap="round" fill="none">
        <path d={`M${cx1 - 5} ${cy + 1} Q${cx1} ${cy - 6} ${cx1 + 5} ${cy + 1}`} />
        <path d={`M${cx2 - 5} ${cy + 1} Q${cx2} ${cy - 6} ${cx2 + 5} ${cy + 1}`} />
      </g>
    );
  }
  if (expression === 'warn') {
    return (
      <g>
        <circle cx={cx1} cy={cy} r="4.8" fill={color} />
        <circle cx={cx2} cy={cy} r="4.8" fill={color} />
        <circle cx={cx1 + 1.5} cy={cy - 1.5} r="1.6" fill="#ffffff" />
        <circle cx={cx2 + 1.5} cy={cy - 1.5} r="1.6" fill="#ffffff" />
        <path d={`M${cx1 - 6} ${cy - 8} L${cx1 + 4} ${cy - 6}`} stroke={color} strokeWidth="2.8" strokeLinecap="round" />
        <path d={`M${cx2 - 4} ${cy - 6} L${cx2 + 6} ${cy - 8}`} stroke={color} strokeWidth="2.8" strokeLinecap="round" />
      </g>
    );
  }
  if (expression === 'sad') {
    return (
      <g>
        <ellipse cx={cx1} cy={cy + 1} rx="4" ry="4.4" fill={color} />
        <ellipse cx={cx2} cy={cy + 1} rx="4" ry="4.4" fill={color} />
        <circle cx={cx1 + 1} cy={cy - 0.5} r="1.4" fill="#ffffff" />
        <circle cx={cx2 + 1} cy={cy - 0.5} r="1.4" fill="#ffffff" />
        <path d={`M${cx1 - 5} ${cy - 5} L${cx1 + 4} ${cy - 8}`} stroke={color} strokeWidth="2.6" strokeLinecap="round" />
        <path d={`M${cx2 - 4} ${cy - 8} L${cx2 + 5} ${cy - 5}`} stroke={color} strokeWidth="2.6" strokeLinecap="round" />
      </g>
    );
  }
  return (
    <g className="animate-blink">
      <ellipse cx={cx1} cy={cy} rx="4.2" ry="5" fill={color} />
      <ellipse cx={cx2} cy={cy} rx="4.2" ry="5" fill={color} />
      <circle cx={cx1 + 1.5} cy={cy - 1.8} r="1.6" fill="#ffffff" />
      <circle cx={cx2 + 1.5} cy={cy - 1.8} r="1.6" fill="#ffffff" />
    </g>
  );
}

function Mouth({ cx = 50, cy = 60, expression = 'idle', color = '#14221a' }) {
  if (expression === 'celebrate') {
    return (
      <g>
        <path d={`M${cx - 10} ${cy - 2} Q${cx} ${cy + 12} ${cx + 10} ${cy - 2} Z`} fill={color} />
        <path d={`M${cx - 5} ${cy + 4} Q${cx} ${cy + 1} ${cx + 5} ${cy + 4} Q${cx} ${cy + 8} ${cx - 5} ${cy + 4}`} fill="#fb7185" />
      </g>
    );
  }
  if (expression === 'happy' || expression === 'wave') {
    return (
      <path
        d={`M${cx - 9} ${cy - 1} Q${cx} ${cy + 9} ${cx + 9} ${cy - 1}`}
        stroke={color}
        strokeWidth="3.4"
        strokeLinecap="round"
        fill="none"
      />
    );
  }
  if (expression === 'warn') {
    return <ellipse cx={cx} cy={cy + 2} rx="4.5" ry="3.8" fill={color} />;
  }
  if (expression === 'sad') {
    return (
      <path
        d={`M${cx - 8} ${cy + 5} Q${cx} ${cy - 2} ${cx + 8} ${cy + 5}`}
        stroke={color}
        strokeWidth="3.2"
        strokeLinecap="round"
        fill="none"
      />
    );
  }
  return (
    <path
      d={`M${cx - 7} ${cy} Q${cx} ${cy + 6} ${cx + 7} ${cy}`}
      stroke={color}
      strokeWidth="3.2"
      strokeLinecap="round"
      fill="none"
    />
  );
}

export const MASCOT_LIST = [
  { key: 'sikka', name: 'Sikka', role: 'Finance Coin' },
  { key: 'munshi', name: 'Munshi', role: 'Ledger Keeper' },
  { key: 'chaap', name: 'Chaap', role: 'Print Pal' },
  { key: 'ank', name: 'Ank', role: 'Stats Sprite' },
  { key: 'tara', name: 'Tara', role: 'Star Guide' },
];

export const AVATAR_COLORS = [
  { key: 'emerald', bg: 'bg-emerald-100 dark:bg-emerald-900/50', ring: 'border-emerald-400', hex: '#10b981' },
  { key: 'amber', bg: 'bg-amber-100 dark:bg-amber-900/50', ring: 'border-amber-400', hex: '#f59e0b' },
  { key: 'sky', bg: 'bg-sky-100 dark:bg-sky-900/50', ring: 'border-sky-400', hex: '#0ea5e9' },
  { key: 'purple', bg: 'bg-purple-100 dark:bg-purple-900/50', ring: 'border-purple-400', hex: '#8b5cf6' },
  { key: 'rose', bg: 'bg-rose-100 dark:bg-rose-900/50', ring: 'border-rose-400', hex: '#f43f5e' },
];

export function Mascot({
  name = 'sikka',
  expression = 'idle',
  size = 88,
  animate = true,
  className = '',
}) {
  const animClass = !animate
    ? ''
    : expression === 'celebrate'
      ? 'animate-bounce-happy'
      : expression === 'wave'
        ? 'animate-wiggle'
        : 'animate-float-slow';

  if (name === 'chaap') {
    // Sky-blue friendly printer buddy with paper crown
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        fill="none"
        className={`${animClass} ${className}`}
        role="img"
        aria-label={`Chaap printing mascot feeling ${expression}`}
      >
        {/* Paper popping out of top */}
        <rect x="29" y="10" width="42" height="24" rx="5" fill="#ffffff" stroke="#0284c7" strokeWidth="3.5" />
        <line x1="37" y1="18" x2="63" y2="18" stroke="#bae6fd" strokeWidth="3" strokeLinecap="round" />
        <line x1="37" y1="24" x2="55" y2="24" stroke="#7dd3fc" strokeWidth="3" strokeLinecap="round" />
        {/* Printer body */}
        <rect x="14" y="30" width="72" height="48" rx="16" fill="#0ea5e9" stroke="#0369a1" strokeWidth="4" />
        <rect x="20" y="36" width="60" height="32" rx="11" fill="#38bdf8" />
        {/* Face screen */}
        <rect x="24" y="38" width="52" height="29" rx="9" fill="#e0f2fe" />
        <Eyes cx1={39} cx2={61} cy={50} expression={expression} color="#0c4a6e" />
        <ellipse cx="32" cy="57" rx="4" ry="2.2" fill="#fb7185" opacity="0.55" />
        <ellipse cx="68" cy="57" rx="4" ry="2.2" fill="#fb7185" opacity="0.55" />
        <Mouth cx={50} cy={58} expression={expression} color="#0c4a6e" />
        {/* Output slot */}
        <rect x="30" y="70" width="40" height="14" rx="4" fill="#0c4a6e" />
        <rect x="35" y="75" width="30" height="12" rx="3" fill="#ffffff" stroke="#cbd5e1" strokeWidth="2.5" />
        {/* Feet */}
        <rect x="24" y="78" width="12" height="8" rx="4" fill="#0369a1" />
        <rect x="64" y="78" width="12" height="8" rx="4" fill="#0369a1" />
        {/* Power dot */}
        <circle cx="75" cy="40" r="2.8" fill="#4ade80" />
      </svg>
    );
  }

  if (name === 'munshi') {
    // Wise mint-green ledger keeper with spectacles
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        fill="none"
        className={`${animClass} ${className}`}
        role="img"
        aria-label={`Munshi ledger mascot feeling ${expression}`}
      >
        {/* Little leaf sprout */}
        <path d="M50 22 C50 10, 62 9, 64 16 C64 21, 56 23, 50 22Z" fill="#22c55e" stroke="#047857" strokeWidth="2.5" />
        {/* Body (rounded emerald book/purse shield) */}
        <rect x="18" y="22" width="64" height="62" rx="22" fill="#10b981" stroke="#047857" strokeWidth="4" />
        <rect x="24" y="28" width="52" height="46" rx="17" fill="#34d399" />
        {/* Belly patch */}
        <rect x="26" y="34" width="48" height="36" rx="14" fill="#ecfdf5" />
        {/* Cute round spectacles */}
        <circle cx="39" cy="49" r="9" stroke="#065f46" strokeWidth="2.6" fill="none" opacity="0.65" />
        <circle cx="61" cy="49" r="9" stroke="#065f46" strokeWidth="2.6" fill="none" opacity="0.65" />
        <line x1="48" y1="49" x2="52" y2="49" stroke="#065f46" strokeWidth="2.6" />
        <Eyes cx1={39} cx2={61} cy={49} expression={expression} color="#064e3b" />
        <ellipse cx="31" cy="58" rx="4" ry="2.2" fill="#fb7185" opacity="0.45" />
        <ellipse cx="69" cy="58" rx="4" ry="2.2" fill="#fb7185" opacity="0.45" />
        <Mouth cx={50} cy={60} expression={expression} color="#064e3b" />
        {/* Feet */}
        <ellipse cx="36" cy="86" rx="9" ry="5" fill="#047857" />
        <ellipse cx="64" cy="86" rx="9" ry="5" fill="#047857" />
        {/* Golden tie / bookmark */}
        <path d="M46 74 L54 74 L52 84 L50 81 L48 84 Z" fill="#f59e0b" />
      </svg>
    );
  }

  if (name === 'ank') {
    // Violet analytics sprite with bar-chart crown
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        fill="none"
        className={`${animClass} ${className}`}
        role="img"
        aria-label={`Ank statistics mascot feeling ${expression}`}
      >
        {/* Mini rising bars crown */}
        <rect x="31" y="16" width="9" height="14" rx="3" fill="#a78bfa" stroke="#5b21b6" strokeWidth="2.5" />
        <rect x="45.5" y="10" width="9" height="20" rx="3" fill="#34d399" stroke="#047857" strokeWidth="2.5" />
        <rect x="60" y="14" width="9" height="16" rx="3" fill="#fbbf24" stroke="#b45309" strokeWidth="2.5" />
        {/* Rounded diamond/hex body */}
        <rect x="17" y="26" width="66" height="58" rx="22" fill="#8b5cf6" stroke="#5b21b6" strokeWidth="4" />
        <rect x="23" y="32" width="54" height="42" rx="17" fill="#a78bfa" />
        <rect x="27" y="37" width="46" height="33" rx="13" fill="#f5f3ff" />
        <Eyes cx1={40} cx2={60} cy={50} expression={expression} color="#3b0764" />
        <ellipse cx="32" cy="58" rx="4" ry="2.2" fill="#fb7185" opacity="0.5" />
        <ellipse cx="68" cy="58" rx="4" ry="2.2" fill="#fb7185" opacity="0.5" />
        <Mouth cx={50} cy={60} expression={expression} color="#3b0764" />
        {/* Feet */}
        <ellipse cx="37" cy="86" rx="8" ry="4.5" fill="#5b21b6" />
        <ellipse cx="63" cy="86" rx="8" ry="4.5" fill="#5b21b6" />
      </svg>
    );
  }

  if (name === 'tara') {
    // Sparkling coral/gold star achievement buddy
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        fill="none"
        className={`${animClass} ${className}`}
        role="img"
        aria-label={`Tara achievement mascot feeling ${expression}`}
      >
        {/* Confetti sparks when celebrating */}
        {expression === 'celebrate' && (
          <g>
            <circle cx="14" cy="24" r="4" fill="#10b981" />
            <circle cx="86" cy="20" r="4.5" fill="#0ea5e9" />
            <circle cx="88" cy="72" r="3.5" fill="#8b5cf6" />
            <circle cx="12" cy="70" r="3.5" fill="#f43f5e" />
          </g>
        )}
        <path
          d="M50 8 L61.5 31.5 L87.5 35 L68.5 53 L73 79 L50 66.5 L27 79 L31.5 53 L12.5 35 L38.5 31.5 Z"
          fill="#fbbf24"
          stroke="#d97706"
          strokeWidth="4"
          strokeLinejoin="round"
        />
        <path
          d="M50 17 L59 35.5 L78.5 38.2 L64.2 51.8 L67.6 71 L50 61.5 L32.4 71 L35.8 51.8 L21.5 38.2 L41 35.5 Z"
          fill="#fde68a"
        />
        <Eyes cx1={42} cx2={58} cy={47} expression={expression} color="#451a03" />
        <ellipse cx="35" cy="54" rx="3.8" ry="2.2" fill="#f43f5e" opacity="0.5" />
        <ellipse cx="65" cy="54" rx="3.8" ry="2.2" fill="#f43f5e" opacity="0.5" />
        <Mouth cx={50} cy={56} expression={expression} color="#451a03" />
      </svg>
    );
  }

  // Default: Sikka — cheerful golden Rupee coin mascot
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      className={`${animClass} ${className}`}
      role="img"
      aria-label={`Sikka finance mascot feeling ${expression}`}
    >
      {/* Celebrate sparks */}
      {expression === 'celebrate' && (
        <g>
          <path d="M12 22 L18 28 M18 22 L12 28" stroke="#10b981" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M82 18 L88 24 M88 18 L82 24" stroke="#0ea5e9" strokeWidth="3.5" strokeLinecap="round" />
        </g>
      )}
      {/* Little arms */}
      <path d="M18 56 Q8 48 12 38" stroke="#d97706" strokeWidth="5.5" strokeLinecap="round" />
      <path
        d={expression === 'celebrate' || expression === 'wave' ? 'M82 54 Q93 40 87 28' : 'M82 56 Q92 48 88 38'}
        stroke="#d97706"
        strokeWidth="5.5"
        strokeLinecap="round"
      />
      {/* Feet */}
      <ellipse cx="38" cy="87" rx="9" ry="5" fill="#b45309" />
      <ellipse cx="62" cy="87" rx="9" ry="5" fill="#b45309" />
      {/* Coin outer body */}
      <circle cx="50" cy="50" r="35" fill="#f59e0b" stroke="#b45309" strokeWidth="4" />
      <circle cx="50" cy="49" r="28" fill="#fcd34d" />
      {/* Top rupee badge crest */}
      <circle cx="50" cy="18" r="10" fill="#10b981" stroke="#ffffff" strokeWidth="3" />
      <text x="50" y="22.5" textAnchor="middle" fontFamily="Nunito, Arial, sans-serif" fontWeight="900" fontSize="13" fill="#ffffff">
        ₹
      </text>
      {/* Cute shine */}
      <path d="M30 38 A22 22 0 0 1 39 29" stroke="#fef9c3" strokeWidth="3.5" strokeLinecap="round" />
      <Eyes cx1={39} cx2={61} cy={48} expression={expression} color="#451a03" />
      <ellipse cx="31" cy="57" rx="4.5" ry="2.6" fill="#fb7185" opacity="0.55" />
      <ellipse cx="69" cy="57" rx="4.5" ry="2.6" fill="#fb7185" opacity="0.55" />
      <Mouth cx={50} cy={59} expression={expression} color="#451a03" />
    </svg>
  );
}

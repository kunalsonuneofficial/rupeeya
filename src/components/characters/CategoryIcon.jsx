import {
  Utensils,
  Bus,
  ShoppingBag,
  GraduationCap,
  Gamepad2,
  Heart,
  Tag,
  Coffee,
  Home,
  Smartphone,
  Wallet,
  Sparkles,
  FileText,
  Stethoscope,
  Gift,
} from 'lucide-react';

export const CATEGORY_ICON_MAP = {
  utensils: Utensils,
  bus: Bus,
  bag: ShoppingBag,
  book: GraduationCap,
  gamepad: Gamepad2,
  heart: Heart,
  tag: Tag,
  coffee: Coffee,
  home: Home,
  phone: Smartphone,
  wallet: Wallet,
  sparkles: Sparkles,
  file: FileText,
  health: Stethoscope,
  gift: Gift,
};

export const CATEGORY_COLOR_MAP = {
  amber: { bg: 'bg-amber-100 dark:bg-amber-900/40', text: 'text-amber-600 dark:text-amber-300', hex: '#f59e0b' },
  sky: { bg: 'bg-sky-100 dark:bg-sky-900/40', text: 'text-sky-600 dark:text-sky-300', hex: '#0ea5e9' },
  purple: { bg: 'bg-purple-100 dark:bg-purple-900/40', text: 'text-purple-600 dark:text-purple-300', hex: '#8b5cf6' },
  emerald: { bg: 'bg-emerald-100 dark:bg-emerald-900/40', text: 'text-emerald-600 dark:text-emerald-300', hex: '#10b981' },
  rose: { bg: 'bg-rose-100 dark:bg-rose-900/40', text: 'text-rose-600 dark:text-rose-300', hex: '#f43f5e' },
  pink: { bg: 'bg-pink-100 dark:bg-pink-900/40', text: 'text-pink-600 dark:text-pink-300', hex: '#ec4899' },
  slate: { bg: 'bg-slate-200 dark:bg-slate-800', text: 'text-slate-600 dark:text-slate-300', hex: '#64748b' },
};

export function CategoryIcon({ iconKey = 'tag', colorKey = 'slate', size = 'md', className = '' }) {
  const Icon = CATEGORY_ICON_MAP[iconKey] || Tag;
  const color = CATEGORY_COLOR_MAP[colorKey] || CATEGORY_COLOR_MAP.slate;
  const dim = size === 'sm' ? 'h-8 w-8 rounded-xl' : size === 'lg' ? 'h-12 w-12 rounded-2xl' : 'h-10 w-10 rounded-xl';
  const iconDim = size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-6 w-6' : 'h-5 w-5';
  return (
    <span className={`inline-flex shrink-0 items-center justify-center ${dim} ${color.bg} ${color.text} ${className}`}>
      <Icon className={iconDim} strokeWidth={2.4} />
    </span>
  );
}

import { useEffect, useState } from 'react';
import { Home, Printer, BarChart3, ListChecks, Sun, Moon, LogOut, ArrowLeft, Bell } from 'lucide-react';
import { Link, useRouter } from '../../lib/router';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { getGreeting } from '../../lib/dates';
import { DEVELOPER_CREDIT } from '../../lib/notifications';
import { fetchUnreadNotificationCount } from '../../lib/api';
import { AvatarBadge } from '../characters/AvatarBadge';
import { Mascot } from '../characters/Mascots';

const NAV_ITEMS = [
  { key: 'home', label: 'Home', to: '/home', icon: Home, activeColor: 'text-emerald-600 dark:text-emerald-400', activeBg: 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700' },
  { key: 'print', label: 'Print', to: '/print', icon: Printer, activeColor: 'text-sky-600 dark:text-sky-400', activeBg: 'bg-sky-50 dark:bg-sky-950/60 border-sky-300 dark:border-sky-700' },
  { key: 'stats', label: 'Statistics', to: '/statistics', icon: BarChart3, activeColor: 'text-purple-600 dark:text-purple-400', activeBg: 'bg-purple-50 dark:bg-purple-950/60 border-purple-300 dark:border-purple-700' },
  { key: 'details', label: 'Details', to: '/details', icon: ListChecks, activeColor: 'text-amber-600 dark:text-amber-400', activeBg: 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-700' },
];

export function AppShell({ title, subtitle, backTo, children, headerRight }) {
  const { pathname, navigate } = useRouter();
  const { profile, isAdmin, signOut } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const [unreadCount, setUnreadCount] = useState(0);

  const profileId = profile?.id ?? null;

  useEffect(() => {
    if (!profileId || isAdmin) return;
    let active = true;
    fetchUnreadNotificationCount(profileId)
      .then((count) => {
        if (active) setUnreadCount(count);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [profileId, isAdmin, pathname]);

  const isNavActive = (itemTo) => {
    if (itemTo === '/home') return pathname === '/' || pathname === '/home';
    return pathname === itemTo || pathname.startsWith(`${itemTo}/`);
  };

  const firstName = (profile?.display_name || 'Friend').split(' ')[0];

  const desktopItems = [
    ...NAV_ITEMS,
    {
      key: 'notifications',
      label: 'Notifications',
      to: '/notifications',
      icon: Bell,
      activeColor: 'text-rose-600 dark:text-rose-400',
      activeBg: 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-700',
      badge: !isAdmin ? unreadCount : 0,
    },
  ];

  return (
    <div className="min-h-screen bg-[var(--bg-app)] md:flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden md:sticky md:top-0 md:flex md:h-screen md:w-64 md:shrink-0 md:flex-col md:border-r-2 md:border-[var(--border-card)] md:bg-[var(--bg-card)] md:px-4 md:py-5">
        <Link to="/home" className="mb-6 flex items-center gap-3 px-2">
          <Mascot name="sikka" expression="happy" size={42} animate={false} />
          <div>
            <p className="text-xl font-black tracking-tight text-emerald-600 dark:text-emerald-400 leading-none">Rupeeya</p>
            <p className="mt-0.5 text-[11px] font-bold text-[var(--text-muted)]">Your Money. Your Progress.</p>
          </div>
        </Link>

        <nav aria-label="Main navigation" className="flex-1 space-y-2">
          {desktopItems.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item.to);
            return (
              <Link
                key={item.key}
                to={item.to}
                className={`flex items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3 text-sm font-extrabold uppercase tracking-wide transition-colors ${
                  active
                    ? `${item.activeBg} ${item.activeColor}`
                    : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-5 w-5 shrink-0" strokeWidth={2.5} />
                  <span>{item.label}</span>
                </span>
                {item.badge > 0 && (
                  <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-black text-white">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="mt-4 space-y-2 border-t-2 border-[var(--border-card)] pt-4">
          <Link
            to="/details"
            className="flex items-center gap-3 rounded-2xl bg-[var(--bg-subtle)] p-2.5 transition-opacity hover:opacity-90"
          >
            <AvatarBadge avatarKey={profile?.avatar_key} avatarColor={profile?.avatar_color} size={38} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-extrabold text-[var(--text-primary)]">{profile?.display_name || 'User'}</p>
              <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                {isAdmin ? 'Admin' : 'Friend'}
              </p>
            </div>
          </Link>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[var(--bg-subtle)] py-2 text-xs font-extrabold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              aria-label="Toggle theme"
            >
              {resolvedTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              {resolvedTheme === 'dark' ? 'Light' : 'Dark'}
            </button>
            <button
              type="button"
              onClick={async () => {
                await signOut();
                navigate('/login', { replace: true });
              }}
              className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-red-50 py-2 text-xs font-extrabold text-red-600 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-400"
              aria-label="Log out"
            >
              <LogOut className="h-4 w-4" />
              Logout
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-30 border-b-2 border-[var(--border-card)] bg-[var(--bg-card)]/95 px-4 py-3 backdrop-blur-md md:px-7 md:py-4">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              {backTo ? (
                <button
                  type="button"
                  onClick={() => navigate(backTo)}
                  className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-2xl border-2 border-[var(--border-card)] bg-[var(--bg-subtle)] text-[var(--text-primary)]"
                  aria-label="Go back"
                >
                  <ArrowLeft className="h-5 w-5" strokeWidth={2.6} />
                </button>
              ) : (
                <Link to="/details" className="shrink-0 md:hidden" aria-label="Open profile details">
                  <AvatarBadge avatarKey={profile?.avatar_key} avatarColor={profile?.avatar_color} size={42} />
                </Link>
              )}
              <div className="min-w-0">
                <p className="truncate text-[11px] font-extrabold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  {subtitle || `${getGreeting()}, ${firstName}`}
                </p>
                <h1 className="truncate text-lg font-black text-[var(--text-primary)] md:text-2xl leading-tight">
                  {title}
                </h1>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {headerRight}
              <Link
                to="/notifications"
                className={`relative inline-flex h-10 w-10 items-center justify-center rounded-2xl border-2 ${
                  pathname === '/notifications'
                    ? 'border-sky-400 bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-300'
                    : 'border-[var(--border-card)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                }`}
                aria-label="Open notifications"
              >
                <Bell className="h-5 w-5" strokeWidth={2.4} />
                {!isAdmin && unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-black text-white shadow">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </Link>
              <button
                type="button"
                onClick={toggleTheme}
                className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-2xl border-2 border-[var(--border-card)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] md:hidden"
                aria-label="Toggle color theme"
              >
                {resolvedTheme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
              </button>
            </div>
          </div>
        </header>

        {/* Page body */}
        <main className="pb-nav-safe mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 pt-4 md:px-7 md:pb-10 md:pt-6">
          <div key={pathname} className="animate-page-enter flex-1">
            {children}
          </div>
          {/* Subtle Developer Credit Footer */}
          <footer className="mt-8 pb-2 text-center text-[11px] font-semibold tracking-wide text-[var(--text-muted)]">
            {DEVELOPER_CREDIT}
          </footer>
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation — Strictly 4 Primary Tabs */}
      <nav
        aria-label="Bottom navigation"
        className="nav-bottom-safe fixed inset-x-0 bottom-0 z-40 border-t-2 border-[var(--border-card)] bg-[var(--bg-card)]/98 backdrop-blur-md md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-4 gap-1 px-2 py-2">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item.to);
            return (
              <Link
                key={item.key}
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-1 rounded-2xl border-2 py-1.5 text-[11px] font-extrabold transition-all ${
                  active
                    ? `${item.activeBg} ${item.activeColor}`
                    : 'border-transparent text-[var(--text-muted)]'
                }`}
              >
                <Icon className="h-5 w-5" strokeWidth={active ? 2.8 : 2.2} />
                <span className="uppercase tracking-tight leading-none">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

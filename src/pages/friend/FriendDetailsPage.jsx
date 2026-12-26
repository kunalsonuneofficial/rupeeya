import { useEffect, useState } from 'react';
import { Award, LogOut, Moon, Sun, Sparkles, ShieldCheck, ChevronRight, Printer, Receipt, PiggyBank, Tags, Bell } from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { AboutPwaCard } from '../../components/layout/AboutPwaCard';
import { AvatarBadge } from '../../components/characters/AvatarBadge';
import { Mascot, MASCOT_LIST, AVATAR_COLORS } from '../../components/characters/Mascots';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { useRouter } from '../../lib/router';
import { FRIEND_ACHIEVEMENTS } from '../../lib/achievements';
import { fetchPrintSummaries } from '../../lib/api';

export function FriendDetailsPage() {
  const { profile, saveProfile, signOut } = useAuth();
  const { resolvedTheme, toggleTheme, reducedMotion, toggleReducedMotion } = useTheme();
  const { navigate } = useRouter();
  const toast = useToast();

  const [summary, setSummary] = useState(null);
  const [editOpen, setEditOpen] = useState(false);
  const [displayName, setDisplayName] = useState(profile?.display_name || '');
  const [avatarKey, setAvatarKey] = useState(profile?.avatar_key || 'chaap');
  const [avatarColor, setAvatarColor] = useState(profile?.avatar_color || 'sky');
  const [saving, setSaving] = useState(false);

  const profileId = profile?.id ?? null;

  useEffect(() => {
    if (!profileId) return;
    let active = true;
    fetchPrintSummaries(profileId)
      .then((sums) => {
        if (active) setSummary(sums?.[0] || null);
      })
      .catch((err) => console.warn(err));
    return () => {
      active = false;
    };
  }, [profileId]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!displayName.trim()) return;
    setSaving(true);
    try {
      await saveProfile({ display_name: displayName, avatar_key: avatarKey, avatar_color: avatarColor });
      toast.success('Profile updated!');
      setEditOpen(false);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const achCtx = {
    totalPages: Number(summary?.total_pages || 0),
    lifetimeChargesPaise: Number(summary?.lifetime_charges_paise || 0),
    pendingPaise: Number(summary?.pending_paise || 0),
    paymentCount: Number(summary?.payment_count || 0),
  };

  return (
    <AppShell title="Account Details" subtitle="Profile & History">
      <div className="space-y-5">
        <Card className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3.5">
            <AvatarBadge avatarKey={profile?.avatar_key} avatarColor={profile?.avatar_color} size={58} expression="happy" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-lg font-black text-[var(--text-primary)]">{profile?.display_name}</h2>
                <StatusBadge status="friend" />
              </div>
              <p className="truncate text-xs font-bold text-[var(--text-muted)]">{profile?.email}</p>
            </div>
          </div>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setDisplayName(profile?.display_name || '');
              setAvatarKey(profile?.avatar_key || 'chaap');
              setAvatarColor(profile?.avatar_color || 'sky');
              setEditOpen(true);
            }}
          >
            Edit
          </Button>
        </Card>

        <div className="space-y-2.5">
          {[
            { icon: Receipt, title: 'My Personal Transactions', desc: 'Search, filter, edit & delete your history', to: '/details/transactions', color: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300' },
            { icon: PiggyBank, title: 'Budgets & Opening Balance', desc: 'Private monthly & category limits', to: '/details/budgets', color: 'bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-300' },
            { icon: Tags, title: 'Expense Categories', desc: 'Default & your custom categories', to: '/details/categories', color: 'bg-purple-100 text-purple-600 dark:bg-purple-950/60 dark:text-purple-300' },
            { icon: Printer, title: 'Complete Print & Payment History', desc: 'View all past print jobs & cash receipts', to: '/print', color: 'bg-sky-100 text-sky-600 dark:bg-sky-950/60 dark:text-sky-300' },
            { icon: Bell, title: 'Notifications & Push Alerts', desc: 'Print payment reminders & Android push setup', to: '/notifications', color: 'bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Card
                key={item.title}
                padded={false}
                onClick={() => navigate(item.to)}
                className="flex items-center justify-between gap-3 p-3.5"
              >
                <div className="flex items-center gap-3">
                  <span className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${item.color}`}>
                    <Icon className="h-5 w-5" strokeWidth={2.5} />
                  </span>
                  <div>
                    <p className="text-sm font-extrabold text-[var(--text-primary)]">{item.title}</p>
                    <p className="text-xs font-semibold text-[var(--text-muted)]">{item.desc}</p>
                  </div>
                </div>
                <ChevronRight className="h-5 w-5 text-[var(--text-muted)]" />
              </Card>
            );
          })}
        </div>

        {/* Achievements */}
        <Card className="space-y-3">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-amber-500" strokeWidth={2.5} />
            <h3 className="text-base font-black text-[var(--text-primary)]">Your Badges</h3>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {FRIEND_ACHIEVEMENTS.map((ach) => {
              const unlocked = ach.check(achCtx);
              return (
                <div
                  key={ach.key}
                  className={`rounded-2xl border-2 p-3 text-center ${
                    unlocked
                      ? 'border-amber-300 bg-amber-50/70 dark:border-amber-700 dark:bg-amber-950/30'
                      : 'border-[var(--border-card)] bg-[var(--bg-subtle)] opacity-55 grayscale'
                  }`}
                >
                  <div className="flex justify-center">
                    <Mascot name={ach.mascot} expression={unlocked ? 'celebrate' : 'idle'} size={42} animate={false} />
                  </div>
                  <p className="mt-1.5 text-xs font-black text-[var(--text-primary)]">{ach.title}</p>
                  <p className="mt-0.5 text-[10px] font-semibold text-[var(--text-muted)]">{ach.description}</p>
                </div>
              );
            })}
          </div>
        </Card>

        {/* Preferences */}
        <Card className="space-y-3">
          <h3 className="text-sm font-black uppercase tracking-wider text-[var(--text-secondary)]">Preferences</h3>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
              {resolvedTheme === 'dark' ? <Moon className="h-4 w-4 text-sky-400" /> : <Sun className="h-4 w-4 text-amber-500" />}
              Color Theme
            </span>
            <Button size="sm" variant="ghost" onClick={toggleTheme}>
              {resolvedTheme === 'dark' ? 'Switch to Light' : 'Switch to Dark'}
            </Button>
          </div>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
              <Sparkles className="h-4 w-4 text-purple-500" />
              Reduced Motion
            </span>
            <Button size="sm" variant="ghost" onClick={toggleReducedMotion}>
              {reducedMotion ? 'On' : 'Off'}
            </Button>
          </div>
        </Card>

        <AboutPwaCard />

        <Button
          fullWidth
          variant="danger"
          icon={LogOut}
          onClick={async () => {
            await signOut();
            navigate('/login', { replace: true });
          }}
        >
          Sign Out
        </Button>

        <p className="flex items-center justify-center gap-1.5 text-[11px] font-bold text-[var(--text-muted)]">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
          Private account protected by Row Level Security
        </p>
      </div>

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Customize Profile & Avatar">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="flex justify-center">
            <AvatarBadge avatarKey={avatarKey} avatarColor={avatarColor} size={78} expression="happy" animate />
          </div>
          <div className="grid grid-cols-5 gap-2">
            {MASCOT_LIST.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => setAvatarKey(m.key)}
                className={`flex cursor-pointer flex-col items-center rounded-2xl border-2 p-1.5 ${
                  avatarKey === m.key ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50' : 'border-[var(--border-card)] bg-[var(--bg-subtle)]'
                }`}
              >
                <Mascot name={m.key} size={34} animate={false} />
                <span className="text-[10px] font-extrabold">{m.name}</span>
              </button>
            ))}
          </div>
          <div className="flex justify-center gap-2.5">
            {AVATAR_COLORS.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={() => setAvatarColor(c.key)}
                style={{ backgroundColor: c.hex }}
                className={`h-7 w-7 cursor-pointer rounded-full border-2 ${avatarColor === c.key ? 'border-[var(--text-primary)] scale-110' : 'border-white'}`}
              />
            ))}
          </div>
          <Input label="Display Name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
          <Button type="submit" fullWidth loading={saving}>Save Changes</Button>
        </form>
      </Modal>
    </AppShell>
  );
}

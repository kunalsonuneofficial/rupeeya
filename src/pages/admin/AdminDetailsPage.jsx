import { useCallback, useEffect, useState } from 'react';
import {
  Receipt,
  PiggyBank,
  Tags,
  Users,
  Settings,
  ShieldCheck,
  ChevronRight,
  LogOut,
  Moon,
  Sun,
  Sparkles,
  Award,
  History,
  Bell,
} from 'lucide-react';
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
import { ADMIN_ACHIEVEMENTS } from '../../lib/achievements';
import { paiseToInput, rupeesToPaise, formatINR } from '../../lib/money';
import { toLocalDateString, toYearMonth } from '../../lib/dates';
import {
  fetchAdminSettings,
  fetchAuditLogs,
  fetchPersonalFinanceSummary,
  fetchPrintSummaries,
  fetchTransactions,
  updateAdminSettings,
  adminUpdateFriend,
} from '../../lib/api';

export function AdminDetailsPage() {
  const { profile, saveProfile, signOut } = useAuth();
  const { resolvedTheme, toggleTheme, reducedMotion, toggleReducedMotion } = useTheme();
  const { navigate } = useRouter();
  const toast = useToast();

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);

  const [defaultRate, setDefaultRate] = useState('2');
  const [openingBal, setOpeningBal] = useState('0');
  const [savingSettings, setSavingSettings] = useState(false);

  const [friends, setFriends] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [achievementsCtx, setAchievementsCtx] = useState({});

  const [editName, setEditName] = useState(profile?.display_name || '');
  const [editAvatar, setEditAvatar] = useState(profile?.avatar_key || 'munshi');
  const [editColor, setEditColor] = useState(profile?.avatar_color || 'emerald');

  const profileId = profile?.id ?? null;
  const profileOpeningPaise = profile?.opening_balance_paise ?? 0;
  const [refreshTick, setRefreshTick] = useState(0);
  const reloadMeta = useCallback(() => setRefreshTick((t) => t + 1), []);

  useEffect(() => {
    if (!profileId) return;
    let active = true;
    Promise.all([
      fetchAdminSettings(),
      fetchPersonalFinanceSummary(toLocalDateString(), toYearMonth()),
      fetchTransactions({ userId: profileId, limit: 200 }),
      fetchPrintSummaries(),
    ])
      .then(([settings, sum, txAll, pSums]) => {
        if (!active) return;
        setDefaultRate(paiseToInput(settings?.default_price_per_page_paise ?? 200));
        setOpeningBal(paiseToInput(profileOpeningPaise));
        setFriends(pSums);
        const txs = txAll.rows || [];
        setAchievementsCtx({
          incomeCount: txs.filter((t) => t.type !== 'expense').length,
          expenseCount: txs.filter((t) => t.type === 'expense').length,
          monthlyBudgetPaise: sum?.monthly_budget_paise || 0,
          monthExpensesPaise: sum?.month_expenses_paise || 0,
          friendCount: pSums.length,
          totalPaymentsCount: pSums.reduce((a, f) => a + Number(f.payment_count || 0), 0),
        });
      })
      .catch((err) => console.warn(err));
    return () => {
      active = false;
    };
  }, [profileId, profileOpeningPaise, refreshTick]);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    const ratePaise = rupeesToPaise(defaultRate);
    const openPaise = rupeesToPaise(openingBal);
    if (ratePaise === null || openPaise === null) {
      toast.error('Please enter valid non-negative rupee values.');
      return;
    }
    setSavingSettings(true);
    try {
      await Promise.all([
        updateAdminSettings({ default_price_per_page_paise: ratePaise }, profile.id),
        saveProfile({ opening_balance_paise: openPaise }),
      ]);
      toast.success('Application settings saved!');
      setSettingsOpen(false);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveAvatar = async (e) => {
    e.preventDefault();
    try {
      await saveProfile({ display_name: editName, avatar_key: editAvatar, avatar_color: editColor });
      toast.success('Profile updated!');
      setAvatarOpen(false);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openAudit = async () => {
    setAuditOpen(true);
    try {
      const logs = await fetchAuditLogs(50);
      setAuditLogs(logs);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const toggleFriendActive = async (friend) => {
    try {
      await adminUpdateFriend(friend.friend_id, { is_active: !friend.is_active });
      toast.success(`${friend.display_name} marked ${!friend.is_active ? 'active' : 'inactive'}.`);
      reloadMeta();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const menuItems = [
    { icon: Receipt, title: 'All Personal Transactions', desc: 'Search, filter, edit & delete history', to: '/details/transactions', color: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300' },
    { icon: PiggyBank, title: 'Budgets & Opening Balance', desc: 'Independent monthly & category limits', to: '/details/budgets', color: 'bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-300' },
    { icon: Tags, title: 'Expense Categories', desc: 'Default & custom categories', to: '/details/categories', color: 'bg-purple-100 text-purple-600 dark:bg-purple-950/60 dark:text-purple-300' },
    { icon: Users, title: 'Manage Friends & Accounts', desc: `${friends.length} registered friend${friends.length === 1 ? '' : 's'}`, onClick: () => setFriendsOpen(true), color: 'bg-sky-100 text-sky-600 dark:bg-sky-950/60 dark:text-sky-300' },
    { icon: Bell, title: 'Print Notifications', desc: 'Daily 9 AM / 6 PM IST reminders & custom alerts', to: '/notifications', color: 'bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300' },
    { icon: History, title: 'Financial Audit Log', desc: 'Immutable log of sensitive changes', onClick: openAudit, color: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
    { icon: Settings, title: 'Account & App Settings', desc: 'Default print rate, opening balance', onClick: () => setSettingsOpen(true), color: 'bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300' },
  ];

  return (
    <AppShell title="Details & Settings" subtitle="Admin Center">
      <div className="space-y-5">
        {/* Profile Card */}
        <Card className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3.5">
            <AvatarBadge avatarKey={profile?.avatar_key} avatarColor={profile?.avatar_color} size={58} expression="happy" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-lg font-black text-[var(--text-primary)]">{profile?.display_name}</h2>
                <StatusBadge status="admin" />
              </div>
              <p className="truncate text-xs font-bold text-[var(--text-muted)]">{profile?.email}</p>
            </div>
          </div>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setEditName(profile?.display_name || '');
              setEditAvatar(profile?.avatar_key || 'munshi');
              setEditColor(profile?.avatar_color || 'emerald');
              setAvatarOpen(true);
            }}
          >
            Edit
          </Button>
        </Card>

        {/* Navigation Menu */}
        <div className="space-y-2.5">
          {menuItems.map((item) => {
            const Icon = item.icon;
            return (
              <Card
                key={item.title}
                padded={false}
                onClick={item.to ? () => navigate(item.to) : item.onClick}
                className="flex items-center gap-3.5 p-3.5"
              >
                <span className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${item.color}`}>
                  <Icon className="h-5 w-5" strokeWidth={2.5} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-extrabold text-[var(--text-primary)]">{item.title}</p>
                  <p className="text-xs font-semibold text-[var(--text-muted)]">{item.desc}</p>
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-[var(--text-muted)]" />
              </Card>
            );
          })}
        </div>

        {/* Achievements */}
        <Card className="space-y-3">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-amber-500" strokeWidth={2.5} />
            <h3 className="text-base font-black text-[var(--text-primary)]">Achievements</h3>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {ADMIN_ACHIEVEMENTS.map((ach) => {
              const unlocked = ach.check(achievementsCtx);
              return (
                <div
                  key={ach.key}
                  className={`rounded-2xl border-2 p-3 text-center transition-opacity ${
                    unlocked
                      ? 'border-amber-300 bg-amber-50/70 dark:border-amber-700 dark:bg-amber-950/30'
                      : 'border-[var(--border-card)] bg-[var(--bg-subtle)] opacity-55 grayscale'
                  }`}
                >
                  <div className="flex justify-center">
                    <Mascot name={ach.mascot} expression={unlocked ? 'celebrate' : 'idle'} size={44} animate={false} />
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

        {/* About & Android PWA Install */}
        <AboutPwaCard />

        {/* Logout */}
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
          Protected by Supabase Row Level Security
        </p>
      </div>

      {/* App Settings Modal */}
      <Modal open={settingsOpen} onClose={() => setSettingsOpen(false)} title="App Settings">
        <form onSubmit={handleSaveSettings} className="space-y-4">
          <Input
            label="Opening Balance (₹)"
            prefix="₹"
            inputMode="decimal"
            value={openingBal}
            onChange={(e) => setOpeningBal(e.target.value)}
            hint="Starting money included in Available Balance calculation."
          />
          <Input
            label="Default Price Per Page (₹)"
            prefix="₹"
            inputMode="decimal"
            value={defaultRate}
            onChange={(e) => setDefaultRate(e.target.value)}
            hint="Pre-fills when adding a new print record."
          />
          <Button type="submit" fullWidth loading={savingSettings}>Save Settings</Button>
        </form>
      </Modal>

      {/* Edit Profile & Avatar Modal */}
      <Modal open={avatarOpen} onClose={() => setAvatarOpen(false)} title="Edit Profile & Avatar">
        <form onSubmit={handleSaveAvatar} className="space-y-4">
          <div className="flex justify-center">
            <AvatarBadge avatarKey={editAvatar} avatarColor={editColor} size={78} expression="happy" animate />
          </div>
          <div className="grid grid-cols-5 gap-2">
            {MASCOT_LIST.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => setEditAvatar(m.key)}
                className={`flex cursor-pointer flex-col items-center rounded-2xl border-2 p-1.5 ${
                  editAvatar === m.key ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50' : 'border-[var(--border-card)] bg-[var(--bg-subtle)]'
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
                onClick={() => setEditColor(c.key)}
                style={{ backgroundColor: c.hex }}
                className={`h-7 w-7 cursor-pointer rounded-full border-2 ${editColor === c.key ? 'border-[var(--text-primary)] scale-110' : 'border-white'}`}
              />
            ))}
          </div>
          <Input label="Display Name" value={editName} onChange={(e) => setEditName(e.target.value)} required />
          <Button type="submit" fullWidth>Save Profile</Button>
        </form>
      </Modal>

      {/* Manage Friends Modal */}
      <Modal open={friendsOpen} onClose={() => setFriendsOpen(false)} title="Registered Friends">
        {friends.length === 0 ? (
          <p className="py-6 text-center text-sm font-bold text-[var(--text-muted)]">No friends have registered yet.</p>
        ) : (
          <div className="space-y-2.5">
            {friends.map((f) => (
              <div key={f.friend_id} className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--bg-subtle)] p-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <AvatarBadge avatarKey={f.avatar_key} avatarColor={f.avatar_color} size={38} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-extrabold text-[var(--text-primary)]">{f.display_name}</p>
                    <p className="truncate text-xs font-semibold text-[var(--text-muted)]">
                      {formatINR(f.pending_paise)} pending
                    </p>
                  </div>
                </div>
                <Button size="sm" variant={f.is_active ? 'ghost' : 'primary'} onClick={() => toggleFriendActive(f)}>
                  {f.is_active ? 'Disable' : 'Enable'}
                </Button>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Audit Logs Modal */}
      <Modal open={auditOpen} onClose={() => setAuditOpen(false)} title="Audit History" subtitle="Read-only record of financial & account actions">
        {auditLogs.length === 0 ? (
          <p className="py-6 text-center text-sm font-bold text-[var(--text-muted)]">No audit events yet.</p>
        ) : (
          <div className="space-y-2">
            {auditLogs.map((log) => (
              <div key={log.id} className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-subtle)] px-3 py-2 text-xs">
                <div className="flex items-center justify-between font-black">
                  <span className="text-emerald-600 dark:text-emerald-400">{log.action}</span>
                  <span className="text-[var(--text-muted)]">{new Date(log.created_at).toLocaleString('en-IN')}</span>
                </div>
                <p className="mt-0.5 font-bold text-[var(--text-secondary)]">Table: {log.entity_type}</p>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </AppShell>
  );
}

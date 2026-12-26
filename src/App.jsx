import { Suspense, lazy, useEffect } from 'react';
import { isSupabaseConfigured } from './lib/supabase';
import { RouterProvider, useRouter, matchRoute } from './lib/router';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { SetupRequired } from './components/layout/SetupRequired';
import { CelebrationOverlay } from './components/ui/Celebration';
import { Mascot } from './components/characters/Mascots';
import { Button } from './components/ui/Button';

// Lazy-loaded pages for low-end mobile performance
const LoginPage = lazy(() => import('./pages/auth/LoginPage').then((m) => ({ default: m.LoginPage })));

const AdminHomePage = lazy(() => import('./pages/admin/AdminHomePage').then((m) => ({ default: m.AdminHomePage })));
const AdminPrintPage = lazy(() => import('./pages/admin/AdminPrintPage').then((m) => ({ default: m.AdminPrintPage })));
const AdminFriendDetailPage = lazy(() => import('./pages/admin/AdminFriendDetailPage').then((m) => ({ default: m.AdminFriendDetailPage })));
const AdminStatsPage = lazy(() => import('./pages/admin/AdminStatsPage').then((m) => ({ default: m.AdminStatsPage })));
const AdminDetailsPage = lazy(() => import('./pages/admin/AdminDetailsPage').then((m) => ({ default: m.AdminDetailsPage })));
const AdminNotificationsPage = lazy(() => import('./pages/admin/AdminNotificationsPage').then((m) => ({ default: m.AdminNotificationsPage })));
const TransactionsPage = lazy(() => import('./pages/admin/TransactionsPage').then((m) => ({ default: m.TransactionsPage })));
const BudgetPage = lazy(() => import('./pages/admin/BudgetPage').then((m) => ({ default: m.BudgetPage })));
const CategoriesPage = lazy(() => import('./pages/admin/CategoriesPage').then((m) => ({ default: m.CategoriesPage })));

const FriendPrintPage = lazy(() => import('./pages/friend/FriendPrintPage').then((m) => ({ default: m.FriendPrintPage })));
const FriendDetailsPage = lazy(() => import('./pages/friend/FriendDetailsPage').then((m) => ({ default: m.FriendDetailsPage })));
const FriendNotificationsPage = lazy(() => import('./pages/friend/FriendNotificationsPage').then((m) => ({ default: m.FriendNotificationsPage })));

function FullPageLoader({ message = 'Loading Rupeeya...' }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg-app)] p-6 text-center">
      <Mascot name="sikka" expression="happy" size={88} />
      <p className="mt-3 text-sm font-extrabold text-[var(--text-secondary)]">{message}</p>
    </div>
  );
}

function AppRoutes() {
  const { pathname, navigate } = useRouter();
  const { user, profile, isAdmin, loading, profileError, signOut, refreshProfile } = useAuth();

  const isAuthPage = pathname === '/login' || pathname === '/';

  useEffect(() => {
    if (loading) return;
    if (!user && pathname !== '/login') {
      navigate('/login', { replace: true });
    } else if (user && profile && isAuthPage) {
      navigate('/home', { replace: true });
    }
  }, [loading, user, profile, isAuthPage, pathname, navigate]);

  if (loading) {
    return <FullPageLoader message="Verifying your Google account..." />;
  }

  // Unauthenticated: show ONLY the Google sign-in screen
  if (!user) {
    return <LoginPage />;
  }

  // Authenticated but server-side role verification failed
  if (!profile) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg-app)] p-6 text-center">
        <Mascot name="munshi" expression="warn" size={92} />
        <h1 className="mt-3 text-xl font-black text-[var(--text-primary)]">Verification Required</h1>
        <p className="mt-1 max-w-md text-sm font-semibold text-[var(--text-secondary)]">
          {profileError || 'Could not verify your account role on the server. Ensure migration 002 and the sync-user-role Edge Function (with ADMIN_EMAIL secret) are deployed.'}
        </p>
        <div className="mt-5 flex gap-3">
          <Button onClick={() => refreshProfile()}>Retry Verification</Button>
          <Button variant="ghost" onClick={() => signOut()}>Sign Out</Button>
        </div>
      </div>
    );
  }

  // Shared Personal Finance sub-pages (strictly scoped per user via Supabase RLS)
  if (pathname === '/details/transactions') return <TransactionsPage />;
  if (pathname === '/details/budgets') return <BudgetPage />;
  if (pathname === '/details/categories') return <CategoriesPage />;

  // ADMIN ROUTES (enforced server-side via PostgreSQL RLS + Edge Function)
  if (isAdmin) {
    const friendDetailMatch = matchRoute('/print/:friendId', pathname);
    if (friendDetailMatch) {
      return <AdminFriendDetailPage friendId={friendDetailMatch.friendId} />;
    }
    if (pathname === '/print') return <AdminPrintPage />;
    if (pathname === '/notifications') return <AdminNotificationsPage />;
    if (pathname === '/statistics') return <AdminStatsPage showPrintTab={true} />;
    if (pathname === '/details') return <AdminDetailsPage />;
    return <AdminHomePage />;
  }

  // FRIEND / USER ROUTES
  // Home = Personal Finance (private per user); Print = Friend Print Dashboard + History + Graphs
  if (pathname === '/print') return <FriendPrintPage />;
  if (pathname === '/notifications') return <FriendNotificationsPage />;
  if (pathname === '/statistics') return <AdminStatsPage showPrintTab={false} />;
  if (pathname === '/details') return <FriendDetailsPage />;
  return <AdminHomePage />;
}

export default function App() {
  if (!isSupabaseConfigured) {
    return (
      <ThemeProvider>
        <SetupRequired />
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <RouterProvider>
            <Suspense fallback={<FullPageLoader />}>
              <AppRoutes />
            </Suspense>
            <CelebrationOverlay />
          </RouterProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

import { useState } from 'react';
import { Wallet, Printer, BarChart3, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Mascot } from '../../components/characters/Mascots';
import { Button } from '../../components/ui/Button';
import { DEVELOPER_CREDIT } from '../../lib/notifications';

function GoogleLogo() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45c-.28 1.48-1.12 2.74-2.39 3.58v2.98h3.87c2.26-2.08 3.56-5.15 3.56-8.59z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-2.98c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.29v3.08C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.31A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.58.38-2.31V6.61H1.29A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.29 5.39l3.99-3.08z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.43-3.43C17.94 1.19 15.23 0 12 0 7.31 0 3.26 2.7 1.29 6.61l3.99 3.08c.95-2.84 3.6-4.94 6.72-4.94z"
      />
    </svg>
  );
}

export function LoginPage() {
  const { signInWithGoogle } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleGoogleSignIn = async () => {
    setError('');
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err.message || 'Unable to start Google sign-in. Please try again.');
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg-app)] px-5 py-10">
      <div className="w-full max-w-md animate-page-enter text-center">
        {/* Rupeeya Mascot Troupe */}
        <div className="mb-4 flex items-end justify-center gap-1">
          <Mascot name="chaap" expression="happy" size={62} />
          <Mascot name="sikka" expression={error ? 'warn' : 'celebrate'} size={98} />
          <Mascot name="ank" expression="happy" size={62} />
        </div>

        <h1 className="text-4xl font-black tracking-tight text-emerald-600 dark:text-emerald-400">
          Rupeeya
        </h1>
        <p className="mt-1.5 text-base font-extrabold text-[var(--text-secondary)]">
          Your Money. Your Progress.
        </p>

        {/* Feature highlights */}
        <div className="mt-7 grid grid-cols-2 gap-3 text-left">
          {[
            { icon: Wallet, title: 'Smart Tracking', desc: 'Clear real balances', color: 'text-emerald-500 bg-emerald-100 dark:bg-emerald-950/60' },
            { icon: Printer, title: 'Print History', desc: 'Transparent records', color: 'text-sky-500 bg-sky-100 dark:bg-sky-950/60' },
            { icon: BarChart3, title: 'Live Analytics', desc: 'Interactive charts', color: 'text-purple-500 bg-purple-100 dark:bg-purple-950/60' },
            { icon: ShieldCheck, title: 'Verified Access', desc: 'Google-secured login', color: 'text-amber-500 bg-amber-100 dark:bg-amber-950/60' },
          ].map((feat) => {
            const Icon = feat.icon;
            return (
              <div key={feat.title} className="card-tactile p-3.5">
                <span className={`inline-flex h-9 w-9 items-center justify-center rounded-xl ${feat.color}`}>
                  <Icon className="h-5 w-5" strokeWidth={2.5} />
                </span>
                <p className="mt-2 text-sm font-extrabold text-[var(--text-primary)]">{feat.title}</p>
                <p className="text-xs font-semibold text-[var(--text-muted)]">{feat.desc}</p>
              </div>
            );
          })}
        </div>

        {/* Single Google-Only Sign-In Action */}
        <div className="mt-8 space-y-3">
          <Button
            type="button"
            fullWidth
            size="lg"
            variant="ghost"
            loading={loading}
            onClick={handleGoogleSignIn}
            className="gap-3 border-[var(--border-card)] bg-white text-slate-800 hover:border-emerald-500 dark:bg-slate-900 dark:text-white"
          >
            {!loading && <GoogleLogo />}
            <span>{loading ? 'Redirecting to Google...' : 'Continue with Google'}</span>
          </Button>

          {error && (
            <div className="rounded-2xl border-2 border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300">
              {error}
            </div>
          )}
        </div>

        <p className="mt-8 text-[11px] font-semibold tracking-wide text-[var(--text-muted)]">
          {DEVELOPER_CREDIT}
        </p>
      </div>
    </div>
  );
}

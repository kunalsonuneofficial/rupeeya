import { Database, ShieldCheck, Terminal } from 'lucide-react';
import { Mascot } from '../characters/Mascots';
import { Card } from '../ui/Card';

export function SetupRequired() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg-app)] p-4">
      <div className="w-full max-w-xl space-y-5 animate-page-enter">
        <div className="text-center">
          <div className="inline-flex justify-center">
            <Mascot name="munshi" expression="wave" size={104} />
          </div>
          <h1 className="mt-2 text-3xl font-black text-emerald-600 dark:text-emerald-400">Rupeeya</h1>
          <p className="mt-1 text-sm font-bold text-[var(--text-secondary)]">
            Your Money. Your Progress. — Backend Connection Needed
          </p>
        </div>

        <Card className="space-y-4">
          <p className="text-sm font-bold text-[var(--text-primary)]">
            Rupeeya uses real Supabase Google OAuth, PostgreSQL RLS, and server-side role verification. Complete these steps to connect:
          </p>

          <ol className="space-y-3 text-sm text-[var(--text-secondary)]">
            <li className="flex gap-3">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-xs font-black text-emerald-700">1</span>
              <div>
                <p className="font-extrabold text-[var(--text-primary)] flex items-center gap-1.5">
                  <Database className="h-4 w-4 text-emerald-500" /> Run SQL migrations
                </p>
                <p className="text-xs font-semibold mt-0.5">
                  Run <code className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono">001_initial_schema.sql</code> and <code className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono">002_google_only_admin_auth.sql</code> in Supabase SQL Editor.
                </p>
              </div>
            </li>

            <li className="flex gap-3">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-xs font-black text-sky-700">2</span>
              <div>
                <p className="font-extrabold text-[var(--text-primary)] flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-sky-500" /> Deploy Google role verification
                </p>
                <p className="text-xs font-semibold mt-0.5">
                  Enable Google OAuth in Supabase, set server secret <code className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono">ADMIN_EMAIL</code>, and deploy the <code className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono">sync-user-role</code> Edge Function.
                </p>
              </div>
            </li>

            <li className="flex gap-3">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-xs font-black text-amber-700">3</span>
              <div>
                <p className="font-extrabold text-[var(--text-primary)] flex items-center gap-1.5">
                  <Terminal className="h-4 w-4 text-amber-500" /> Create <code className="font-mono">.env</code> in <code className="font-mono">rupeeya/</code>
                </p>
                <pre className="mt-1.5 overflow-x-auto rounded-xl bg-slate-900 p-3 text-[11px] font-mono text-emerald-300">{`VITE_SUPABASE_URL=https://YOUR_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY`}</pre>
                <p className="text-xs font-semibold mt-1">
                  Then restart <code className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono">npm run dev</code>. Never put service-role keys or <code className="font-mono">ADMIN_EMAIL</code> in <code className="font-mono">.env</code>.
                </p>
              </div>
            </li>
          </ol>
        </Card>
      </div>
    </div>
  );
}

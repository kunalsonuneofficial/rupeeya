import { useEffect, useState } from 'react';
import { Download, Smartphone, Info } from 'lucide-react';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { isStandalonePwa } from '../../lib/pwa';
import { DEVELOPER_CREDIT } from '../../lib/notifications';

/**
 * Shared Settings/About card shown to both Admin and Friends.
 * Includes Android Chrome install prompt support + exact developer credit.
 */
export function AboutPwaCard() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [installed, setInstalled] = useState(() => isStandalonePwa());

  useEffect(() => {
    const onPrompt = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    const onInstalled = () => {
      setDeferredPrompt(null);
      setInstalled(true);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setInstalled(true);
    }
    setDeferredPrompt(null);
  };

  return (
    <Card className="space-y-3">
      <div className="flex items-center gap-2">
        <Info className="h-4 w-4 text-emerald-500" strokeWidth={2.5} />
        <h3 className="text-sm font-black uppercase tracking-wider text-[var(--text-secondary)]">
          About Rupeeya
        </h3>
      </div>

      <div className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--bg-subtle)] p-3">
        <div className="flex items-center gap-2.5">
          <Smartphone className="h-5 w-5 text-sky-500" strokeWidth={2.4} />
          <div>
            <p className="text-xs font-extrabold text-[var(--text-primary)]">Android App</p>
            <p className="text-[11px] font-semibold text-[var(--text-muted)]">
              {installed
                ? 'Installed on this device.'
                : deferredPrompt
                  ? 'Ready to install on your home screen.'
                  : 'Open in Chrome → Menu → Add to Home screen.'}
            </p>
          </div>
        </div>
        {!installed && deferredPrompt && (
          <Button size="sm" variant="primary" icon={Download} onClick={handleInstall}>
            Install
          </Button>
        )}
      </div>

      <div className="border-t border-[var(--border-card)] pt-2.5 text-center">
        <p className="text-xs font-bold text-[var(--text-secondary)]">
          Rupeeya — Your Money. Your Progress.
        </p>
        <p className="mt-0.5 text-[11px] font-semibold text-[var(--text-muted)]">
          {DEVELOPER_CREDIT}
        </p>
      </div>
    </Card>
  );
}

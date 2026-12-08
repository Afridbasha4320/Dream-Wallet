/// <reference types="vite-plugin-pwa/client" />
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { WifiOff, Download } from 'lucide-react';
import { toast } from 'sonner';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { t } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { bindRegistration, remindAboutUpdate, setUpdateAvailable } from '@/lib/appUpdate';

export function PWAPrompt() {
  const [isOffline, setIsOffline] = useState(false);
  // "Later" only hides this banner; the update stays available on the What's New page.
  const [dismissed, setDismissed] = useState(false);
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { user } = useAuth();
  const uid = user?.uid ?? null;

  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegistered(r: ServiceWorkerRegistration | undefined) {
      console.log('SW Registered: ', r);
      if (r) {
        bindRegistration(r);
        setInterval(() => {
          r.update();
        }, 60 * 60 * 1000); // Check for updates every hour
      }
    },
    onRegisterError(error: any) {
      console.log('SW registration error', error);
    },
  });

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    setIsOffline(!navigator.onLine);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Share the waiting version with the What's New page (Update now + progress).
  useEffect(() => {
    setUpdateAvailable(needRefresh, updateServiceWorker);
  }, [needRefresh, updateServiceWorker]);

  // Remind about a waiting update: inbox note + a system notification at most once a day.
  useEffect(() => {
    if (!needRefresh) return;
    const check = () => void remindAboutUpdate(uid);
    check();
    const id = window.setInterval(check, 5 * 60 * 1000);
    const onVisible = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [needRefresh, uid]);

  const openWhatsNew = (update: boolean) => {
    setDismissed(true);
    void navigate({ to: '/whats-new', search: update ? { update: '1' } : {} });
  };

  useEffect(() => {
    if (offlineReady) {
      toast.success(t("App ready to work offline"));
      setOfflineReady(false);
    }
  }, [offlineReady, setOfflineReady]);

  return (
    <>
      {/* Offline Warning */}
      {isOffline && (
        <div className="frosted fixed bottom-24 left-4 right-4 z-50 flex items-center gap-3 rounded-[20px] px-3.5 py-3 text-foreground shadow-[0_12px_40px_-8px_rgb(0_0_0/0.18)] ring-1 ring-black/5 pointer-events-auto animate-in fade-in slide-in-from-bottom-4 duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] sm:left-auto sm:right-4 sm:w-96 md:bottom-6 dark:ring-white/10">
          <span className="grid size-10 shrink-0 place-items-center rounded-[11px] bg-[#ff9500] text-white">
            <WifiOff className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold tracking-[-0.01em]">{t("You're offline.")}</p>
            <p className="mt-0.5 text-[13px] text-muted-foreground">{t("Some data may not be available until you reconnect.")}</p>
          </div>
        </div>
      )}

      {/* Update Available Prompt */}
      {needRefresh && !dismissed && pathname !== '/whats-new' && (
        <div className="frosted fixed bottom-24 left-4 right-4 z-50 flex flex-col gap-3 rounded-[22px] p-4 text-foreground shadow-[0_12px_40px_-8px_rgb(0_0_0/0.18)] ring-1 ring-black/5 pointer-events-auto animate-in fade-in slide-in-from-bottom-4 duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] sm:left-auto sm:right-4 sm:w-96 md:bottom-6 dark:ring-white/10">
          <button type="button" onClick={() => openWhatsNew(false)} className="flex items-start gap-3 text-start">
            <div className="pop-in grid size-10 shrink-0 place-items-center rounded-[11px] bg-primary text-primary-foreground">
              <Download className="size-5" />
            </div>
            <div className="min-w-0 flex-1 pt-0.5">
              <p className="text-[15px] font-semibold tracking-[-0.01em] text-foreground">{t("New version available")}</p>
              <p className="mt-0.5 text-[13px] text-muted-foreground">{t("Update to get the latest features and fixes.")}</p>
              <p className="mt-1 text-[13px] font-medium text-primary">{t("See what's new")}</p>
            </div>
          </button>
          <div className="mt-1 flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => {
                setDismissed(true);
                void remindAboutUpdate(uid, true);
              }} className="h-9 rounded-full border-0 bg-secondary px-4 text-[14px] font-medium text-foreground shadow-none hover:bg-secondary/80 hover:text-foreground">
              {t("Later")}
            </Button>
            <Button size="sm" onClick={() => openWhatsNew(true)} className="h-9 rounded-full bg-primary px-4 text-[14px] font-medium text-primary-foreground shadow-none transition-[background-color,scale] duration-200 hover:bg-primary/90 hover:shadow-none hover:brightness-100 active:scale-[0.97]">
              {t("Update now")}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

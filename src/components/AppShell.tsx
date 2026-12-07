import { Link, useNavigate, useLocation } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { LayoutDashboard, ListOrdered, LogOut, Plus, Target, User, Wallet, PieChart, Users, Menu, Bell, Banknote, Moon, Sun, ArrowLeftRight, Layers, BarChart3, ChevronRight, Settings as SettingsIcon } from "lucide-react";
import { DreamAI } from "@/components/DreamAI";
import { WelcomeTour } from "@/components/WelcomeTour";
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from "@/components/ui/sheet";
import { type ReactNode, useState, useEffect } from "react";
import { useTheme } from "@/components/theme-provider";
import { cn } from "@/lib/utils";
import { t, tk } from "@/lib/i18n";

import { FullPageLoader } from "./Loader";
import { useAuth, useRequireAuth, isUserEmailVerificationRequired } from "@/lib/auth";

import { setupForegroundMessageListener, refreshPushToken, kickNotificationSlot } from "@/lib/notifications";
import { useUnreadCount } from "@/lib/notificationHistory";
import { draftAge } from "@/lib/formDraft";
import { toast } from "sonner";

const NAV = [
  { to: "/", label: tk("Home"), icon: LayoutDashboard },
  { to: "/expenses", label: tk("Expenses"), icon: ListOrdered },
  { to: "/add-expense", label: tk("Add Expense"), icon: Plus, mobileOnly: true },
  { to: "/budget", label: tk("Budget"), icon: Banknote },
  { to: "/family-budget", label: tk("Family"), icon: Users },
] as const;

export function StyledHamburgerIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M4 6.5h16" />
      <path d="M4 12h10" />
      <path d="M4 17.5h14" />
    </svg>
  );
}

/**
 * Phone menu (hamburger). Closes as soon as any link or button in it is tapped and whenever
 * the page changes, so it never stays open over the page the user just picked.
 */
function MobileMenu({ triggerClassName, iconClassName, children }: { triggerClassName: string; iconClassName: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = useLocation({ select: (l) => l.pathname });
  useEffect(() => setOpen(false), [pathname]);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button type="button" className={triggerClassName}>
          <StyledHamburgerIcon className={iconClassName} />
          <span className="sr-only">{t("Toggle Menu")}</span>
        </button>
      </SheetTrigger>
      <SheetContent
        side="left"
        className="dp-menu-sheet w-[280px] max-w-[85vw] border-0 bg-card p-0 text-foreground"
        onClickCapture={(e) => {
          if ((e.target as HTMLElement).closest("a[href], [data-close-menu]")) setOpen(false);
        }}
      >
        <SheetTitle className="sr-only">{t("Menu")}</SheetTitle>
        {children}
      </SheetContent>
    </Sheet>
  );
}

let navIntroPlayed = false;

export function AppShell({
  children,
}: {
  children: ReactNode;
}) {
  const { loading, user } = useRequireAuth();
  const { profile, logout } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const location = useLocation();
  
  const unreadCount = useUnreadCount(user?.uid);
  const { theme, setTheme } = useTheme();
  const isProfilePage = location.pathname.startsWith("/profile");
  const isBudgetPage = location.pathname.startsWith("/budget");
  const isSettingsPage = location.pathname.startsWith("/settings");
  const isEditProfilePage = location.pathname.startsWith("/edit-profile");
  const isReportsPage = location.pathname.startsWith("/reports");
  const isHomePage = location.pathname === "/";
  // Notifications is a focused page with its own back-button header (no app header).
  const isNotificationsPage = location.pathname.startsWith("/notifications");
  // Family group chat screen is full-screen (own header + composer), like a messaging app
  const isFamilyChat = /^\/family-budget\/[^/]+\/?$/.test(location.pathname);
  const [isScrolled, setIsScrolled] = useState(false);
  // Every page renders its own AppShell, so the bottom bar remounts on each page change. Its
  // slide-up entrance (starts invisible) plays only once per app open; replaying it on every
  // tab switch made the bar flash transparent.
  const [navIntro] = useState(() => {
    const first = !navIntroPlayed;
    navIntroPlayed = true;
    return first;
  });

  useEffect(() => {
    if (!isHomePage) {
      setIsScrolled(false);
      return;
    }
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 30);
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [isHomePage]);

  const isHeroTransparent = isHomePage && !isScrolled;

  useEffect(() => {
    if (user) {
      let unsub: () => void = () => {};
      setupForegroundMessageListener(user.uid).then((u) => {
        if (typeof u === 'function') unsub = u;
      });
      
      void refreshPushToken(user.uid);
      kickNotificationSlot();

      // Android may close the app while it sits in Recents and open it again on Home:
      // offer the half-typed expense back (the form itself fills it in).
      if (window.location.pathname === "/") {
        const budgetDraft = draftAge(user.uid, "add-budget") !== null;
        if (budgetDraft || draftAge(user.uid, "add") !== null) {
          toast(t("You have an expense you didn't finish."), {
            id: "dp-draft-home",
            duration: 6000,
            action: {
              label: t("Continue"),
              onClick: () => navigate({ to: "/add-expense", search: budgetDraft ? { isBudget: true } : {} }),
            },
          });
        }
      }

      // Came from a family join link, then signed up / logged in: go back to that invite.
      try {
        // Only once the account can join (verified); before that the code waits.
        const joinCode = isUserEmailVerificationRequired(user) ? null : localStorage.getItem("dp-join-code");
        if (joinCode) localStorage.removeItem("dp-join-code"); // one-shot
        if (joinCode && /^[A-Za-z0-9]{6,32}$/.test(joinCode)) {
          navigate({ to: "/join/$code", params: { code: joinCode } });
        }
      } catch {
        /* storage blocked */
      }

      return () => {
        unsub();
      };
    }
  }, [user]);

  // Installed app: unread count on the app icon (where the OS supports badges).
  useEffect(() => {
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (!nav.setAppBadge) return;
    (unreadCount > 0 ? nav.setAppBadge(unreadCount) : nav.clearAppBadge?.())?.catch(() => {});
  }, [unreadCount]);

  const showFAB = location.pathname === "/" || location.pathname === "/expenses";
  const hideBottomNav = isEditProfilePage || isReportsPage || isFamilyChat;

  if (loading || !user) return <FullPageLoader label={t("Getting things ready…")} />;

  const name = profile?.username?.split(" ")[0] || "there";

  async function handleLogout() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await logout();
    navigate({ to: "/login", replace: true });
  }

  const desktopNav = [
    { to: "/", label: t("Home"), icon: LayoutDashboard },
    { to: "/expenses", label: t("Expenses"), icon: ListOrdered },
    { to: "/add-expense", label: t("Add Expense"), icon: Plus },
    { to: "/budget", label: t("Budget"), icon: Banknote },
    { to: "/family-budget", label: t("Family Budget"), icon: Users },
    { to: "/profile", label: t("Profile"), icon: User },
  ];

  return (
    <div className="min-h-screen bg-background md:pl-[248px] overflow-x-clip">
      {/* Mobile Header (Hidden on budget, settings & reports page) */}
      {isHomePage && (
        <header
          className={cn(
            "[&,&_*]:font-[Poppins,ui-sans-serif,system-ui,sans-serif] flex h-16 items-center justify-between px-4 transition-all duration-300 md:hidden z-40",
            isHomePage
              ? isHeroTransparent
                ? "absolute top-0 left-0 right-0 border-b border-transparent bg-transparent shadow-none"
                : "fixed top-0 left-0 right-0 border-b border-border/40 bg-background/95 backdrop-blur-md shadow-xs"
              : "sticky top-0 border-b border-border/40 bg-background/95 backdrop-blur-md shadow-xs"
          )}
        >
          <div className="flex items-center gap-2.5">
            <MobileMenu
              triggerClassName={cn(
                "flex size-10 items-center justify-center rounded-lg transition-[background-color,scale] duration-200 active:scale-95",
                isHeroTransparent ? "text-white hover:bg-white/15" : "text-muted-foreground hover:bg-secondary"
              )}
              iconClassName="size-6"
            >
              <SidebarBody nav={desktopNav} unreadCount={unreadCount} />
            </MobileMenu>

            <Link to="/" className="flex items-center gap-2 transition-opacity active:opacity-80">
              <span
                className={cn(
                  "grid shrink-0 place-items-center transition-all duration-300",
                  isHeroTransparent ? "size-9 rounded-xl bg-white/95 p-1 shadow-[0_4px_12px_-4px_rgb(0_0_0/0.35)]" : "size-9"
                )}
              >
                <img src="/logo.png" alt="Dream Pocket" className="size-full object-contain" />
              </span>
              <span
                className={cn(
                  "text-[17px] font-bold tracking-tight leading-none transition-colors",
                  isHeroTransparent
                    ? "text-white drop-shadow-sm"
                    : "text-emerald-600 dark:text-emerald-400"
                )}
              >
                Dream Pocket
              </span>
            </Link>
          </div>
          
          {isProfilePage ? (
            <button
              type="button"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              className="flex size-10 items-center justify-center rounded-full text-foreground/80 hover:bg-secondary transition-colors active:scale-95"
              aria-label={t("Toggle dark/light mode")}
            >
              {theme === "dark" ? <Sun className="size-5" /> : <Moon className="size-5" />}
            </button>
          ) : (
            <div className="flex items-center gap-2.5">
              <Link
                to="/notifications"
                data-tour="bell"
                className={cn(
                  "relative p-2 rounded-full transition-colors",
                  isHeroTransparent
                    ? "text-white hover:bg-white/15"
                    : "text-foreground/80 hover:bg-secondary/60"
                )}
                aria-label={t("Notifications")}
              >
                <Bell className="size-5 stroke-[2]" />
                {unreadCount > 0 && (
                  <span key={unreadCount} className="pop-in absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#ff3b30] px-1 text-[10px] font-semibold leading-none text-white ring-2 ring-white/90 dark:ring-black/60">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </Link>
              <Link
                to="/profile"
                className={cn(
                  "flex items-center justify-center rounded-full transition-transform active:scale-95 ring-2",
                  isHeroTransparent
                    ? "ring-white/40 hover:ring-white/70"
                    : "ring-primary/20 hover:ring-primary/40"
                )}
                aria-label={t("Profile")}
              >
                <Avatar photoURL={profile?.photoURL} name={profile?.username || t("User")} size={36} />
              </Link>
            </div>
          )}
        </header>
      )}

      {!isHomePage && !isBudgetPage && !isSettingsPage && !isEditProfilePage && !isReportsPage && !isFamilyChat && !isNotificationsPage && (
        <header className="frosted sticky top-0 z-40 flex h-[60px] items-center justify-between border-b border-black/[0.06] px-4 dark:border-white/[0.08] md:hidden">
          <div className="flex items-center gap-2.5">
            <MobileMenu
              triggerClassName="grid size-10 place-items-center rounded-full text-foreground transition-[background-color,scale] duration-200 hover:bg-secondary active:scale-90"
              iconClassName="size-5"
            >
              <SidebarBody nav={desktopNav} unreadCount={unreadCount} />
            </MobileMenu>

            <Link to="/" className="group flex items-center gap-2 transition-opacity active:opacity-80">
              <span className="grid size-8 place-items-center rounded-[10px] bg-white p-1 shadow-[var(--shadow-card)] transition-transform duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:rotate-[-8deg]">
                <img src="/logo.png" alt="Dream Pocket" className="size-full object-contain" />
              </span>
              <span className="font-display text-[17px] font-semibold leading-none tracking-tight">
                Dream<span className="text-primary">Pocket</span>
              </span>
            </Link>
          </div>

          {isProfilePage ? (
            <button
              type="button"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              className="grid size-10 place-items-center rounded-full text-foreground transition-[background-color,scale] duration-300 hover:bg-secondary active:scale-90 [&>svg]:transition-transform [&>svg]:duration-500 hover:[&>svg]:rotate-[30deg]"
              aria-label={t("Toggle dark/light mode")}
            >
              {theme === "dark" ? <Sun className="size-5" /> : <Moon className="size-5" />}
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                to="/notifications"
                className="group relative grid size-10 place-items-center rounded-full text-foreground transition-[background-color,scale] duration-200 hover:bg-secondary active:scale-90"
                aria-label={t("Notifications")}
              >
                <Bell className="size-5 origin-top transition-transform duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:rotate-[14deg]" />
                {unreadCount > 0 && (
                  <span key={unreadCount} className="pop-in absolute -right-0.5 -top-0.5 grid min-w-[18px] h-[18px] place-items-center rounded-full bg-[#ff3b30] px-1 text-[10px] font-semibold text-white ring-2 ring-background">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </Link>
              <Link
                to="/profile"
                className="rounded-full transition-[scale] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] hover:scale-105 active:scale-95"
                aria-label={t("Profile")}
              >
                <Avatar photoURL={profile?.photoURL} name={profile?.username || t("User")} size={34} />
              </Link>
            </div>
          )}
        </header>
      )}

      {/* Desktop: sidebar (owner mockup) */}
      <aside style={{ scrollbarWidth: "none" }} className="fixed inset-y-0 left-0 z-50 hidden w-[248px] flex-col overflow-y-auto no-scrollbar [&::-webkit-scrollbar]:hidden border-r border-black/[0.05] bg-white/85 px-4 pb-5 pt-7 font-[Poppins,ui-sans-serif,system-ui,sans-serif] backdrop-blur-xl dark:border-white/[0.08] dark:bg-card/85 md:flex">
        <Link to="/" className="mb-9 flex items-center gap-3 px-3">
          <span className="grid size-10 place-items-center rounded-xl bg-white p-1.5 shadow-[0_4px_14px_-4px_rgb(60_60_140/0.35)] ring-1 ring-black/5">
            <img src="/logo.png" alt={t("DreamPocket Logo")} className="size-full object-contain" />
          </span>
          <span className="text-[17px] font-semibold tracking-tight">Dream Pocket</span>
        </Link>

        <nav className="flex flex-col gap-1.5">
          {[
            { to: "/", label: t("Overview"), icon: LayoutDashboard },
            { to: "/expenses", label: t("Transactions"), icon: ArrowLeftRight },
            { to: "/budget", label: t("Budgets"), icon: Layers },
            { to: "/reports", label: t("Reports"), icon: BarChart3 },
            { to: "/family-budget", label: t("Family"), icon: Users },
            { to: "/settings", label: t("Settings"), icon: SettingsIcon },
          ].map((item) => (
            <Link
              key={item.to}
              to={item.to}
              data-tour={item.to === "/budget" ? "budget" : item.to === "/family-budget" ? "family" : undefined}
              activeOptions={{ exact: item.to === "/" }}
              className="group flex items-center gap-3.5 rounded-2xl px-4 py-3 text-[15px] font-medium text-foreground/80 transition-colors duration-200 hover:bg-black/[0.035] hover:text-foreground data-[status=active]:bg-gradient-to-r data-[status=active]:from-[#e7e4fd] data-[status=active]:to-[#eef0fe] data-[status=active]:font-semibold data-[status=active]:text-[#2e2a6e] dark:hover:bg-white/[0.06] dark:data-[status=active]:from-[#2e2a55] dark:data-[status=active]:to-[#23233d] dark:data-[status=active]:text-[#d6d2ff]"
            >
              <item.icon className="size-[20px] transition-transform duration-300 group-hover:scale-110" />
              {item.label}
            </Link>
          ))}
        </nav>

        <Link
          to="/budget"
          className="group relative mt-auto block h-[250px] shrink-0 drop-shadow-[0_14px_22px_rgb(60_50_130/0.16)]"
        >
          {/* Wave-topped card shape */}
          <svg width="0" height="0" className="absolute" aria-hidden>
            <defs>
              <clipPath id="dpPromoClip" clipPathUnits="objectBoundingBox">
                <path d="M0,0.27 C0,0.21 0.04,0.175 0.11,0.18 C0.3,0.2 0.42,0.12 0.6,0.07 C0.74,0.03 0.86,0.02 0.93,0.03 C0.975,0.04 1,0.07 1,0.12 L1,0.91 C1,0.965 0.965,1 0.915,1 L0.085,1 C0.035,1 0,0.965 0,0.91 Z" />
              </clipPath>
            </defs>
          </svg>
          <div className="absolute inset-0 overflow-hidden bg-gradient-to-b from-[#fdfcff] via-[#f3f1fb] to-[#e9e7f7] [clip-path:url(#dpPromoClip)] dark:from-[#2a2638] dark:via-[#242233] dark:to-[#1d1c2a]">
            <img
              src="/hero-mountains.jpg"
              alt=""
              aria-hidden
              className="absolute inset-x-0 bottom-0 h-[52%] w-full object-cover object-[78%_72%] [mask-image:linear-gradient(to_top,black_50%,transparent)] transition-transform duration-700 group-hover:scale-105"
            />
          </div>
          <p className="absolute left-5 right-5 top-[34%] z-10 whitespace-pre-line break-words text-[19px] font-semibold leading-[1.22] tracking-tight text-[#1d1d1f] dark:text-white">
            {t("Plan Today\nFor a Better\nTomorrow.")}
          </p>
          <span className="absolute bottom-4 right-4 z-10 grid size-10 place-items-center rounded-full bg-white text-[#1d1d1f] shadow-[0_6px_16px_-6px_rgb(0_0_0/0.4)] transition-transform duration-300 group-hover:translate-x-0.5">
            <ChevronRight className="size-5" />
          </span>
        </Link>
      </aside>

      {/* Desktop: utilities on pages other than Overview (Overview has them in its hero) */}
      {!isHomePage && !isFamilyChat && !isNotificationsPage && (
        <div className="fixed right-8 top-5 z-50 hidden items-center gap-2 rounded-full bg-white/80 p-1.5 shadow-[0_8px_24px_-12px_rgb(0_0_0/0.3)] ring-1 ring-black/5 backdrop-blur-xl dark:bg-card/80 dark:ring-white/10 md:flex">
          <Link to="/notifications" className="relative grid size-9 place-items-center rounded-full text-foreground/80 transition-colors hover:bg-black/[0.05]" aria-label={t("Notifications")}>
            <Bell className="size-[18px]" />
            {unreadCount > 0 && (
              <span key={unreadCount} className="pop-in absolute right-0.5 top-0.5 grid h-[15px] min-w-[15px] place-items-center rounded-full bg-[#ff3b30] px-0.5 text-[9px] font-semibold text-white">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            className="grid size-9 place-items-center rounded-full text-foreground/80 transition-colors hover:bg-black/[0.05]"
            aria-label={t("Toggle dark/light mode")}
          >
            {theme === "dark" ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
          </button>
          <Link to="/profile" className="rounded-full transition-opacity hover:opacity-80" aria-label={t("Profile")}>
            <Avatar photoURL={profile?.photoURL} name={profile?.username || t("User")} size={34} />
          </Link>
        </div>
      )}

      {/* Main Content Area */}
      <main
        className={cn(
          "page-enter mx-auto w-full max-w-6xl pb-32 sm:px-6 md:max-w-[1120px] md:pb-24 md:pt-8",
          isHomePage
            ? "px-4 pt-0 md:max-w-none md:px-0 md:pt-0 md:pb-0"
            : isBudgetPage
            ? "px-4 pt-2 md:pt-8"
            : isReportsPage
            ? "px-0 pt-0 pb-28 md:px-6 md:pt-8"
            : isFamilyChat
            ? "px-0 pt-0 pb-0 md:pt-0 md:pb-0"
            : isNotificationsPage
            ? "px-4 pt-0 md:pt-6"
            : "px-4 pt-4 md:pt-8"
        )}
      >
        {children}
      </main>

      {/* Dream AI floating assistant (home only, sits above the dock's add button) */}
      {isHomePage && <DreamAI />}

      {/* First-run guided tour (once per user), ends with notifications + App Lock */}
      {isHomePage && <WelcomeTour uid={user.uid} />}

      {/* Mobile bottom nav — ink dock with centre add button */}
      {!hideBottomNav && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-50 px-4 pb-[max(env(safe-area-inset-bottom),12px)] md:hidden">
          <div className={cn("mx-auto flex max-w-md items-center gap-3", navIntro && "slide-up-nav")}>
          <nav className="frosted pointer-events-auto relative flex h-[62px] flex-1 items-center justify-around rounded-full px-1.5 shadow-[0_8px_30px_-6px_rgb(0_0_0/0.18)] ring-1 ring-black/[0.06] dark:ring-white/[0.1]">
            {NAV.filter((n) => !("mobileOnly" in n && n.mobileOnly)).slice(0, 2).map((item) => (
              <DockLink key={item.to} to={item.to} label={t(item.label)} icon={item.icon} />
            ))}

            {NAV.filter((n) => !("mobileOnly" in n && n.mobileOnly)).slice(2).map((item) => (
              <DockLink key={item.to} to={item.to} label={t(item.label)} icon={item.icon} />
            ))}
          </nav>

            <Link
              to="/add-expense"
              data-tour="add"
              aria-label={t("Add expense")}
              className="group pointer-events-auto grid size-[62px] shrink-0 place-items-center rounded-full bg-primary text-white shadow-[0_8px_24px_-6px_rgb(10_138_95/0.55)] transition-[scale] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] hover:scale-105 active:scale-90"
            >
              <Plus className="size-7 stroke-[2.4] transition-transform duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:rotate-90 group-active:rotate-90" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

function DockLink({ to, label, icon: Icon }: { to: string; label: string; icon: typeof Bell }) {
  return (
    <Link
      to={to}
      data-tour={to === "/budget" ? "budget" : to === "/family-budget" ? "family" : undefined}
      activeOptions={{ exact: to === "/" }}
      className="dock-item group flex w-[64px] flex-col items-center justify-center gap-0.5 rounded-full py-1.5 text-[10.5px] font-medium text-muted-foreground transition-colors duration-300 data-[status=active]:text-primary"
    >
      <span className="dock-icon grid h-7 w-12 place-items-center rounded-full transition-[background-color,scale] duration-300 group-active:scale-90">
        <Icon className="size-[22px]" />
      </span>
      <span className="max-w-full truncate" title={label}>{label}</span>
    </Link>
  );
}

function SidebarBody({
  nav,
  unreadCount,
}: {
  nav: { to: string; label: string; icon: typeof Bell }[];
  unreadCount: number;
}) {
  return (
    <div className="relative flex h-full w-full flex-col px-5 py-7">

      <Link to="/" className="group mb-8 flex items-center gap-3 px-1">
        <span className="grid size-10 place-items-center rounded-xl bg-white p-1.5 shadow-[var(--shadow-card)] ring-1 ring-black/5 transition-transform duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:rotate-[-8deg] group-hover:scale-110">
          <img src="/logo.png" alt={t("DreamPocket Logo")} className="size-full object-contain" />
        </span>
        <span className="font-display text-xl font-semibold tracking-tight">
          Dream<span className="text-primary">Pocket</span>
        </span>
      </Link>

      <div className="mb-6 rounded-2xl bg-secondary/70 px-4 py-3.5">
        <p className="text-sm font-semibold">{t("Track Today")}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{t("Build a Better Tomorrow")}</p>
      </div>

      <nav className="stagger flex flex-1 flex-col gap-1">
        {nav.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            activeOptions={{ exact: item.to === "/" }}
            className="ink-link flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[14px] font-medium text-foreground/80 hover:bg-black/[0.04] hover:text-foreground data-[status=active]:bg-primary/10 data-[status=active]:text-primary data-[status=active]:font-semibold dark:hover:bg-white/[0.06]"
          >
            <item.icon className="size-5" />
            {item.label}
          </Link>
        ))}

        <Link
          to="/notifications"
          className="ink-link group mt-auto flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[14px] font-medium text-foreground/80 hover:bg-black/[0.04] hover:text-foreground data-[status=active]:bg-primary/10 data-[status=active]:text-primary dark:hover:bg-white/[0.06]"
        >
          <div className="relative">
            <Bell className="size-5" />
            {unreadCount > 0 && (
              <span key={unreadCount} className="pop-in absolute -right-1.5 -top-1.5 flex size-4 items-center justify-center rounded-full bg-[#ff3b30] text-[9px] font-semibold text-white ring-2 ring-card">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </div>
          {t("Notifications")}
        </Link>
      </nav>
    </div>
  );
}

export function Avatar({
  photoURL,
  name,
  size = 40,
}: {
  photoURL?: string | null | undefined;
  name: string;
  size?: number;
}) {
  const [imgError, setImgError] = useState(false);

  if (photoURL && !imgError) {
    return (
      <img
        src={photoURL}
        alt={name}
        width={size}
        height={size}
        onError={() => setImgError(true)}
        referrerPolicy="no-referrer"
        className="rounded-full border-2 border-background object-cover shadow-sm"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      className="flex items-center justify-center rounded-full bg-primary/10 font-bold text-primary border-2 border-background shadow-sm"
      style={{ width: size, height: size, fontSize: size / 2.5 }}
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

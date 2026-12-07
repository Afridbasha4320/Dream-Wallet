import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation } from "@tanstack/react-query";
import {
  LogOut,
  User,
  Mail,
  Calendar,
  Shield,
  Edit2,
  Check,
  ChevronRight,
  Settings as SettingsIcon,
  ArrowLeft,
  Camera,
  Loader2,
  BarChart3,
  Layers,
  CreditCard,
  Bell,
  Cloud,
  HelpCircle,
  ArrowUp,
  Target,
  Coins,
  Crown,
  Pencil,
} from "lucide-react";
import { useState, useRef } from "react";
import { LogoutConfirm } from "@/components/LogoutConfirm";
import { toast } from "sonner";

import { useAuth } from "@/lib/auth";
import { updateUserDoc, fetchExpenses, fetchIncomes } from "@/lib/data";
import {
  currentMonthKey,
  formatINR,
  inMonth,
  sumAmount,
} from "@/lib/expense-utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AppShell, Avatar } from "@/components/AppShell";
import { ImageCropperDialog } from "@/components/ImageCropper";
import { updateProfile } from "firebase/auth";
import { uploadToCloudinary } from "@/lib/cloudinary";
import { t, formatDate } from "@/lib/i18n";

export const Route = createFileRoute("/profile")({
  component: ProfileRoute,
});

function ProfileRoute() {
  const { user, profile, refreshProfile } = useAuth();
  const navigate = useNavigate();

  const [showLogout, setShowLogout] = useState(false);

  const [isEditingName, setIsEditingName] = useState(false);
  const [editName, setEditName] = useState("");

  const startEditing = () => {
    setEditName(profile?.username || "");
    setIsEditingName(true);
  };

  const updateNameMutation = useMutation({
    mutationFn: async (newName: string) => {
      if (!user) throw new Error(t("Not authenticated"));
      await updateUserDoc(user.uid, { username: newName });
    },
    onSuccess: () => {
      toast.success(t("Profile name updated!"));
      setIsEditingName(false);
      refreshProfile();
    },
    onError: (err: any) => {
      toast.error(err.message || t("Failed to update name"));
    },
  });

  const saveName = () => {
    if (!editName.trim()) return;
    if (editName === profile?.username) {
      setIsEditingName(false);
      return;
    }
    updateNameMutation.mutate(editName.trim());
  };

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [remindersEnabled, setRemindersEnabled] = useState(true);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = () => {
        setSelectedImage(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
    e.target.value = "";
  };

  const uploadProfilePicture = async (blob: Blob) => {
    if (!user) return;
    try {
      setIsUploading(true);
      setSelectedImage(null);

      const file = new File([blob], `avatar_${user.uid}_${Date.now()}.jpg`, { type: "image/jpeg" });
      const { url } = await uploadToCloudinary(file);

      await updateProfile(user, { photoURL: url });
      await updateUserDoc(user.uid, { photoURL: url });
      await refreshProfile();

      toast.success(t("Profile picture updated!"));
    } catch (err: any) {
      console.error("Profile picture upload error:", err);
      toast.error(err?.message || t("Failed to upload picture. Please try again."));
    } finally {
      setIsUploading(false);
    }
  };

  // Fetch income and expenses for summary
  const monthKey = currentMonthKey();

  const { data: expenses = [] } = useQuery({
    queryKey: ["expenses", user?.uid],
    queryFn: () => fetchExpenses(user!.uid),
    enabled: !!user,
  });

  const { data: incomes = [] } = useQuery({
    queryKey: ["incomes", user?.uid],
    queryFn: () => fetchIncomes(user!.uid),
    enabled: !!user,
  });

  const monthExpenses = expenses.filter((e) => inMonth(e, monthKey) && !e.isBudgetExpense);
  const currentIncome = incomes.find((i) => i.month === monthKey)?.amount || 0;
  const totalExpenses = sumAmount(monthExpenses);

  const hasData = expenses.length > 0 || incomes.length > 0;
  // Always show the user's real figures (no sample numbers for new accounts)
  const incomeAmount = currentIncome;
  const expenseAmount = totalExpenses;
  const savingsAmount = currentIncome - totalExpenses;

  if (!profile) return null;

  const joinDate = (profile as any).createdAt
    ? new Date((profile as any).createdAt.seconds * 1000)
    : new Date();

  // Menu items with professional green theme (no backgrounds)
  const menuItems = [
    {
      icon: BarChart3,
      title: t("My Reports"),
      subtitle: t("View and download your monthly financial reports"),
      onClick: () => navigate({ to: "/reports" }),
      trailing: <ChevronRight className="size-[17px] text-muted-foreground/45 transition-[translate] duration-200 group-hover:translate-x-0.5" />,
    },
    {
      icon: CreditCard,
      title: t("Accounts"),
      subtitle: t("Manage cash, bank, UPI and card accounts"),
      onClick: () => navigate({ to: "/settings", search: { view: "account" } }),
      trailing: <ChevronRight className="size-[17px] text-muted-foreground/45 transition-[translate] duration-200 group-hover:translate-x-0.5" />,
    },
    {
      icon: Cloud,
      title: t("Backup & Sync"),
      subtitle: t("Keep your data safe and in sync"),
      onClick: () => {},
      trailing: (
        <div className="flex items-center gap-1.5">
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-[12px] font-medium text-primary">
            <Check className="pop-in size-3 stroke-[3]" />
            {t("Synced")}
          </span>
          <ChevronRight className="size-[17px] shrink-0 text-muted-foreground/45 transition-[translate] duration-200 group-hover:translate-x-0.5" />
        </div>
      ),
    },
    {
      icon: SettingsIcon,
      title: t("App Settings"),
      subtitle: t("Currency, theme, notifications and more"),
      onClick: () => navigate({ to: "/settings" }),
      trailing: <ChevronRight className="size-[17px] text-muted-foreground/45 transition-[translate] duration-200 group-hover:translate-x-0.5" />,
    },
    {
      icon: HelpCircle,
      title: t("Help & Support"),
      subtitle: t("FAQs and contact support"),
      onClick: () => navigate({ to: "/settings", search: { view: "help" } }),
      trailing: <ChevronRight className="size-[17px] text-muted-foreground/45 transition-[translate] duration-200 group-hover:translate-x-0.5" />,
    },
  ];

  return (
    <AppShell>
      {/* ============================================================ */}
      {/* MOBILE PROFILE — Apple ID style                              */}
      {/* ============================================================ */}
      <div className="stagger space-y-6 pb-24 md:hidden">
        {/* Identity header — centred avatar + name */}
        <section className="relative flex flex-col items-center px-4 pt-2 text-center">
          <svg
            className="hidden"
            viewBox="0 0 200 80"
            fill="none"
          >
            <defs>
              <linearGradient id="profileWave" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#34d399" stopOpacity="0.4" />
                <stop offset="100%" stopColor="#043d2e" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d="M 0 60 Q 60 40 100 55 T 200 20 L 200 80 L 0 80 Z" fill="url(#profileWave)" />
            <path
              d="M 0 60 Q 60 40 100 55 T 200 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>

          {/* Edit Profile Button */}
          <button
            type="button"
            onClick={() => navigate({ to: "/edit-profile" })}
            className="group absolute right-4 top-0 grid size-10 cursor-pointer place-items-center rounded-full bg-secondary text-foreground transition-[background-color,scale] duration-200 hover:bg-secondary/80 active:scale-90"
            aria-label={t("Edit Profile")}
          >
            <Pencil className="size-[17px] stroke-[2.1]" />
          </button>

          {/* Avatar with camera badge */}
          <div
            className="group pop-in relative cursor-pointer"
            onClick={() => fileInputRef.current?.click()}
          >
            <input
              type="file"
              accept="image/*"
              className="hidden"
              ref={fileInputRef}
              onChange={handleFileChange}
            />
            {isUploading ? (
              <div className="grid size-[92px] place-items-center rounded-full bg-secondary">
                <Loader2 className="size-6 animate-spin text-muted-foreground" />
              </div>
            ) : (
              <>
                <div className="relative size-[92px] overflow-hidden rounded-full shadow-[0_8px_24px_-10px_rgb(0_0_0/0.3)] transition-[scale] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:scale-[1.03] group-active:scale-95 [&>*]:!border-0">
                  <Avatar photoURL={profile.photoURL} name={profile.username || t("User")} size={92} />
                </div>
                <div className="absolute -bottom-0.5 -right-0.5 grid size-8 place-items-center rounded-full bg-card text-foreground shadow-[0_2px_8px_rgb(0_0_0/0.15)] ring-1 ring-black/5 transition-[scale] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:scale-110 group-active:scale-90 dark:ring-white/10">
                  <Camera className="size-4 stroke-[2]" />
                </div>
              </>
            )}
          </div>

          {/* Name / Email / Premium Badge */}
          <div className="slide-down mt-4 min-w-0 max-w-full">
            <h2 className="truncate font-display text-[26px] font-semibold leading-tight tracking-tight text-foreground">
              {profile.username}
            </h2>
            <p className="mt-0.5 truncate text-[15px] text-muted-foreground">
              {profile.email}
            </p>
            <div className="mt-2.5 inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#ff9500]/12 px-2.5 py-1">
              <Crown className="size-3 shrink-0 fill-[#ff9500] stroke-[#ff9500]" />
              <span className="whitespace-nowrap text-[12px] font-medium text-[#b35c00] dark:text-[#ffb340]">
                {t("Premium User")}
              </span>
            </div>
          </div>
        </section>

        {/* Stats strip — Apple Card style tiles */}
        <div className="stagger grid grid-cols-3 gap-2.5">
          {/* Total Income */}
          <div className="min-w-0 rounded-[18px] bg-card p-3.5 shadow-[var(--shadow-card)]">
            <div className="flex items-center gap-1.5 text-primary">
              <Target className="size-3.5 stroke-[2.4]" />
              <span aria-hidden className="h-1 w-5 rounded-full bg-primary" />
            </div>
            <span key={`inc-${incomeAmount}`} className="value-pop num mt-2.5 block max-w-full origin-left truncate text-[16px] font-semibold tracking-tight text-foreground">
              {formatINR(incomeAmount, true)}
            </span>
            <span className="mt-0.5 block text-[11.5px] leading-tight text-muted-foreground">{t("Total Income")}</span>
          </div>

          {/* Total Expenses */}
          <div className="min-w-0 rounded-[18px] bg-card p-3.5 shadow-[var(--shadow-card)]">
            <div className="flex items-center gap-1.5 text-[#ff3b30]">
              <ArrowUp className="size-3.5 stroke-[2.6]" />
              <span aria-hidden className="h-1 w-5 rounded-full bg-[#ff3b30]" />
            </div>
            <span key={`exp-${expenseAmount}`} className="value-pop num mt-2.5 block max-w-full origin-left truncate text-[16px] font-semibold tracking-tight text-foreground">
              {formatINR(expenseAmount, true)}
            </span>
            <span className="mt-0.5 block text-[11.5px] leading-tight text-muted-foreground">{t("Total Expenses")}</span>
          </div>

          {/* Net Savings */}
          <div className="min-w-0 rounded-[18px] bg-card p-3.5 shadow-[var(--shadow-card)]">
            <div className="flex items-center gap-1.5 text-[#0a84ff]">
              <Coins className="size-3.5 stroke-[2.2]" />
              <span aria-hidden className="h-1 w-5 rounded-full bg-[#0a84ff]" />
            </div>
            <span key={`sav-${savingsAmount}`} className="value-pop num mt-2.5 block max-w-full origin-left truncate text-[16px] font-semibold tracking-tight text-foreground">
              {formatINR(savingsAmount, true)}
            </span>
            <span className="mt-0.5 block text-[11.5px] leading-tight text-muted-foreground">{t("Net Savings")}</span>
          </div>
        </div>

        {/* Grouped menu */}
        <section className="stagger group-list">
          {menuItems.map((item, idx) => {
            const Icon = item.icon;
            return (
              <div
                key={idx}
                onClick={item.onClick}
                className="group relative flex min-h-[56px] cursor-pointer items-center justify-between px-4 py-2.5 shadow-none transition-[background-color] duration-150 after:pointer-events-none after:absolute after:bottom-0 after:start-[60px] after:end-0 after:h-px after:bg-border last:after:hidden hover:bg-muted/70 active:bg-secondary/80"
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <div
                    className={`grid size-[30px] shrink-0 place-items-center rounded-[8px] text-white ${
                      ["bg-[#5e5ce6]", "bg-[#34c759]", "bg-[#0a84ff]", "bg-[#8e8e93]", "bg-[#ff9500]"][idx] || "bg-primary"
                    }`}
                  >
                    <Icon className="size-[17px] stroke-[2.1]" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[16px] font-normal tracking-[-0.012em] text-foreground">{item.title}</p>
                    <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">{item.subtitle}</p>
                  </div>
                </div>
                <div className="ml-3 shrink-0">{item.trailing}</div>
              </div>
            );
          })}
        </section>

        <LogoutConfirm open={showLogout} onOpenChange={setShowLogout} />

        {/* Logout */}
        <section className="group-list">
          <button
            type="button"
            onClick={() => setShowLogout(true)}
            className="group flex min-h-[56px] w-full cursor-pointer items-center justify-between px-4 py-2.5 text-left transition-[background-color] duration-150 hover:bg-muted/70 active:bg-secondary/80 focus-visible:outline-2 focus-visible:outline-primary"
          >
            <div className="flex min-w-0 items-center gap-3.5">
              <div className="grid size-[30px] shrink-0 place-items-center rounded-[8px] bg-[#ff3b30] text-white">
                <LogOut className="size-[17px] stroke-[2.1]" />
              </div>
              <div className="min-w-0">
                <p className="text-[16px] font-normal text-destructive">{t("Logout")}</p>
                <p className="mt-0.5 text-[12.5px] text-muted-foreground">{t("Sign out from your account")}</p>
              </div>
            </div>
            <ChevronRight className="ml-3 size-[17px] shrink-0 text-muted-foreground/45 transition-[translate] duration-200 group-hover:translate-x-0.5" strokeWidth={2.4} />
          </button>
        </section>
      </div>

      {/* ============================================================ */}
      {/* DESKTOP PROFILE — Apple ID (account.apple.com) layout         */}
      {/* ============================================================ */}
      <div className="relative mx-auto hidden min-h-screen max-w-[1100px] pb-24 md:block">
        <div className="relative">
          {/* Header */}
          <div className="md-reveal mb-12 pt-4">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => window.history.back()}
              className="group grid size-10 place-items-center rounded-full bg-secondary text-foreground shadow-none transition-[background-color,scale] duration-200 hover:bg-secondary/80 active:scale-90"
            >
              <ArrowLeft className="size-[19px] transition-[translate] duration-200 group-hover:-translate-x-0.5" strokeWidth={2.3} />
            </Button>
            <p aria-hidden className="mt-8 flex items-center gap-1.5 text-[17px] font-semibold text-foreground">
              <User className="size-[18px]" strokeWidth={2.2} /> {t("Account")}
            </p>
            <h1 className="md-headline-reveal mt-2 font-display text-[48px] font-semibold leading-[1.07] tracking-[-0.025em] text-foreground lg:text-[56px]">{t("Profile")}</h1>
          </div>

          <div className="grid grid-cols-[minmax(0,300px)_minmax(0,1fr)] items-start gap-10 lg:gap-14">
            {/* Sidebar — identity (Apple ID style) */}
            <aside className="md-reveal sticky top-36 flex flex-col items-center text-center">
              <div
                className="group relative mb-6 cursor-pointer"
                onClick={() => fileInputRef.current?.click()}
              >
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  ref={fileInputRef}
                  onChange={handleFileChange}
                />

                {isUploading ? (
                  <div className="relative grid size-[148px] place-items-center rounded-full bg-secondary">
                    <Loader2 className="size-7 animate-spin text-muted-foreground" />
                  </div>
                ) : (
                  <>
                    <div className="relative overflow-hidden rounded-full shadow-[4px_12px_40px_6px_rgb(0_0_0/0.09)] transition-[scale] duration-500 group-hover:scale-[1.03] group-active:scale-95 [&>*]:!border-0">
                      <Avatar photoURL={profile.photoURL} name={profile.username || t("User")} size={148} />
                    </div>
                    <div className="absolute bottom-1.5 right-1.5 grid size-10 place-items-center rounded-full bg-[#1d1d1f] text-white shadow-[0_4px_12px_rgb(0_0_0/0.2)] transition-[scale] duration-300 group-hover:scale-110 group-active:scale-90 dark:bg-white dark:text-black">
                      <Camera className="size-[18px]" strokeWidth={2} />
                    </div>
                  </>
                )}
              </div>

              <h2 className="font-display text-[28px] font-semibold leading-tight tracking-[-0.02em] text-foreground">
                {profile.username}
              </h2>
              <p className="mt-1 text-[17px] text-muted-foreground">
                {profile.email}
              </p>

              {/* Settings Row */}
              <div
                className="group mt-8 flex w-full cursor-pointer items-center gap-3 rounded-full bg-[#1d1d1f] px-[22px] py-[11px] text-white transition-[background-color,scale] duration-300 hover:bg-[#1d1d1f]/85 active:scale-[0.98] dark:bg-white dark:text-black"
                onClick={() => navigate({ to: "/settings" })}
              >
                <SettingsIcon className="size-[18px] shrink-0" strokeWidth={2.1} />
                <div className="min-w-0 flex-1 text-left">
                  <p className="text-[17px] font-normal">{t("Settings")}</p>
                </div>
                <ChevronRight className="size-[17px] shrink-0 opacity-70 transition-[translate] duration-200 group-hover:translate-x-0.5" strokeWidth={2.4} />
              </div>
            </aside>

            {/* Info tiles — Apple bento */}
            <div className="stagger grid grid-cols-1 gap-5 lg:grid-cols-2">
              {/* Name Row */}
              <div className="group md-reveal relative flex min-h-[200px] flex-col justify-between rounded-[28px] bg-card p-10 transition-[scale,box-shadow] duration-500 hover:scale-[1.015] hover:shadow-[4px_12px_40px_6px_rgb(0_0_0/0.09)] lg:col-span-2">
                <div className="flex items-start justify-between gap-4">
                  <div className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-[#0a84ff] text-white">
                    <User className="size-[22px]" strokeWidth={2.1} />
                  </div>
                  {!isEditingName ? (
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={startEditing}
                      className="h-auto w-auto shrink-0 rounded-full bg-primary px-[22px] py-[11px] text-[17px] font-normal text-primary-foreground shadow-none transition-[background-color,scale] duration-200 hover:bg-primary/90 hover:text-primary-foreground active:scale-95"
                    >
                      <Edit2 className="size-4" strokeWidth={2} />
                    </Button>
                  ) : (
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={saveName}
                      className="pop-in h-auto w-auto shrink-0 rounded-full bg-primary px-[22px] py-[11px] text-primary-foreground shadow-none transition-[background-color,scale] duration-200 hover:bg-primary/90 hover:text-primary-foreground active:scale-95"
                    >
                      <Check className="size-[18px]" strokeWidth={2.6} />
                    </Button>
                  )}
                </div>
                <div className="mt-8 min-w-0">
                  <p className="text-[17px] text-muted-foreground">{t("Name")}</p>
                  {isEditingName ? (
                    <Input
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="mt-1 h-auto w-full rounded-none border-0 border-b-2 border-primary bg-transparent p-0 pb-1 font-display text-[40px] font-semibold tracking-[-0.025em] text-foreground shadow-none placeholder:text-muted-foreground/50 focus-visible:ring-0 md:text-[40px]"
                      placeholder={t("Enter full name")}
                      autoFocus
                      onBlur={saveName}
                      onKeyDown={(e) => e.key === "Enter" && saveName()}
                    />
                  ) : (
                    <p className="mt-1 truncate font-display text-[40px] font-semibold leading-tight tracking-[-0.025em] text-foreground">{profile.username}</p>
                  )}
                </div>
              </div>

              {/* Email Row */}
              <div className="group md-reveal relative flex min-h-[200px] flex-col justify-between rounded-[28px] bg-card p-10 transition-[scale,box-shadow] duration-500 hover:scale-[1.015] hover:shadow-[4px_12px_40px_6px_rgb(0_0_0/0.09)]">
                <div className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-[#34c759] text-white">
                  <Mail className="size-[22px]" strokeWidth={2.1} />
                </div>
                <div className="mt-8 min-w-0">
                  <p className="text-[17px] text-muted-foreground">{t("Email")}</p>
                  <p className="mt-1 truncate font-display text-[24px] font-semibold tracking-[-0.02em] text-foreground">{profile.email}</p>
                </div>
                <ChevronRight className="hidden" strokeWidth={2.4} />
              </div>

              {/* Member Since Row */}
              <div className="group md-reveal relative flex min-h-[200px] flex-col justify-between rounded-[28px] bg-card p-10 transition-[scale,box-shadow] duration-500 hover:scale-[1.015] hover:shadow-[4px_12px_40px_6px_rgb(0_0_0/0.09)]">
                <div className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-[#ff9500] text-white">
                  <Calendar className="size-[22px]" strokeWidth={2.1} />
                </div>
                <div className="mt-8 min-w-0">
                  <p className="text-[17px] text-muted-foreground">{t("Member Since")}</p>
                  <p className="mt-1 truncate font-display text-[24px] font-semibold tracking-[-0.02em] text-foreground">
                    {formatDate(joinDate, { month: "long", year: "numeric" })}
                  </p>
                </div>
                <ChevronRight className="hidden" strokeWidth={2.4} />
              </div>

              {/* Account Provider Row */}
              <div className="group md-reveal relative flex min-h-[200px] flex-col justify-between rounded-[28px] bg-card p-10 transition-[scale,box-shadow] duration-500 hover:scale-[1.015] hover:shadow-[4px_12px_40px_6px_rgb(0_0_0/0.09)] lg:col-span-2">
                <div className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-secondary text-foreground">
                  {profile.provider === "google.com" || profile.provider === "google" ? (
                    <GoogleLogo />
                  ) : (
                    <Shield className="size-[22px] text-foreground" strokeWidth={2.1} />
                  )}
                </div>
                <div className="mt-8 min-w-0">
                  <p className="text-[17px] text-muted-foreground">{t("Account Provider")}</p>
                  <p className="mt-1 truncate font-display text-[24px] font-semibold tracking-[-0.02em] text-foreground">
                    {profile.provider === "google.com" || profile.provider === "google" ? "Google" : t("Email")}
                  </p>
                </div>
                <ChevronRight className="hidden" strokeWidth={2.4} />
              </div>

              <div className="pb-8"></div>
            </div>
          </div>
        </div>
      </div>

      {/* Edit name dialog for mobile */}
      {isEditingName && (
        <div className="fade-in fixed inset-0 z-[60] flex items-end justify-center bg-black/40 px-4 pb-[max(env(safe-area-inset-bottom),16px)] sm:items-center md:hidden">
          <div className="w-full max-w-sm rounded-[28px] bg-card p-6 shadow-[0_24px_60px_-16px_rgb(0_0_0/0.3)] animate-in fade-in zoom-in-95 slide-in-from-bottom-4 duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]">
            <h3 className="mb-4 font-display text-[20px] font-semibold tracking-tight text-foreground">{t("Edit Name")}</h3>
            <Input
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="mb-5 h-12 rounded-xl border-0 bg-secondary/60 px-4 text-[16px] shadow-none focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-primary/15 focus-visible:shadow-[0_0_0_1px_var(--primary)] dark:bg-white/5"
              placeholder={t("Enter full name")}
              autoFocus
              onKeyDown={(e) => e.key === "Enter" && saveName()}
            />
            <div className="grid grid-cols-2 gap-2.5">
              <Button variant="outline" size="sm" onClick={() => setIsEditingName(false)} className="h-12 rounded-full border-0 bg-secondary text-[16px] font-medium text-foreground shadow-none hover:bg-secondary/80 hover:text-foreground">
                {t("Cancel")}
              </Button>
              <Button
                size="sm"
                onClick={saveName}
                className="h-12 rounded-full bg-primary text-[16px] font-semibold text-primary-foreground shadow-none transition-[background-color,scale] duration-200 hover:bg-primary/90 hover:shadow-none hover:brightness-100 active:scale-[0.97]"
                disabled={updateNameMutation.isPending}
              >
                {updateNameMutation.isPending ? t("Saving...") : t("Save")}
              </Button>
            </div>
          </div>
        </div>
      )}

      {selectedImage && (
        <ImageCropperDialog
          isOpen={!!selectedImage}
          onClose={() => setSelectedImage(null)}
          imageSrc={selectedImage}
          onCropComplete={uploadProfilePicture}
        />
      )}
    </AppShell>
  );
}

const GoogleLogo = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" xmlns="http://www.w3.org/2000/svg">
    <path
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      fill="#4285F4"
    />
    <path
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      fill="#34A853"
    />
    <path
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      fill="#FBBC05"
    />
    <path
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      fill="#EA4335"
    />
  </svg>
);

import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useRef, useEffect } from "react";
import {
  ArrowLeft,
  Camera,
  ChevronRight,
  Loader2,
  Check,
  Calendar as CalendarIcon,
  User as UserIcon,
  Phone as PhoneIcon,
  Mail as MailIcon,
  Sparkles,
  IndianRupee,
  Crown,
} from "lucide-react";
import { toast } from "sonner";
import { updateProfile } from "firebase/auth";

import { useAuth } from "@/lib/auth";
import { updateUserDoc, fetchUserDoc } from "@/lib/data";
import { uploadToCloudinary } from "@/lib/cloudinary";
import { ImageCropperDialog } from "@/components/ImageCropper";
import { Avatar } from "@/components/AppShell";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { t, tk } from "@/lib/i18n";

export const Route = createFileRoute("/edit-profile")({
  component: EditProfilePage,
});

function EditProfilePage() {
  const { user, profile, refreshProfile } = useAuth();
  const navigate = useNavigate();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  // Profile fields state
  const [name, setName] = useState(profile?.username || "");
  const [birthdate, setBirthdate] = useState("");
  const [gender, setGender] = useState("");
  const [phone, setPhone] = useState("");
  const [currency, setCurrency] = useState("INR (₹)");

  // Modals for editing
  const [isNameModalOpen, setIsNameModalOpen] = useState(false);
  const [isBirthdateModalOpen, setIsBirthdateModalOpen] = useState(false);
  const [isGenderModalOpen, setIsGenderModalOpen] = useState(false);
  const [isPhoneModalOpen, setIsPhoneModalOpen] = useState(false);

  // Load existing profile details from Firestore
  useEffect(() => {
    if (!user) return;
    (async () => {
      const data = await fetchUserDoc(user.uid);
      if (data) {
        if (data["birthdate"]) setBirthdate(data["birthdate"] as string);
        if (data["gender"]) setGender(data["gender"] as string);
        if (data["phone"]) setPhone(data["phone"] as string);
        if (data["currency"]) setCurrency(data["currency"] as string);
        if (data["username"]) setName(data["username"] as string);
      }
    })();
  }, [user]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 10 * 1024 * 1024) {
        toast.error(t("Image size must be under 10MB"));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        setSelectedImage(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleCropComplete = async (blob: Blob) => {
    if (!user) return;
    try {
      setIsUploading(true);
      setSelectedImage(null);

      const file = new File([blob], `avatar_${user.uid}_${Date.now()}.jpg`, { type: "image/jpeg" });
      const { url } = await uploadToCloudinary(file);

      await updateProfile(user, { photoURL: url });
      await updateUserDoc(user.uid, { photoURL: url });
      await refreshProfile();

      toast.success(t("Profile photo updated!"));
    } catch (err: any) {
      console.error("Profile picture upload error:", err);
      toast.error(err?.message || t("Failed to upload photo. Please try again."));
    } finally {
      setIsUploading(false);
    }
  };

  const saveField = async (updates: Record<string, any>, successMsg: string) => {
    if (!user) return;
    try {
      await updateUserDoc(user.uid, updates);
      if (updates["username"]) {
        await updateProfile(user, { displayName: updates["username"] });
      }
      await refreshProfile();
      toast.success(successMsg);
    } catch (err: any) {
      toast.error(err?.message || t("Failed to update profile"));
    }
  };

  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      {/* Top Bar Header */}
      <div className="frosted slide-down sticky top-0 z-30 shadow-[0_1px_0_var(--border)]">
        <div className="relative mx-auto flex h-14 max-w-xl items-center justify-between px-4 md:max-w-[1000px]">
          <button
            type="button"
            onClick={() => {
              if (window.history.length > 1) {
                window.history.back();
              } else {
                navigate({ to: "/profile" });
              }
            }}
            className="group grid size-10 cursor-pointer place-items-center rounded-full bg-secondary text-foreground transition-[background-color,scale] duration-200 hover:bg-secondary/80 active:scale-90"
            aria-label={t("Back")}
          >
            <ArrowLeft className="size-[19px] stroke-[2.3] transition-[translate] duration-200 group-hover:-translate-x-0.5" />
          </button>

          <h1 className="absolute left-1/2 -translate-x-1/2 font-display text-[17px] font-semibold tracking-tight text-foreground">
            {t("Edit Profile")}
          </h1>

          <div className="size-10" />
        </div>
      </div>

      <div className="stagger mx-auto max-w-xl space-y-7 px-4 pb-12 pt-6 md:grid md:max-w-[1000px] md:grid-cols-[300px_minmax(0,1fr)] md:items-start md:gap-x-14 md:gap-y-8 md:space-y-0 md:pb-24 md:pt-16">
        {/* Avatar stage */}
        <div className="relative flex flex-col items-center justify-center px-4 pt-2 md:sticky md:top-24 md:row-span-2 md:rounded-[36px] md:bg-card md:px-8 md:py-12 md:shadow-[4px_12px_40px_6px_rgb(0_0_0/0.06)]">
          <div
            className="pop-in relative cursor-pointer select-none group"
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
              <div className="grid size-28 place-items-center rounded-full bg-secondary">
                <Loader2 className="size-7 animate-spin text-muted-foreground" />
              </div>
            ) : (
              <div className="relative">
                <div className="relative grid size-28 place-items-center overflow-hidden rounded-full bg-secondary shadow-[0_10px_30px_-12px_rgb(0_0_0/0.3)] transition-[scale] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:scale-[1.03] group-active:scale-95 [&>*]:!border-0">
                  <Avatar photoURL={profile?.photoURL} name={name || t("User")} size={112} />
                </div>
                {/* Camera icon badge at bottom-right */}
                <div className="absolute -bottom-0.5 -right-0.5 grid size-9 place-items-center rounded-full bg-card text-foreground shadow-[0_2px_8px_rgb(0_0_0/0.15)] ring-1 ring-black/5 transition-[scale] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:scale-110 group-active:scale-90 dark:ring-white/10">
                  <Camera className="size-[17px] stroke-[2]" />
                </div>
              </div>
            )}
          </div>
          <p className="mt-3 text-[15px] text-primary">{t("Tap to change profile photo")}</p>
        </div>

        {/* Section 1: Main Details */}
        <div className="group-list md:rounded-[24px] md:[&>*]:min-h-[64px] md:[&>*]:px-6 md:[&>*]:text-[17px]">
          {/* Row 1: Name */}
          <div
            onClick={() => setIsNameModalOpen(true)}
            className="group flex min-h-[52px] cursor-pointer items-center justify-between gap-3 px-4 py-2.5 shadow-none transition-[background-color] duration-150 hover:bg-muted/70 active:bg-secondary/80 [&:not(:first-child)]:shadow-[inset_0_1px_0_var(--border)]"
          >
            <span className="flex shrink-0 items-center gap-3 text-[16px] text-foreground">
              {t("Name")}
            </span>
            <div className="flex min-w-0 items-center gap-2">
              <span className="max-w-[180px] truncate text-[16px] text-muted-foreground">
                {name || profile?.username || t("Add name")}
              </span>
              <ChevronRight className="size-[17px] shrink-0 text-muted-foreground/45 transition-[translate] duration-200 group-hover:translate-x-0.5" strokeWidth={2.2} />
            </div>
          </div>

          {/* Row 2: Dream Pocket */}
          <div className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-2.5">
            <span className="flex shrink-0 items-center gap-3 text-[16px] text-foreground">
              Dream Pocket
            </span>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#ff9500]/12 px-2.5 py-1 text-[12px] font-medium text-[#b35c00] dark:text-[#ffb340]">
                <Sparkles className="size-3" />
                {t("Premium User")}
              </span>
              <ChevronRight className="size-[17px] shrink-0 text-muted-foreground/25" strokeWidth={2.2} />
            </div>
          </div>
        </div>

        {/* Section 2: Private Information */}
        <div className="space-y-1.5">
          <h2 className="px-4 text-[13px] font-normal uppercase tracking-[0.02em] text-muted-foreground">
            {t("Private Information")}
          </h2>

          <div className="group-list md:rounded-[24px] md:[&>*]:min-h-[64px] md:[&>*]:px-6 md:[&>*]:text-[17px]">
            {/* Row 1: Email (read-only) */}
            <div className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-2.5">
              <span className="flex shrink-0 items-center gap-3 text-[16px] text-foreground">
                {t("Email")}
              </span>
              <div className="flex min-w-0 items-center gap-2">
                <span className="max-w-[190px] truncate text-[16px] text-muted-foreground">
                  {profile?.email || user?.email}
                </span>
                <ChevronRight className="size-[17px] shrink-0 text-muted-foreground/25" strokeWidth={2.2} />
              </div>
            </div>

            {/* Row 2: Birthdate */}
            <div
              onClick={() => setIsBirthdateModalOpen(true)}
              className="group flex min-h-[52px] cursor-pointer items-center justify-between gap-3 px-4 py-2.5 shadow-none transition-[background-color] duration-150 hover:bg-muted/70 active:bg-secondary/80 [&:not(:first-child)]:shadow-[inset_0_1px_0_var(--border)]"
            >
              <span className="flex shrink-0 items-center gap-3 text-[16px] text-foreground">
                {t("Birthdate")}
              </span>
              <div className="flex min-w-0 items-center gap-2">
                <span className="text-[16px] text-muted-foreground">
                  {birthdate || "04-July-2004"}
                </span>
                <ChevronRight className="size-[17px] shrink-0 text-muted-foreground/45 transition-[translate] duration-200 group-hover:translate-x-0.5" strokeWidth={2.2} />
              </div>
            </div>

            {/* Row 3: Gender */}
            <div
              onClick={() => setIsGenderModalOpen(true)}
              className="group flex min-h-[52px] cursor-pointer items-center justify-between gap-3 px-4 py-2.5 shadow-none transition-[background-color] duration-150 hover:bg-muted/70 active:bg-secondary/80 [&:not(:first-child)]:shadow-[inset_0_1px_0_var(--border)]"
            >
              <span className="flex shrink-0 items-center gap-3 text-[16px] text-foreground">
                {t("Gender")}
              </span>
              <div className="flex min-w-0 items-center gap-2">
                <span className="text-[16px] text-muted-foreground">
                  {t(gender || "Male")}
                </span>
                <ChevronRight className="size-[17px] shrink-0 text-muted-foreground/45 transition-[translate] duration-200 group-hover:translate-x-0.5" strokeWidth={2.2} />
              </div>
            </div>

            {/* Row 4: Phone */}
            <div
              onClick={() => setIsPhoneModalOpen(true)}
              className="group flex min-h-[52px] cursor-pointer items-center justify-between gap-3 px-4 py-2.5 shadow-none transition-[background-color] duration-150 hover:bg-muted/70 active:bg-secondary/80 [&:not(:first-child)]:shadow-[inset_0_1px_0_var(--border)]"
            >
              <span className="flex shrink-0 items-center gap-3 text-[16px] text-foreground">
                {t("Phone")}
              </span>
              <div className="flex min-w-0 items-center gap-2">
                <span className="text-[16px] text-muted-foreground">
                  {phone || "+91 98765 43210"}
                </span>
                <ChevronRight className="size-[17px] shrink-0 text-muted-foreground/45 transition-[translate] duration-200 group-hover:translate-x-0.5" strokeWidth={2.2} />
              </div>
            </div>

            {/* Row 5: Currency */}
            <div className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-2.5">
              <span className="flex shrink-0 items-center gap-3 text-[16px] text-foreground">
                {t("Currency")}
              </span>
              <div className="flex min-w-0 items-center gap-2">
                <span className="text-[16px] text-muted-foreground">
                  {currency || "INR (₹)"}
                </span>
                <ChevronRight className="size-[17px] shrink-0 text-muted-foreground/25" strokeWidth={2.2} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Image Cropper Dialog */}
      {selectedImage && (
        <ImageCropperDialog
          isOpen={!!selectedImage}
          onClose={() => setSelectedImage(null)}
          imageSrc={selectedImage}
          onCropComplete={handleCropComplete}
        />
      )}

      {/* 1. Edit Name Dialog */}
      <Dialog open={isNameModalOpen} onOpenChange={setIsNameModalOpen}>
        <DialogContent className="rounded-[1.75rem] border-0 bg-card p-6 shadow-[0_24px_60px_-16px_rgb(0_0_0/0.28)] sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-[20px] font-semibold tracking-tight">{t("Update Name")}</DialogTitle>
          </DialogHeader>
          <div className="py-2">
            <Label className="mb-1.5 ml-1 block text-[13px] font-medium text-muted-foreground">{t("Full Name")}</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("Your full name")}
              className="h-12 rounded-xl border-0 bg-secondary/60 px-4 text-[16px] shadow-none transition-[background-color,box-shadow] duration-200 hover:bg-secondary/80 focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-primary/15 focus-visible:shadow-[0_0_0_1px_var(--primary)] dark:bg-white/5 md:text-[16px]"
            />
          </div>
          <DialogFooter className="flex-row gap-2.5 sm:gap-2.5 sm:space-x-0">
            <Button variant="outline" onClick={() => setIsNameModalOpen(false)} className="h-12 flex-1 rounded-full border-0 bg-secondary text-[16px] font-medium text-foreground shadow-none transition-[background-color,scale] duration-200 hover:bg-secondary/80 hover:text-foreground active:scale-[0.97]">
              {t("Cancel")}
            </Button>
            <Button
              onClick={() => {
                saveField({ username: name.trim() }, t("Name updated successfully"));
                setIsNameModalOpen(false);
              }}
              className="h-12 flex-1 rounded-full bg-primary text-[16px] font-semibold text-primary-foreground shadow-none transition-[background-color,scale] duration-200 hover:bg-primary/90 hover:shadow-none hover:brightness-100 active:scale-[0.97]"
            >
              {t("Save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 2. Edit Birthdate Dialog */}
      <Dialog open={isBirthdateModalOpen} onOpenChange={setIsBirthdateModalOpen}>
        <DialogContent className="rounded-[1.75rem] border-0 bg-card p-6 shadow-[0_24px_60px_-16px_rgb(0_0_0/0.28)] sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-[20px] font-semibold tracking-tight">{t("Update Birthdate")}</DialogTitle>
          </DialogHeader>
          <div className="py-2">
            <Label className="mb-1.5 ml-1 block text-[13px] font-medium text-muted-foreground">{t("Date of Birth")}</Label>
            <Input
              type="date"
              defaultValue={birthdate ? birthdate : "2004-07-04"}
              onChange={(e) => {
                const val = e.target.value;
                if (val) {
                  const d = new Date(val);
                  const formatted = d.toLocaleDateString("en-US", {
                    day: "2-digit",
                    month: "long",
                    year: "numeric",
                  });
                  setBirthdate(formatted);
                }
              }}
              className="h-12 rounded-xl border-0 bg-secondary/60 px-4 text-[16px] shadow-none transition-[background-color,box-shadow] duration-200 hover:bg-secondary/80 focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-primary/15 focus-visible:shadow-[0_0_0_1px_var(--primary)] dark:bg-white/5 md:text-[16px]"
            />
          </div>
          <DialogFooter className="flex-row gap-2.5 sm:gap-2.5 sm:space-x-0">
            <Button variant="outline" onClick={() => setIsBirthdateModalOpen(false)} className="h-12 flex-1 rounded-full border-0 bg-secondary text-[16px] font-medium text-foreground shadow-none transition-[background-color,scale] duration-200 hover:bg-secondary/80 hover:text-foreground active:scale-[0.97]">
              {t("Cancel")}
            </Button>
            <Button
              onClick={() => {
                saveField({ birthdate }, t("Birthdate updated"));
                setIsBirthdateModalOpen(false);
              }}
              className="h-12 flex-1 rounded-full bg-primary text-[16px] font-semibold text-primary-foreground shadow-none transition-[background-color,scale] duration-200 hover:bg-primary/90 hover:shadow-none hover:brightness-100 active:scale-[0.97]"
            >
              {t("Save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 3. Edit Gender Dialog */}
      <Dialog open={isGenderModalOpen} onOpenChange={setIsGenderModalOpen}>
        <DialogContent className="rounded-[1.75rem] border-0 bg-card p-6 shadow-[0_24px_60px_-16px_rgb(0_0_0/0.28)] sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-[20px] font-semibold tracking-tight">{t("Select Gender")}</DialogTitle>
          </DialogHeader>
          <div className="stagger overflow-hidden rounded-2xl bg-secondary/50 dark:bg-white/5">
            {[tk("Male"), tk("Female"), tk("Other"), tk("Prefer not to say")].map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => {
                  setGender(g);
                  saveField({ gender: g }, t("Gender updated"));
                  setIsGenderModalOpen(false);
                }}
                className={`flex min-h-12 w-full cursor-pointer items-center justify-between px-4 py-3 text-[16px] transition-[background-color] duration-150 [&:not(:first-child)]:shadow-[inset_0_1px_0_var(--border)] hover:bg-secondary/80 ${
                  gender === g
                    ? "font-medium text-primary"
                    : "text-foreground"
                }`}
              >
                <span>{t(g)}</span>
                {gender === g && <Check className="pop-in size-[18px] stroke-[2.6]" />}
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* 4. Edit Phone Dialog */}
      <Dialog open={isPhoneModalOpen} onOpenChange={setIsPhoneModalOpen}>
        <DialogContent className="rounded-[1.75rem] border-0 bg-card p-6 shadow-[0_24px_60px_-16px_rgb(0_0_0/0.28)] sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-[20px] font-semibold tracking-tight">{t("Update Phone Number")}</DialogTitle>
          </DialogHeader>
          <div className="py-2">
            <Label className="mb-1.5 ml-1 block text-[13px] font-medium text-muted-foreground">{t("Phone")}</Label>
            <Input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
              className="h-12 rounded-xl border-0 bg-secondary/60 px-4 text-[16px] shadow-none transition-[background-color,box-shadow] duration-200 hover:bg-secondary/80 focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-primary/15 focus-visible:shadow-[0_0_0_1px_var(--primary)] dark:bg-white/5 md:text-[16px]"
            />
          </div>
          <DialogFooter className="flex-row gap-2.5 sm:gap-2.5 sm:space-x-0">
            <Button variant="outline" onClick={() => setIsPhoneModalOpen(false)} className="h-12 flex-1 rounded-full border-0 bg-secondary text-[16px] font-medium text-foreground shadow-none transition-[background-color,scale] duration-200 hover:bg-secondary/80 hover:text-foreground active:scale-[0.97]">
              {t("Cancel")}
            </Button>
            <Button
              onClick={() => {
                saveField({ phone: phone.trim() }, t("Phone updated"));
                setIsPhoneModalOpen(false);
              }}
              className="h-12 flex-1 rounded-full bg-primary text-[16px] font-semibold text-primary-foreground shadow-none transition-[background-color,scale] duration-200 hover:bg-primary/90 hover:shadow-none hover:brightness-100 active:scale-[0.97]"
            >
              {t("Save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}


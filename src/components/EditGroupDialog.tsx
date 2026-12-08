import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Camera, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ImageCropperDialog } from "@/components/ImageCropper";
import { GroupAvatar } from "@/components/GroupAvatar";
import { uploadToCloudinary } from "@/lib/cloudinary";
import { updateFamilyInfo } from "@/lib/data";
import { t } from "@/lib/i18n";

const AVATAR_TINT = "bg-[#fbd5d5] text-[#9b1c1c] dark:bg-[#5b2121] dark:text-[#fecaca]";

/** Group owner: change the group's photo and name. Every member sees it at once (live listener). */
export function EditGroupDialog({
  familyId,
  familyName,
  photoUrl,
  open,
  onOpenChange,
}: {
  familyId: string;
  familyName: string;
  photoUrl?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(familyName);
  const [photo, setPhoto] = useState<string | null>(photoUrl ?? null);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [uploading, setUploading] = useState(0); // 0 = idle, else percent (at least 1)
  const [saving, setSaving] = useState(false);

  // Each opening starts from the group as it is now.
  useEffect(() => {
    if (!open) return;
    setName(familyName);
    setPhoto(photoUrl ?? null);
  }, [open, familyName, photoUrl]);

  const pickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error(t("Please choose a photo."));
    const reader = new FileReader();
    reader.onload = () => setCropSrc(String(reader.result));
    reader.readAsDataURL(file);
  };

  const cropped = async (blob: Blob) => {
    setCropSrc(null);
    setUploading(1);
    try {
      const file = new File([blob], `group_${familyId}_${Date.now()}.jpg`, { type: "image/jpeg" });
      const { url } = await uploadToCloudinary(file, (p) => setUploading(Math.max(1, p)));
      setPhoto(url);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("Failed to upload photo. Please try again."));
    } finally {
      setUploading(0);
    }
  };

  const trimmed = name.trim();
  const changed = trimmed !== familyName.trim() || (photo ?? null) !== (photoUrl ?? null);
  const save = async () => {
    if (!trimmed) return toast.error(t("Please enter a group name."));
    setSaving(true);
    try {
      await updateFamilyInfo(familyId, {
        ...(trimmed !== familyName.trim() ? { familyName: trimmed } : {}),
        ...((photo ?? null) !== (photoUrl ?? null) ? { photoUrl: photo } : {}),
      });
      void qc.invalidateQueries({ queryKey: ["families"] });
      void qc.invalidateQueries({ queryKey: ["family", familyId] });
      toast.success(t("Group updated"));
      onOpenChange(false);
    } catch {
      toast.error(t("Could not save. Check your internet and try again."));
    } finally {
      setSaving(false);
    }
  };

  const busy = saving || uploading > 0;
  return (
    <>
      <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
        <DialogContent className="gap-0 rounded-[1.75rem] border-0 bg-card p-6 shadow-[0_24px_60px_-16px_rgb(0_0_0/0.28)] sm:max-w-md max-sm:top-auto max-sm:bottom-0 max-sm:w-full max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[max(env(safe-area-inset-bottom),1.5rem)]">
          <div aria-hidden className="mx-auto -mt-3 mb-3 h-1.5 w-9 rounded-full bg-foreground/15 sm:hidden" />
          <DialogHeader className="text-center sm:text-center">
            <DialogTitle className="text-[19px] font-semibold tracking-tight">{t("Edit group")}</DialogTitle>
            <DialogDescription className="text-[14px]">{t("Everyone in the group sees the new photo and name.")}</DialogDescription>
          </DialogHeader>

          <div className="mt-5 flex flex-col items-center">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              aria-label={t("Change group photo")}
              className="relative rounded-full outline-none transition-transform active:scale-95 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              <GroupAvatar name={trimmed || familyName} photoUrl={photo} className={`size-24 text-[30px] font-semibold ${AVATAR_TINT}`} />
              {uploading > 0 && (
                <span className="absolute inset-0 grid place-items-center rounded-full bg-black/45 text-[13px] font-semibold text-white">
                  {uploading}%
                </span>
              )}
              <span className="absolute -right-0.5 -bottom-0.5 grid size-9 place-items-center rounded-full bg-[#0a8a5f] text-white shadow-md ring-[3px] ring-card">
                <Camera className="size-[18px]" />
              </span>
            </button>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pickFile} />
            <div className="mt-3 flex items-center gap-1">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={busy}
                className="rounded-full px-3 py-1.5 text-[14px] font-medium text-[#0a8a5f] transition-colors hover:bg-[#0a8a5f]/10 disabled:opacity-50 dark:text-[#34d399]"
              >
                {photo ? t("Change photo") : t("Add photo")}
              </button>
              {photo && (
                <button
                  type="button"
                  onClick={() => setPhoto(null)}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[14px] font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50"
                >
                  <Trash2 className="size-4" /> {t("Remove photo")}
                </button>
              )}
            </div>
          </div>

          <label htmlFor="group-name" className="mt-5 block text-[13px] font-medium text-muted-foreground">
            {t("Group name")}
          </label>
          <Input
            id="group-name"
            value={name}
            maxLength={100}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && changed && !busy) void save();
            }}
            className="mt-1.5 h-12 rounded-2xl text-[16px]"
          />

          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={busy}
              className="h-12 w-full rounded-full border-0 bg-secondary text-[16px] font-medium text-foreground shadow-none hover:bg-secondary/80 sm:w-auto sm:px-6"
            >
              {t("Cancel")}
            </Button>
            <Button
              onClick={() => void save()}
              disabled={busy || !changed || !trimmed}
              className="h-12 w-full rounded-full bg-[#0a8a5f] text-[16px] font-semibold text-white shadow-none hover:bg-[#0a8a5f]/90 sm:w-auto sm:px-6"
            >
              {saving ? <Loader2 className="size-4 animate-spin" /> : null}
              {saving ? t("Saving…") : t("Save")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {cropSrc && <ImageCropperDialog isOpen={!!cropSrc} onClose={() => setCropSrc(null)} imageSrc={cropSrc} onCropComplete={(b) => void cropped(b)} />}
    </>
  );
}

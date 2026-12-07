import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { UserPlus, Search, CheckCircle2, User, Link2, Copy, RefreshCw, Share2 } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { fetchAllUsers, createFamilyInvitation, fetchFamilyMembers, fetchFamilyById, getOrCreateInviteLink, resetInviteLink, inviteLinkUrl } from "@/lib/data";
import { useAuth } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Avatar } from "@/components/AppShell";

export function AddFamilyMemberDialog({ familyId, customTrigger }: { familyId: string, customTrigger?: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const { data: allUsers = [], isLoading } = useQuery({
    queryKey: ["allUsers"],
    queryFn: () => fetchAllUsers(),
  });

  const { data: existingMembers = [] } = useQuery({
    queryKey: ["familyMembers", familyId],
    queryFn: () => fetchFamilyMembers(familyId),
  });

  const { data: family } = useQuery({
    queryKey: ["family", familyId],
    queryFn: () => fetchFamilyById(familyId),
    enabled: !!familyId,
  });

  const existingMemberIds = new Set(existingMembers.map((m) => m.userId));
  const pendingMemberIds = new Set((family?.pendingMemberIds as string[]) || []);

  const filteredUsers = allUsers.filter(u => !existingMemberIds.has(u["uid"]));

  const searchResults = search.trim() === "" 
    ? filteredUsers 
    : filteredUsers.filter((u: any) => 
        (u["email"] && u["email"].toLowerCase().includes(search.toLowerCase())) ||
        (u["username"] && u["username"].toLowerCase().includes(search.toLowerCase()))
      );

  const addMutation = useMutation({
    mutationFn: async (userId: string) => {
      if (!user) throw new Error(t("Not authenticated"));
      const fam = await fetchFamilyById(familyId);
      if (!fam) throw new Error(t("Family not found"));
      await createFamilyInvitation(familyId, fam.familyName, userId, user.uid);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["family", familyId] });
      toast.success(t("Invitation sent successfully!"));
      setIsOpen(false);
      setSearch("");
    },
    onError: (err: any) => {
      console.error("Failed to add member:", err);
      toast.error(err.message || t("Failed to add member"));
    },
  });

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        {customTrigger ? customTrigger : (
          <Button variant="outline" size="sm" className="btn-pill btn-secondary h-10 rounded-full border-0 bg-secondary px-4 text-[14px] font-medium text-primary shadow-none hover:border-0 hover:bg-secondary/80 hover:text-primary">
            <UserPlus className="size-4" /> {t("Add Member")}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[92vh] gap-5 overflow-y-auto rounded-[1.75rem] border-0 p-5 sm:max-w-[425px] sm:p-6 max-sm:top-auto max-sm:bottom-0 max-sm:w-full max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-[1.75rem] max-sm:pb-[max(env(safe-area-inset-bottom),1.5rem)] md:max-w-[560px] md:gap-7 md:rounded-[28px] md:p-10">
        <div aria-hidden className="mx-auto -mt-1 h-1.5 w-9 rounded-full bg-foreground/15 sm:hidden" />
        <DialogHeader className="space-y-1 text-left">
          <DialogTitle className="text-xl font-semibold tracking-tight md:text-[28px]">{t("Add Family Member")}</DialogTitle>
          <DialogDescription className="text-[13px] leading-relaxed md:text-[15px]">
            {t("Search and select registered users to add to your family.")}
          </DialogDescription>
        </DialogHeader>
        {user && family && <InviteLinkPanel familyId={familyId} familyName={family.familyName} uid={user.uid} isOwner={family.ownerId === user.uid} />}

        <div className="space-y-3">
          <p className="px-1 text-[13px] font-medium text-muted-foreground">{t("Or invite someone already on DreamPocket")}</p>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder={t("Search by name or email...")}
              className="h-11 rounded-xl border-0 bg-secondary/80 pl-10 text-[16px] shadow-none hover:border-0 focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-primary/15"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="stagger group-list max-h-[320px] overflow-x-hidden overflow-y-auto md:max-h-[420px]">
            {isLoading && <p className="animate-pulse py-5 text-center text-[15px] text-muted-foreground">{t("Searching...")}</p>}
            {!isLoading && searchResults.length === 0 && (
              <p className="flex flex-col items-center gap-2 py-7 text-center text-[15px] text-muted-foreground"><User className="size-5 opacity-60" />{t("No users found.")}</p>
            )}
            {searchResults.map((u: any) => {
              const isPending = pendingMemberIds.has(u["uid"]);
              return (
                <div key={u["uid"]} className="flex min-h-[60px] items-center justify-between gap-3 px-4 py-2.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={u["username"] || u["email"]} photoURL={u["photoURL"]} size={40} />
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-medium tracking-tight">{u["username"] || t("User")}</p>
                      <p className="truncate text-[13px] text-muted-foreground">{u["email"]}</p>
                    </div>
                  </div>
                  <Button 
                    size="sm" 
                    className="btn-pill h-8 shrink-0 rounded-full bg-primary px-4 text-[13px] font-medium text-primary-foreground shadow-none hover:bg-primary/90 hover:shadow-none hover:brightness-100 disabled:bg-secondary disabled:text-muted-foreground disabled:opacity-100"
                    variant={isPending ? "secondary" : "default"}
                    onClick={() => addMutation.mutate(u["uid"])}
                    disabled={addMutation.isPending || isPending}
                  >
                    {isPending 
                      ? t("Pending")
                      : (addMutation.isPending && addMutation.variables === u["uid"] ? t("Inviting...") : t("Invite"))
                    }
                  </Button>
                </div>
              );
            })}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** WhatsApp-style group link: share it anywhere; whoever opens it can join this family. */
function InviteLinkPanel({ familyId, familyName, uid, isOwner }: { familyId: string; familyName: string; uid: string; isOwner: boolean }) {
  const queryClient = useQueryClient();
  const { data: code, isLoading, isError } = useQuery({
    queryKey: ["inviteLink", familyId],
    queryFn: () => getOrCreateInviteLink(familyId, uid),
    staleTime: 5 * 60 * 1000,
  });
  const reset = useMutation({
    mutationFn: () => resetInviteLink(familyId, uid),
    onSuccess: (next) => {
      queryClient.setQueryData(["inviteLink", familyId], next);
      toast.success(t("New link made. The old link no longer works."));
    },
    onError: () => toast.error(t("Could not reset the link")),
  });
  const url = code ? inviteLinkUrl(code) : "";
  const message = t("Join our \"{family}\" family budget on DreamPocket: {url}", { family: familyName, url });

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t("Link copied"));
    } catch {
      toast.error(t("Could not copy. Press and hold the link to copy it."));
    }
  }
  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title: t("DreamPocket family invite"), text: message, url });
        return;
      } catch {
        /* closed the share sheet */
        return;
      }
    }
    void copy();
  }

  return (
    <div className="rounded-[20px] bg-secondary/60 p-4 dark:bg-white/[0.05]">
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#0a8a5f] text-white">
          <Link2 className="size-5" />
        </span>
        <div className="min-w-0">
          <p className="text-[15px] font-semibold tracking-tight">{t("Invite with a link")}</p>
          <p className="truncate text-[12.5px] text-muted-foreground">{isLoading ? t("Making your link…") : isError ? t("Could not make the link") : url.replace(/^https?:\/\//, "")}</p>
        </div>
      </div>
      <p className="mt-2.5 text-[12.5px] leading-snug text-muted-foreground">{t("One link for everyone: anyone you send it to can join, until you reset it.")}</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <a
          href={code ? `https://wa.me/?text=${encodeURIComponent(message)}` : undefined}
          target="_blank"
          rel="noreferrer"
          aria-disabled={!code}
          className="flex h-11 items-center justify-center gap-2 rounded-full bg-[#25d366] text-[14px] font-semibold text-[#0b1410] transition-[scale] active:scale-[0.98] aria-disabled:pointer-events-none aria-disabled:opacity-50"
        >
          <WhatsAppIcon /> WhatsApp
        </a>
        <button
          type="button"
          onClick={share}
          disabled={!code}
          className="flex h-11 items-center justify-center gap-2 rounded-full bg-background text-[14px] font-medium transition-[scale] active:scale-[0.98] disabled:opacity-50 dark:bg-white/10"
        >
          <Share2 className="size-4" /> {t("Share")}
        </button>
      </div>
      <div className="mt-2 flex items-center justify-between">
        <button type="button" onClick={copy} disabled={!code} className="flex h-9 items-center gap-1.5 rounded-full px-2 text-[13px] font-medium text-primary disabled:opacity-50">
          <Copy className="size-[15px]" /> {t("Copy link")}
        </button>
        {isOwner && (
          <button
            type="button"
            onClick={() => reset.mutate()}
            disabled={!code || reset.isPending}
            className="flex h-9 items-center gap-1.5 rounded-full px-2 text-[13px] font-medium text-muted-foreground disabled:opacity-50"
          >
            <RefreshCw className={`size-[14px] ${reset.isPending ? "animate-spin" : ""}`} /> {t("Reset link")}
          </button>
        )}
      </div>
    </div>
  );
}

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="currentColor" aria-hidden>
      <path d="M12.04 2a9.9 9.9 0 0 0-8.5 15l-1.4 5 5.1-1.3A9.9 9.9 0 1 0 12.04 2Zm0 18.1a8.2 8.2 0 0 1-4.2-1.15l-.3-.18-3 .8.8-2.95-.2-.3a8.2 8.2 0 1 1 6.9 3.78Zm4.5-6.1c-.25-.12-1.46-.72-1.69-.8-.23-.08-.39-.12-.55.12-.17.25-.64.8-.78.96-.14.17-.29.19-.54.06a6.7 6.7 0 0 1-3.32-2.9c-.25-.43.25-.4.71-1.33.08-.16.04-.3-.02-.42-.06-.13-.55-1.33-.76-1.82-.2-.48-.4-.41-.55-.42h-.47a.9.9 0 0 0-.65.3 2.74 2.74 0 0 0-.85 2.04 4.76 4.76 0 0 0 1 2.53 10.9 10.9 0 0 0 4.17 3.68c1.55.67 2.16.73 2.94.61.47-.07 1.46-.6 1.66-1.17.21-.58.21-1.07.15-1.17-.06-.1-.22-.17-.47-.29Z" />
    </svg>
  );
}

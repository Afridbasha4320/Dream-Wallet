import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { UserPlus, Search, CheckCircle2, User } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { fetchAllUsers, createFamilyInvitation, fetchFamilyMembers, fetchFamilyById } from "@/lib/data";
import { useAuth } from "@/lib/auth";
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
      if (!user) throw new Error("Not authenticated");
      const fam = await fetchFamilyById(familyId);
      if (!fam) throw new Error("Family not found");
      await createFamilyInvitation(familyId, fam.familyName, userId, user.uid);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["family", familyId] });
      toast.success("Invitation sent successfully!");
      setIsOpen(false);
      setSearch("");
    },
    onError: (err: any) => {
      console.error("Failed to add member:", err);
      toast.error(err.message || "Failed to add member");
    },
  });

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        {customTrigger ? customTrigger : (
          <Button variant="outline" size="sm" className="btn-pill btn-secondary h-10 rounded-full border-0 bg-secondary px-4 text-[14px] font-medium text-primary shadow-none hover:border-0 hover:bg-secondary/80 hover:text-primary">
            <UserPlus className="size-4" /> Add Member
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[92vh] gap-5 overflow-y-auto rounded-[1.75rem] border-0 p-5 sm:max-w-[425px] sm:p-6 max-sm:top-auto max-sm:bottom-0 max-sm:w-full max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-[1.75rem] max-sm:pb-[max(env(safe-area-inset-bottom),1.5rem)] md:max-w-[560px] md:gap-7 md:rounded-[28px] md:p-10">
        <div aria-hidden className="mx-auto -mt-1 h-1.5 w-9 rounded-full bg-foreground/15 sm:hidden" />
        <DialogHeader className="space-y-1 text-left">
          <DialogTitle className="text-xl font-semibold tracking-tight md:text-[28px]">Add Family Member</DialogTitle>
          <DialogDescription className="text-[13px] leading-relaxed md:text-[15px]">
            Search and select registered users to add to your family.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search by name or email..."
              className="h-11 rounded-xl border-0 bg-secondary/80 pl-10 text-[16px] shadow-none hover:border-0 focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-primary/15"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="stagger group-list max-h-[320px] overflow-x-hidden overflow-y-auto md:max-h-[420px]">
            {isLoading && <p className="animate-pulse py-5 text-center text-[15px] text-muted-foreground">Searching...</p>}
            {!isLoading && searchResults.length === 0 && (
              <p className="flex flex-col items-center gap-2 py-7 text-center text-[15px] text-muted-foreground"><User className="size-5 opacity-60" />No users found.</p>
            )}
            {searchResults.map((u: any) => {
              const isPending = pendingMemberIds.has(u["uid"]);
              return (
                <div key={u["uid"]} className="flex min-h-[60px] items-center justify-between gap-3 px-4 py-2.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={u["username"] || u["email"]} photoURL={u["photoURL"]} size={40} />
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-medium tracking-tight">{u["username"] || "User"}</p>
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
                      ? "Pending" 
                      : (addMutation.isPending && addMutation.variables === u["uid"] ? "Inviting..." : "Invite")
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

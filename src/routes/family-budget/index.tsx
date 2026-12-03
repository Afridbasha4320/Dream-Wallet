import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Users, Plus, ArrowRight, Wallet, Check, X, Mail, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/lib/auth";
import { fetchFamilies, createFamily, fetchPendingInvitations, acceptInvitation, rejectInvitation } from "@/lib/data";
import { firebaseDb } from "@/lib/firebase";
import { onSnapshot, collection, query, where } from "firebase/firestore";
import type { FamilyInvitation } from "@/lib/expense-utils";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/family-budget/")({
  component: FamilyBudgetRoute,
});

const formSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  initialBudget: z.coerce.number().min(0, "Budget cannot be negative").optional(),
});

function FamilyBudgetRoute() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [isDialogOpen, setIsDialogOpen] = useState(false);

  const { data: families = [], isLoading } = useQuery({
    queryKey: ["families", user?.uid],
    queryFn: () => fetchFamilies(user!.uid),
    enabled: !!user,
  });

  const { data: invitations = [] } = useQuery({
    queryKey: ["pendingInvitations", user?.uid],
    queryFn: () => fetchPendingInvitations(user!.uid),
    enabled: !!user,
  });

  useEffect(() => {
    if (!user) return;
    const q = query(
      collection(firebaseDb(), "familyInvitations"),
      where("invitedUserId", "==", user.uid),
      where("status", "==", "pending")
    );
    const unsub = onSnapshot(q, (snap) => {
      const data = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FamilyInvitation, "id">) }));
      queryClient.setQueryData(["pendingInvitations", user.uid], data);
    });
    return () => unsub();
  }, [user, queryClient]);

  const acceptMutation = useMutation({
    mutationFn: ({ familyId, invId }: { familyId: string, invId: string }) => acceptInvitation(familyId, user!.uid, invId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["families", user?.uid] });
      queryClient.invalidateQueries({ queryKey: ["pendingInvitations", user?.uid] });
      toast.success("You joined the group successfully!");
    },
    onError: (err: any) => toast.error(err.message || "Failed to accept invitation"),
  });

  const rejectMutation = useMutation({
    mutationFn: ({ familyId, invId }: { familyId: string, invId: string }) => rejectInvitation(familyId, user!.uid, invId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["pendingInvitations", user?.uid] });
      toast.success("Invitation declined.");
    },
    onError: (err: any) => toast.error(err.message || "Failed to decline invitation"),
  });

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: "",
      initialBudget: "" as unknown as number,
    },
  });

  const createMutation = useMutation({
    mutationFn: async (values: z.infer<typeof formSchema>) => {
      if (!user) throw new Error("Not authenticated");
      const budget = values.initialBudget || 0;
      return await createFamily(values.name, user.uid, budget);
    },
    onSuccess: (familyId) => {
      queryClient.invalidateQueries({ queryKey: ["families", user?.uid] });
      toast.success("Family created successfully!");
      setIsDialogOpen(false);
      form.reset();
      navigate({ to: "/family-budget/$familyId", params: { familyId } });
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to create family");
    },
  });

  function onSubmit(values: z.infer<typeof formSchema>) {
    createMutation.mutate(values);
  }

  return (
    <AppShell>
      <div className="stagger space-y-7 pb-8 md:mx-auto md:max-w-[1080px] md:space-y-14 md:pt-4 md:pb-24">
        <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-3 pt-1 md:mt-10 md:flex-col md:items-center md:gap-y-7 md:text-center">
          <div aria-hidden className="hidden md:flex md:w-full md:items-center md:justify-center md:gap-2 md:text-[17px] md:font-semibold"><Users className="size-5 text-primary" />Family</div>
          <h1 className="min-w-0 text-[28px] leading-tight font-semibold tracking-tight md:-mt-4 md:text-[56px] md:leading-[1.07] md:tracking-[-0.025em] lg:text-[64px]">Family Budget</h1>
          {families.length > 0 && (
            <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
              <DialogTrigger asChild>
                <Button className="btn-pill btn-primary h-10 shrink-0 rounded-full px-4 text-[15px] md:h-auto md:px-[22px] md:py-[11px] md:text-[17px] font-medium shadow-none hover:bg-primary/90 hover:shadow-none hover:brightness-100">
                  <Plus className="size-4" /> Create Family
                </Button>
              </DialogTrigger>
              <CreateFamilyContent form={form} onSubmit={onSubmit} isPending={createMutation.isPending} />
            </Dialog>
          )}
        </div>

        {/* Pending invitations — the screen's light hero */}
        {invitations.length > 0 && (
          <section className="hero-card p-4 xs:p-5 md:rounded-[36px] md:p-10">
            <div className="mb-3.5 flex items-center gap-2.5 px-0.5">
              <span className="relative grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
                <Mail className="size-4" />
              </span>
              <h2 className="section-title md:text-[28px] md:tracking-[-0.02em]">Pending Invitations</h2>
            </div>

            <div className="stagger grid gap-2.5 md:mt-4 md:grid-cols-2 md:gap-4 lg:grid-cols-3">
              {invitations.map((inv) => (
                <Card key={inv.id} className="rounded-2xl border-0 bg-card/85 shadow-none dark:bg-white/5 md:rounded-[24px]">
                  <CardContent className="p-4 md:p-6">
                    <div className="flex items-start gap-3">
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                        <Users className="size-5" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[15px] font-semibold tracking-tight md:text-[21px]">{inv.familyName}</p>
                        <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">You have been invited to join this family.</p>
                      </div>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-2">
                      <Button
                        size="sm"
                        onClick={() => acceptMutation.mutate({ familyId: inv.familyId, invId: inv.id })}
                        disabled={acceptMutation.isPending || rejectMutation.isPending}
                        className="btn-pill btn-primary h-10 rounded-full text-[14px] font-medium shadow-none hover:bg-primary/90 hover:shadow-none hover:brightness-100"
                      >
                        <Check className="size-4" /> Accept
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="btn-pill btn-secondary h-10 rounded-full border-0 bg-secondary text-[14px] font-medium text-secondary-foreground shadow-none hover:border-0 hover:bg-secondary/80 hover:text-secondary-foreground"
                        onClick={() => rejectMutation.mutate({ familyId: inv.familyId, invId: inv.id })}
                        disabled={acceptMutation.isPending || rejectMutation.isPending}
                      >
                        <X className="size-4" /> Decline
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>
        )}

        {isLoading ? (
          <div className="fade-in surface grid h-44 animate-pulse place-items-center text-[15px] text-muted-foreground">Loading families...</div>
        ) : families.length === 0 ? (
          <Card className="rounded-[1.375rem] border-0 shadow-[var(--shadow-card)] md:rounded-[36px]">
            <CardContent className="flex flex-col items-center justify-center px-6 py-14 text-center md:py-24">
              <div className="mb-5 grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary md:mb-8 md:size-20 md:rounded-[24px]">
                <Users className="size-7" />
              </div>
              <h3 className="mb-2 text-[22px] font-semibold tracking-tight md:mb-4 md:text-[40px] md:tracking-[-0.02em]">No Family Yet</h3>
              <p className="mb-7 max-w-sm text-[15px] leading-relaxed text-muted-foreground md:mb-10 md:max-w-xl md:text-[21px] md:leading-[1.38]">
                Create a family budget and invite your family members to manage expenses together seamlessly.
              </p>
              <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
                <DialogTrigger asChild>
                  <Button size="lg" className="btn-pill btn-primary h-12 rounded-full px-6 text-[15px] md:h-auto md:px-[22px] md:py-[11px] md:text-[17px] font-semibold shadow-none hover:bg-primary/90 hover:shadow-none hover:brightness-100">
                    <Plus className="size-4" /> Create Family
                  </Button>
                </DialogTrigger>
                <CreateFamilyContent form={form} onSubmit={onSubmit} isPending={createMutation.isPending} />
              </Dialog>
            </CardContent>
          </Card>
        ) : (
          <div className="stagger grid gap-4 md:grid-cols-2 md:gap-5 lg:grid-cols-3">
            {families.map((family) => (
              <Card
                key={family.id}
                className="group hover-lift overflow-hidden rounded-[1.375rem] border-0 shadow-[var(--shadow-card)] md:relative md:rounded-[28px] md:transition-[scale,box-shadow] md:duration-500 md:hover:scale-[1.015] md:hover:shadow-[4px_12px_40px_6px_rgb(0_0_0/0.09)]"
                style={{ backgroundImage: "radial-gradient(120% 90% at 100% 0%, color-mix(in oklab, var(--primary) 11%, transparent) 0%, transparent 58%)" }}
              >
                <CardContent className="p-0">
                  {/* Pass body */}
                  <div className="p-5 md:px-8 md:pt-8 md:pb-10">
                    <div className="flex items-start justify-between gap-3">
                      <div className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary md:size-14 md:rounded-[18px]">
                        <Wallet className="size-5" />
                      </div>
                      <ChevronRight className="mt-2 size-4 text-muted-foreground/50 md:hidden transition-transform duration-300 group-hover:translate-x-0.5" />
                    </div>
                    <h3 className="mt-5 truncate text-[20px] font-semibold tracking-tight md:mt-10 md:text-[32px] md:tracking-[-0.02em]">{family.familyName}</h3>
                    <p className="mt-1 flex items-center gap-1.5 text-[13px] text-muted-foreground md:mt-2 md:text-[17px]">
                      <Users className="size-3.5" /> {family.memberIds.length} Members
                    </p>
                  </div>

                  {/* Footer row */}
                  <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-2.5 md:px-8 md:py-4 md:pr-20">
                    <span className="text-[13px] text-muted-foreground md:text-[15px]">Manage family</span>
                    <Button asChild variant="ghost" size="sm" className="-mr-2 h-11 rounded-full px-3 text-[15px] font-medium text-primary hover:bg-primary/10 hover:text-primary">
                      <Link to="/family-budget/$familyId" params={{ familyId: family.id }}>
                        View Family <ArrowRight className="size-4 transition-transform duration-300 group-hover:translate-x-0.5" />
                      </Link>
                    </Button>
                    <span aria-hidden className="hidden size-9 place-items-center rounded-full bg-[#1d1d1f] text-white md:absolute md:right-6 md:bottom-4 md:grid md:dark:bg-white md:dark:text-black"><Plus className="size-4" /></span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}

function CreateFamilyContent({ form, onSubmit, isPending }: any) {
  return (
    <DialogContent className="max-h-[92vh] gap-5 overflow-y-auto rounded-[1.75rem] border-0 p-5 sm:max-w-[425px] sm:p-6 md:max-w-[520px] md:gap-7 md:rounded-[28px] md:p-10 max-sm:top-auto max-sm:bottom-0 max-sm:w-full max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-[1.75rem] max-sm:pb-[max(env(safe-area-inset-bottom),1.5rem)]">
      <div aria-hidden className="mx-auto -mt-1 h-1.5 w-9 rounded-full bg-foreground/15 sm:hidden" />
      <DialogHeader className="space-y-1 text-left">
        <DialogTitle className="text-xl font-semibold tracking-tight md:text-[28px]">Create a Family</DialogTitle>
        <DialogDescription className="text-[13px] leading-relaxed md:text-[15px]">
          Set up a shared space to track budget and expenses with your family members.
        </DialogDescription>
      </DialogHeader>
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <FormField
            control={form.control}
            name="name"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="px-1 text-[13px] font-normal text-muted-foreground">Family Name</FormLabel>
                <FormControl>
                  <Input placeholder="e.g. My Home, The Smiths" className="h-12 rounded-xl border border-input bg-card px-4 text-[16px] shadow-none focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="initialBudget"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="px-1 text-[13px] font-normal text-muted-foreground">Monthly Budget (Optional)</FormLabel>
                <FormControl>
                  <div className="relative">
                    <span className="absolute top-1/2 left-4 -translate-y-1/2 text-[16px] text-muted-foreground">₹</span>
                    <Input type="number" placeholder="0.00" className="num h-12 rounded-xl border border-input bg-card pl-9 text-[16px] shadow-none focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15" {...field} value={field.value ?? ""} />
                  </div>
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <div className="pt-2">
            <Button type="submit" className="btn-pill btn-primary h-12 w-full rounded-full text-[16px] font-semibold shadow-none hover:bg-primary/90 hover:shadow-none hover:brightness-100" disabled={isPending}>
              {isPending ? "Creating..." : "Create Family"}
            </Button>
          </div>
        </form>
      </Form>
    </DialogContent>
  );
}

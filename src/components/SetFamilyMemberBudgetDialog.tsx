import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Edit2, IndianRupee } from "lucide-react";

import { useAuth } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { saveFamilyMemberBudget } from "@/lib/data";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function SetFamilyMemberBudgetDialog({
  familyId,
  month,
  currentBudget,
}: {
  familyId: string;
  month: string;
  currentBudget?: number;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(currentBudget ? currentBudget.toString() : "");

  const mutation = useMutation({
    mutationFn: async (val: number) => {
      if (!user) throw new Error(t("Not authenticated"));
      await saveFamilyMemberBudget(familyId, user.uid, month, val);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["familyBudgets", familyId] });
      toast.success(t("Budget updated!"));
      setOpen(false);
    },
    onError: (err: any) => {
      toast.error(err.message || t("Failed to update budget"));
    },
  });

  const handleSave = () => {
    const val = parseFloat(amount);
    if (isNaN(val) || val <= 0) {
      toast.error(t("Please enter a valid amount"));
      return;
    }
    mutation.mutate(val);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="mt-4 h-9 shrink-0 rounded-full border-0 bg-secondary px-4 text-[14px] font-medium text-primary shadow-none hover:border-0 hover:bg-secondary/80 hover:text-primary md:mt-6 md:h-auto md:px-[22px] md:py-[11px] md:text-[17px]">
          <Edit2 className="size-3.5" />
          {currentBudget ? t("Edit My Budget") : t("Set My Budget")}
        </Button>
      </DialogTrigger>
      <DialogContent className="gap-5 rounded-[1.75rem] border-0 p-5 sm:max-w-[425px] sm:p-6 max-sm:top-auto max-sm:bottom-0 max-sm:w-full max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-[1.75rem] max-sm:pb-[max(env(safe-area-inset-bottom),1.5rem)] md:max-w-[560px] md:gap-7 md:rounded-[28px] md:p-10">
        <div aria-hidden className="mx-auto -mt-1 h-1.5 w-9 rounded-full bg-foreground/15 sm:hidden" />
        <DialogHeader className="space-y-1 text-left">
          <DialogTitle className="text-xl font-semibold tracking-tight md:text-[28px]">{t("Set Monthly Budget")}</DialogTitle>
          <DialogDescription className="text-[13px] leading-relaxed md:text-[15px]">
            {t("This is your personal monthly contribution to the family's total budget.")}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <label className="block px-1 text-[13px] text-muted-foreground">{t("Budget Amount (₹)")}</label>
          <div className="relative">
            <span aria-hidden className="absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground"><IndianRupee className="size-6 stroke-[2]" /></span>
            <Input
              type="number"
              placeholder={t("e.g. 15000")}
              className="num h-16 rounded-xl border border-input bg-card pl-11 text-4xl font-semibold tracking-tight shadow-none placeholder:text-xl placeholder:font-normal focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15 md:text-4xl md:h-20 md:text-5xl"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSave()}
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <Button variant="outline" className="btn-pill btn-secondary h-12 rounded-full border-0 bg-secondary text-[15px] font-medium text-secondary-foreground shadow-none hover:border-0 hover:bg-secondary/80 hover:text-secondary-foreground md:h-14 md:text-[17px]" onClick={() => setOpen(false)}>
            {t("Cancel")}
          </Button>
          <Button className="btn-pill btn-primary h-12 rounded-full text-[15px] font-semibold shadow-none hover:bg-primary/90 hover:shadow-none hover:brightness-100 md:h-14 md:text-[17px]" onClick={handleSave} disabled={mutation.isPending}>
            {mutation.isPending ? t("Saving...") : t("Save Budget")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

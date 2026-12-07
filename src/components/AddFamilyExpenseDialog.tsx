import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { playMoneyAnimation } from "@/components/MoneyAnimation";

import { createFamilyExpense, sendFamilyPush } from "@/lib/data";
import { useAuth } from "@/lib/auth";
import { formatDate, t, tk } from "@/lib/i18n";
import { todayISO } from "@/lib/expense-utils";
import { uploadToCloudinary } from "@/lib/cloudinary";
import { ExpenseForm, type ExpenseFormValues } from "@/components/ExpenseForm";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

/**
 * Add Family Expense — opens the app's single expense form full-screen and
 * saves the expense to the family (same data flow as before).
 */
export function AddFamilyExpenseDialog({
  familyId,
  customTrigger,
  onAdded,
  travel,
}: {
  familyId: string;
  customTrigger?: React.ReactNode;
  /** Travel Tracker Mode is on: the expense counts in its week; a paid week is closed (guard). */
  travel?: { guard: (date: string) => string | null };
  /** Called with the new expense so the chat can jump to it (it may be on an earlier day). */
  onAdded?: (e: { id: string; date: string; amount: number }) => void;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  /** One save path for manual and voice entries (same guard, same fields, same push). */
  async function saveFamilyExpense(values: ExpenseFormValues, file: File | null) {
      if (!user) throw new Error(t("Not authenticated"));
      const blocked = travel?.guard(values.date);
      if (blocked) throw new Error(blocked);

      let imageUrl = null;
      if (file) {
        try {
          const res = await uploadToCloudinary(file, setUploadProgress);
          imageUrl = res.url;
        } catch (err) {
          throw new Error(t("Failed to upload image."));
        }
      }

      const finalCategory = values.category === "Other" && values.customCategory?.trim()
        ? values.customCategory.trim()
        : values.category;

      const finalPaymentMethod =
        values.paymentType === "UPI"
          ? (values.upiApp === "Others" && values.customUpiApp?.trim()
              ? values.customUpiApp.trim()
              : values.upiApp || "UPI")
          : values.paymentType;

      return createFamilyExpense(familyId, user.uid, {
        title: values.title,
        amount: values.amount,
        category: finalCategory,
        date: values.date,
        description: values.description || "",
        imageUrl,
        paymentType: values.paymentType,
        paymentMethod: finalPaymentMethod,
        // only set when on: Firestore rejects undefined fields
        ...(travel ? { travel: true } : {}),
      });
  }

  async function saveVoiceOne(values: ExpenseFormValues) {
    const id = await saveFamilyExpense(values, null);
    if (travel) void sendFamilyPush({ type: "travel-expense", familyId, expenseId: id });
    lastVoice.current = { id, date: values.date, amount: Number(values.amount) || 0 };
  }
  const lastVoice = useRef<{ id: string; date: string; amount: number } | null>(null);

  function afterVoiceSave(saved: ExpenseFormValues[]) {
    if (!saved.length) return;
    queryClient.invalidateQueries({ queryKey: ["familyExpenses", familyId] });
    playMoneyAnimation({ type: "expense", amount: saved.reduce((s, v) => s + (Number(v.amount) || 0), 0) });
    const d = saved[0]!.date;
    toast.success(
      saved.length > 1
        ? t("{n} expenses added", { n: saved.length })
        : d === todayISO()
          ? t("Family expense added for today")
          : t("Family expense added for {date}", { date: formatDate(new Date(`${d}T00:00:00`), { day: "2-digit", month: "short", year: "numeric" }) }),
    );
    if (lastVoice.current) onAdded?.(lastVoice.current);
    lastVoice.current = null;
    setOpen(false);
  }

  const createMutation = useMutation({
    mutationFn: ({ values, file }: { values: ExpenseFormValues; file: File | null }) => saveFamilyExpense(values, file),
    onSuccess: (id, { values }) => {
      queryClient.invalidateQueries({ queryKey: ["familyExpenses", familyId] });
      playMoneyAnimation({ type: "expense", amount: Number(values.amount) || 0 });
      toast.success(
        values.date === todayISO()
          ? t("Family expense added for today")
          : t("Family expense added for {date}", { date: formatDate(new Date(`${values.date}T00:00:00`), { day: "2-digit", month: "short", year: "numeric" }) }),
      );
      onAdded?.({ id, date: values.date, amount: Number(values.amount) || 0 });
      if (travel) void sendFamilyPush({ type: "travel-expense", familyId, expenseId: id });
      setOpen(false);
      setUploadProgress(0);
    },
    onError: (error: any) => {
      toast.error(error.message || t("Failed to add family expense"));
      setUploadProgress(0);
    },
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {customTrigger ? customTrigger : (
          <Button className="btn-pill btn-primary h-11 w-full rounded-full text-[15px] font-medium shadow-none hover:bg-primary/90 hover:shadow-none hover:brightness-100 sm:w-auto">
            <Plus className="size-4" /> {t("Add Family Expense")}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="!left-0 !top-0 block h-[100dvh] w-full max-w-none !translate-x-0 !translate-y-0 overflow-y-auto rounded-none border-0 bg-background p-0 shadow-none sm:max-w-none sm:rounded-none data-[state=open]:zoom-in-100 md:left-[248px]! md:w-[calc(100%-248px)] [&>button:last-child]:hidden">
        <DialogTitle className="sr-only">{t("Add Family Expense")}</DialogTitle>
        <DialogDescription className="sr-only">{t("Add an expense to this family")}</DialogDescription>
        {open && (
          <ExpenseForm
            draftKey={`family-add:${familyId}:${travel ? "travel" : "group"}`}
            titleKey={travel ? tk("Add <accent>Travel Expense</accent>") : tk("Add <accent>Family Expense</accent>")}
            subtitle={travel ? t("Travel expense · counts in the week of the date you pick") : t("Shared with everyone in this family")}
            defaultValues={{
              title: "",
              amount: "" as unknown as number,
              category: "Food",
              customCategory: "",
              date: todayISO(),
              paymentType: "UPI",
              upiApp: "PhonePe",
              customUpiApp: "",
              description: "",
              isBudgetExpense: false,
            }}
            quickDates
            noFutureDates
            dateLabel={t("Expense date")}
            submitLabel={t("Add Expense")}
            pendingLabel={t("Adding Expense...")}
            isPending={createMutation.isPending}
            uploadProgress={uploadProgress}
            onBack={() => setOpen(false)}
            onSubmit={(values, { file }) => createMutation.mutate({ values, file })}
            voiceSave={{ one: saveVoiceOne, done: afterVoiceSave }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

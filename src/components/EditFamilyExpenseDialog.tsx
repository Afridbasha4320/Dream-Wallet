import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { updateFamilyExpense } from "@/lib/data";
import { t, tk } from "@/lib/i18n";
import { CATEGORY_NAMES, type FamilyExpense } from "@/lib/expense-utils";
import { uploadToCloudinary } from "@/lib/cloudinary";
import { ExpenseForm, UPI_APPS, PAYMENT_METHODS, type ExpenseFormValues } from "@/components/ExpenseForm";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

const UPI_IDS: readonly string[] = UPI_APPS.map((a) => a.id);
const PAYMENT_IDS: readonly string[] = PAYMENT_METHODS.map((m) => m.id);

/** The saved expense as form values (same rules as the personal Edit Expense page). */
function toFormValues(e: FamilyExpense): ExpenseFormValues {
  const isCustom = !!e.category && !CATEGORY_NAMES.includes(e.category) && e.category !== "Other";
  const savedType = e.paymentType && PAYMENT_IDS.includes(e.paymentType) ? e.paymentType : undefined;
  const method = e.paymentMethod || "";
  const upi = savedType === "UPI";
  return {
    title: e.title || "",
    amount: Math.abs(Number(e.amount) || 0),
    category: isCustom ? "Other" : e.category || "Other",
    customCategory: isCustom ? e.category : "",
    date: e.date || "",
    paymentType: savedType || "UPI",
    upiApp: upi ? (UPI_IDS.includes(method) ? method : method && method !== "UPI" ? "Others" : "PhonePe") : "PhonePe",
    customUpiApp: upi && method && method !== "UPI" && !UPI_IDS.includes(method) ? method : "",
    description: e.description || "",
    isBudgetExpense: false,
  };
}

/**
 * Edit a group expense in the same full-screen form used to add it. Only the person who added
 * it can save (Firestore rules); everyone sees the change live, with an "Edited" mark.
 */
export function EditFamilyExpenseDialog({
  familyId,
  expense,
  open,
  onOpenChange,
  guard,
}: {
  familyId: string;
  expense: FamilyExpense;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Travel Tracker expense: returns a message when the picked date falls in a paid week. */
  guard?: (date: string) => string | null;
}) {
  const queryClient = useQueryClient();
  const [uploadProgress, setUploadProgress] = useState(0);
  const initial = toFormValues(expense);

  const save = useMutation({
    mutationFn: async ({ values, file, imageRemoved }: { values: ExpenseFormValues; file: File | null; imageRemoved: boolean }) => {
      if (guard && values.date !== expense.date) {
        const blocked = guard?.(values.date);
        if (blocked) throw new Error(blocked);
      }
      let imageUrl = imageRemoved ? null : expense.imageUrl ?? null;
      if (file) {
        try {
          imageUrl = (await uploadToCloudinary(file, setUploadProgress)).url;
        } catch {
          throw new Error(t("Failed to upload image. Please try again."));
        }
      }
      const category = values.category === "Other" && values.customCategory?.trim() ? values.customCategory.trim() : values.category;
      // Payment is saved only if the expense had one or the person changed it.
      const paymentChanged =
        values.paymentType !== initial.paymentType ||
        values.upiApp !== initial.upiApp ||
        (values.customUpiApp || "") !== (initial.customUpiApp || "");
      const payment =
        expense.paymentType || paymentChanged
          ? {
              paymentType: values.paymentType,
              paymentMethod:
                values.paymentType === "UPI"
                  ? values.upiApp === "Others" && values.customUpiApp?.trim()
                    ? values.customUpiApp.trim()
                    : values.upiApp || "UPI"
                  : values.paymentType,
            }
          : {};
      await updateFamilyExpense(familyId, expense.id, {
        title: values.title,
        amount: Math.abs(Number(values.amount)),
        category,
        date: values.date,
        description: values.description || "",
        imageUrl,
        ...payment,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["familyExpenses", familyId] });
      toast.success(t("Expense updated successfully!"));
      setUploadProgress(0);
      onOpenChange(false);
    },
    onError: (error: any) => {
      toast.error(error?.message || t("Failed to update expense"));
      setUploadProgress(0);
    },
  });

  return (
    <Dialog open={open} onOpenChange={(v) => !save.isPending && onOpenChange(v)}>
      <DialogContent className="!left-0 !top-0 block h-[100dvh] w-full max-w-none !translate-x-0 !translate-y-0 overflow-y-auto rounded-none border-0 bg-background p-0 shadow-none sm:max-w-none sm:rounded-none data-[state=open]:zoom-in-100 md:left-[248px]! md:w-[calc(100%-248px)] [&>button:last-child]:hidden">
        <DialogTitle className="sr-only">{t("Edit")}</DialogTitle>
        <DialogDescription className="sr-only">{t("Changes show for everyone in the group")}</DialogDescription>
        {open && (
          <ExpenseForm
            key={expense.id}
            draftKey={`family-edit:${familyId}:${expense.id}`}
            titleKey={guard ? tk("Edit <accent>Travel Expense</accent>") : tk("Edit <accent>Family Expense</accent>")}
            subtitle={t("Changes show for everyone in the group")}
            defaultValues={initial}
            existingImageUrl={expense.imageUrl ?? null}
            quickDates
            noFutureDates
            dateLabel={t("Expense date")}
            submitLabel={t("Save Changes")}
            pendingLabel={t("Saving...")}
            isPending={save.isPending}
            uploadProgress={uploadProgress}
            onBack={() => onOpenChange(false)}
            onSubmit={(values, { file, imageRemoved }) => save.mutate({ values, file, imageRemoved })}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { playMoneyAnimation } from "@/components/MoneyAnimation";

import { createFamilyExpense } from "@/lib/data";
import { useAuth } from "@/lib/auth";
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
export function AddFamilyExpenseDialog({ familyId, customTrigger }: { familyId: string, customTrigger?: React.ReactNode }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const createMutation = useMutation({
    mutationFn: async ({ values, file }: { values: ExpenseFormValues; file: File | null }) => {
      if (!user) throw new Error("Not authenticated");

      let imageUrl = null;
      if (file) {
        try {
          const res = await uploadToCloudinary(file, setUploadProgress);
          imageUrl = res.url;
        } catch (err) {
          throw new Error("Failed to upload image.");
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

      await createFamilyExpense(familyId, user.uid, {
        title: values.title,
        amount: values.amount,
        category: finalCategory,
        date: values.date,
        description: values.description || "",
        imageUrl,
        paymentType: values.paymentType,
        paymentMethod: finalPaymentMethod,
      });
    },
    onSuccess: (_data, { values }) => {
      queryClient.invalidateQueries({ queryKey: ["familyExpenses", familyId] });
      playMoneyAnimation({ type: "expense", amount: Number(values.amount) || 0 });
      toast.success("Family expense added!");
      setOpen(false);
      setUploadProgress(0);
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to add family expense");
      setUploadProgress(0);
    },
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {customTrigger ? customTrigger : (
          <Button className="btn-pill btn-primary h-11 w-full rounded-full text-[15px] font-medium shadow-none hover:bg-primary/90 hover:shadow-none hover:brightness-100 sm:w-auto">
            <Plus className="size-4" /> Add Family Expense
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="!left-0 !top-0 block h-[100dvh] w-full max-w-none !translate-x-0 !translate-y-0 overflow-y-auto rounded-none border-0 bg-background p-0 shadow-none sm:max-w-none sm:rounded-none data-[state=open]:zoom-in-100 md:left-[248px]! md:w-[calc(100%-248px)] [&>button:last-child]:hidden">
        <DialogTitle className="sr-only">Add Family Expense</DialogTitle>
        <DialogDescription className="sr-only">Add an expense to this family</DialogDescription>
        {open && (
          <ExpenseForm
            titlePrefix="Add"
            titleAccent="Family Expense"
            subtitle="Shared with everyone in this family"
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
            submitLabel="Add Expense"
            pendingLabel="Adding Expense..."
            isPending={createMutation.isPending}
            uploadProgress={uploadProgress}
            onBack={() => setOpen(false)}
            onSubmit={(values, { file }) => createMutation.mutate({ values, file })}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

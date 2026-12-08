import { deleteField } from "firebase/firestore";
import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { useAuth } from "@/lib/auth";
import { fetchExpense, saveExpense, removeExpense } from "@/lib/data";
import { CATEGORY_NAMES } from "@/lib/expense-utils";
import { uploadToCloudinary } from "@/lib/cloudinary";
import { FullPageLoader } from "@/components/Loader";
import { t, tk } from "@/lib/i18n";
import { ExpenseForm, UPI_APPS, PAYMENT_METHODS, type ExpenseFormValues } from "@/components/ExpenseForm";

export const Route = createFileRoute("/edit-expense/$id")({
  component: EditExpenseRoute,
});

const UPI_IDS: readonly string[] = UPI_APPS.map((a) => a.id);
const PAYMENT_IDS: readonly string[] = PAYMENT_METHODS.map((m) => m.id);

function EditExpenseRoute() {
  const { id } = Route.useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [uploadProgress, setUploadProgress] = useState(0);

  const { data: expense, isLoading } = useQuery({
    queryKey: ["expense", id],
    queryFn: () => fetchExpense(id),
    enabled: !!id,
  });

  useEffect(() => {
    if (expense && expense.userId !== user?.uid) {
      toast.error(t("You do not have permission to edit this expense"));
      navigate({ to: "/expenses" });
    }
  }, [expense, user, navigate]);

  // Prefill the shared form from the saved expense
  const isCustom = !!expense?.category && !CATEGORY_NAMES.includes(expense.category) && expense.category !== "Other";
  const savedPaymentType = expense?.paymentType && PAYMENT_IDS.includes(expense.paymentType) ? expense.paymentType : undefined;
  const savedMethod = expense?.paymentMethod || "";
  const initialValues: ExpenseFormValues = {
    title: expense?.title || "",
    amount: (expense ? Math.abs(expense.amount) : "") as unknown as number,
    entryType: expense?.isBudgetExpense && expense.amount < 0 ? "profit" : "expense",
    category: isCustom ? "Other" : (expense?.category || "Other"),
    customCategory: isCustom ? expense!.category : "",
    date: expense?.date || "",
    paymentType: savedPaymentType || "UPI",
    upiApp:
      savedPaymentType === "UPI"
        ? UPI_IDS.includes(savedMethod) ? savedMethod : savedMethod && savedMethod !== "UPI" ? "Others" : "PhonePe"
        : "PhonePe",
    customUpiApp:
      savedPaymentType === "UPI" && savedMethod && savedMethod !== "UPI" && !UPI_IDS.includes(savedMethod) ? savedMethod : "",
    description: expense?.description || "",
    isBudgetExpense: !!expense?.isBudgetExpense,
    budgetMonth: expense?.budgetMonth || "",
  };

  const backTo = expense?.isBudgetExpense ? "/budget" : "/expenses";

  const updateMutation = useMutation({
    mutationFn: async ({ values, file, imageRemoved }: { values: ExpenseFormValues; file: File | null; imageRemoved: boolean }) => {
      let imageUrl = expense?.imageUrl ?? null;

      if (imageRemoved) {
        imageUrl = null;
      }

      if (file) {
        try {
          const res = await uploadToCloudinary(file, setUploadProgress);
          imageUrl = res.url;
        } catch (err) {
          throw new Error(t("Failed to upload image. Please try again."));
        }
      }

      const finalCategory = values.category === "Other" && values.customCategory?.trim()
        ? values.customCategory.trim()
        : values.category;

      // Payment details are saved only if the expense already had them or the user changed them,
      // so older expenses never get a payment method they didn't choose.
      const paymentChanged =
        values.paymentType !== initialValues.paymentType ||
        values.upiApp !== initialValues.upiApp ||
        (values.customUpiApp || "") !== (initialValues.customUpiApp || "");
      const payment =
        savedPaymentType || paymentChanged
          ? {
              paymentType: values.paymentType,
              paymentMethod:
                values.paymentType === "UPI"
                  ? (values.upiApp === "Others" && values.customUpiApp?.trim()
                      ? values.customUpiApp.trim()
                      : values.upiApp || "UPI")
                  : values.paymentType,
            }
          : {};

      await saveExpense(id, {
        title: values.title,
        // Budget profit stays negative; everything else keeps the sign it was saved with.
        amount: expense?.isBudgetExpense
          ? values.entryType === "profit" ? -Math.abs(values.amount) : Math.abs(values.amount)
          : (expense && expense.amount < 0 ? -Math.abs(values.amount) : values.amount),
        category: finalCategory,
        date: values.date,
        description: values.description || "",
        imageUrl,
        isBudgetExpense: expense?.isBudgetExpense,
        // Chosen month, or cleared back to "the month of the date".
        budgetMonth: values.budgetMonth || deleteField(),
        ...payment,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["expenses", user?.uid] });
      queryClient.invalidateQueries({ queryKey: ["expense", id] });
      queryClient.invalidateQueries({ queryKey: ["budgets"] });
      toast.success(t("Expense updated successfully!"));
      navigate({ to: backTo });
    },
    onError: (error: any) => {
      toast.error(error.message || t("Failed to update expense"));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      await removeExpense(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["expenses", user?.uid] });
      toast.success(t("Expense deleted successfully!"));
      navigate({ to: backTo });
    },
    onError: (error: any) => {
      toast.error(error.message || t("Failed to delete expense"));
    },
  });

  if (isLoading) return <FullPageLoader label={t("Loading expense...")} />;
  if (!expense) return <div className="fade-in py-20 text-center text-muted-foreground">{t("Expense not found")}</div>;

  return (
    <ExpenseForm
      key={expense.id}
      draftKey={`edit:${expense.id}`}
      titleKey={expense.isBudgetExpense ? tk("Edit <accent>Budget Expense</accent>") : tk("Edit <accent>Expense</accent>")}
      subtitle={t("Update transaction details")}
      defaultValues={initialValues}
      monthChoice
      existingImageUrl={expense.imageUrl ?? null}
      submitLabel={t("Save Changes")}
      pendingLabel={t("Saving...")}
      isPending={updateMutation.isPending}
      uploadProgress={uploadProgress}
      onBack={() => {
        if (router.history.canGoBack()) {
          router.history.back();
        } else {
          navigate({ to: backTo });
        }
      }}
      onSubmit={(values, { file, imageRemoved }) => updateMutation.mutate({ values, file, imageRemoved })}
      onDelete={() => deleteMutation.mutate()}
      deletePending={deleteMutation.isPending}
    />
  );
}

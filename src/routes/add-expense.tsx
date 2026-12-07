import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { useAuth } from "@/lib/auth";
import { createExpense } from "@/lib/data";
import { playMoneyAnimation } from "@/components/MoneyAnimation";
import { todayISO, currentMonthKey, monthLabel } from "@/lib/expense-utils";
import { uploadToCloudinary } from "@/lib/cloudinary";
import { ExpenseForm, type ExpenseFormValues } from "@/components/ExpenseForm";
import { t, tk } from "@/lib/i18n";

type AddExpenseSearch = {
  source?: string;
  isBudget?: boolean;
  month?: string;
};

export const Route = createFileRoute("/add-expense")({
  validateSearch: (search: Record<string, unknown>): AddExpenseSearch => {
    return {
      source: (search.source as string) || undefined,
      isBudget:
        search.isBudget !== undefined
          ? search.isBudget === true || search.isBudget === "true" || search.source === "budget"
          : search.source === "budget" ? true : undefined,
      month: (search.month as string) || undefined,
    };
  },
  component: AddExpenseRoute,
});

type FormValues = ExpenseFormValues;

function AddExpenseRoute() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const search = Route.useSearch();
  const isBudgetMode = !!search.isBudget || search.source === "budget";
  const targetMonth = search.month;

  const [uploadProgress, setUploadProgress] = useState(0);

  const getDefaultDate = () => {
    if (isBudgetMode && targetMonth) {
      if (targetMonth === currentMonthKey()) {
        return todayISO();
      }
      return `${targetMonth}-01`;
    }
    return todayISO();
  };

  /** One save path for manual and voice entries, so totals, budgets and history update the same way. */
  async function saveExpense(values: FormValues, file: File | null) {
      if (!user) throw new Error(t("Not logged in"));

      let imageUrl: string | null = null;
      if (file) {
        try {
          const res = await uploadToCloudinary(file, setUploadProgress);
          imageUrl = res.url;
        } catch (err) {
          throw new Error(t("Failed to upload receipt image. Please try again."));
        }
      }

      const finalCategory =
        values.category === "Other" && values.customCategory?.trim()
          ? values.customCategory.trim()
          : values.category;

      const finalPaymentMethod =
        values.paymentType === "UPI"
          ? (values.upiApp === "Others" && values.customUpiApp?.trim()
              ? values.customUpiApp.trim()
              : values.upiApp || "UPI")
          : values.paymentType;

      await createExpense(user.uid, {
        title: values.title,
        amount: values.entryType === "profit" ? -Math.abs(values.amount) : Math.abs(values.amount),
        category: finalCategory,
        date: values.date,
        description: values.description || "",
        imageUrl,
        isBudgetExpense: isBudgetMode,
        paymentType: values.paymentType,
        paymentMethod: finalPaymentMethod,
      });
  }

  const createMutation = useMutation({
    mutationFn: ({ values, file }: { values: FormValues; file: File | null }) => saveExpense(values, file),
    onSuccess: (_data, { values }) => {
      queryClient.invalidateQueries({ queryKey: ["expenses"] });
      queryClient.invalidateQueries({ queryKey: ["budgets"] });
      const isProfit = isBudgetMode && values.entryType === "profit";
      playMoneyAnimation({ type: isProfit ? "income" : "expense", amount: Number(values.amount) || 0 });
      // Any date is allowed; the entry counts in its own month, so the budget page opens on that month.
      const savedMonth = values.date.slice(0, 7);
      const otherMonth = isBudgetMode && savedMonth !== (targetMonth ?? currentMonthKey());
      toast.success(
        isProfit
          ? t("Profit added to your budget!")
          : otherMonth
            ? t("Budget expense added to {month}.", { month: monthLabel(savedMonth) })
            : isBudgetMode
              ? t("Budget expense added successfully!")
              : t("Expense added successfully!"),
      );
      if (isBudgetMode) {
        navigate({ to: "/budget", search: { month: savedMonth } });
      } else {
        navigate({ to: "/" });
      }
    },
    onError: (error: any) => {
      toast.error(error.message || t("Failed to add expense"));
    },
  });

  /** After voice entries were confirmed and saved (one or more). */
  function afterVoiceSave(saved: FormValues[]) {
    if (!saved.length) return;
    queryClient.invalidateQueries({ queryKey: ["expenses"] });
    queryClient.invalidateQueries({ queryKey: ["budgets"] });
    const total = saved.reduce((sum, v) => sum + (v.entryType === "profit" ? 0 : Math.abs(Number(v.amount) || 0)), 0);
    playMoneyAnimation({ type: total > 0 ? "expense" : "income", amount: total || Math.abs(Number(saved[0]!.amount) || 0) });
    toast.success(
      saved.length === 1
        ? isBudgetMode
          ? t("Budget expense added successfully!")
          : t("Expense added successfully!")
        : t("{n} expenses added", { n: saved.length }),
    );
    if (isBudgetMode) navigate({ to: "/budget", search: { month: saved[0]!.date.slice(0, 7) } });
    else navigate({ to: "/" });
  }

  function handleBack() {
    if (isBudgetMode) {
      navigate({ to: "/budget", search: targetMonth ? { month: targetMonth } : {} });
    } else if (window.history.length > 1) {
      window.history.back();
    } else {
      navigate({ to: "/" });
    }
  }

  return (
    <ExpenseForm
      draftKey={isBudgetMode ? "add-budget" : "add"}
      budgetMonth={isBudgetMode ? targetMonth : undefined}
      titleKey={isBudgetMode ? tk("Add <accent>Budget Expense</accent>") : tk("Add <accent>Expense</accent>")}
      subtitle={isBudgetMode ? undefined : t("Track your spending in seconds")}
      defaultValues={{
        title: "",
        amount: "" as unknown as number,
        category: "Food",
        customCategory: "",
        date: getDefaultDate(),
        paymentType: "UPI",
        upiApp: "PhonePe",
        customUpiApp: "",
        description: "",
        isBudgetExpense: isBudgetMode,
        entryType: "expense",
      }}
      submitLabel={t("Add Expense")}
      pendingLabel={t("Adding Expense...")}
      isPending={createMutation.isPending}
      uploadProgress={uploadProgress}
      onBack={handleBack}
      onSubmit={(values, { file }) => createMutation.mutate({ values, file })}
      voiceSave={{ one: (values) => saveExpense(values, null), done: afterVoiceSave }}
    />
  );
}

import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, X, ImagePlus, Plus } from "lucide-react";
import { toast } from "sonner";
import { playMoneyAnimation } from "@/components/MoneyAnimation";

import { useAuth } from "@/lib/auth";
import { t, tCategory, tk } from "@/lib/i18n";
import { createExpense } from "@/lib/data";
import { todayISO, CATEGORY_NAMES, currentMonthKey, daysInMonth } from "@/lib/expense-utils";
import { uploadToCloudinary } from "@/lib/cloudinary";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

const formSchema = z.object({
  title: z.string().min(2, tk("Title must be at least 2 characters")).max(50, tk("Title is too long")),
  amount: z.coerce.number().positive(tk("Amount must be greater than 0")),
  category: z.string().min(1, tk("Please select a category")),
  customCategory: z.string().max(30, tk("Custom category name is too long")).optional(),
  date: z.string().min(1, tk("Please select a date")),
  description: z.string().max(200, tk("Description is too long")).optional(),
});

interface Props {
  selectedMonth: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: React.ReactNode;
}

export function AddBudgetExpenseDialog({
  selectedMonth,
  open: controlledOpen,
  onOpenChange: setControlledOpen,
  trigger,
}: Props) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;
  const setOpen = isControlled ? setControlledOpen! : setInternalOpen;
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const getDefaultDate = (m: string) => {
    if (m === currentMonthKey()) {
      return todayISO();
    }
    return `${m}-01`;
  };

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      title: "",
      amount: "" as unknown as number,
      category: "Food",
      customCategory: "",
      date: getDefaultDate(selectedMonth),
      description: "",
    },
  });

  useEffect(() => {
    if (open) {
      form.reset({
        title: "",
        amount: "" as unknown as number,
        category: "Food",
        customCategory: "",
        date: getDefaultDate(selectedMonth),
        description: "",
      });
      clearImage();
    }
  }, [open, selectedMonth]);

  const selectedCategory = form.watch("category");

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) {
      if (selected.size > 5 * 1024 * 1024) {
        toast.error(t("Image must be less than 5MB"));
        return;
      }
      setImageFile(selected);
      const reader = new FileReader();
      reader.onloadend = () => setPreview(reader.result as string);
      reader.readAsDataURL(selected);
    }
  };

  const clearImage = () => {
    setImageFile(null);
    setPreview(null);
  };

  const createMutation = useMutation({
    mutationFn: async (values: z.infer<typeof formSchema>) => {
      if (!user) throw new Error(t("Not logged in"));

      let imageUrl = null;
      if (imageFile) {
        try {
          const res = await uploadToCloudinary(imageFile);
          imageUrl = res.url;
        } catch (error) {
          throw new Error(t("Failed to upload image. Please try again."));
        }
      }

      const finalCategory = values.category === "Other" && values.customCategory?.trim()
        ? values.customCategory.trim()
        : values.category;

      await createExpense(user.uid, {
        title: values.title,
        amount: values.amount,
        category: finalCategory,
        date: values.date,
        description: values.description || "",
        imageUrl,
        isBudgetExpense: true,
      });
    },
    onSuccess: (_data, values) => {
      queryClient.invalidateQueries({ queryKey: ["expenses"] });
      playMoneyAnimation({ type: "expense", amount: Number(values.amount) || 0 });
      toast.success(t("Budget expense added!"));
      setOpen(false);
      form.reset();
      clearImage();
    },
    onError: (error: any) => {
      toast.error(error.message || t("Failed to add expense"));
    },
  });

  function onSubmit(values: z.infer<typeof formSchema>) {
    if (values.category === "Other" && !values.customCategory?.trim()) {
      form.setError("customCategory", { type: "manual", message: t("Please specify a category") });
      return;
    }
    createMutation.mutate(values);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger !== undefined ? (
        trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>
      ) : (
        <DialogTrigger asChild>
          <Button className="btn-pill btn-primary h-10 gap-2 rounded-full px-4 text-[15px] font-medium shadow-none hover:bg-primary/90 hover:shadow-none hover:brightness-100">
            <Plus className="size-4" /> {t("Add Expense")}
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="max-h-[92vh] gap-5 overflow-y-auto rounded-[1.75rem] border-0 p-5 sm:max-w-[500px] sm:p-6 max-sm:top-auto max-sm:bottom-0 max-sm:w-full max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-[1.75rem] max-sm:pb-[max(env(safe-area-inset-bottom),1.5rem)] md:max-w-[560px] md:gap-7 md:rounded-[28px] md:p-10">
        <div aria-hidden className="mx-auto -mt-1 h-1.5 w-9 rounded-full bg-foreground/15 sm:hidden" />
        <DialogHeader className="space-y-1 text-left">
          <DialogTitle className="text-xl font-semibold tracking-tight md:text-[28px]">{t("Add Budget Expense")}</DialogTitle>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
            <div className="stagger grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="amount"
                render={({ field }) => (
                  <FormItem className="sm:col-span-2">
                    <FormLabel className="px-1 text-[13px] font-normal text-muted-foreground">{t("Amount")}</FormLabel>
                    <FormControl>
                      <div className="relative">
                        <span className="absolute top-1/2 left-4 -translate-y-1/2 text-2xl font-medium text-muted-foreground">₹</span>
                        <Input
                          type="number"
                          step="0.01"
                          placeholder="0.00"
                          className="num h-16 rounded-xl border border-input bg-card pl-11 text-4xl font-semibold tracking-tight shadow-none placeholder:text-muted-foreground/40 focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15 md:text-4xl md:h-20 md:text-5xl"
                          {...field}
                          value={field.value ?? ""}
                        />
                      </div>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="title"
                render={({ field }) => (
                  <FormItem className="sm:col-span-2">
                    <FormLabel className="px-1 text-[13px] font-normal text-muted-foreground">{t("Expense Name")}</FormLabel>
                    <FormControl>
                      <Input placeholder={t("e.g. Grocery Shopping")} className="h-12 rounded-xl border border-input bg-card px-4 text-[16px] shadow-none focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="category"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="px-1 text-[13px] font-normal text-muted-foreground">{t("Category")}</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger className="h-12 w-full rounded-xl border border-input bg-card px-4 text-[16px] shadow-none focus:border-primary">
                          <SelectValue placeholder={t("Select a category")} />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent className="rounded-2xl p-1">
                        {CATEGORY_NAMES.map((cat) => (
                          <SelectItem key={cat} value={cat} className="min-h-10 rounded-xl text-[15px]">
                            {tCategory(cat)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="date"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="px-1 text-[13px] font-normal text-muted-foreground">{t("Date")}</FormLabel>
                    <FormControl>
                      <Input
                        type="date"
                        className="h-12 rounded-xl border border-input bg-card px-4 text-[16px] shadow-none focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15"
                        min={`${selectedMonth}-01`}
                        max={`${selectedMonth}-${String(daysInMonth(selectedMonth)).padStart(2, "0")}`}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {selectedCategory === "Other" && (
                <FormField
                  control={form.control}
                  name="customCategory"
                  render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel className="px-1 text-[13px] font-normal text-muted-foreground">{t("Custom Category Name")}</FormLabel>
                      <FormControl>
                        <Input placeholder={t("e.g. Subscriptions, Pet Care")} className="h-12 rounded-xl border border-input bg-card px-4 text-[16px] shadow-none focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}

              <div className="space-y-2 sm:col-span-2">
                <label className="block px-1 text-[13px] text-muted-foreground peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                  {t("Receipt Image (Optional)")}
                </label>
                {preview ? (
                  <div className="pop-in relative aspect-[3/4] w-full max-w-[140px] overflow-hidden rounded-xl bg-card p-1 shadow-[var(--shadow-card)]">
                    <img
                      src={preview}
                      alt={t("Receipt preview")}
                      className="h-full w-full rounded-lg object-cover"
                    />
                    <button
                      type="button"
                      onClick={clearImage}
                      className="absolute top-2.5 right-2.5 grid size-7 place-items-center rounded-full bg-black/55 text-white transition-[background-color,scale] duration-200 hover:bg-black/70 active:scale-90"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="group relative overflow-hidden rounded-xl border border-dashed border-input bg-card transition-colors duration-300 hover:border-primary/60 hover:bg-primary/[0.03]">
                    <input
                      type="file"
                      accept="image/*"
                      className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
                      onChange={handleImageChange}
                    />
                    <div className="flex items-center gap-3 p-3.5 text-left">
                      <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                        <ImagePlus className="size-5" />
                      </div>
                      <p className="text-[15px] text-muted-foreground">{t("Tap to upload a receipt")}</p>
                    </div>
                  </div>
                )}
              </div>

              <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                  <FormItem className="sm:col-span-2">
                    <FormLabel className="px-1 text-[13px] font-normal text-muted-foreground">{t("Description (Optional)")}</FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder={t("Add any additional details here...")}
                        className="h-20 resize-none rounded-xl border border-input bg-card px-4 py-3 text-[16px] shadow-none focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <Button
              type="submit"
              className="btn-pill btn-primary h-12 w-full rounded-full text-[16px] font-semibold md:h-14 md:text-[17px] shadow-none hover:bg-primary/90 hover:shadow-none hover:brightness-100"
              disabled={createMutation.isPending}
            >
              {createMutation.isPending && <Loader2 className="mr-2 size-4 animate-spin" />}
              {t("Save Expense")}
            </Button>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

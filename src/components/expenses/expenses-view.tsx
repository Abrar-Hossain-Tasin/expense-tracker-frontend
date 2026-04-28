"use client";

import { MonthPicker } from "@/components/app/month-picker";
import { PageHeading } from "@/components/app/page-heading";
import { StatCard } from "@/components/app/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { expensesApi, usersApi } from "@/lib/api";
import { formatCurrency } from "@/lib/formatters";
import { toMonthKey } from "@/lib/month";
import type { SplitType } from "@/lib/types";
import { useAuth } from "@/providers/auth-provider";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { endOfMonth, format, parseISO, startOfMonth } from "date-fns";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { CalendarRange, PieChart, Plus, ReceiptText, Trash2 } from "lucide-react";
import { startTransition, useDeferredValue, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

const splitTypes: Array<{ value: SplitType; label: string }> = [
  { value: "EQUAL", label: "Equal" },
  { value: "PERCENT", label: "Percentage" },
  { value: "RATIO", label: "Ratio" },
  { value: "FIXED", label: "Fixed" },
];

const expenseSchema = z.object({
  title: z.string().min(1, "Title is required."),
  category: z.string().min(1, "Category is required."),
  totalAmount: z.coerce.number().positive("Total must be greater than zero."),
  expenseDate: z.string().min(1, "Expense date is required."),
  splitType: z.enum(["EQUAL", "PERCENT", "RATIO", "FIXED"]),
  recurring: z.boolean(),
  splits: z.array(
    z.object({
      userId: z.number(),
      shareValue: z.coerce.number().min(0),
    }),
  ),
});

type ExpenseFormValues = z.infer<typeof expenseSchema>;

function calculateEqualShares(totalAmount: number, count: number) {
  if (!count) {
    return [];
  }

  const totalCents = Math.round((totalAmount || 0) * 100);
  const baseShare = Math.floor(totalCents / count);
  const remainder = totalCents % count;

  return Array.from({ length: count }, (_, index) => (baseShare + (index < remainder ? 1 : 0)) / 100);
}

export function ExpensesView() {
  const queryClient = useQueryClient();
  const { isAdmin } = useAuth();
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const deferredMonth = useDeferredValue(month);
  const monthKey = toMonthKey(deferredMonth);

  const expensesQuery = useQuery({
    queryKey: ["expenses", monthKey],
    queryFn: () => expensesApi.list(monthKey),
  });

  const usersQuery = useQuery({
    queryKey: ["users", "active"],
    queryFn: () => usersApi.list(true),
  });

  const users = useMemo(() => usersQuery.data ?? [], [usersQuery.data]);
  const expenses = useMemo(() => expensesQuery.data ?? [], [expensesQuery.data]);

  const form = useForm<ExpenseFormValues>({
    resolver: zodResolver(expenseSchema) as never,
    defaultValues: {
      title: "",
      category: "",
      totalAmount: 0,
      expenseDate: format(new Date(), "yyyy-MM-dd"),
      splitType: "EQUAL",
      recurring: false,
      splits: [],
    },
  });

  const { control, register, reset, setValue, handleSubmit } = form;
  const { fields, replace } = useFieldArray({
    control,
    name: "splits",
  });

  const watchedType = useWatch({ control, name: "splitType" });
  const watchedTotal = Number(useWatch({ control, name: "totalAmount" }) || 0);
  const watchedRecurring = useWatch({ control, name: "recurring" });
  const rawWatchedSplits = useWatch({ control, name: "splits" });
  const watchedSplits = useMemo(() => rawWatchedSplits ?? [], [rawWatchedSplits]);

  useEffect(() => {
    if (!dialogOpen) {
      return;
    }

    replace(
      users.map((user) => ({
        userId: user.id,
        shareValue: watchedType === "RATIO" ? 1 : 0,
      })),
    );
  }, [dialogOpen, replace, users, watchedType]);

  useEffect(() => {
    if (!dialogOpen) {
      reset({
        title: "",
        category: "",
        totalAmount: 0,
        expenseDate: format(new Date(), "yyyy-MM-dd"),
        splitType: "EQUAL",
        recurring: false,
        splits: [],
      });
    }
  }, [dialogOpen, reset]);

  const computedAmounts = useMemo(() => {
    if (!watchedSplits.length) {
      return [];
    }

    if (watchedType === "EQUAL") {
      return calculateEqualShares(watchedTotal, watchedSplits.length);
    }

    if (watchedType === "PERCENT") {
      return watchedSplits.map((split) => (watchedTotal * split.shareValue) / 100);
    }

    if (watchedType === "FIXED") {
      return watchedSplits.map((split) => split.shareValue);
    }

    const ratioTotal = watchedSplits.reduce((sum, split) => sum + split.shareValue, 0);
    return watchedSplits.map((split) =>
      ratioTotal ? (watchedTotal * split.shareValue) / ratioTotal : 0,
    );
  }, [watchedSplits, watchedTotal, watchedType]);

  const remainingPercent = watchedType === "PERCENT"
    ? 100 - watchedSplits.reduce((sum, split) => sum + split.shareValue, 0)
    : 0;
  const remainingFixed = watchedType === "FIXED"
    ? watchedTotal - watchedSplits.reduce((sum, split) => sum + split.shareValue, 0)
    : 0;
  const ratioTotal = watchedType === "RATIO"
    ? watchedSplits.reduce((sum, split) => sum + split.shareValue, 0)
    : 0;

  const createExpenseMutation = useMutation({
    mutationFn: expensesApi.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["expenses"] });
      queryClient.invalidateQueries({ queryKey: ["settlements"] });
      toast.success("House expense recorded.");
      setDialogOpen(false);
    },
    onError: () => toast.error("Could not save that expense right now."),
  });

  const deleteMutation = useMutation({
    mutationFn: expensesApi.bulkDelete,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["expenses"] });
      queryClient.invalidateQueries({ queryKey: ["settlements"] });
      setSelectedIds([]);
      toast.success("Selected expenses removed.");
    },
    onError: () => toast.error("Bulk delete failed."),
  });

  const totals = useMemo(() => {
    const total = expenses.reduce((sum, expense) => sum + expense.totalAmount, 0);
    return {
      total,
      recurring: expenses.filter((expense) => expense.recurring).length,
      categories: new Set(expenses.map((expense) => expense.category)).size,
      average: expenses.length ? total / expenses.length : 0,
    };
  }, [expenses]);

  const onSubmit = handleSubmit((values) => {
    if (values.splitType === "PERCENT" && Math.abs(remainingPercent) > 0.01) {
      toast.error("Percent split must total exactly 100%.");
      return;
    }
    if (values.splitType === "FIXED" && Math.abs(remainingFixed) > 0.01) {
      toast.error("Fixed split must match the total amount.");
      return;
    }
    if (values.splitType === "RATIO" && ratioTotal <= 0) {
      toast.error("Ratio split needs at least one positive value.");
      return;
    }

    createExpenseMutation.mutate({
      title: values.title,
      category: values.category,
      totalAmount: values.totalAmount,
      expenseDate: values.expenseDate,
      splitType: values.splitType,
      recurring: values.recurring,
      splits: values.splits.map((split, index) => ({
        userId: split.userId,
        shareValue:
          values.splitType === "EQUAL"
            ? computedAmounts[index] ?? 0
            : split.shareValue,
      })),
    });
  });

  return (
    <div className="space-y-8">
      <PageHeading
        eyebrow="House costs"
        title="Shared expenses"
        description="Track utilities, supplies, and anything else the house takes on together, with split math that updates live before you submit."
        actions={
          <>
            <MonthPicker
              value={month}
              onChange={(nextMonth) => startTransition(() => setMonth(nextMonth))}
            />
            {isAdmin && selectedIds.length ? (
              <Button
                variant="outline"
                className="h-11 rounded-xl border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/15"
                onClick={() => deleteMutation.mutate(selectedIds)}
              >
                <Trash2 className="mr-2 h-4 w-4" />
                Delete selected
              </Button>
            ) : null}
            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
              <DialogTrigger asChild>
                <Button className="h-11 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90">
                  <Plus className="mr-2 h-4 w-4" />
                  Add expense
                </Button>
              </DialogTrigger>
              <DialogContent className="max-h-[90vh] overflow-y-auto border-border/70 bg-card/95 sm:max-w-4xl">
                <DialogHeader>
                  <DialogTitle className="font-sans text-2xl font-semibold text-foreground">
                    New house expense
                  </DialogTitle>
                  <DialogDescription className="text-sm text-muted-foreground">
                    Choose the split style first, then refine the member shares below.
                  </DialogDescription>
                </DialogHeader>

                <form className="space-y-6" onSubmit={onSubmit}>
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="title">Title</Label>
                      <Input id="title" placeholder="Electric bill" {...register("title")} />
                      <p className="text-sm text-destructive">{form.formState.errors.title?.message}</p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="category">Category</Label>
                      <Input id="category" placeholder="Utilities" {...register("category")} />
                      <p className="text-sm text-destructive">{form.formState.errors.category?.message}</p>
                    </div>
                  </div>

                  <div className="grid gap-4 md:grid-cols-3">
                    <div className="space-y-2">
                      <Label htmlFor="totalAmount">Total amount</Label>
                      <Input id="totalAmount" type="number" step="0.01" {...register("totalAmount")} />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="expenseDate">Expense date</Label>
                      <Input id="expenseDate" type="date" {...register("expenseDate")} />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="splitType">Split type</Label>
                      <Select
                        value={watchedType}
                        onValueChange={(value: SplitType) => setValue("splitType", value)}
                      >
                        <SelectTrigger id="splitType">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {splitTypes.map((type) => (
                            <SelectItem key={type.value} value={type.value}>
                              {type.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 rounded-2xl border border-border/60 bg-background/45 px-4 py-3">
                    <Checkbox
                      checked={watchedRecurring}
                      onCheckedChange={(checked) => setValue("recurring", Boolean(checked))}
                    />
                    <div>
                      <p className="font-medium text-foreground">Recurring expense</p>
                      <p className="text-sm text-muted-foreground">
                        Keep a visible marker for bills and subscriptions that show up every month.
                      </p>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-border/60 bg-background/42 p-4">
                    <div className="mb-4 flex items-center justify-between gap-4">
                      <div>
                        <p className="font-medium text-foreground">Split setup</p>
                        <p className="text-sm text-muted-foreground">
                          {watchedType === "EQUAL" && "Equal split divides the total across every active member."}
                          {watchedType === "PERCENT" && "Percent split must land on 100% before submission."}
                          {watchedType === "RATIO" && "Ratio split accepts whole-number parts like 2 : 1 : 1."}
                          {watchedType === "FIXED" && "Fixed split uses exact currency values per member."}
                        </p>
                      </div>
                      <Badge
                        variant="outline"
                        className="rounded-full border-border/60 bg-card/70 px-3 py-1"
                      >
                        {watchedType === "PERCENT" && `${remainingPercent.toFixed(2)}% remaining`}
                        {watchedType === "FIXED" && `${formatCurrency(remainingFixed)} remaining`}
                        {watchedType === "RATIO" && `${ratioTotal.toFixed(0)} total parts`}
                        {watchedType === "EQUAL" && `${fields.length} members`}
                      </Badge>
                    </div>

                    <div className="space-y-3">
                      {fields.map((field, index) => {
                        const user = users.find((candidate) => candidate.id === field.userId);
                        const computed = computedAmounts[index] ?? 0;

                        return (
                          <div
                            key={field.id}
                            className="grid gap-3 rounded-2xl border border-border/60 bg-card/60 p-4 md:grid-cols-[1fr_160px_140px]"
                          >
                            <div className="space-y-1">
                              <p className="font-medium text-foreground">{user?.username}</p>
                              <p className="text-sm text-muted-foreground">{user?.email}</p>
                            </div>

                            <div className="space-y-2">
                              <Label htmlFor={`share-${field.id}`}>
                                {watchedType === "PERCENT" ? "Percent" : watchedType === "RATIO" ? "Ratio" : watchedType === "FIXED" ? "Amount" : "Equal share"}
                              </Label>
                              <Input
                                id={`share-${field.id}`}
                                type="number"
                                step={watchedType === "RATIO" ? "1" : "0.01"}
                                disabled={watchedType === "EQUAL"}
                                {...register(`splits.${index}.shareValue`)}
                                value={
                                  watchedType === "EQUAL"
                                    ? computed.toFixed(2)
                                    : watchedSplits[index]?.shareValue ?? 0
                                }
                                onChange={(event) => {
                                  if (watchedType === "EQUAL") {
                                    return;
                                  }
                                  setValue(
                                    `splits.${index}.shareValue`,
                                    Number(event.target.value || 0),
                                  );
                                }}
                              />
                            </div>

                            <div className="space-y-2">
                              <Label>Computed amount</Label>
                              <div className="flex h-10 items-center rounded-xl border border-border/60 bg-background/65 px-3 text-sm font-medium text-foreground">
                                {formatCurrency(computed)}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <Button
                    type="submit"
                    className="h-11 w-full rounded-xl bg-primary text-primary-foreground hover:bg-primary/90"
                    disabled={createExpenseMutation.isPending}
                  >
                    {createExpenseMutation.isPending ? "Saving..." : "Save expense"}
                  </Button>
                </form>
              </DialogContent>
            </Dialog>
          </>
        }
      />

      <div className="grid gap-4 md:grid-cols-4">
        <StatCard
          label="Month total"
          value={formatCurrency(totals.total)}
          detail={`${expenses.length} expenses recorded through ${format(endOfMonth(month), "MMM d")}.`}
          icon={ReceiptText}
          tone="primary"
        />
        <StatCard
          label="Recurring"
          value={String(totals.recurring)}
          detail="Subscriptions, bills, and other repeating commitments."
          icon={CalendarRange}
          tone="secondary"
        />
        <StatCard
          label="Categories"
          value={String(totals.categories)}
          detail="How many different kinds of household cost showed up this month."
          icon={PieChart}
          tone="neutral"
        />
        <StatCard
          label="Average expense"
          value={formatCurrency(totals.average)}
          detail="Useful for spotting whether the big hits are isolated or constant."
          icon={ReceiptText}
          tone="primary"
        />
      </div>

      <Card className="border-border/70 bg-card/82 shadow-[0_18px_45px_rgba(10,14,24,0.24)]">
        <CardHeader className="space-y-1">
          <CardTitle className="font-sans text-xl font-semibold text-foreground">
            Expense ledger
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            Split previews are resolved amounts after percentage, ratio, or fixed math is applied.
          </p>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                {isAdmin ? <TableHead className="w-12">Select</TableHead> : null}
                <TableHead>Expense</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Split</TableHead>
                <TableHead>Created by</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {expenses.map((expense) => (
                <TableRow key={expense.id}>
                  {isAdmin ? (
                    <TableCell>
                      <Checkbox
                        checked={selectedIds.includes(expense.id)}
                        onCheckedChange={(checked) =>
                          setSelectedIds((current) =>
                            checked
                              ? [...current, expense.id]
                              : current.filter((value) => value !== expense.id),
                          )
                        }
                      />
                    </TableCell>
                  ) : null}
                  <TableCell>
                    <div>
                      <p className="font-medium text-foreground">{expense.title}</p>
                      <p className="text-sm text-muted-foreground">
                        {format(parseISO(expense.expenseDate), "MMM d, yyyy")}
                      </p>
                    </div>
                  </TableCell>
                  <TableCell>{expense.category}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      <Badge variant="outline" className="rounded-full border-border/60 bg-background/60">
                        {expense.splitType}
                      </Badge>
                      {expense.recurring ? (
                        <Badge variant="outline" className="rounded-full border-secondary/30 bg-secondary/10 text-secondary">
                          Recurring
                        </Badge>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{expense.createdByName}</TableCell>
                  <TableCell className="text-right font-medium text-foreground">
                    {formatCurrency(expense.totalAmount)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

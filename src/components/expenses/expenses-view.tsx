"use client";

import { MonthPicker } from "@/components/app/month-picker";
import { PageHeading } from "@/components/app/page-heading";
import { StatCard } from "@/components/app/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import { expensesApi, reportsApi, usersApi } from "@/lib/api";
import { downloadBlob } from "@/lib/download";
import { formatCurrency } from "@/lib/formatters";
import { toMonthKey } from "@/lib/month";
import type { Expense, SplitType, User } from "@/lib/types";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { endOfMonth, format, parseISO, startOfMonth } from "date-fns";
import { CalendarRange, Download, PieChart, Plus, ReceiptText, Trash2, Users } from "lucide-react";
import { startTransition, useDeferredValue, useEffect, useMemo, useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

const splitTypes: Array<{ value: SplitType; label: string }> = [
  { value: "EQUAL", label: "Equal split" },
  { value: "PERCENT", label: "Custom percent" },
  { value: "RATIO", label: "Ratio split" },
  { value: "FIXED", label: "Fixed amount" },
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
      included: z.boolean(),
      shareValue: z.coerce.number().min(0),
    }),
  ),
});

type ExpenseFormValues = z.infer<typeof expenseSchema>;
type SplitRow = ExpenseFormValues["splits"][number];

function calculateEqualShares(totalAmount: number, count: number) {
  if (!count) {
    return [];
  }

  const totalCents = Math.round((totalAmount || 0) * 100);
  const baseShare = Math.floor(totalCents / count);
  const remainder = totalCents % count;

  return Array.from({ length: count }, (_, index) => (baseShare + (index < remainder ? 1 : 0)) / 100);
}

function buildSplitRows(users: User[], currentRows: SplitRow[], splitType: SplitType) {
  const rowsByUserId = new Map(currentRows.map((row) => [row.userId, row]));

  return users.map((user) => {
    const current = rowsByUserId.get(user.id);
    return {
      userId: user.id,
      included: current?.included ?? true,
      shareValue: current
        ? splitType === "RATIO" && current.shareValue <= 0
          ? 1
          : current.shareValue
        : splitType === "RATIO"
          ? 1
          : 0,
    };
  });
}

function splitDetail(expense: Expense, username: string, shareValue: number, computedAmount: number) {
  if (expense.splitType === "PERCENT") {
    return `${username}: ${shareValue}% (${formatCurrency(computedAmount)})`;
  }

  if (expense.splitType === "RATIO") {
    const ratioLabel = Number.isInteger(shareValue) ? String(shareValue) : shareValue.toFixed(2);
    return `${username}: ${ratioLabel} part (${formatCurrency(computedAmount)})`;
  }

  return `${username}: ${formatCurrency(computedAmount)}`;
}

export function ExpensesView() {
  const queryClient = useQueryClient();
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

  const { control, getValues, register, reset, setValue, handleSubmit } = form;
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
    if (!dialogOpen || !users.length) {
      return;
    }

    replace(buildSplitRows(users, getValues("splits"), watchedType));
  }, [dialogOpen, getValues, replace, users, watchedType]);

  useEffect(() => {
    if (dialogOpen) {
      return;
    }

    reset({
      title: "",
      category: "",
      totalAmount: 0,
      expenseDate: format(new Date(), "yyyy-MM-dd"),
      splitType: "EQUAL",
      recurring: false,
      splits: [],
    });
  }, [dialogOpen, reset]);

  const includedIndexes = useMemo(
    () =>
      watchedSplits.reduce<number[]>((indexes, split, index) => {
        if (split.included) {
          indexes.push(index);
        }
        return indexes;
      }, []),
    [watchedSplits],
  );

  const includedSplits = useMemo(
    () => watchedSplits.filter((split) => split.included),
    [watchedSplits],
  );

  const computedAmounts = useMemo(() => {
    const amounts = watchedSplits.map(() => 0);

    if (!includedIndexes.length) {
      return amounts;
    }

    if (watchedType === "EQUAL") {
      const shares = calculateEqualShares(watchedTotal, includedIndexes.length);
      includedIndexes.forEach((splitIndex, index) => {
        amounts[splitIndex] = shares[index] ?? 0;
      });
      return amounts;
    }

    if (watchedType === "PERCENT") {
      includedIndexes.forEach((splitIndex) => {
        amounts[splitIndex] = (watchedTotal * (watchedSplits[splitIndex]?.shareValue ?? 0)) / 100;
      });
      return amounts;
    }

    if (watchedType === "FIXED") {
      includedIndexes.forEach((splitIndex) => {
        amounts[splitIndex] = watchedSplits[splitIndex]?.shareValue ?? 0;
      });
      return amounts;
    }

    const ratioTotal = includedIndexes.reduce(
      (sum, splitIndex) => sum + (watchedSplits[splitIndex]?.shareValue ?? 0),
      0,
    );

    includedIndexes.forEach((splitIndex) => {
      amounts[splitIndex] = ratioTotal
        ? (watchedTotal * (watchedSplits[splitIndex]?.shareValue ?? 0)) / ratioTotal
        : 0;
    });

    return amounts;
  }, [includedIndexes, watchedSplits, watchedTotal, watchedType]);

  const remainingPercent = watchedType === "PERCENT"
    ? 100 - includedSplits.reduce((sum, split) => sum + split.shareValue, 0)
    : 0;
  const remainingFixed = watchedType === "FIXED"
    ? watchedTotal - includedSplits.reduce((sum, split) => sum + split.shareValue, 0)
    : 0;
  const ratioTotal = watchedType === "RATIO"
    ? includedSplits.reduce((sum, split) => sum + split.shareValue, 0)
    : 0;

  const createExpenseMutation = useMutation({
    mutationFn: expensesApi.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["change-requests"] });
      toast.success("Expense request submitted for admin approval.");
      setDialogOpen(false);
    },
    onError: () => toast.error("Could not submit that expense request."),
  });

  const deleteMutation = useMutation({
    mutationFn: expensesApi.bulkDelete,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["change-requests"] });
      setSelectedIds([]);
      toast.success("Removal request submitted for review.");
    },
    onError: () => toast.error("Could not submit that removal request."),
  });

  const exportMutation = useMutation({
    mutationFn: () => reportsApi.download("expenses", monthKey),
    onSuccess: (blob) => {
      downloadBlob(blob, `poshhouse-expense-summary-${monthKey}.pdf`);
      toast.success("Expense summary PDF downloaded.");
    },
    onError: () => toast.error("Could not export the expense summary."),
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
    if (!includedSplits.length) {
      toast.error("Choose at least one member for the split.");
      return;
    }

    if (values.splitType === "PERCENT" && Math.abs(remainingPercent) > 0.01) {
      toast.error("Percent split must total exactly 100%.");
      return;
    }

    if (values.splitType === "FIXED" && Math.abs(remainingFixed) > 0.01) {
      toast.error("Fixed split must match the total amount.");
      return;
    }

    if (values.splitType === "RATIO") {
      if (ratioTotal <= 0) {
        toast.error("Ratio split needs at least one positive value.");
        return;
      }

      if (includedSplits.some((split) => !Number.isInteger(split.shareValue) || split.shareValue <= 0)) {
        toast.error("Ratio split values must be whole numbers greater than zero.");
        return;
      }
    }

    createExpenseMutation.mutate({
      title: values.title,
      category: values.category,
      totalAmount: values.totalAmount,
      expenseDate: values.expenseDate,
      splitType: values.splitType,
      recurring: values.recurring,
      splits: includedSplits.map((split) => ({
        userId: split.userId,
        shareValue: values.splitType === "EQUAL" ? 0 : split.shareValue,
      })),
    });
  });

  return (
    <div className="space-y-8">
      <PageHeading
        eyebrow="House costs"
        title="Shared expenses"
        description="Utilities, subscriptions, repairs, supplies, and one-off costs all run through a request-based split engine now. Choose who is included, preview the math, and let admin approval decide when it becomes real."
        actions={
          <>
            <MonthPicker
              value={month}
              onChange={(nextMonth) => startTransition(() => setMonth(nextMonth))}
            />
            <Button
              type="button"
              variant="outline"
              className="h-11 rounded-xl border-border/70 bg-background/65"
              disabled={exportMutation.isPending}
              onClick={() => exportMutation.mutate()}
            >
              <Download className="mr-2 h-4 w-4" />
              Export PDF
            </Button>
            {selectedIds.length ? (
              <Button
                type="button"
                variant="outline"
                className="h-11 rounded-xl border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/15"
                disabled={deleteMutation.isPending}
                onClick={() => deleteMutation.mutate(selectedIds)}
              >
                <Trash2 className="mr-2 h-4 w-4" />
                Request removal
              </Button>
            ) : null}
            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
              <DialogTrigger asChild>
                <Button className="h-11 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90">
                  <Plus className="mr-2 h-4 w-4" />
                  Add expense
                </Button>
              </DialogTrigger>
              <DialogContent className="max-h-[90vh] overflow-y-auto border-border/70 bg-card/95 sm:max-w-5xl">
                <DialogHeader>
                  <DialogTitle className="font-sans text-2xl font-semibold text-foreground">
                    New expense request
                  </DialogTitle>
                  <DialogDescription className="text-sm text-muted-foreground">
                    Pick the split type, choose who participates, and preview the exact member math before you submit it into the approval queue.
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
                        Keep a visible marker for subscriptions, bills, and anything likely to return next month.
                      </p>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-border/60 bg-background/42 p-4">
                    <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                      <div>
                        <p className="font-medium text-foreground">Dynamic split setup</p>
                        <p className="text-sm text-muted-foreground">
                          {watchedType === "EQUAL" && "Equal split divides the total across only the members you include."}
                          {watchedType === "PERCENT" && "Custom percent split must land on exactly 100% across included members."}
                          {watchedType === "RATIO" && "Ratio split uses whole-number parts like 2, 1, 1 across included members."}
                          {watchedType === "FIXED" && "Fixed amount split uses exact currency values for the included members."}
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <Badge variant="outline" className="rounded-full border-border/60 bg-card/70 px-3 py-1">
                          {includedSplits.length} member{includedSplits.length === 1 ? "" : "s"}
                        </Badge>
                        <Badge variant="outline" className="rounded-full border-border/60 bg-card/70 px-3 py-1">
                          {watchedType === "PERCENT" && `${remainingPercent.toFixed(2)}% remaining`}
                          {watchedType === "FIXED" && `${formatCurrency(remainingFixed)} remaining`}
                          {watchedType === "RATIO" && `${ratioTotal.toFixed(0)} total parts`}
                          {watchedType === "EQUAL" && "Auto-balanced"}
                        </Badge>
                      </div>
                    </div>

                    <div className="space-y-3">
                      {fields.map((field, index) => {
                        const user = users.find((candidate) => candidate.id === field.userId);
                        const included = watchedSplits[index]?.included ?? true;
                        const computed = computedAmounts[index] ?? 0;

                        return (
                          <div
                            key={field.id}
                            className="grid gap-3 rounded-2xl border border-border/60 bg-card/60 p-4 md:grid-cols-[120px_1fr_170px_150px]"
                          >
                            <div className="flex items-center gap-3">
                              <Checkbox
                                checked={included}
                                onCheckedChange={(checked) =>
                                  setValue(`splits.${index}.included`, Boolean(checked))
                                }
                              />
                              <div className="text-sm text-muted-foreground">
                                {included ? "Included" : "Excluded"}
                              </div>
                            </div>

                            <div className="space-y-1">
                              <p className="font-medium text-foreground">{user?.username}</p>
                              <p className="text-sm text-muted-foreground">{user?.email}</p>
                            </div>

                            <div className="space-y-2">
                              <Label htmlFor={`share-${field.id}`}>
                                {watchedType === "PERCENT"
                                  ? "Percent"
                                  : watchedType === "RATIO"
                                    ? "Ratio parts"
                                    : watchedType === "FIXED"
                                      ? "Amount"
                                      : "Equal share"}
                              </Label>
                              <Input
                                id={`share-${field.id}`}
                                type="number"
                                step={watchedType === "RATIO" ? "1" : "0.01"}
                                disabled={!included || watchedType === "EQUAL"}
                                value={
                                  watchedType === "EQUAL"
                                    ? computed.toFixed(2)
                                    : watchedSplits[index]?.shareValue ?? 0
                                }
                                onChange={(event) =>
                                  setValue(
                                    `splits.${index}.shareValue`,
                                    Number(event.target.value || 0),
                                  )
                                }
                              />
                            </div>

                            <div className="space-y-2">
                              <Label>Computed amount</Label>
                              <div className="flex h-10 items-center rounded-xl border border-border/60 bg-background/65 px-3 text-sm font-medium text-foreground">
                                {included ? formatCurrency(computed) : formatCurrency(0)}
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
                    {createExpenseMutation.isPending ? "Submitting..." : "Submit expense request"}
                  </Button>
                </form>
              </DialogContent>
            </Dialog>
          </>
        }
      />

      <div className="grid gap-4 md:grid-cols-4">
        <StatCard
          label="Approved total"
          value={formatCurrency(totals.total)}
          detail={`${expenses.length} approved expense entries through ${format(endOfMonth(month), "MMM d")}.`}
          icon={ReceiptText}
          tone="primary"
        />
        <StatCard
          label="Recurring"
          value={String(totals.recurring)}
          detail="Subscriptions, bills, and other repeating house costs."
          icon={CalendarRange}
          tone="secondary"
        />
        <StatCard
          label="Categories"
          value={String(totals.categories)}
          detail="How many distinct cost buckets showed up this month."
          icon={PieChart}
          tone="neutral"
        />
        <StatCard
          label="Average expense"
          value={formatCurrency(totals.average)}
          detail="A quick read on whether the month is concentrated or evenly busy."
          icon={Users}
          tone="primary"
        />
      </div>

      <Card className="border-border/70 bg-card/82 shadow-[0_18px_45px_rgba(10,14,24,0.24)]">
        <CardHeader className="space-y-1">
          <CardTitle className="font-sans text-xl font-semibold text-foreground">
            Expense ledger
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            This table shows approved expenses only. Adds and removals both flow through the request queue before the live ledger changes.
          </p>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12">Select</TableHead>
                <TableHead>Expense</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Members</TableHead>
                <TableHead>Created by</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {expenses.map((expense) => (
                <TableRow key={expense.id}>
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
                  <TableCell>
                    <div>
                      <p className="font-medium text-foreground">{expense.title}</p>
                      <p className="text-sm text-muted-foreground">
                        {format(parseISO(expense.expenseDate), "MMM d, yyyy")}
                      </p>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      <Badge variant="outline" className="rounded-full border-border/60 bg-background/60">
                        {expense.category}
                      </Badge>
                      <Badge variant="outline" className="rounded-full border-border/60 bg-background/60">
                        {expense.splitType}
                      </Badge>
                      {expense.recurring ? (
                        <Badge
                          variant="outline"
                          className="rounded-full border-secondary/30 bg-secondary/10 text-secondary"
                        >
                          Recurring
                        </Badge>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="max-w-[320px]">
                    <div className="space-y-1 text-sm text-muted-foreground">
                      {expense.splits.map((split) => (
                        <p key={`${expense.id}-${split.id}`}>
                          {splitDetail(expense, split.username, split.shareValue, split.computedAmount)}
                        </p>
                      ))}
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

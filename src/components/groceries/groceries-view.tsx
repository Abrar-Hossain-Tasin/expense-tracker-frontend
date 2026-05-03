"use client";

import { MonthPicker } from "@/components/app/month-picker";
import { PageHeading } from "@/components/app/page-heading";
import { StatCard } from "@/components/app/stat-card";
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
import { groceriesApi, usersApi } from "@/lib/api";
import { formatCurrency } from "@/lib/formatters";
import { toMonthKey } from "@/lib/month";
import { useAuth } from "@/providers/auth-provider";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO, startOfMonth } from "date-fns";
import { DollarSign, Plus, Receipt, ShoppingBasket, Trash2 } from "lucide-react";
import { startTransition, useDeferredValue, useEffect, useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

const purchaseSchema = z.object({
  payerId: z.string().optional(),
  amount: z.coerce.number().positive("Amount must be greater than zero."),
  purchaseDate: z.string().min(1, "Purchase date is required."),
  description: z.string().max(280, "Keep the description under 280 characters.").optional(),
});

type PurchaseFormValues = z.infer<typeof purchaseSchema>;

export function GroceriesView() {
  const queryClient = useQueryClient();
  const { auth, isAdmin } = useAuth();
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [open, setOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const deferredMonth = useDeferredValue(month);
  const monthKey = toMonthKey(deferredMonth);

  const groceriesQuery = useQuery({
    queryKey: ["groceries", monthKey],
    queryFn: () => groceriesApi.list(monthKey),
  });

  const usersQuery = useQuery({
    queryKey: ["users"],
    queryFn: () => usersApi.list(),
  });

  const form = useForm<PurchaseFormValues>({
    resolver: zodResolver(purchaseSchema) as never,
    defaultValues: {
      payerId: auth?.user.id ? String(auth.user.id) : undefined,
      amount: 0,
      purchaseDate: format(new Date(), "yyyy-MM-dd"),
      description: "",
    },
  });
  const watchedPayerId = useWatch({
    control: form.control,
    name: "payerId",
  });

  useEffect(() => {
    if (!open) {
      form.reset({
        payerId: auth?.user.id ? String(auth.user.id) : undefined,
        amount: 0,
        purchaseDate: format(new Date(), "yyyy-MM-dd"),
        description: "",
      });
    }
  }, [auth?.user.id, form, open]);

  const createPurchaseMutation = useMutation({
    mutationFn: async (values: PurchaseFormValues) =>
      groceriesApi.create({
        payerId: values.payerId ? Number(values.payerId) : undefined,
        amount: values.amount,
        purchaseDate: values.purchaseDate,
        description: values.description,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["change-requests"] });
      toast.success("Purchase request submitted for admin approval.");
      setOpen(false);
    },
    onError: () => toast.error("Could not submit that grocery request right now."),
  });

  const deletePurchaseMutation = useMutation({
    mutationFn: (purchaseIds: number[]) => groceriesApi.bulkDelete(purchaseIds),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["change-requests"] });
      setSelectedIds([]);
      toast.success("Removal request submitted for review.");
    },
    onError: () => toast.error("Could not submit that removal request."),
  });

  const groceries = useMemo(() => groceriesQuery.data ?? [], [groceriesQuery.data]);
  const users = useMemo(() => usersQuery.data ?? [], [usersQuery.data]);

  const totals = useMemo(() => {
    const total = groceries.reduce((sum, purchase) => sum + purchase.amount, 0);
    const topPayer = Object.values(
      groceries.reduce<Record<string, { payerName: string; amount: number }>>((acc, purchase) => {
        const current = acc[purchase.payerName] ?? {
          payerName: purchase.payerName,
          amount: 0,
        };
        current.amount += purchase.amount;
        acc[purchase.payerName] = current;
        return acc;
      }, {}),
    ).sort((left, right) => right.amount - left.amount)[0];

    return {
      total,
      average: groceries.length ? total / groceries.length : 0,
      topPayer,
    };
  }, [groceries]);

  return (
    <div className="space-y-8">
      <PageHeading
        eyebrow="Food spending"
        title="Grocery purchases"
        description="Approved grocery runs live here. New additions or removals become change requests first, then land in the ledger once an admin signs off."
        actions={
          <>
            <MonthPicker
              value={month}
              onChange={(nextMonth) => startTransition(() => setMonth(nextMonth))}
            />
            {selectedIds.length ? (
              <Button
                type="button"
                variant="outline"
                className="h-11 rounded-xl border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/15"
                disabled={deletePurchaseMutation.isPending}
                onClick={() => deletePurchaseMutation.mutate(selectedIds)}
              >
                <Trash2 className="mr-2 h-4 w-4" />
                Request removal
              </Button>
            ) : null}
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button className="h-11 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90">
                  <Plus className="mr-2 h-4 w-4" />
                  Add purchase
                </Button>
              </DialogTrigger>
              <DialogContent className="border-border/70 bg-card/95 sm:max-w-lg">
                <DialogHeader>
                  <DialogTitle className="font-sans text-2xl font-semibold text-foreground">
                    New grocery request
                  </DialogTitle>
                  <DialogDescription className="text-sm text-muted-foreground">
                    Log who paid, when it happened, and what the run was for. The ledger updates after admin approval.
                  </DialogDescription>
                </DialogHeader>

                <form
                  className="space-y-5"
                  onSubmit={form.handleSubmit((values) => createPurchaseMutation.mutate(values))}
                >
                  {isAdmin ? (
                    <div className="space-y-2">
                      <Label htmlFor="payerId">Payer</Label>
                      <Select
                        value={watchedPayerId}
                        onValueChange={(value) => form.setValue("payerId", value)}
                      >
                        <SelectTrigger id="payerId">
                          <SelectValue placeholder="Select a member" />
                        </SelectTrigger>
                        <SelectContent>
                          {users.map((user) => (
                            <SelectItem key={user.id} value={String(user.id)}>
                              {user.username}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ) : null}

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="amount">Amount</Label>
                      <Input id="amount" type="number" step="0.01" {...form.register("amount")} />
                      <p className="text-sm text-destructive">{form.formState.errors.amount?.message}</p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="purchaseDate">Purchase date</Label>
                      <Input id="purchaseDate" type="date" {...form.register("purchaseDate")} />
                      <p className="text-sm text-destructive">
                        {form.formState.errors.purchaseDate?.message}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="description">Description</Label>
                    <Input
                      id="description"
                      placeholder="Produce run, pantry refill, bulk protein..."
                      {...form.register("description")}
                    />
                    <p className="text-sm text-destructive">
                      {form.formState.errors.description?.message}
                    </p>
                  </div>

                  <Button
                    type="submit"
                    className="h-11 w-full rounded-xl bg-primary text-primary-foreground hover:bg-primary/90"
                    disabled={createPurchaseMutation.isPending}
                  >
                    {createPurchaseMutation.isPending ? "Submitting..." : "Submit purchase request"}
                  </Button>
                </form>
              </DialogContent>
            </Dialog>
          </>
        }
      />

      <div className="grid gap-4 md:grid-cols-3">
        <StatCard
          label="Monthly total"
          value={formatCurrency(totals.total)}
          detail={`${groceries.length} approved grocery entries recorded for ${format(month, "MMMM yyyy")}.`}
          icon={ShoppingBasket}
          tone="primary"
        />
        <StatCard
          label="Average receipt"
          value={formatCurrency(totals.average)}
          detail="A quick sense of how dense each approved grocery run has been this month."
          icon={Receipt}
          tone="secondary"
        />
        <StatCard
          label="Lead payer"
          value={totals.topPayer ? totals.topPayer.payerName : "Nobody yet"}
          detail={totals.topPayer ? formatCurrency(totals.topPayer.amount) : "Once something is approved, it shows up here."}
          icon={DollarSign}
          tone="neutral"
        />
      </div>

      <Card className="border-border/70 bg-card/82 shadow-[0_18px_45px_rgba(10,14,24,0.24)]">
        <CardHeader className="space-y-1">
          <CardTitle className="font-sans text-xl font-semibold text-foreground">
            Grocery ledger
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            Every approved purchase feeds directly into the food balance and cost-per-meal calculation.
          </p>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12">Select</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Payer</TableHead>
                <TableHead>Description</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {groceries.map((purchase) => (
                <TableRow key={purchase.id}>
                  <TableCell>
                    <Checkbox
                      checked={selectedIds.includes(purchase.id)}
                      onCheckedChange={(checked) =>
                        setSelectedIds((current) =>
                          checked
                            ? [...current, purchase.id]
                            : current.filter((value) => value !== purchase.id),
                        )
                      }
                    />
                  </TableCell>
                  <TableCell>{format(parseISO(purchase.purchaseDate), "MMM d, yyyy")}</TableCell>
                  <TableCell>{purchase.payerName}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {purchase.description || "General grocery run"}
                  </TableCell>
                  <TableCell className="text-right font-medium text-foreground">
                    {formatCurrency(purchase.amount)}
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

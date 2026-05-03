"use client";

import { MonthPicker } from "@/components/app/month-picker";
import { PageHeading } from "@/components/app/page-heading";
import { StatCard } from "@/components/app/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { expensesApi, groceriesApi, reportsApi, settlementsApi, usersApi } from "@/lib/api";
import { downloadBlob } from "@/lib/download";
import { formatCurrency } from "@/lib/formatters";
import { toMonthKey } from "@/lib/month";
import type { SettlementUserDetail } from "@/lib/types";
import { useAuth } from "@/providers/auth-provider";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { endOfMonth, format, parseISO, startOfMonth } from "date-fns";
import {
  DollarSign,
  Download,
  House,
  ShoppingBasket,
  TrendingUp,
} from "lucide-react";
import { startTransition, useDeferredValue, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";

type MemberDraft = Record<number, { rentShare: string; active: boolean }>;
type DashboardTab = "overview" | "food" | "house";

export function DashboardView() {
  const queryClient = useQueryClient();
  const { isAdmin } = useAuth();
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [activeTab, setActiveTab] = useState<DashboardTab>("overview");
  const deferredMonth = useDeferredValue(month);
  const monthKey = toMonthKey(deferredMonth);

  const usersQuery = useQuery({
    queryKey: ["users"],
    queryFn: () => usersApi.list(),
  });

  const groceriesQuery = useQuery({
    queryKey: ["groceries", monthKey],
    queryFn: () => groceriesApi.list(monthKey),
  });

  const expensesQuery = useQuery({
    queryKey: ["expenses", monthKey],
    queryFn: () => expensesApi.list(monthKey),
  });

  const settlementQuery = useQuery({
    queryKey: ["settlements", monthKey],
    queryFn: () => settlementsApi.get(monthKey),
  });

  const [memberDrafts, setMemberDrafts] = useState<MemberDraft>({});

  const updateMemberMutation = useMutation({
    mutationFn: ({ userId, payload }: { userId: number; payload: { rentShare: number; active: boolean } }) =>
      usersApi.update(userId, payload),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      setMemberDrafts((current) => {
        const next = { ...current };
        delete next[variables.userId];
        return next;
      });
      toast.success("Member settings updated.");
    },
    onError: () => toast.error("Could not update that member right now."),
  });

  const exportMutation = useMutation({
    mutationFn: () => reportsApi.download("balances", monthKey),
    onSuccess: (blob) => {
      downloadBlob(blob, `poshhouse-balance-report-${monthKey}.pdf`);
      toast.success("Balance report PDF downloaded.");
    },
    onError: () => toast.error("Could not export the balance report."),
  });

  const summary = settlementQuery.data?.summary;
  const users = useMemo(() => usersQuery.data ?? [], [usersQuery.data]);
  const groceries = useMemo(() => groceriesQuery.data ?? [], [groceriesQuery.data]);
  const expenses = useMemo(() => expensesQuery.data ?? [], [expensesQuery.data]);
  const settlementDetails = useMemo(
    () => settlementQuery.data?.userDetails ?? [],
    [settlementQuery.data?.userDetails],
  );

  const trendData = useMemo(() => {
    const days = new Map<string, { date: string; label: string; groceries: number; house: number }>();

    groceries.forEach((purchase) => {
      const entry = days.get(purchase.purchaseDate) ?? {
        date: purchase.purchaseDate,
        label: format(parseISO(purchase.purchaseDate), "MMM d"),
        groceries: 0,
        house: 0,
      };
      entry.groceries += purchase.amount;
      days.set(purchase.purchaseDate, entry);
    });

    expenses.forEach((expense) => {
      const entry = days.get(expense.expenseDate) ?? {
        date: expense.expenseDate,
        label: format(parseISO(expense.expenseDate), "MMM d"),
        groceries: 0,
        house: 0,
      };
      entry.house += expense.totalAmount;
      days.set(expense.expenseDate, entry);
    });

    return Array.from(days.values()).sort((left, right) => left.date.localeCompare(right.date));
  }, [expenses, groceries]);

  const categoryData = useMemo(() => {
    const totals = new Map<string, number>();
    expenses.forEach((expense) => {
      totals.set(expense.category, (totals.get(expense.category) ?? 0) + expense.totalAmount);
    });
    return Array.from(totals.entries())
      .map(([category, amount]) => ({ category, amount }))
      .sort((left, right) => right.amount - left.amount);
  }, [expenses]);

  const mealHighlights = useMemo(() => {
    return [...settlementDetails]
      .sort((left, right) => right.mealsCount - left.mealsCount)
      .slice(0, 5);
  }, [settlementDetails]);

  const topBalances = useMemo(() => {
    return [...settlementDetails]
      .sort((left, right) => Math.abs(right.totalOwed) - Math.abs(left.totalOwed))
      .slice(0, 5);
  }, [settlementDetails]);

  const houseTotal = expenses.reduce((sum, expense) => sum + expense.totalAmount, 0);
  const groceryTotal = groceries.reduce((sum, purchase) => sum + purchase.amount, 0);
  const reimbursableTotal = settlementDetails.reduce((sum, item) => sum + Math.abs(item.totalOwed), 0);

  const periodLabel = `${format(startOfMonth(month), "MMM d")} - ${format(endOfMonth(month), "MMM d")}`;
  const biggestCategory = categoryData[0];

  return (
    <div className="space-y-8">
      <PageHeading
        eyebrow="Overview"
        title="House command center"
        description="Track the month, see who is carrying the grocery load, and keep every shared expense split transparent before it becomes a roommate argument."
        actions={
          <>
            <MonthPicker
              value={month}
              onChange={(nextMonth) => {
                startTransition(() => setMonth(nextMonth));
              }}
            />
            <Button
              type="button"
              variant="outline"
              className="h-11 rounded-xl border-border/70 bg-background/65"
              disabled={exportMutation.isPending}
              onClick={() => exportMutation.mutate()}
            >
              <Download className="mr-2 h-4 w-4" />
              Export balances
            </Button>
          </>
        }
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Grocery volume"
          value={formatCurrency(groceryTotal)}
          detail={`Across ${groceries.length} purchases for ${periodLabel}.`}
          icon={ShoppingBasket}
          tone="primary"
        />
        <StatCard
          label="House expenses"
          value={formatCurrency(houseTotal)}
          detail={`${expenses.length} shared costs logged this month.`}
          icon={House}
          tone="secondary"
        />
        <StatCard
          label="Cost per meal"
          value={formatCurrency(summary?.costPerMeal ?? 0)}
          detail={`${summary?.totalMeals ?? 0} meals recorded by ${summary?.activeUsers ?? 0} active members.`}
          icon={DollarSign}
          tone="neutral"
        />
        <StatCard
          label="Settlement volume"
          value={formatCurrency(reimbursableTotal)}
          detail="Absolute movement required to settle balances cleanly."
          icon={TrendingUp}
          tone="primary"
        />
      </div>

      <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as DashboardTab)} className="space-y-6">
        <TabsList className="h-auto rounded-2xl border border-border/70 bg-card/70 p-1">
          <TabsTrigger value="overview" className="rounded-xl px-4 py-2.5">
            Overview
          </TabsTrigger>
          <TabsTrigger value="food" className="rounded-xl px-4 py-2.5">
            Food
          </TabsTrigger>
          <TabsTrigger value="house" className="rounded-xl px-4 py-2.5">
            House
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-6">
          <div className="grid gap-6 xl:grid-cols-[1.25fr_0.75fr]">
            <Card className="border-border/70 bg-card/82 shadow-[0_18px_45px_rgba(10,14,24,0.24)]">
              <CardHeader className="flex flex-row items-center justify-between">
                <div className="space-y-1">
                  <CardTitle className="font-sans text-xl font-semibold text-foreground">
                    Monthly spend flow
                  </CardTitle>
                  <p className="text-sm text-muted-foreground">
                    Groceries and house costs plotted on the same rhythm.
                  </p>
                </div>
                <Badge variant="outline" className="rounded-full border-border/70 bg-background/60">
                  {periodLabel}
                </Badge>
              </CardHeader>
              <CardContent className="h-[320px] min-w-0">
                {activeTab === "overview" ? (
                  <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={320}>
                    <AreaChart data={trendData}>
                      <defs>
                        <linearGradient id="groceriesFill" x1="0" x2="0" y1="0" y2="1">
                          <stop offset="5%" stopColor="#5DE2B1" stopOpacity={0.4} />
                          <stop offset="95%" stopColor="#5DE2B1" stopOpacity={0.02} />
                        </linearGradient>
                        <linearGradient id="houseFill" x1="0" x2="0" y1="0" y2="1">
                          <stop offset="5%" stopColor="#EAC16D" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="#EAC16D" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                      <XAxis dataKey="label" stroke="rgba(244,240,227,0.56)" tickLine={false} axisLine={false} />
                      <YAxis stroke="rgba(244,240,227,0.56)" tickLine={false} axisLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "rgba(17, 24, 39, 0.95)",
                          borderColor: "rgba(255,255,255,0.08)",
                          borderRadius: 16,
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="groceries"
                        stroke="#5DE2B1"
                        strokeWidth={2}
                        fill="url(#groceriesFill)"
                      />
                      <Area
                        type="monotone"
                        dataKey="house"
                        stroke="#EAC16D"
                        strokeWidth={2}
                        fill="url(#houseFill)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : null}
              </CardContent>
            </Card>

            <Card className="border-border/70 bg-card/82 shadow-[0_18px_45px_rgba(10,14,24,0.24)]">
              <CardHeader className="space-y-1">
                <CardTitle className="font-sans text-xl font-semibold text-foreground">
                  Balance pressure
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                  The members with the biggest swing this month.
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                {topBalances.map((detail) => {
                  const displayBalance = detail.totalOwed * -1;
                  return (
                    <div key={detail.userId} className="rounded-2xl border border-border/60 bg-background/45 p-4">
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <p className="font-medium text-foreground">{detail.username}</p>
                          <p className="text-sm text-muted-foreground">
                            {detail.mealsCount} meals | {formatCurrency(detail.houseShare)} house share
                          </p>
                        </div>
                        <p
                          className={
                            displayBalance >= 0
                              ? "font-semibold text-green-500"
                              : "font-semibold text-red-500"
                          }
                        >
                          {formatCurrency(displayBalance)}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </div>

          <Card className="border-border/70 bg-card/82 shadow-[0_18px_45px_rgba(10,14,24,0.24)]">
            <CardHeader className="space-y-1">
              <CardTitle className="font-sans text-xl font-semibold text-foreground">
                Settlement card
              </CardTitle>
              <p className="text-sm text-muted-foreground">
                Positive numbers are funds to receive back. Negative balances mean money still owed into the pool.
              </p>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Member</TableHead>
                    <TableHead className="text-right">Meals</TableHead>
                    <TableHead className="text-right">Grocery paid</TableHead>
                    <TableHead className="text-right">Food balance</TableHead>
                    <TableHead className="text-right">House share</TableHead>
                    <TableHead className="text-right">Settlement</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {settlementDetails.map((detail) => {
                    const displayBalance = detail.totalOwed * -1;
                    return (
                      <TableRow key={detail.userId}>
                        <TableCell>
                          <div className="flex items-center gap-3">
                            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-accent/70 text-sm font-semibold text-foreground">
                              {detail.username.slice(0, 2).toUpperCase()}
                            </div>
                            <div>
                              <p className="font-medium text-foreground">{detail.username}</p>
                              <p className="text-xs uppercase tracking-[0.22em] text-muted-foreground">
                                {detail.active ? "Active" : "Inactive"}
                              </p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-right">{detail.mealsCount}</TableCell>
                        <TableCell className="text-right">{formatCurrency(detail.groceryPaid)}</TableCell>
                        <TableCell className="text-right">{formatCurrency(detail.foodBalance)}</TableCell>
                        <TableCell className="text-right">{formatCurrency(detail.houseShare)}</TableCell>
                        <TableCell
                          className={`text-right font-semibold ${
                            displayBalance >= 0 ? "text-green-500" : "text-red-500"
                          }`}
                        >
                          {formatCurrency(displayBalance)}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          {isAdmin ? (
            <Card className="border-border/70 bg-card/82 shadow-[0_18px_45px_rgba(10,14,24,0.24)]">
              <CardHeader className="space-y-1">
                <CardTitle className="font-sans text-xl font-semibold text-foreground">
                  Member controls
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                  Adjust base rent shares and decide who participates in active house flows.
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                {users.map((user) => {
                  const draft = memberDrafts[user.id];
                  const hasChanges =
                    draft
                    && (Number(draft.rentShare) !== user.rentShare || draft.active !== user.active);

                  return (
                    <div
                      key={user.id}
                      className="grid gap-4 rounded-2xl border border-border/60 bg-background/45 p-4 md:grid-cols-[1.2fr_0.8fr_0.5fr_auto]"
                    >
                      <div>
                        <p className="font-medium text-foreground">{user.username}</p>
                        <p className="text-sm text-muted-foreground">{user.email}</p>
                      </div>

                      <div className="space-y-2">
                        <p className="text-xs uppercase tracking-[0.22em] text-muted-foreground">
                          Rent share
                        </p>
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          value={draft?.rentShare ?? String(user.rentShare)}
                          onChange={(event) =>
                            setMemberDrafts((current) => ({
                              ...current,
                              [user.id]: {
                                rentShare: event.target.value,
                                active: draft?.active ?? user.active,
                              },
                            }))
                          }
                        />
                      </div>

                      <div className="space-y-2">
                        <p className="text-xs uppercase tracking-[0.22em] text-muted-foreground">
                          Status
                        </p>
                        <Button
                          type="button"
                          variant="outline"
                          className="w-full justify-start rounded-xl border-border/70 bg-background/60"
                          onClick={() =>
                            setMemberDrafts((current) => ({
                              ...current,
                              [user.id]: {
                                rentShare: draft?.rentShare ?? String(user.rentShare),
                                active: !(draft?.active ?? user.active),
                              },
                            }))
                          }
                        >
                          {draft?.active ?? user.active ? "Active" : "Inactive"}
                        </Button>
                      </div>

                      <Button
                        type="button"
                        className="h-11 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90"
                        disabled={!hasChanges || updateMemberMutation.isPending}
                        onClick={() =>
                          updateMemberMutation.mutate({
                            userId: user.id,
                            payload: {
                              rentShare: Number(draft?.rentShare ?? user.rentShare),
                              active: draft?.active ?? user.active,
                            },
                          })
                        }
                      >
                        Save
                      </Button>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          ) : null}
        </TabsContent>

        <TabsContent value="food" className="space-y-6">
          <div className="grid gap-6 xl:grid-cols-[0.8fr_1.2fr]">
            <Card className="border-border/70 bg-card/82 shadow-[0_18px_45px_rgba(10,14,24,0.24)]">
              <CardHeader className="space-y-1">
                <CardTitle className="font-sans text-xl font-semibold text-foreground">
                  Meal leaders
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                  Who relied on the house kitchen most this month.
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                {mealHighlights.map((detail) => (
                  <BalanceLine
                    key={detail.userId}
                    detail={detail}
                    accent={formatCurrency(detail.foodBalance * -1)}
                    label={`${detail.mealsCount} meals | ${formatCurrency(detail.groceryPaid)} paid`}
                  />
                ))}
              </CardContent>
            </Card>

            <Card className="border-border/70 bg-card/82 shadow-[0_18px_45px_rgba(10,14,24,0.24)]">
              <CardHeader className="space-y-1">
                <CardTitle className="font-sans text-xl font-semibold text-foreground">
                  Food contribution mix
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                  Compare how much each member spent versus how much they consumed.
                </p>
              </CardHeader>
              <CardContent className="h-[320px] min-w-0">
                {activeTab === "food" ? (
                  <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={320}>
                    <BarChart data={settlementDetails}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                      <XAxis dataKey="username" stroke="rgba(244,240,227,0.56)" tickLine={false} axisLine={false} />
                      <YAxis stroke="rgba(244,240,227,0.56)" tickLine={false} axisLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "rgba(17, 24, 39, 0.95)",
                          borderColor: "rgba(255,255,255,0.08)",
                          borderRadius: 16,
                        }}
                      />
                      <Bar dataKey="groceryPaid" fill="#5DE2B1" radius={[10, 10, 0, 0]} />
                      <Bar dataKey="foodBalance" fill="#8BB8FF" radius={[10, 10, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : null}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="house" className="space-y-6">
          <div className="grid gap-6 xl:grid-cols-[0.9fr_1.1fr]">
            <Card className="border-border/70 bg-card/82 shadow-[0_18px_45px_rgba(10,14,24,0.24)]">
              <CardHeader className="space-y-1">
                <CardTitle className="font-sans text-xl font-semibold text-foreground">
                  Category distribution
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                  {biggestCategory
                    ? `${biggestCategory.category} leads with ${formatCurrency(biggestCategory.amount)}.`
                    : "No house expenses recorded yet for this month."}
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                {categoryData.map((category) => (
                  <div key={category.category} className="space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-foreground">{category.category}</span>
                      <span className="text-muted-foreground">{formatCurrency(category.amount)}</span>
                    </div>
                    <div className="h-2 rounded-full bg-accent/60">
                      <div
                        className="h-full rounded-full bg-secondary"
                        style={{
                          width: `${houseTotal ? (category.amount / houseTotal) * 100 : 0}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card className="border-border/70 bg-card/82 shadow-[0_18px_45px_rgba(10,14,24,0.24)]">
              <CardHeader className="space-y-1">
                <CardTitle className="font-sans text-xl font-semibold text-foreground">
                  Recent house costs
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                  The biggest decisions behind this month&apos;s shared spend.
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                {expenses.slice(0, 6).map((expense) => (
                  <div
                    key={expense.id}
                    className="flex items-center justify-between gap-4 rounded-2xl border border-border/60 bg-background/45 p-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <p className="font-medium text-foreground">{expense.title}</p>
                        <Badge variant="outline" className="rounded-full border-border/60 bg-background/60">
                          {expense.splitType}
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {expense.category} | {format(parseISO(expense.expenseDate), "MMM d")} | {expense.createdByName}
                      </p>
                    </div>
                    <p className="font-semibold text-foreground">
                      {formatCurrency(expense.totalAmount)}
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function BalanceLine({
  detail,
  label,
  accent,
}: {
  detail: SettlementUserDetail;
  label: string;
  accent: string;
}) {
  return (
    <div className="rounded-2xl border border-border/60 bg-background/45 p-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="font-medium text-foreground">{detail.username}</p>
          <p className="text-sm text-muted-foreground">{label}</p>
        </div>
        <p className="font-semibold text-foreground">{accent}</p>
      </div>
    </div>
  );
}

"use client";

import { MonthPicker } from "@/components/app/month-picker";
import { PageHeading } from "@/components/app/page-heading";
import { StatCard } from "@/components/app/stat-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { mealsApi, reportsApi } from "@/lib/api";
import { downloadBlob } from "@/lib/download";
import { toMonthKey } from "@/lib/month";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  format,
  getDaysInMonth,
  isToday,
  parseISO,
  startOfMonth,
} from "date-fns";
import { CalendarDays, Download, Grid2x2, Soup, Users } from "lucide-react";
import { startTransition, useDeferredValue, useMemo, useState } from "react";
import { toast } from "sonner";

type DraftMap = Record<string, string>;

function cellKey(userId: number, date: string) {
  return `${userId}:${date}`;
}

export function MealsView() {
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [selectedDate, setSelectedDate] = useState(() => format(new Date(), "yyyy-MM-dd"));
  const [bulkValue, setBulkValue] = useState("0");
  const [drafts, setDrafts] = useState<DraftMap>({});
  const deferredMonth = useDeferredValue(month);
  const monthKey = toMonthKey(deferredMonth);

  const mealsQuery = useQuery({
    queryKey: ["meals", monthKey],
    queryFn: () => mealsApi.getMatrix(monthKey),
  });

  const requestMutation = useMutation({
    mutationFn: mealsApi.upsert,
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["change-requests"] });
      setDrafts((current) => {
        const next = { ...current };
        delete next[cellKey(variables.userId, variables.date)];
        return next;
      });
      toast.success("Meal change request submitted for admin approval.");
    },
    onError: () => toast.error("Could not submit that meal change request."),
  });

  const bulkMutation = useMutation({
    mutationFn: mealsApi.bulk,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["change-requests"] });
      toast.success("Bulk meal request submitted for review.");
    },
    onError: () => toast.error("Could not submit the bulk meal request."),
  });

  const exportMutation = useMutation({
    mutationFn: () => reportsApi.download("meals", monthKey),
    onSuccess: (blob) => {
      downloadBlob(blob, `poshhouse-meal-summary-${monthKey}.pdf`);
      toast.success("Meal summary PDF downloaded.");
    },
    onError: () => toast.error("Could not export the meal summary."),
  });

  const matrix = mealsQuery.data;
  const users = useMemo(() => matrix?.users ?? [], [matrix?.users]);
  const entries = useMemo(() => matrix?.entries ?? [], [matrix?.entries]);
  const daysInMonth = matrix?.daysInMonth ?? getDaysInMonth(month);

  const entryMap = useMemo(() => {
    const next = new Map<string, number>();
    entries.forEach((entry) => {
      next.set(cellKey(entry.userId, entry.date), entry.mealsCount);
    });
    return next;
  }, [entries]);

  const dailyRows = useMemo(() => {
    return users.map((user) => ({
      userId: user.id,
      username: user.username,
      active: user.active,
      mealsCount: entryMap.get(cellKey(user.id, selectedDate)) ?? 0,
    }));
  }, [entryMap, selectedDate, users]);

  const totalMeals = entries.reduce((sum, entry) => sum + entry.mealsCount, 0);
  const activeUsers = users.filter((user) => user.active).length;
  const selectedDayTotal = dailyRows.reduce((sum, row) => sum + row.mealsCount, 0);

  const busiestDay = useMemo(() => {
    const totalsByDate = new Map<string, number>();
    entries.forEach((entry) => {
      totalsByDate.set(entry.date, (totalsByDate.get(entry.date) ?? 0) + entry.mealsCount);
    });

    return Array.from(totalsByDate.entries()).sort((left, right) => right[1] - left[1])[0] ?? null;
  }, [entries]);

  function submitMealChange(userId: number, date: string) {
    const key = cellKey(userId, date);
    const draftValue = drafts[key];
    if (draftValue === undefined) {
      return;
    }

    const nextMeals = Math.max(0, Math.trunc(Number(draftValue || 0)));
    const currentMeals = entryMap.get(key) ?? 0;

    if (nextMeals === currentMeals) {
      setDrafts((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
      return;
    }

    requestMutation.mutate({
      userId,
      date,
      mealsCount: nextMeals,
    });
  }

  function dayDate(day: number) {
    return format(new Date(month.getFullYear(), month.getMonth(), day), "yyyy-MM-dd");
  }

  return (
    <div className="space-y-8">
      <PageHeading
        eyebrow="Meal tracking"
        title="Meal matrix"
        description="Approved meal counts stay visible day by day for every member. Any edit you make here becomes a change request first, so the live ledger only moves after admin approval."
        actions={
          <>
            <MonthPicker
              value={month}
              onChange={(nextMonth) =>
                startTransition(() => {
                  setMonth(nextMonth);
                  const fallbackDate = nextMonth.getMonth() === new Date().getMonth()
                    && nextMonth.getFullYear() === new Date().getFullYear()
                    ? new Date()
                    : startOfMonth(nextMonth);
                  setSelectedDate(format(fallbackDate, "yyyy-MM-dd"));
                })
              }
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
          </>
        }
      />

      <div className="grid gap-4 md:grid-cols-4">
        <StatCard
          label="Approved meals"
          value={String(totalMeals)}
          detail={`Across ${format(month, "MMMM yyyy")} after approved changes only.`}
          icon={Soup}
          tone="primary"
        />
        <StatCard
          label="Active members"
          value={String(activeUsers)}
          detail="These are the members included in bulk meal requests today."
          icon={Users}
          tone="secondary"
        />
        <StatCard
          label="Selected day total"
          value={String(selectedDayTotal)}
          detail={`Visible for ${format(parseISO(selectedDate), "MMM d, yyyy")}.`}
          icon={CalendarDays}
          tone="neutral"
        />
        <StatCard
          label="Busiest day"
          value={busiestDay ? String(busiestDay[1]) : "0"}
          detail={
            busiestDay
              ? format(parseISO(busiestDay[0]), "MMM d, yyyy")
              : "No approved meal activity yet this month."
          }
          icon={Grid2x2}
          tone="primary"
        />
      </div>

      <Card className="border-border/70 bg-card/82 shadow-[0_18px_45px_rgba(10,14,24,0.24)]">
        <CardHeader className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1">
            <CardTitle className="font-sans text-xl font-semibold text-foreground">
              Daily meal visibility
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              Pick a date to see every member&apos;s approved meal count on that day, then submit changes if needed.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-[180px_140px_auto]">
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground" htmlFor="selectedDate">
                Selected day
              </label>
              <Input
                id="selectedDate"
                type="date"
                min={format(startOfMonth(month), "yyyy-MM-dd")}
                max={format(new Date(month.getFullYear(), month.getMonth() + 1, 0), "yyyy-MM-dd")}
                value={selectedDate}
                onChange={(event) => setSelectedDate(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground" htmlFor="bulkMeals">
                Set all to
              </label>
              <Input
                id="bulkMeals"
                type="number"
                min="0"
                step="1"
                value={bulkValue}
                onChange={(event) => setBulkValue(event.target.value)}
              />
            </div>

            <Button
              type="button"
              className="h-11 self-end rounded-xl bg-primary text-primary-foreground hover:bg-primary/90"
              disabled={bulkMutation.isPending}
              onClick={() =>
                bulkMutation.mutate({
                  date: selectedDate,
                  mealsCount: Math.max(0, Math.trunc(Number(bulkValue || 0))),
                })
              }
            >
              Submit bulk request
            </Button>
          </div>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Member</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Meals</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {dailyRows.map((row) => (
                <TableRow key={`${row.userId}-${selectedDate}`}>
                  <TableCell className="font-medium text-foreground">{row.username}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {row.active ? "Active" : "Inactive"}
                  </TableCell>
                  <TableCell className="text-right font-medium text-foreground">
                    {row.mealsCount}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card className="border-border/70 bg-card/82 shadow-[0_18px_45px_rgba(10,14,24,0.24)]">
        <CardHeader className="space-y-1">
          <CardTitle className="font-sans text-xl font-semibold text-foreground">
            Approved meal grid
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            Type a number, then blur or press Enter to submit a request. Empty cells mean no approved meals recorded yet for that user and day.
          </p>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <div
            className="grid min-w-max gap-px rounded-2xl border border-border/70 bg-border/60"
            style={{
              gridTemplateColumns: `220px repeat(${daysInMonth}, minmax(72px, 72px))`,
            }}
          >
            <div className="sticky left-0 z-20 flex h-14 items-center border-b border-border/70 bg-card/95 px-4 text-sm font-semibold text-foreground">
              Member
            </div>
            {Array.from({ length: daysInMonth }, (_, index) => {
              const day = index + 1;
              const date = dayDate(day);
              return (
                <button
                  key={date}
                  type="button"
                  className={`flex h-14 items-center justify-center border-b border-l border-border/70 text-sm font-medium ${
                    selectedDate === date
                      ? "bg-primary/12 text-primary"
                      : "bg-card/92 text-muted-foreground"
                  }`}
                  onClick={() => setSelectedDate(date)}
                >
                  <span className="flex flex-col items-center leading-tight">
                    <span>{day}</span>
                    {isToday(parseISO(date)) ? (
                      <span className="text-[11px] uppercase tracking-[0.18em]">Today</span>
                    ) : null}
                  </span>
                </button>
              );
            })}

            {users.map((user) => (
              <div key={`row-${user.id}`} className="contents">
                <div
                  key={`label-${user.id}`}
                  className="sticky left-0 z-10 flex h-[74px] flex-col justify-center border-b border-border/70 bg-card/95 px-4"
                >
                  <span className="font-medium text-foreground">{user.username}</span>
                  <span className="text-xs text-muted-foreground">
                    {user.active ? "Active member" : "Inactive member"}
                  </span>
                </div>

                {Array.from({ length: daysInMonth }, (_, index) => {
                  const day = index + 1;
                  const date = dayDate(day);
                  const key = cellKey(user.id, date);
                  const approvedValue = entryMap.get(key) ?? 0;

                  return (
                    <div
                      key={key}
                      className={`border-b border-l border-border/70 p-2 ${
                        selectedDate === date ? "bg-primary/5" : "bg-background/35"
                      }`}
                    >
                      <Input
                        type="number"
                        min="0"
                        step="1"
                        inputMode="numeric"
                        className="h-10 rounded-xl border-border/60 bg-card/82 px-2 text-center"
                        placeholder="0"
                        value={drafts[key] ?? (approvedValue ? String(approvedValue) : "")}
                        onChange={(event) =>
                          setDrafts((current) => ({
                            ...current,
                            [key]: event.target.value,
                          }))
                        }
                        onBlur={() => submitMealChange(user.id, date)}
                        onKeyDown={(event) => {
                          if (event.key !== "Enter") {
                            return;
                          }
                          event.preventDefault();
                          submitMealChange(user.id, date);
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

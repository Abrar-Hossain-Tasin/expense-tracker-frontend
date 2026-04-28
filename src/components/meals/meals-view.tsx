"use client";

import { MonthPicker } from "@/components/app/month-picker";
import { PageHeading } from "@/components/app/page-heading";
import { StatCard } from "@/components/app/stat-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { mealsApi } from "@/lib/api";
import { toMonthKey } from "@/lib/month";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, setDate, startOfMonth } from "date-fns";
import { CalendarDays, Save, TimerReset, UtensilsCrossed } from "lucide-react";
import { startTransition, useDeferredValue, useMemo, useState } from "react";
import { toast } from "sonner";

type DraftMap = Record<string, string>;

function keyFor(userId: number, date: string) {
  return `${userId}-${date}`;
}

export function MealsView() {
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [bulkValue, setBulkValue] = useState("2");
  const deferredMonth = useDeferredValue(month);
  const monthKey = toMonthKey(deferredMonth);

  const matrixQuery = useQuery({
    queryKey: ["meals", monthKey],
    queryFn: () => mealsApi.getMatrix(monthKey),
  });

  const entryMap = useMemo(() => {
    const map = new Map<string, number>();
    matrixQuery.data?.entries.forEach((entry) => {
      map.set(keyFor(entry.userId, entry.date), entry.mealsCount);
    });
    return map;
  }, [matrixQuery.data?.entries]);

  const [drafts, setDrafts] = useState<DraftMap>({});
  const visibleDrafts = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(drafts).filter(([draftKey, draftValue]) => {
          return Number(draftValue) !== (entryMap.get(draftKey) ?? 0);
        }),
      ),
    [drafts, entryMap],
  );

  const upsertMutation = useMutation({
    mutationFn: mealsApi.upsert,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["meals", monthKey] });
    },
    onError: () => toast.error("Could not save that meal entry."),
  });

  const bulkMutation = useMutation({
    mutationFn: mealsApi.bulk,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["meals"] });
      startTransition(() => setMonth(startOfMonth(new Date())));
      toast.success("Applied today’s meal count to all active members.");
    },
    onError: () => toast.error("The bulk update did not go through."),
  });

  const matrix = matrixQuery.data;
  const users = matrix?.users ?? [];
  const daysInMonth = matrix?.daysInMonth ?? 0;
  const totalMeals = matrix?.entries.reduce((sum, entry) => sum + entry.mealsCount, 0) ?? 0;
  const activeUsers = users.filter((user) => user.active).length;

  const dayColumns = useMemo(
    () =>
      Array.from({ length: daysInMonth }, (_, index) => {
        const date = setDate(startOfMonth(month), index + 1);
        return {
          day: index + 1,
          label: format(date, "EEE"),
          date: format(date, "yyyy-MM-dd"),
        };
      }),
    [daysInMonth, month],
  );

  const averageMeals = activeUsers ? totalMeals / activeUsers : 0;

  const saveCell = (userId: number, date: string) => {
    const rawValue = visibleDrafts[keyFor(userId, date)] ?? String(entryMap.get(keyFor(userId, date)) ?? 0);
    const nextValue = Number(rawValue || 0);
    const currentValue = entryMap.get(keyFor(userId, date)) ?? 0;

    if (Number.isNaN(nextValue) || nextValue === currentValue) {
      setDrafts((current) => ({
        ...current,
        [keyFor(userId, date)]: String(currentValue),
      }));
      return;
    }

    upsertMutation.mutate({
      userId,
      date,
      mealsCount: Math.max(0, nextValue),
    });
  };

  const today = format(new Date(), "yyyy-MM-dd");

  return (
    <div className="space-y-8">
      <PageHeading
        eyebrow="Meal matrix"
        title="Daily meal tracker"
        description="Rows are members, columns are days, and each cell writes back as soon as you leave it so the food settlement never lags behind reality."
        actions={
          <>
            <MonthPicker
              value={month}
              onChange={(nextMonth) => startTransition(() => setMonth(nextMonth))}
            />
            <div className="flex items-center gap-2 rounded-2xl border border-border/70 bg-card/72 px-3 py-2">
              <Input
                type="number"
                min="0"
                className="h-10 w-20 border-none bg-transparent px-0 shadow-none focus-visible:ring-0"
                value={bulkValue}
                onChange={(event) => setBulkValue(event.target.value)}
              />
              <Button
                type="button"
                className="h-10 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90"
                disabled={bulkMutation.isPending}
                onClick={() =>
                  bulkMutation.mutate({
                    date: today,
                    mealsCount: Number(bulkValue || 0),
                  })
                }
              >
                <TimerReset className="mr-2 h-4 w-4" />
                Set all for today
              </Button>
            </div>
          </>
        }
      />

      <div className="grid gap-4 md:grid-cols-3">
        <StatCard
          label="Recorded meals"
          value={String(totalMeals)}
          detail={`Across ${format(month, "MMMM yyyy")}.`}
          icon={UtensilsCrossed}
          tone="primary"
        />
        <StatCard
          label="Active members"
          value={String(activeUsers)}
          detail="Only active members are touched by the bulk action."
          icon={CalendarDays}
          tone="secondary"
        />
        <StatCard
          label="Average per person"
          value={averageMeals.toFixed(1)}
          detail="A quick read on how heavily the shared kitchen is being used."
          icon={Save}
          tone="neutral"
        />
      </div>

      <Card className="border-border/70 bg-card/82 shadow-[0_18px_45px_rgba(10,14,24,0.24)]">
        <CardHeader className="space-y-1">
          <CardTitle className="font-sans text-xl font-semibold text-foreground">
            Monthly meal grid
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            Press enter or tab out of a cell to save it instantly.
          </p>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-2xl border border-border/60">
            <div
              className="grid min-w-max"
              style={{
                gridTemplateColumns: `220px repeat(${dayColumns.length}, minmax(72px, 72px))`,
              }}
            >
              <div className="sticky left-0 z-20 border-b border-r border-border/60 bg-card/95 px-4 py-3 text-xs uppercase tracking-[0.24em] text-muted-foreground">
                Member
              </div>
              {dayColumns.map((day) => (
                <div
                  key={day.date}
                  className="border-b border-r border-border/60 bg-card/95 px-2 py-3 text-center"
                >
                  <p className="text-sm font-medium text-foreground">{day.day}</p>
                  <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">
                    {day.label}
                  </p>
                </div>
              ))}

              {users.map((user) => (
                <Row
                  key={user.id}
                  user={user}
                  dayColumns={dayColumns}
                  drafts={visibleDrafts}
                  onChange={(date, value) =>
                    setDrafts((current) => ({
                      ...current,
                      [keyFor(user.id, date)]: value,
                    }))
                  }
                  onSave={(date) => saveCell(user.id, date)}
                />
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function Row({
  user,
  dayColumns,
  drafts,
  onChange,
  onSave,
}: {
  user: { id: number; username: string; active: boolean };
  dayColumns: Array<{ day: number; label: string; date: string }>;
  drafts: DraftMap;
  onChange: (date: string, value: string) => void;
  onSave: (date: string) => void;
}) {
  return (
    <>
      <div className="sticky left-0 z-10 flex items-center gap-3 border-b border-r border-border/60 bg-card/95 px-4 py-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-accent/70 text-sm font-semibold text-foreground">
          {user.username.slice(0, 2).toUpperCase()}
        </div>
        <div>
          <p className="font-medium text-foreground">{user.username}</p>
          <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">
            {user.active ? "Active" : "Inactive"}
          </p>
        </div>
      </div>

      {dayColumns.map((day) => (
        <div key={`${user.id}-${day.date}`} className="border-b border-r border-border/60 bg-background/42 p-2">
          <Input
            type="number"
            min="0"
            disabled={!user.active}
            value={drafts[keyFor(user.id, day.date)] ?? "0"}
            className="h-10 rounded-xl border-border/50 bg-background/70 text-center shadow-none disabled:cursor-not-allowed disabled:opacity-50"
            onChange={(event) => onChange(day.date, event.target.value)}
            onBlur={() => onSave(day.date)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.currentTarget.blur();
              }
            }}
          />
        </div>
      ))}
    </>
  );
}

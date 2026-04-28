"use client";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { format, startOfMonth, subYears } from "date-fns";
import { CalendarDays } from "lucide-react";

interface MonthPickerProps {
  value: Date;
  onChange: (value: Date) => void;
  className?: string;
}

export function MonthPicker({ value, onChange, className }: MonthPickerProps) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          className={cn(
            "h-11 min-w-[176px] justify-start gap-3 rounded-xl border-border/70 bg-background/60 text-left font-medium text-foreground hover:bg-accent/50",
            className,
          )}
        >
          <CalendarDays className="h-4 w-4 text-primary" />
          {format(value, "MMMM yyyy")}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-auto rounded-2xl border-border/70 bg-card/95 p-0 shadow-[0_22px_55px_rgba(10,14,24,0.38)] backdrop-blur"
      >
        <Calendar
          mode="single"
          selected={value}
          onSelect={(nextValue) => {
            if (nextValue) {
              onChange(startOfMonth(nextValue));
            }
          }}
          month={value}
          onMonthChange={(nextMonth) => onChange(startOfMonth(nextMonth))}
          captionLayout="dropdown"
          fromYear={subYears(new Date(), 5).getFullYear()}
          toYear={new Date().getFullYear() + 2}
        />
      </PopoverContent>
    </Popover>
  );
}

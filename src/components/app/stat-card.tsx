import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

interface StatCardProps {
  label: string;
  value: string;
  detail: string;
  icon: LucideIcon;
  tone?: "primary" | "secondary" | "neutral";
}

const toneClasses = {
  primary: "bg-primary/14 text-primary",
  secondary: "bg-secondary/14 text-secondary",
  neutral: "bg-accent/60 text-foreground",
};

export function StatCard({
  label,
  value,
  detail,
  icon: Icon,
  tone = "neutral",
}: StatCardProps) {
  return (
    <Card className="border-border/70 bg-card/82 shadow-[0_18px_45px_rgba(10,14,24,0.24)] backdrop-blur">
      <CardContent className="space-y-6 p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-2">
            <p className="text-xs uppercase tracking-[0.24em] text-muted-foreground">
              {label}
            </p>
            <h2 className="font-sans text-3xl font-semibold text-foreground">{value}</h2>
          </div>
          <div
            className={cn(
              "flex h-11 w-11 items-center justify-center rounded-2xl",
              toneClasses[tone],
            )}
          >
            <Icon className="h-5 w-5" />
          </div>
        </div>
        <p className="text-sm leading-6 text-muted-foreground">{detail}</p>
      </CardContent>
    </Card>
  );
}

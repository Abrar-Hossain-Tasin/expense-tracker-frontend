"use client";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useAuth } from "@/providers/auth-provider";
import {
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  ReceiptText,
  ShoppingBasket,
  Sparkles,
  UtensilsCrossed,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

const navigation = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/groceries", label: "Groceries", icon: ShoppingBasket },
  { href: "/meals", label: "Meals", icon: UtensilsCrossed },
  { href: "/expenses", label: "Expenses", icon: ReceiptText },
  { href: "/requests", label: "Requests", icon: ClipboardList },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { auth, clearSession } = useAuth();

  const navContent = (
    <div className="flex h-full flex-col gap-8">
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/18 text-primary shadow-[inset_0_0_0_1px_rgba(93,226,177,0.18)]">
            <Sparkles className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <p className="text-xs uppercase tracking-[0.24em] text-muted-foreground">
              PoshHouse
            </p>
            <h1 className="text-xl leading-none text-foreground">House Finance</h1>
          </div>
        </div>
        <p className="max-w-[18rem] text-sm leading-6 text-muted-foreground">
          A polished shared ledger for groceries, meals, and all the rotating costs of living together.
        </p>
      </div>

      <nav className="space-y-2">
        {navigation.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href;

          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-xl border px-3 py-3 text-sm transition-colors",
                isActive
                  ? "border-primary/45 bg-primary/12 text-foreground shadow-[0_8px_30px_rgba(25,190,146,0.12)]"
                  : "border-transparent text-muted-foreground hover:border-border/60 hover:bg-accent/55 hover:text-foreground",
              )}
            >
              <Icon className={cn("h-4 w-4", isActive ? "text-primary" : "text-muted-foreground")} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto rounded-2xl border border-border/70 bg-background/55 p-4 text-sm shadow-[0_18px_45px_rgba(10,14,24,0.22)] backdrop-blur">
        <p className="font-medium text-foreground">{auth?.user.username}</p>
        <p className="mt-1 text-xs uppercase tracking-[0.24em] text-muted-foreground">
          {auth?.user.role === "ROLE_ADMIN" ? "House admin" : "Member"}
        </p>
        <Button
          variant="ghost"
          className="mt-4 h-10 w-full justify-start gap-2 rounded-xl px-3 text-muted-foreground hover:bg-accent/60 hover:text-foreground"
          onClick={() => {
            clearSession();
            router.replace("/login");
          }}
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen">
      <div className="mx-auto flex min-h-screen max-w-[1600px] gap-6 px-4 py-4 md:px-6 xl:px-8">
        <aside className="hidden w-[280px] shrink-0 border-r border-border/60 bg-sidebar/85 px-6 py-8 backdrop-blur xl:block">
          {navContent}
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex items-center justify-between gap-4 border-b border-border/60 px-2 py-4 md:px-0">
            <div className="space-y-1">
              <p className="text-xs uppercase tracking-[0.26em] text-muted-foreground">
                Co-living ledger
              </p>
              <p className="text-sm text-foreground/78">
                Split groceries, meals, and household costs with less friction.
              </p>
            </div>
            <Sheet>
              <SheetTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-11 w-11 rounded-xl border-border/70 bg-background/65 xl:hidden"
                >
                  <Menu className="h-4 w-4" />
                </Button>
              </SheetTrigger>
              <SheetContent
                side="left"
                className="w-[320px] border-r border-border/70 bg-sidebar/96 p-6"
              >
                {navContent}
              </SheetContent>
            </Sheet>
          </header>

          <main className="flex-1 py-6 md:py-8">{children}</main>
        </div>
      </div>
    </div>
  );
}

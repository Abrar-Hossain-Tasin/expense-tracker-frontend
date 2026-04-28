"use client";

import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/providers/auth-provider";
import { QueryProvider } from "@/providers/query-provider";

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <QueryProvider>
      <AuthProvider>
        <TooltipProvider>
          {children}
          <Toaster
            richColors
            theme="dark"
            position="top-right"
            toastOptions={{
              className: "border border-border bg-card text-card-foreground",
            }}
          />
        </TooltipProvider>
      </AuthProvider>
    </QueryProvider>
  );
}

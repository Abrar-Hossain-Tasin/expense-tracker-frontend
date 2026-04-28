"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authApi } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, LockKeyhole, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { startTransition, useEffect, useMemo } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

const loginSchema = z.object({
  usernameOrEmail: z.string().min(1, "Username or email is required."),
  password: z.string().min(1, "Password is required."),
});

const signupSchema = z.object({
  username: z.string().min(3, "Username must be at least 3 characters."),
  email: z.string().email("Enter a valid email address."),
  password: z.string().min(8, "Password must be at least 8 characters."),
});

interface AuthPanelProps {
  mode: "login" | "signup";
}

type AuthFormValues = {
  username: string;
  email: string;
  usernameOrEmail: string;
  password: string;
};

export function AuthPanel({ mode }: AuthPanelProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isAuthenticated, isReady, setSession } = useAuth();

  const nextTarget = searchParams.get("next") || "/dashboard";
  const isLogin = mode === "login";

  const schema = useMemo(() => (isLogin ? loginSchema : signupSchema), [isLogin]);
  const form = useForm<AuthFormValues>({
    resolver: zodResolver(schema) as never,
    defaultValues: {
      username: "",
      email: "",
      usernameOrEmail: "",
      password: "",
    },
  });

  useEffect(() => {
    if (isReady && isAuthenticated) {
      router.replace(nextTarget);
    }
  }, [isAuthenticated, isReady, nextTarget, router]);

  const mutation = useMutation({
    mutationFn: async (values: AuthFormValues) =>
      isLogin
        ? authApi.login({
            usernameOrEmail: values.usernameOrEmail,
            password: values.password,
          })
        : authApi.signup({
            username: values.username,
            email: values.email,
            password: values.password,
          }),
    onSuccess: (data) => {
      setSession({
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        user: data.user,
      });
      toast.success(isLogin ? "Welcome back." : "House account created.");
      startTransition(() => {
        router.replace(nextTarget);
      });
    },
    onError: (error: unknown) => {
      const message =
        error instanceof Error ? error.message : "We couldn't complete the request.";
      toast.error(message);
    },
  });

  const submitLabel = isLogin ? "Enter workspace" : "Create house account";

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-12 md:px-6">
      <div className="absolute inset-0 bg-[linear-gradient(120deg,rgba(37,211,164,0.06),transparent_28%,rgba(235,188,96,0.05))]" />
      <div className="relative grid w-full max-w-5xl gap-10 lg:grid-cols-[1.1fr_0.9fr]">
        <section className="hidden rounded-[2rem] border border-border/70 bg-card/55 p-10 shadow-[0_30px_80px_rgba(8,12,21,0.38)] backdrop-blur lg:flex lg:flex-col lg:justify-between">
          <div className="space-y-6">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/16 text-primary">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="space-y-4">
              <p className="text-xs uppercase tracking-[0.28em] text-muted-foreground">
                Shared finance, polished
              </p>
              <h1 className="max-w-xl text-5xl leading-tight text-foreground">
                Keep the house calm even when the numbers are messy.
              </h1>
              <p className="max-w-lg text-base leading-7 text-muted-foreground">
                Groceries, meals, ratios, fixed splits, and admin controls all in one place, shaped for the reality of co-living.
              </p>
            </div>
          </div>

          <div className="grid gap-4">
            {[
              "JWT auth with refresh flow and 401 recovery.",
              "Reactive split logic for every kind of shared expense.",
              "Monthly settlement math that stays readable.",
            ].map((item) => (
              <div
                key={item}
                className="flex items-start gap-3 rounded-2xl border border-border/60 bg-background/45 px-4 py-4"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 text-primary" />
                <p className="text-sm leading-6 text-foreground/85">{item}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-[2rem] border border-border/70 bg-card/78 p-6 shadow-[0_30px_80px_rgba(8,12,21,0.42)] backdrop-blur md:p-8">
          <div className="mx-auto max-w-md space-y-8">
            <div className="space-y-3 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-secondary/20 text-secondary">
                <LockKeyhole className="h-5 w-5" />
              </div>
              <div className="space-y-2">
                <p className="text-xs uppercase tracking-[0.26em] text-muted-foreground">
                  {isLogin ? "Welcome back" : "New member"}
                </p>
                <h2 className="text-4xl text-foreground">
                  {isLogin ? "Enter the ledger" : "Open your account"}
                </h2>
                <p className="text-sm leading-6 text-muted-foreground">
                  {isLogin
                    ? "Sign in to continue managing shared costs and monthly settlements."
                    : "Create a member account and start tracking the house with proper split logic."}
                </p>
              </div>
            </div>

            <form
              className="space-y-5"
              onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
            >
              {!isLogin && (
                <div className="space-y-2">
                  <Label htmlFor="username">Username</Label>
                  <Input id="username" placeholder="housemate" {...form.register("username")} />
                  <p className="text-sm text-destructive">
                    {form.formState.errors.username?.message}
                  </p>
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor={isLogin ? "usernameOrEmail" : "email"}>
                  {isLogin ? "Username or email" : "Email"}
                </Label>
                <Input
                  id={isLogin ? "usernameOrEmail" : "email"}
                  placeholder={isLogin ? "admin@house.com" : "you@house.com"}
                  {...form.register(isLogin ? "usernameOrEmail" : "email")}
                />
                <p className="text-sm text-destructive">
                  {isLogin
                    ? form.formState.errors.usernameOrEmail?.message
                    : form.formState.errors.email?.message}
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  placeholder="password123"
                  {...form.register("password")}
                />
                <p className="text-sm text-destructive">
                  {form.formState.errors.password?.message}
                </p>
              </div>

              <Button
                type="submit"
                size="lg"
                className="h-12 w-full rounded-xl bg-primary text-primary-foreground hover:bg-primary/90"
                disabled={mutation.isPending}
              >
                {mutation.isPending ? "Working..." : submitLabel}
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </form>

            <p className="text-center text-sm text-muted-foreground">
              {isLogin ? "Need an account?" : "Already a member?"}{" "}
              <Link
                href={isLogin ? "/signup" : "/login"}
                className="font-medium text-secondary transition-colors hover:text-secondary/80"
              >
                {isLogin ? "Create one" : "Sign in"}
              </Link>
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}

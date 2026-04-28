"use client";

import {
  clearStoredAuth,
  getStoredAuth,
  setStoredAuth,
  subscribeToAuthChange,
  type StoredAuth,
} from "@/lib/auth-storage";
import { createContext, useContext, useMemo, useSyncExternalStore } from "react";

interface AuthContextValue {
  auth: StoredAuth | null;
  isReady: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  setSession: (auth: StoredAuth) => void;
  clearSession: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const auth = useSyncExternalStore(
    subscribeToAuthChange,
    getStoredAuth,
    () => null,
  );
  const isReady = true;

  const value = useMemo<AuthContextValue>(
    () => ({
      auth,
      isReady,
      isAuthenticated: Boolean(auth?.accessToken),
      isAdmin: auth?.user.role === "ROLE_ADMIN",
      setSession: (nextAuth) => {
        setStoredAuth(nextAuth);
      },
      clearSession: () => {
        clearStoredAuth();
      },
    }),
    [auth, isReady],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }
  return context;
}

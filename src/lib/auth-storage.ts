"use client";

import type { AuthResponse } from "@/lib/types";

export const AUTH_STORAGE_KEY = "poshhouse.auth";
const AUTH_EVENT = "poshhouse-auth-changed";

export type StoredAuth = Pick<AuthResponse, "accessToken" | "refreshToken" | "user">;

let cachedRawAuth: string | null | undefined;
let cachedParsedAuth: StoredAuth | null = null;

function syncAuthCache(raw: string | null) {
  if (raw === cachedRawAuth) {
    return cachedParsedAuth;
  }

  cachedRawAuth = raw;
  if (!raw) {
    cachedParsedAuth = null;
    return cachedParsedAuth;
  }

  try {
    cachedParsedAuth = JSON.parse(raw) as StoredAuth;
  } catch {
    window.localStorage.removeItem(AUTH_STORAGE_KEY);
    cachedRawAuth = null;
    cachedParsedAuth = null;
  }

  return cachedParsedAuth;
}

export function getStoredAuth(): StoredAuth | null {
  if (typeof window === "undefined") {
    return null;
  }

  return syncAuthCache(window.localStorage.getItem(AUTH_STORAGE_KEY));
}

export function setStoredAuth(auth: StoredAuth) {
  if (typeof window === "undefined") {
    return;
  }

  const raw = JSON.stringify(auth);
  window.localStorage.setItem(AUTH_STORAGE_KEY, raw);
  syncAuthCache(raw);
  window.dispatchEvent(new Event(AUTH_EVENT));
}

export function clearStoredAuth() {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.removeItem(AUTH_STORAGE_KEY);
  syncAuthCache(null);
  window.dispatchEvent(new Event(AUTH_EVENT));
}

export function subscribeToAuthChange(listener: () => void) {
  if (typeof window === "undefined") {
    return () => undefined;
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key === AUTH_STORAGE_KEY) {
      listener();
    }
  };

  window.addEventListener(AUTH_EVENT, listener);
  window.addEventListener("storage", handleStorage);

  return () => {
    window.removeEventListener(AUTH_EVENT, listener);
    window.removeEventListener("storage", handleStorage);
  };
}

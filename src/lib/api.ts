"use client";

import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";
import {
  clearStoredAuth,
  getStoredAuth,
  setStoredAuth,
  type StoredAuth,
} from "@/lib/auth-storage";
import type {
  AuthResponse,
  ChangeRequest,
  Expense,
  GroceryPurchase,
  MealMatrixResponse,
  SettlementResponse,
  User,
} from "@/lib/types";

const apiBaseUrl = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080/api").replace(/\/+$/, "");

const api = axios.create({
  baseURL: apiBaseUrl,
});

const authClient = axios.create({
  baseURL: apiBaseUrl,
});

type RetriableRequest = InternalAxiosRequestConfig & { _retry?: boolean };

let refreshPromise: Promise<StoredAuth | null> | null = null;

function redirectToLogin() {
  if (typeof window === "undefined") {
    return;
  }

  const pathname = window.location.pathname;
  if (!pathname.startsWith("/login") && !pathname.startsWith("/signup")) {
    window.location.assign("/login");
  }
}

api.interceptors.request.use((config) => {
  const auth = getStoredAuth();
  if (auth?.accessToken) {
    config.headers.set("Authorization", `Bearer ${auth.accessToken}`);
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const responseStatus = error.response?.status;
    const originalRequest = error.config as RetriableRequest | undefined;

    if (!originalRequest || responseStatus !== 401) {
      return Promise.reject(error);
    }

    const isAuthRoute = originalRequest.url?.includes("/auth/login")
      || originalRequest.url?.includes("/auth/signup")
      || originalRequest.url?.includes("/auth/refresh");

    if (isAuthRoute || originalRequest._retry) {
      clearStoredAuth();
      redirectToLogin();
      return Promise.reject(error);
    }

    const currentAuth = getStoredAuth();
    if (!currentAuth?.refreshToken) {
      clearStoredAuth();
      redirectToLogin();
      return Promise.reject(error);
    }

    originalRequest._retry = true;

    if (!refreshPromise) {
      refreshPromise = authClient
        .post<AuthResponse>("/auth/refresh", {
          refreshToken: currentAuth.refreshToken,
        })
        .then(({ data }) => {
          const nextAuth: StoredAuth = {
            accessToken: data.accessToken,
            refreshToken: data.refreshToken,
            user: data.user,
          };
          setStoredAuth(nextAuth);
          return nextAuth;
        })
        .catch((refreshError) => {
          clearStoredAuth();
          redirectToLogin();
          throw refreshError;
        })
        .finally(() => {
          refreshPromise = null;
        });
    }

    const refreshedAuth = await refreshPromise;
    if (!refreshedAuth) {
      return Promise.reject(error);
    }

    originalRequest.headers.set("Authorization", `Bearer ${refreshedAuth.accessToken}`);
    return api(originalRequest);
  },
);

function monthParams(month?: string) {
  return month ? { params: { month } } : undefined;
}

export const authApi = {
  login: async (payload: { usernameOrEmail: string; password: string }) => {
    const { data } = await authClient.post<AuthResponse>("/auth/login", payload);
    return data;
  },
  signup: async (payload: { username: string; email: string; password: string }) => {
    const { data } = await authClient.post<AuthResponse>("/auth/signup", payload);
    return data;
  },
  me: async () => {
    const { data } = await api.get<User>("/auth/me");
    return data;
  },
};

export const usersApi = {
  list: async (activeOnly?: boolean) => {
    const { data } = await api.get<User[]>("/users", {
      params: activeOnly === undefined ? undefined : { activeOnly },
    });
    return data;
  },
  update: async (userId: number, payload: { rentShare?: number; active?: boolean }) => {
    const { data } = await api.put<User>(`/users/${userId}`, payload);
    return data;
  },
};

export const groceriesApi = {
  list: async (month?: string) => {
    const { data } = await api.get<GroceryPurchase[]>("/groceries", monthParams(month));
    return data;
  },
  create: async (payload: {
    payerId?: number;
    amount: number;
    purchaseDate: string;
    description?: string;
  }) => {
    const { data } = await api.post<ChangeRequest>("/groceries", payload);
    return data;
  },
  bulkDelete: async (purchaseIds: number[]) => {
    const { data } = await api.post<ChangeRequest>("/groceries/bulk-delete", { purchaseIds });
    return data;
  },
};

export const mealsApi = {
  getMatrix: async (month?: string) => {
    const { data } = await api.get<MealMatrixResponse>("/meals", monthParams(month));
    return data;
  },
  upsert: async (payload: { userId: number; date: string; mealsCount: number }) => {
    const { data } = await api.put<ChangeRequest>("/meals", payload);
    return data;
  },
  bulk: async (payload: { date: string; mealsCount: number }) => {
    const { data } = await api.post<ChangeRequest>("/meals/bulk", payload);
    return data;
  },
};

export const expensesApi = {
  list: async (month?: string) => {
    const { data } = await api.get<Expense[]>("/expenses", monthParams(month));
    return data;
  },
  create: async (payload: {
    title: string;
    category: string;
    totalAmount: number;
    expenseDate: string;
    splitType: string;
    recurring: boolean;
    splits: Array<{ userId: number; shareValue: number }>;
  }) => {
    const { data } = await api.post<ChangeRequest>("/expenses", payload);
    return data;
  },
  bulkDelete: async (expenseIds: number[]) => {
    const { data } = await api.post<ChangeRequest>("/expenses/bulk-delete", { expenseIds });
    return data;
  },
};

export const settlementsApi = {
  get: async (month?: string) => {
    const { data } = await api.get<SettlementResponse>("/settlements", monthParams(month));
    return data;
  },
};

export const changeRequestsApi = {
  list: async (month?: string, status?: string) => {
    const { data } = await api.get<ChangeRequest[]>("/change-requests", {
      params: {
        ...(month ? { month } : {}),
        ...(status ? { status } : {}),
      },
    });
    return data;
  },
  review: async (requestId: number, payload: { approved: boolean; reviewNote?: string }) => {
    const { data } = await api.post<ChangeRequest>(`/change-requests/${requestId}/review`, payload);
    return data;
  },
};

export const reportsApi = {
  download: async (reportType: "meals" | "expenses" | "change-requests" | "balances", month?: string) => {
    const { data } = await api.get<Blob>(`/reports/${reportType}`, {
      params: month ? { month } : undefined,
      responseType: "blob",
    });
    return data;
  },
};

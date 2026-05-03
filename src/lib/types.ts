export type Role = "ROLE_ADMIN" | "ROLE_USER";
export type SplitType = "EQUAL" | "PERCENT" | "FIXED" | "RATIO";
export type ChangeRequestStatus = "PENDING" | "APPROVED" | "REJECTED";
export type ChangeRequestAction = "CREATE" | "UPDATE" | "DELETE" | "BULK_UPDATE";
export type ChangeRequestTarget = "MEAL" | "GROCERY" | "HOUSE_EXPENSE";

export interface User {
  id: number;
  username: string;
  email: string;
  rentShare: number;
  active: boolean;
  role: Role;
  createdAt: string;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: User;
}

export interface GroceryPurchase {
  id: number;
  payerId: number;
  payerName: string;
  amount: number;
  purchaseDate: string;
  description: string | null;
}

export interface MealEntry {
  id: number;
  userId: number;
  date: string;
  mealsCount: number;
}

export interface MealMatrixResponse {
  month: string;
  daysInMonth: number;
  users: User[];
  entries: MealEntry[];
}

export interface ExpenseSplit {
  id: number;
  userId: number;
  username: string;
  shareValue: number;
  computedAmount: number;
}

export interface Expense {
  id: number;
  title: string;
  category: string;
  totalAmount: number;
  expenseDate: string;
  splitType: SplitType;
  recurring: boolean;
  createdById: number;
  createdByName: string;
  splits: ExpenseSplit[];
}

export interface SettlementSummary {
  totalGrocery: number;
  totalMeals: number;
  costPerMeal: number;
  totalHouseExpenses: number;
  activeUsers: number;
}

export interface SettlementUserDetail {
  userId: number;
  username: string;
  active: boolean;
  rentShare: number;
  mealsCount: number;
  groceryPaid: number;
  foodBalance: number;
  houseShare: number;
  totalOwed: number;
}

export interface SettlementResponse {
  month: string;
  summary: SettlementSummary;
  userDetails: SettlementUserDetail[];
}

export interface ChangeRequest {
  id: number;
  title: string;
  targetType: ChangeRequestTarget;
  actionType: ChangeRequestAction;
  status: ChangeRequestStatus;
  monthKey: string;
  requestedById: number;
  requestedByName: string;
  reviewedById: number | null;
  reviewedByName: string | null;
  requestedAt: string;
  reviewedAt: string | null;
  reviewNote: string | null;
  details: string[];
}

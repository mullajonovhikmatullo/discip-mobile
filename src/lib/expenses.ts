import { apiPage, apiPaginatedRequest, apiRequest } from "./api";
import { CategoryBudget, Expense, ExpenseBudget } from "./types";

type ExpensePayload = Omit<Expense, "id" | "createdAt">;

export async function fetchExpenses() {
  return apiPaginatedRequest<Expense>("/expenses");
}

/** Every expense dated from `from` to `to` (YYYY-MM-DD, both inclusive). */
export async function fetchExpensesInRange(from: string, to: string) {
  return apiPaginatedRequest<Expense>(`/expenses?from=${from}&to=${to}`);
}

/** How many expenses the user has in total, without loading them. */
export async function fetchExpenseCount() {
  const page = await apiPage<Expense>("/expenses", { limit: 1 });
  return page.total;
}

export async function createExpense(data: ExpensePayload) {
  return apiRequest<Expense>("/expenses", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateExpense(id: string, data: ExpensePayload) {
  return apiRequest<Expense>(`/expenses/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

export async function deleteExpense(id: string) {
  await apiRequest<void>(`/expenses/${id}`, { method: "DELETE" });
}

export async function fetchExpenseBudget() {
  return apiRequest<ExpenseBudget | null>("/expenses/budget", { method: "GET" });
}

export async function saveExpenseBudget(data: ExpenseBudget) {
  return apiRequest<ExpenseBudget>("/expenses/budget", {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export async function deleteExpenseBudget() {
  await apiRequest<void>("/expenses/budget", { method: "DELETE" });
}

export async function fetchCategoryBudgets() {
  return apiRequest<CategoryBudget[]>("/expenses/budget/categories", { method: "GET" });
}

/** Replace all category limits; categories left out lose theirs. */
export async function saveCategoryBudgets(items: CategoryBudget[]) {
  return apiRequest<CategoryBudget[]>("/expenses/budget/categories", {
    method: "PUT",
    body: JSON.stringify({ items }),
  });
}

import * as SecureStore from "expo-secure-store";

/** The Hetzner server (discip.uz). Override with EXPO_PUBLIC_API_URL in .env for local testing. */
const DEFAULT_API_URL = "https://discip.uz/api/v1";

export const API_BASE_URL = (process.env.EXPO_PUBLIC_API_URL?.trim() || DEFAULT_API_URL).replace(/\/+$/, "");

const TOKEN_KEY = "auth_token";
const SESSION_ERROR_CODES = new Set(["UNAUTHORIZED", "TOKEN_EXPIRED", "INVALID_TOKEN"]);

let token: string | null = null;
let onSessionExpired: (() => void) | null = null;

export async function loadToken() {
  token = await SecureStore.getItemAsync(TOKEN_KEY);
  return token;
}

export async function setToken(value: string | null) {
  token = value;
  if (value) await SecureStore.setItemAsync(TOKEN_KEY, value);
  else await SecureStore.deleteItemAsync(TOKEN_KEY);
}

export function hasToken() {
  return Boolean(token);
}

/** The auth provider registers this to sign the user out when the server rejects the token. */
export function setSessionExpiredHandler(handler: (() => void) | null) {
  onSessionExpired = handler;
}

interface ApiErrorBody {
  error?: { code?: string; message?: string; details?: unknown };
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export class SessionExpiredError extends Error {
  constructor() {
    super("Session expired");
    this.name = "SessionExpiredError";
  }
}

export function isSessionExpiredError(error: unknown): error is SessionExpiredError {
  return error instanceof SessionExpiredError;
}

export class NetworkError extends Error {
  constructor() {
    super("Serverga ulanib bo'lmadi. Internetni tekshiring");
    this.name = "NetworkError";
  }
}

function throwApiError(status: number, error?: ApiErrorBody["error"]): never {
  const code = error?.code ?? "REQUEST_FAILED";
  if (SESSION_ERROR_CODES.has(code) && token) {
    void setToken(null);
    onSessionExpired?.();
    throw new SessionExpiredError();
  }
  throw new ApiError(status, code, error?.message ?? "So'rov bajarilmadi", error?.details);
}

/** Absolute URL for a path the API returns (e.g. an avatar's `/avatars/...`). */
export function apiAssetUrl(path: string) {
  return /^https?:\/\//.test(path) ? path : `${API_BASE_URL}${path}`;
}

async function send(path: string, init: RequestInit = {}) {
  const isFormData = typeof FormData !== "undefined" && init.body instanceof FormData;
  try {
    return await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: {
        Accept: "application/json",
        ...(isFormData ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.headers as Record<string, string> | undefined),
      },
    });
  } catch {
    throw new NetworkError();
  }
}

async function readBody<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T;
  const body = (await response.json().catch(() => null)) as (ApiErrorBody & T) | null;
  if (!response.ok) throwApiError(response.status, body?.error);
  return body as T;
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const body = await readBody<{ data: T }>(await send(path, init));
  return body?.data as T;
}

export type QueryParams = Record<string, string | number | boolean | undefined>;

export interface ListPage<T> {
  items: T[];
  total: number;
}

function toQueryString(params: QueryParams) {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join("&")}` : "";
}

/** One slice of a list endpoint. */
export async function apiPage<T>(path: string, params: QueryParams): Promise<ListPage<T>> {
  const body = await readBody<{ data: T[]; meta: { total: number } }>(
    await send(`${path}${toQueryString(params)}`, { method: "GET" }),
  );
  return { items: body.data, total: body.meta.total };
}

/** Every row of a paginated endpoint. */
export async function apiPaginatedRequest<T>(path: string, limit = 200): Promise<T[]> {
  const sep = path.includes("?") ? "&" : "?";
  const page = (n: number) =>
    send(`${path}${sep}page=${n}&limit=${limit}`, { method: "GET" }).then((r) =>
      readBody<{ data: T[]; meta: { total: number; limit: number } }>(r),
    );
  const first = await page(1);
  const items = [...first.data];
  const pages = Math.ceil(first.meta.total / first.meta.limit);
  for (let n = 2; n <= pages; n += 1) items.push(...(await page(n)).data);
  return items;
}

/** Message for a toast: network problems are worth naming, the rest use the fallback. */
export function errorMessage(error: unknown, fallback: string) {
  if (error instanceof NetworkError) return error.message;
  if (error instanceof ApiError && error.code === "VALIDATION_ERROR") {
    return "Ma'lumotlarni tekshirib qayta urinib ko'ring";
  }
  if (error instanceof ApiError && error.code === "RATE_LIMITED") {
    return "Juda ko'p urinish. Birozdan so'ng qayta urinib ko'ring";
  }
  return fallback;
}

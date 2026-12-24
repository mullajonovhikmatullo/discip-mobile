import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { apiRequest, loadToken, setSessionExpiredHandler, setToken } from "./api";
import { toast } from "../ui/toast";
import { clearReminders } from "./reminders";

export interface User {
  id: string;
  name: string;
  email: string;
  /** Path relative to the API base, or null when the user has no picture. */
  avatarUrl?: string | null;
}

interface AuthResponse {
  user: User;
  accessToken: string;
}

const USER_KEY = "auth_user";

interface AuthContextValue {
  user: User | null;
  ready: boolean;
  login: (email: string, password: string, rememberMe: boolean) => Promise<User>;
  register: (name: string, email: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
  setUser: (user: User) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  const setUser = useCallback(async (next: User) => {
    setUserState(next);
    await AsyncStorage.setItem(USER_KEY, JSON.stringify(next));
  }, []);

  const clear = useCallback(async () => {
    setUserState(null);
    await Promise.all([setToken(null), AsyncStorage.removeItem(USER_KEY), clearReminders()]);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const [token, raw] = await Promise.all([loadToken(), AsyncStorage.getItem(USER_KEY)]);
        if (token && raw) setUserState(JSON.parse(raw) as User);
      } catch {
        // Corrupt storage: start signed out.
      } finally {
        setReady(true);
      }
    })();
  }, []);

  useEffect(() => {
    setSessionExpiredHandler(() => {
      void clear();
      toast.error("Sessiya muddati tugadi. Qayta kiring");
    });
    return () => setSessionExpiredHandler(null);
  }, [clear]);

  const startSession = useCallback(
    async (session: AuthResponse) => {
      await setToken(session.accessToken);
      await setUser(session.user);
      return session.user;
    },
    [setUser],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      ready,
      setUser,
      logout: clear,
      login: async (email, password, rememberMe) =>
        startSession(
          await apiRequest<AuthResponse>("/auth/login", {
            method: "POST",
            body: JSON.stringify({ email, password, rememberMe }),
          }),
        ),
      register: async (name, email, password) =>
        startSession(
          await apiRequest<AuthResponse>("/auth/register", {
            method: "POST",
            body: JSON.stringify({ name, email, password }),
          }),
        ),
    }),
    [user, ready, setUser, clear, startSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

export async function updateProfile(updates: Partial<Omit<User, "id">>) {
  return apiRequest<User>("/auth/me", { method: "PATCH", body: JSON.stringify(updates) });
}

export async function uploadAvatar(uri: string, mimeType = "image/jpeg") {
  const ext = mimeType.split("/")[1] ?? "jpg";
  const body = new FormData();
  // React Native's FormData takes a file descriptor object in place of a Blob.
  body.append("avatar", { uri, name: `avatar.${ext}`, type: mimeType } as unknown as Blob);
  return apiRequest<User>("/auth/me/avatar", { method: "PUT", body });
}

export async function removeAvatar() {
  return apiRequest<User>("/auth/me/avatar", { method: "DELETE" });
}

export async function changePassword(currentPassword: string, newPassword: string) {
  await apiRequest<void>("/auth/me/password", {
    method: "PATCH",
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}
